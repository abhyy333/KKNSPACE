-- GRANULAR PERMISSION: inventory.manage_item_ownership
-- Grants scoped inventory ownership management (add/edit official owner of member items
-- and correct ownership data) to specifically authorized KKN directory members without
-- elevating their organizational role or granting Admin Console / Finance / Account access.

-- 1. GRANULAR MEMBER PERMISSIONS TABLE
CREATE TABLE IF NOT EXISTS public.member_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  directory_member_id uuid NOT NULL REFERENCES public.kkn_team_directory(id) ON DELETE CASCADE,
  user_id uuid NULL,
  permission_key text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  notes text NULL,
  CONSTRAINT member_permissions_dir_perm_unique UNIQUE (directory_member_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_member_permissions_user_perm
  ON public.member_permissions (user_id, permission_key)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_member_permissions_dir_perm
  ON public.member_permissions (directory_member_id, permission_key)
  WHERE is_active = true;

ALTER TABLE public.member_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_permissions_select_own_or_admin" ON public.member_permissions;
CREATE POLICY "member_permissions_select_own_or_admin"
  ON public.member_permissions
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_super_admin()
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.kkn_team_directory d
      WHERE d.id = member_permissions.directory_member_id
        AND d.linked_user_id = auth.uid()
        AND d.is_active = true
    )
  );

DROP POLICY IF EXISTS "member_permissions_super_admin_manage" ON public.member_permissions;
CREATE POLICY "member_permissions_super_admin_manage"
  ON public.member_permissions
  FOR ALL
  TO authenticated
  USING (app_private.is_super_admin())
  WITH CHECK (app_private.is_super_admin());

GRANT SELECT ON public.member_permissions TO authenticated;
GRANT ALL ON public.member_permissions TO service_role;

-- 2. SEED AUTHORIZED MEMBERS BY VERIFIED DIRECTORY ID & LINKED USER ID
--    1) Muhammad Agits Haibatulloh (dir: 4a962240-a85e-48ff-9ced-9a559e07334e)
--    2) Zidane Ath Thoriq          (dir: 2ebf1042-2d12-4195-ada9-4fb1f9d53016)
INSERT INTO public.member_permissions (directory_member_id, user_id, permission_key, is_active, notes)
SELECT
  d.id,
  d.linked_user_id,
  'inventory.manage_item_ownership',
  true,
  'Hak akses khusus pengelolaan kepemilikan barang inventaris KKN'
FROM public.kkn_team_directory d
WHERE d.id IN (
  '4a962240-a85e-48ff-9ced-9a559e07334e'::uuid,
  '2ebf1042-2d12-4195-ada9-4fb1f9d53016'::uuid
)
  AND d.is_active = true
ON CONFLICT (directory_member_id, permission_key)
DO UPDATE SET
  user_id = EXCLUDED.user_id,
  is_active = true,
  notes = EXCLUDED.notes;

