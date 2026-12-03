-- ==============================================================================
-- KKN SPACE — PRIORITY IN-APP APPROVAL NOTIFICATIONS FOR FINANCIAL RESET
-- Migration: 20261204020000_finance_reset_priority_approval_notifications.sql
-- ==============================================================================

BEGIN;

-- 1. Tighten SELECT RLS on finance_reset_requests to authorized roles/requester only
CREATE OR REPLACE FUNCTION app_private.can_view_finance_reset_requests()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
  SELECT
    app_private.is_admin_or_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.memberships m
      JOIN public.profiles p ON p.id = m.user_id
      WHERE m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND COALESCE(p.is_active, true) = true
        AND m.role IN ('ketua', 'bendahara', 'admin')
    );
$$;

DROP POLICY IF EXISTS finance_reset_requests_read_members ON public.finance_reset_requests;
CREATE POLICY finance_reset_requests_read_authorized
  ON public.finance_reset_requests
  FOR SELECT
  TO authenticated
  USING (
    requester_id = (SELECT auth.uid())
    OR (SELECT app_private.can_view_finance_reset_requests())
  );

-- 2. RPC returning ONLY pending requests awaiting the caller's own approval
CREATE OR REPLACE FUNCTION public.get_my_pending_finance_resets()
RETURNS SETOF public.finance_reset_requests
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_active_profile boolean := false;
  v_is_ketua boolean := false;
  v_is_admin boolean := false;
  v_is_bendahara boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(p.is_active, true)
  INTO v_is_active_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR NOT v_is_active_profile THEN
    RETURN;
  END IF;

  v_is_admin := app_private.is_admin_or_super_admin();
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'ketua'
  ) INTO v_is_ketua;
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'bendahara'
  ) INTO v_is_bendahara;

  IF NOT (v_is_ketua OR v_is_admin OR v_is_bendahara) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT frr.*
  FROM public.finance_reset_requests frr
  WHERE frr.status = 'pending'
    AND frr.requester_id <> v_uid
    AND (
      (v_is_ketua AND frr.ketua_decision = 'pending' AND frr.second_approver_id IS DISTINCT FROM v_uid)
      OR (frr.required_second_role = 'admin' AND v_is_admin AND frr.second_decision = 'pending' AND frr.ketua_id IS DISTINCT FROM v_uid)
      OR (frr.required_second_role = 'bendahara' AND v_is_bendahara AND frr.second_decision = 'pending' AND frr.ketua_id IS DISTINCT FROM v_uid)
    )
  ORDER BY frr.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_pending_finance_resets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_finance_resets() TO authenticated;

-- 3. Require rejection reason in review_finance_reset_request when p_decision = 'rejected'
CREATE OR REPLACE FUNCTION public.review_finance_reset_request(
  p_request_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL
)
RETURNS public.finance_reset_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_active_profile boolean := false;
  v_reviewer_name text;
  v_is_ketua boolean := false;
  v_is_admin boolean := false;
  v_is_bendahara boolean := false;
  v_req public.finance_reset_requests;
  v_clean_notes text;
  v_slot text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Keputusan tidak valid.' USING ERRCODE = '22023';
  END IF;

  v_clean_notes := NULLIF(left(trim(coalesce(p_notes, '')), 300), '');
  IF p_decision = 'rejected' AND (v_clean_notes IS NULL OR length(v_clean_notes) < 3) THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi (minimal 3 karakter).' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(p.is_active, true), COALESCE(NULLIF(trim(p.full_name), ''), 'Pengurus KKN')
  INTO v_is_active_profile, v_reviewer_name
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR NOT v_is_active_profile THEN
    RAISE EXCEPTION 'Akun Anda tidak aktif.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req
  FROM public.finance_reset_requests frr
  WHERE frr.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan reset keuangan tidak ditemukan.';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Pengajuan reset ini sudah berstatus %.', v_req.status;
  END IF;

  IF v_req.requester_id = v_uid THEN
    RAISE EXCEPTION 'Akses ditolak: Pengaju tidak dapat menyetujui atau menolak pengajuannya sendiri.'
      USING ERRCODE = '42501';
  END IF;

  v_is_admin := app_private.is_admin_or_super_admin();
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'ketua'
  ) INTO v_is_ketua;
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'bendahara'
  ) INTO v_is_bendahara;

  IF v_is_ketua AND v_req.ketua_decision = 'pending' AND v_req.second_approver_id IS DISTINCT FROM v_uid THEN
    v_slot := 'ketua';
  ELSIF v_req.required_second_role = 'admin' AND v_is_admin AND v_req.second_decision = 'pending' AND v_req.ketua_id IS DISTINCT FROM v_uid THEN
    v_slot := 'second';
  ELSIF v_req.required_second_role = 'bendahara' AND v_is_bendahara AND v_req.second_decision = 'pending' AND v_req.ketua_id IS DISTINCT FROM v_uid THEN
    v_slot := 'second';
  ELSE
    RAISE EXCEPTION 'Akses ditolak: Anda tidak berwenang meninjau tahap persetujuan ini atau sudah memberikan keputusan.'
      USING ERRCODE = '42501';
  END IF;

  IF v_slot = 'ketua' THEN
    UPDATE public.finance_reset_requests frr
    SET ketua_decision = p_decision,
        ketua_id = v_uid,
        ketua_name = v_reviewer_name,
        ketua_notes = v_clean_notes,
        ketua_decided_at = now(),
        status = CASE WHEN p_decision = 'rejected' THEN 'rejected' ELSE frr.status END,
        updated_at = now()
    WHERE frr.id = v_req.id
    RETURNING * INTO v_req;
  ELSE
    UPDATE public.finance_reset_requests frr
    SET second_decision = p_decision,
        second_approver_id = v_uid,
        second_approver_name = v_reviewer_name,
        second_approver_notes = v_clean_notes,
        second_decided_at = now(),
        status = CASE WHEN p_decision = 'rejected' THEN 'rejected' ELSE frr.status END,
        updated_at = now()
    WHERE frr.id = v_req.id
    RETURNING * INTO v_req;
  END IF;

  IF p_decision = 'rejected' THEN
    RETURN v_req;
  END IF;

  IF v_req.ketua_decision = 'approved' AND v_req.second_decision = 'approved' THEN
    UPDATE public.finance_reset_requests frr
    SET status = 'approved',
        updated_at = now()
    WHERE frr.id = v_req.id
    RETURNING * INTO v_req;

    v_req := app_private.execute_finance_reset_internal(v_req.id, v_uid);
  END IF;

  RETURN v_req;
END;
$$;

-- 4. Enable Supabase Realtime on finance_reset_requests safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.finance_reset_requests;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMIT;
