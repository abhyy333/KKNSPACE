-- FIX 1: Allow holders of granular permission `inventory.manage_item_ownership`
--        to manage photos on PERSONAL_OWNED items they register/edit, and safely
--        backfill missing `inventory_photos` metadata rows from `inventory_items.photo_file_id`.
-- FIX 2: Add atomic RPC `save_program_assignments_atomic` that preserves `one_pj_per_program`
--        and prevents partial/destructive deletion on failure.

-- 1. Update inventory photo mutation trigger to honor inventory.manage_item_ownership
--    and allow privileged SQL migrations to backfill missing photo metadata safely.
CREATE OR REPLACE FUNCTION app_private.protect_inventory_photo_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_uid uuid;
  v_item record;
  v_is_super_admin boolean;
  v_is_core_leader boolean;
  v_can_manage_ownership boolean;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    -- Allow privileged SQL migrations (postgres / supabase_admin) to backfill metadata safely
    IF session_user IN ('postgres', 'supabase_admin') THEN
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Akses ditolak: Operasi foto inventaris memerlukan autentikasi login.';
  END IF;

  v_is_super_admin := COALESCE((SELECT app_private.is_super_admin()), false);
  v_is_core_leader := COALESCE(
    (SELECT app_private.has_kkn_role('ketua')) OR
    (SELECT app_private.has_kkn_role('sekretaris')),
    false
  );
  v_can_manage_ownership := v_is_super_admin OR COALESCE(
    (SELECT app_private.has_member_permission('inventory.manage_item_ownership')),
    false
  );

  IF v_is_super_admin THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT * INTO v_item FROM public.inventory_items WHERE id = OLD.item_id;
  ELSE
    SELECT * INTO v_item FROM public.inventory_items WHERE id = NEW.item_id;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Barang inventaris untuk foto ini tidak ditemukan.';
  END IF;

  IF v_item.ownership_type = 'PERSONAL_OWNED' THEN
    IF NOT v_can_manage_ownership AND (v_item.owner_member_id IS NULL OR v_item.owner_member_id <> v_uid) THEN
      RAISE EXCEPTION 'Akses ditolak: Anda bukan pemilik barang ini. Hanya pemilik barang pribadi atau pengelola kepemilikan inventaris yang berhak mengelola fotonya.';
    END IF;
  ELSE
    IF NOT (v_is_core_leader OR v_can_manage_ownership) THEN
      RAISE EXCEPTION 'Akses ditolak: Hanya Ketua, Sekretaris, atau Admin yang berhak mengelola foto aset kelompok/pinjaman/hibah.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.uploaded_by := v_uid;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.uploaded_by := OLD.uploaded_by;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$function$;

-- 2. Safe, idempotent backfill of missing `inventory_photos` rows for items that already
--    have a valid `photo_file_id` (restores gallery parity for items registered on behalf of others).

INSERT INTO public.inventory_photos (
  item_id,
  file_id,
  storage_path,
  photo_type,
  documentation_category,
  condition_snapshot,
  caption,
  documentation_date,
  is_primary,
  uploaded_by,
  uploader_name
)
SELECT
  i.id,
  i.photo_file_id,
  f.object_path,
  'primary',
  'kondisi_awal',
  CASE
    WHEN i.condition IN ('good', 'fair', 'damaged', 'lost') THEN i.condition
    ELSE 'good'
  END,
  'Foto Fisik Registrasi Awal',
  COALESCE(i.acquisition_date, i.created_at::date),
  true,
  COALESCE(f.uploaded_by, i.created_by),
  COALESCE(
    (SELECT d.full_name FROM public.kkn_team_directory d WHERE d.linked_user_id = COALESCE(f.uploaded_by, i.created_by) LIMIT 1),
    (SELECT p.full_name FROM public.profiles p WHERE p.id = COALESCE(f.uploaded_by, i.created_by) LIMIT 1),
    i.owner_name,
    'Anggota Tim Posko'
  )
FROM public.inventory_items i
JOIN public.file_objects f ON f.id = i.photo_file_id
WHERE i.photo_file_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.inventory_photos ip
    WHERE ip.item_id = i.id
      AND ip.file_id = i.photo_file_id
  );

-- 3. Atomic RPC for program assignments (preserves `one_pj_per_program` & rolls back on any error)
CREATE OR REPLACE FUNCTION public.save_program_assignments_atomic(
  p_program_id uuid,
  p_assignments jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_uid uuid;
  v_can_manage boolean;
  v_pj_count integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mengatur penugasan program kerja.'
      USING ERRCODE = '42501';
  END IF;

  v_can_manage := COALESCE((SELECT app_private.is_super_admin()), false)
    OR COALESCE((SELECT app_private.has_kkn_role('ketua')), false)
    OR COALESCE((SELECT app_private.has_kkn_role('sekretaris')), false);

  IF NOT v_can_manage THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Ketua, Sekretaris, atau Super Admin yang dapat mengatur penugasan program kerja.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.work_programs WHERE id = p_program_id) THEN
    RAISE EXCEPTION 'Program kerja tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_assignments IS NULL OR jsonb_typeof(p_assignments) <> 'array' THEN
    RAISE EXCEPTION 'Format daftar penugasan tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  -- Validate single PJ Utama BEFORE modifying any existing rows
  SELECT COUNT(*)
  INTO v_pj_count
  FROM jsonb_to_recordset(p_assignments) AS x(user_id uuid, assignment_type text)
  WHERE x.assignment_type = 'pj';

  IF v_pj_count > 1 THEN
    RAISE EXCEPTION 'Setiap program kerja hanya boleh memiliki satu PJ Utama. Jadikan anggota lain sebagai Tim Pelaksana.'
      USING ERRCODE = '23505';
  END IF;

  -- Validate allowed assignment types
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_assignments) AS x(user_id uuid, assignment_type text)
    WHERE x.user_id IS NULL OR x.assignment_type NOT IN ('pj', 'member')
  ) THEN
    RAISE EXCEPTION 'Tipe penugasan harus berupa pj atau member dengan user_id yang valid.'
      USING ERRCODE = '22023';
  END IF;

  -- Atomic replace inside a single transaction: if INSERT fails, DELETE rolls back automatically
  DELETE FROM public.program_assignments
  WHERE program_id = p_program_id;

  IF jsonb_array_length(p_assignments) > 0 THEN
    INSERT INTO public.program_assignments (program_id, user_id, assignment_type, assigned_by)
    SELECT DISTINCT ON (x.user_id)
      p_program_id,
      x.user_id,
      x.assignment_type,
      v_uid
    FROM jsonb_to_recordset(p_assignments) AS x(user_id uuid, assignment_type text);
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_program_assignments_atomic(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_program_assignments_atomic(uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