-- 3. HELPER FUNCTIONS FOR BACKEND & FRONTEND AUTHORIZATION
CREATE OR REPLACE FUNCTION app_private.has_member_permission(p_permission_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND app_private.is_active_member()
    AND EXISTS (
      SELECT 1
      FROM public.member_permissions mp
      JOIN public.kkn_team_directory d ON d.id = mp.directory_member_id
      WHERE mp.permission_key = p_permission_key
        AND mp.is_active = true
        AND d.is_active = true
        AND (d.linked_user_id = auth.uid() OR mp.user_id = auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.get_my_member_permissions()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $$
  SELECT COALESCE(
    ARRAY(
      SELECT DISTINCT mp.permission_key
      FROM public.member_permissions mp
      JOIN public.kkn_team_directory d ON d.id = mp.directory_member_id
      WHERE auth.uid() IS NOT NULL
        AND app_private.is_active_member()
        AND mp.is_active = true
        AND d.is_active = true
        AND (d.linked_user_id = auth.uid() OR mp.user_id = auth.uid())
      ORDER BY mp.permission_key
    ),
    ARRAY[]::text[]
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_member_permissions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_member_permissions() TO authenticated;

-- 4. IMMUTABLE INVENTORY OWNERSHIP AUDIT LOG TABLE
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS last_ownership_change_reason text NULL;

CREATE TABLE IF NOT EXISTS public.inventory_ownership_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  item_code text NULL,
  item_name text NOT NULL,
  previous_ownership_type text NULL,
  new_ownership_type text NOT NULL,
  previous_owner_member_id uuid NULL,
  previous_owner_name text NULL,
  new_owner_member_id uuid NULL,
  new_owner_name text NULL,
  changed_by uuid NOT NULL,
  changed_by_name text NULL,
  reason text NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_ownership_audit_item
  ON public.inventory_ownership_audit_logs (item_id, changed_at DESC);

ALTER TABLE public.inventory_ownership_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inv_ownership_audit_read_members" ON public.inventory_ownership_audit_logs;
CREATE POLICY "inv_ownership_audit_read_members"
  ON public.inventory_ownership_audit_logs
  FOR SELECT
  TO authenticated
  USING (app_private.is_active_member() OR app_private.is_super_admin());

GRANT SELECT ON public.inventory_ownership_audit_logs TO authenticated;
GRANT ALL ON public.inventory_ownership_audit_logs TO service_role;

-- 5. UPDATE INVENTORY MUTATION TRIGGER TO HONOR inventory.manage_item_ownership
CREATE OR REPLACE FUNCTION app_private.protect_inventory_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_uid uuid;
  v_is_super_admin boolean;
  v_is_kkn_admin boolean;
  v_is_core_leader boolean;
  v_can_manage_ownership boolean;
  v_resolved_owner_name text;
  v_resolved_owner_uid uuid;
  v_dir_match record;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: Operasi inventaris memerlukan autentikasi login.';
  END IF;

  v_is_super_admin := COALESCE((SELECT app_private.is_super_admin()), false);
  v_is_core_leader := COALESCE(
    (SELECT app_private.has_kkn_role('ketua')) OR
    (SELECT app_private.has_kkn_role('sekretaris')),
    false
  );
  v_is_kkn_admin := v_is_core_leader OR COALESCE((SELECT app_private.has_kkn_role('bendahara')), false);
  v_can_manage_ownership := v_is_super_admin OR COALESCE(
    (SELECT app_private.has_member_permission('inventory.manage_item_ownership')),
    false
  );

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := v_uid;

    IF NEW.ownership_type = 'PERSONAL_OWNED' THEN
      IF v_can_manage_ownership OR v_is_core_leader THEN
        -- Allow selecting any active official member from kkn_team_directory
        IF NEW.owner_member_id IS NOT NULL THEN
          SELECT d.id, d.linked_user_id, d.full_name
          INTO v_dir_match
          FROM public.kkn_team_directory d
          WHERE d.is_active = true
            AND (d.linked_user_id = NEW.owner_member_id OR d.id = NEW.owner_member_id)
          LIMIT 1;

          IF v_dir_match.id IS NULL THEN
            RAISE EXCEPTION 'Pemilik resmi harus berasal dari direktori anggota KKN yang aktif.';
          END IF;

          NEW.owner_member_id := COALESCE(v_dir_match.linked_user_id, v_dir_match.id);
          NEW.owner_name := v_dir_match.full_name;
        ELSE
          -- Default to logged-in user
          NEW.owner_member_id := v_uid;
          SELECT COALESCE(
            (SELECT d.full_name FROM public.kkn_team_directory d WHERE d.linked_user_id = v_uid AND d.is_active = true LIMIT 1),
            (SELECT p.full_name FROM public.profiles p WHERE p.id = v_uid LIMIT 1)
          ) INTO v_resolved_owner_name;
          NEW.owner_name := COALESCE(NULLIF(trim(NEW.owner_name), ''), v_resolved_owner_name, 'Anggota Tim');
        END IF;
      ELSE
        -- Ordinary member without special permission: strictly bound to self
        NEW.owner_member_id := v_uid;
        IF NEW.owner_name IS NULL OR trim(NEW.owner_name) = '' THEN
          SELECT COALESCE(
            (SELECT d.full_name FROM public.kkn_team_directory d WHERE d.linked_user_id = v_uid AND d.is_active = true LIMIT 1),
            (SELECT p.full_name FROM public.profiles p WHERE p.id = v_uid LIMIT 1)
          ) INTO NEW.owner_name;
        END IF;
      END IF;
    ELSE
      IF NOT (v_is_super_admin OR v_is_core_leader) THEN
        RAISE EXCEPTION 'Akses ditolak: Hanya Ketua, Sekretaris, atau Admin yang berhak mendaftarkan barang aset kelompok, pinjaman, atau hibah/sponsor.';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.created_by := OLD.created_by;

    -- Super Admin or special inventory ownership manager can update & reassign official owner
    IF v_is_super_admin OR v_can_manage_ownership THEN
      IF NEW.ownership_type = 'PERSONAL_OWNED' AND NEW.owner_member_id IS NOT NULL THEN
        IF NEW.owner_member_id IS DISTINCT FROM OLD.owner_member_id OR NEW.ownership_type IS DISTINCT FROM OLD.ownership_type THEN
          SELECT d.id, d.linked_user_id, d.full_name
          INTO v_dir_match
          FROM public.kkn_team_directory d
          WHERE d.is_active = true
            AND (d.linked_user_id = NEW.owner_member_id OR d.id = NEW.owner_member_id)
          LIMIT 1;

          IF v_dir_match.id IS NULL THEN
            RAISE EXCEPTION 'Pemilik resmi harus berasal dari direktori anggota KKN yang aktif.';
          END IF;

          NEW.owner_member_id := COALESCE(v_dir_match.linked_user_id, v_dir_match.id);
          NEW.owner_name := v_dir_match.full_name;
        END IF;
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.ownership_type = 'PERSONAL_OWNED' THEN
      IF OLD.owner_member_id IS NOT NULL AND OLD.owner_member_id = v_uid THEN
        NEW.owner_member_id := OLD.owner_member_id;
        RETURN NEW;
      ELSE
        RAISE EXCEPTION 'Akses ditolak: Anda hanya dapat mengubah data barang pribadi milik Anda sendiri.';
      END IF;
    ELSE
      IF NOT (v_is_core_leader OR v_is_kkn_admin) THEN
        RAISE EXCEPTION 'Akses ditolak: Hanya Ketua, Sekretaris, atau Admin yang berhak memperbarui data aset kelompok/pinjaman/hibah.';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF v_is_super_admin THEN
      RETURN OLD;
    END IF;

    IF OLD.ownership_type = 'PERSONAL_OWNED' THEN
      IF OLD.owner_member_id = v_uid THEN
        RETURN OLD;
      ELSE
        RAISE EXCEPTION 'Akses ditolak: Anda hanya dapat menghapus barang milik Anda sendiri.';
      END IF;
    ELSE
      IF NOT (v_is_super_admin OR v_is_core_leader) THEN
        RAISE EXCEPTION 'Akses ditolak: Hanya Ketua, Sekretaris, atau Admin yang berhak menghapus aset kelompok/pinjaman/hibah.';
      END IF;
      RETURN OLD;
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

-- 6. AUTOMATIC OWNERSHIP CHANGE AUDIT TRIGGER (APPEND-ONLY)
CREATE OR REPLACE FUNCTION app_private.audit_inventory_ownership_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_uid uuid;
  v_actor_name text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Log when an authorized user registers a personal item on behalf of another member
    IF NEW.ownership_type = 'PERSONAL_OWNED' AND NEW.owner_member_id IS DISTINCT FROM v_uid THEN
      SELECT COALESCE(
        (SELECT d.full_name FROM public.kkn_team_directory d WHERE d.linked_user_id = v_uid LIMIT 1),
        (SELECT p.full_name FROM public.profiles p WHERE p.id = v_uid LIMIT 1),
        'Anggota Tim'
      ) INTO v_actor_name;

      INSERT INTO public.inventory_ownership_audit_logs (
        item_id, item_code, item_name,
        previous_ownership_type, new_ownership_type,
        previous_owner_member_id, previous_owner_name,
        new_owner_member_id, new_owner_name,
        changed_by, changed_by_name, reason
      ) VALUES (
        NEW.id, NEW.item_code, NEW.name,
        NULL, NEW.ownership_type,
        NULL, NULL,
        NEW.owner_member_id, NEW.owner_name,
        v_uid, v_actor_name,
        COALESCE(NULLIF(trim(NEW.last_ownership_change_reason), ''), 'Pendaftaran barang atas nama anggota')
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.owner_member_id IS DISTINCT FROM OLD.owner_member_id
       OR COALESCE(NEW.owner_name, '') IS DISTINCT FROM COALESCE(OLD.owner_name, '')
       OR NEW.ownership_type IS DISTINCT FROM OLD.ownership_type THEN

      SELECT COALESCE(
        (SELECT d.full_name FROM public.kkn_team_directory d WHERE d.linked_user_id = v_uid LIMIT 1),
        (SELECT p.full_name FROM public.profiles p WHERE p.id = v_uid LIMIT 1),
        'Anggota Tim'
      ) INTO v_actor_name;

      INSERT INTO public.inventory_ownership_audit_logs (
        item_id, item_code, item_name,
        previous_ownership_type, new_ownership_type,
        previous_owner_member_id, previous_owner_name,
        new_owner_member_id, new_owner_name,
        changed_by, changed_by_name, reason
      ) VALUES (
        NEW.id, NEW.item_code, NEW.name,
        OLD.ownership_type, NEW.ownership_type,
        OLD.owner_member_id, OLD.owner_name,
        NEW.owner_member_id, NEW.owner_name,
        v_uid, v_actor_name,
        NULLIF(trim(NEW.last_ownership_change_reason), '')
      );
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_audit_inventory_ownership_change ON public.inventory_items;
CREATE TRIGGER trg_audit_inventory_ownership_change
  AFTER INSERT OR UPDATE ON public.inventory_items
  FOR EACH ROW
  EXECUTE FUNCTION app_private.audit_inventory_ownership_change();

-- 7. UPDATE RLS POLICIES ON inventory_items FOR GRANULAR PERMISSION
DROP POLICY IF EXISTS "inventory_items_member_insert" ON public.inventory_items;
CREATE POLICY "inventory_items_member_insert"
  ON public.inventory_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.is_active_member()
    AND ownership_type = 'PERSONAL_OWNED'
    AND (
      owner_member_id = auth.uid()
      OR app_private.has_member_permission('inventory.manage_item_ownership')
    )
  );

DROP POLICY IF EXISTS "inventory_items_owner_update" ON public.inventory_items;
CREATE POLICY "inventory_items_owner_update"
  ON public.inventory_items
  FOR UPDATE
  TO authenticated
  USING (
    owner_member_id = auth.uid()
    OR app_private.is_super_admin()
    OR app_private.has_kkn_role('ketua')
    OR app_private.has_kkn_role('sekretaris')
    OR app_private.has_kkn_role('bendahara')
    OR app_private.has_member_permission('inventory.manage_item_ownership')
  )
  WITH CHECK (
    owner_member_id = auth.uid()
    OR app_private.is_super_admin()
    OR app_private.has_kkn_role('ketua')
    OR app_private.has_kkn_role('sekretaris')
    OR app_private.has_kkn_role('bendahara')
    OR app_private.has_member_permission('inventory.manage_item_ownership')
  );

NOTIFY pgrst, 'reload schema';
