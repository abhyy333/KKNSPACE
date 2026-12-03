-- ==============================================================================
-- KKN SPACE — SAFE FINANCIAL CATEGORY DELETION WITH HISTORICAL SNAPSHOT
-- Migration: 20261204040000_finance_category_delete_and_snapshot.sql
-- ==============================================================================

BEGIN;

-- 1. Add historical category name snapshot column to finance_transactions
ALTER TABLE public.finance_transactions
  ADD COLUMN IF NOT EXISTS category_name_snapshot text;

-- Backfill any existing transactions that have category_id
UPDATE public.finance_transactions ft
SET category_name_snapshot = fc.name
FROM public.finance_categories fc
WHERE ft.category_id = fc.id
  AND ft.category_name_snapshot IS NULL;

-- 2. Allow category_id to become NULL when a master category is deleted cleanly
ALTER TABLE public.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_category_id_fkey;

ALTER TABLE public.finance_transactions
  ADD CONSTRAINT finance_transactions_category_id_fkey
  FOREIGN KEY (category_id)
  REFERENCES public.finance_categories(id)
  ON DELETE SET NULL;

-- 3. Atomic RPC to delete a financial category safely
CREATE OR REPLACE FUNCTION public.delete_finance_category(
  p_category_id uuid,
  p_replacement_category_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_bendahara boolean := false;
  v_is_super_admin boolean := false;
  v_cat public.finance_categories;
  v_rep public.finance_categories;
  v_affected integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := app_private.is_super_admin();
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'bendahara'
  ) INTO v_is_bendahara;

  IF NOT (v_is_super_admin OR v_is_bendahara) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Bendahara atau Super Admin yang dapat menghapus kategori keuangan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cat
  FROM public.finance_categories fc
  WHERE fc.id = p_category_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kategori keuangan tidak ditemukan.';
  END IF;

  IF p_replacement_category_id IS NOT NULL THEN
    IF p_replacement_category_id = p_category_id THEN
      RAISE EXCEPTION 'Kategori pengganti tidak boleh sama dengan kategori yang dihapus.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rep
    FROM public.finance_categories fc
    WHERE fc.id = p_replacement_category_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Kategori pengganti tidak ditemukan.';
    END IF;

    IF v_rep.type <> v_cat.type THEN
      RAISE EXCEPTION 'Kategori pengganti harus memiliki jenis yang sama (%).', v_cat.type USING ERRCODE = '22023';
    END IF;

    UPDATE public.finance_transactions ft
    SET category_id = v_rep.id,
        category_name_snapshot = v_rep.name
    WHERE ft.category_id = p_category_id;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  ELSE
    UPDATE public.finance_transactions ft
    SET category_name_snapshot = COALESCE(NULLIF(trim(ft.category_name_snapshot), ''), v_cat.name),
        category_id = NULL
    WHERE ft.category_id = p_category_id;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  END IF;

  DELETE FROM public.finance_categories fc
  WHERE fc.id = p_category_id;

  RETURN jsonb_build_object(
    'deleted_id', v_cat.id,
    'deleted_name', v_cat.name,
    'affected_transactions', v_affected,
    'replacement_category_id', p_replacement_category_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_finance_category(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_finance_category(uuid, uuid) TO authenticated;

COMMIT;
