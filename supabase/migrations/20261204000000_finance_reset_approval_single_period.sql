-- ==============================================================================
-- KKN SPACE — FINANCIAL RESET APPROVAL SYSTEM & SINGLE ACTIVE PERIOD
-- Migration: 20261204000000_finance_reset_approval_single_period.sql
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. TABLE: finance_reset_requests (Approval workflow + minimal audit log)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.finance_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  book_id uuid NOT NULL REFERENCES public.finance_books(id),
  requester_id uuid NOT NULL REFERENCES auth.users(id),
  requester_name text NOT NULL,
  requester_role text NOT NULL CHECK (requester_role IN ('admin', 'bendahara')),
  reason text NOT NULL CHECK (length(trim(reason)) >= 5),
  snapshot_balance numeric NOT NULL,
  snapshot_total_income numeric NOT NULL,
  snapshot_total_expense numeric NOT NULL,
  snapshot_tx_count integer NOT NULL,
  snapshot_latest_tx_at timestamptz,
  required_second_role text NOT NULL CHECK (required_second_role IN ('bendahara', 'admin')),
  ketua_decision text NOT NULL DEFAULT 'pending' CHECK (ketua_decision IN ('pending', 'approved', 'rejected')),
  ketua_id uuid REFERENCES auth.users(id),
  ketua_name text,
  ketua_notes text,
  ketua_decided_at timestamptz,
  second_decision text NOT NULL DEFAULT 'pending' CHECK (second_decision IN ('pending', 'approved', 'rejected')),
  second_approver_id uuid REFERENCES auth.users(id),
  second_approver_name text,
  second_approver_notes text,
  second_decided_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  idempotency_key text UNIQUE,
  executed_at timestamptz,
  executed_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS finance_reset_requests_one_active_uidx
  ON public.finance_reset_requests ((1))
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS finance_reset_requests_status_created_idx
  ON public.finance_reset_requests (status, created_at DESC);

ALTER TABLE public.finance_reset_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.finance_reset_requests FROM anon, PUBLIC;
GRANT SELECT ON public.finance_reset_requests TO authenticated;
GRANT ALL ON public.finance_reset_requests TO service_role;

DROP POLICY IF EXISTS finance_reset_requests_read_members ON public.finance_reset_requests;
CREATE POLICY finance_reset_requests_read_members
  ON public.finance_reset_requests
  FOR SELECT
  TO authenticated
  USING (
    (SELECT app_private.is_active_member())
    OR (SELECT app_private.is_super_admin())
  );

DROP POLICY IF EXISTS finance_reset_requests_service_role_all ON public.finance_reset_requests;
CREATE POLICY finance_reset_requests_service_role_all
  ON public.finance_reset_requests
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 2. UPDATE IMMUTABILITY GUARD FOR AUTHORIZED RESET DELETION ONLY
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_private.reject_finance_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.finance_reset_authorized', true) = 'true' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Transaksi keuangan tidak dapat dihapus permanen secara langsung. Gunakan alur Pengajuan Reset Keuangan atau Pembatalan/Pembalik.'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount THEN
      RAISE EXCEPTION 'Nominal transaksi keuangan bersifat permanen dan tidak dapat diubah.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.type IS DISTINCT FROM OLD.type THEN
      RAISE EXCEPTION 'Jenis transaksi keuangan (pemasukan/pengeluaran) tidak dapat diubah.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.transaction_date IS DISTINCT FROM OLD.transaction_date THEN
      RAISE EXCEPTION 'Tanggal transaksi keuangan tidak dapat diubah.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.recorded_by IS DISTINCT FROM OLD.recorded_by THEN
      RAISE EXCEPTION 'Pencatat transaksi keuangan tidak dapat diubah.'
        USING ERRCODE = '55000';
    END IF;
    IF NEW.reversal_of_transaction_id IS DISTINCT FROM OLD.reversal_of_transaction_id THEN
      RAISE EXCEPTION 'Tautan pembalik transaksi tidak dapat diubah.'
        USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END;
$$;

-- Disable legacy direct reset_finance_ledger RPC
CREATE OR REPLACE FUNCTION public.reset_finance_ledger(
  p_new_initial_balance numeric,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Reset keuangan langsung dinonaktifkan. Gunakan alur pengajuan dan persetujuan berjenjang.'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.reset_finance_ledger(numeric, text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. INTERNAL SNAPSHOT & ATOMIC EXECUTION HELPERS
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_private.get_active_finance_snapshot()
RETURNS TABLE (
  book_id uuid,
  initial_balance numeric,
  total_income numeric,
  total_expense numeric,
  balance numeric,
  tx_count integer,
  latest_tx_at timestamptz,
  open_loan_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_book record;
  v_reversed_ids uuid[];
  v_income numeric := 0;
  v_expense numeric := 0;
  v_cnt integer := 0;
  v_latest timestamptz;
  v_loans integer := 0;
BEGIN
  SELECT * INTO v_book
  FROM public.finance_books
  WHERE status = 'active'
  ORDER BY book_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Buku kas aktif tidak ditemukan.';
  END IF;

  SELECT COALESCE(array_agg(reversal_of_transaction_id), ARRAY[]::uuid[])
  INTO v_reversed_ids
  FROM public.finance_transactions
  WHERE book_id = v_book.id
    AND is_archived = false
    AND reversal_of_transaction_id IS NOT NULL;

  SELECT count(*)::integer, max(created_at)
  INTO v_cnt, v_latest
  FROM public.finance_transactions
  WHERE book_id = v_book.id
    AND is_archived = false;

  SELECT COALESCE(sum(amount), 0)
  INTO v_income
  FROM public.finance_transactions
  WHERE book_id = v_book.id
    AND is_archived = false
    AND type = 'income'
    AND reversal_of_transaction_id IS NULL
    AND id != ALL(v_reversed_ids);

  SELECT COALESCE(sum(amount), 0)
  INTO v_expense
  FROM public.finance_transactions
  WHERE book_id = v_book.id
    AND is_archived = false
    AND type = 'expense'
    AND reversal_of_transaction_id IS NULL
    AND id != ALL(v_reversed_ids);

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory_loans') THEN
    SELECT count(*)::integer
    INTO v_loans
    FROM public.inventory_loans
    WHERE status IN ('pending', 'approved', 'borrowed', 'overdue');
  END IF;

  RETURN QUERY SELECT
    v_book.id,
    COALESCE(v_book.initial_balance, 0),
    v_income,
    v_expense,
    COALESCE(v_book.initial_balance, 0) + v_income - v_expense,
    v_cnt,
    v_latest,
    v_loans;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.execute_finance_reset_internal(
  p_request_id uuid,
  p_executor_id uuid
)
RETURNS public.finance_reset_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_req public.finance_reset_requests;
  v_snap record;
BEGIN
  SELECT * INTO v_req
  FROM public.finance_reset_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan reset keuangan tidak ditemukan.';
  END IF;

  IF v_req.status = 'completed' THEN
    RETURN v_req;
  END IF;

  IF v_req.status <> 'approved' THEN
    RAISE EXCEPTION 'Pengajuan reset belum berstatus approved.';
  END IF;

  IF v_req.ketua_decision <> 'approved' OR v_req.second_decision <> 'approved' THEN
    RAISE EXCEPTION 'Persetujuan Ketua dan pihak kedua belum lengkap.';
  END IF;

  IF v_req.ketua_id IS NULL OR v_req.second_approver_id IS NULL
     OR v_req.ketua_id = v_req.second_approver_id
     OR v_req.ketua_id = v_req.requester_id
     OR v_req.second_approver_id = v_req.requester_id THEN
    RAISE EXCEPTION 'Validasi pemisahan peran penyetuju gagal.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_snap FROM app_private.get_active_finance_snapshot();

  IF v_snap.open_loan_count > 0 THEN
    RAISE EXCEPTION 'Reset diblokir: Masih ada % peminjaman inventaris yang belum diselesaikan.', v_snap.open_loan_count;
  END IF;

  IF v_snap.book_id IS DISTINCT FROM v_req.book_id
     OR v_snap.balance IS DISTINCT FROM v_req.snapshot_balance
     OR v_snap.total_income IS DISTINCT FROM v_req.snapshot_total_income
     OR v_snap.total_expense IS DISTINCT FROM v_req.snapshot_total_expense
     OR v_snap.tx_count IS DISTINCT FROM v_req.snapshot_tx_count
     OR v_snap.latest_tx_at IS DISTINCT FROM v_req.snapshot_latest_tx_at THEN
    RAISE EXCEPTION 'Reset diblokir: Kondisi keuangan berubah sejak pengajuan dibuat. Silakan batalkan dan buat pengajuan baru.';
  END IF;

  -- Authorize transaction-local deletion for this reset only
  PERFORM set_config('app.finance_reset_authorized', 'true', true);

  DELETE FROM public.finance_attachments
  WHERE transaction_id IN (
    SELECT id FROM public.finance_transactions
    WHERE book_id = v_req.book_id AND is_archived = false
  );

  DELETE FROM public.finance_transactions
  WHERE book_id = v_req.book_id
    AND is_archived = false;

  UPDATE public.finance_books
  SET initial_balance = 0,
      updated_at = now()
  WHERE id = v_req.book_id;

  UPDATE public.finance_reset_requests
  SET status = 'completed',
      executed_at = now(),
      executed_by = p_executor_id,
      updated_at = now()
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  RETURN v_req;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. PUBLIC RPCs FOR RESET WORKFLOW
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_finance_reset_precheck()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_snap record;
  v_is_admin boolean := false;
  v_is_bendahara boolean := false;
  v_is_ketua boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT (app_private.is_active_member() OR app_private.is_super_admin()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_snap FROM app_private.get_active_finance_snapshot();

  v_is_admin := app_private.is_admin_or_super_admin();
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'bendahara'
  ) INTO v_is_bendahara;
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'ketua'
  ) INTO v_is_ketua;

  RETURN jsonb_build_object(
    'book_id', v_snap.book_id,
    'balance', v_snap.balance,
    'total_income', v_snap.total_income,
    'total_expense', v_snap.total_expense,
    'tx_count', v_snap.tx_count,
    'open_loan_count', v_snap.open_loan_count,
    'is_admin', v_is_admin,
    'is_bendahara', v_is_bendahara,
    'is_ketua', v_is_ketua
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_finance_reset_precheck() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_reset_precheck() TO authenticated;

CREATE OR REPLACE FUNCTION public.request_finance_reset(
  p_reason text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS public.finance_reset_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_active_profile boolean := false;
  v_is_admin boolean := false;
  v_is_bendahara boolean := false;
  v_requester_role text;
  v_required_second_role text;
  v_requester_name text;
  v_clean_reason text;
  v_clean_key text;
  v_snap record;
  v_existing public.finance_reset_requests;
  v_created public.finance_reset_requests;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(is_active, true), COALESCE(NULLIF(trim(full_name), ''), 'Pengurus KKN')
  INTO v_is_active_profile, v_requester_name
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT v_is_active_profile THEN
    RAISE EXCEPTION 'Akun Anda tidak aktif.' USING ERRCODE = '42501';
  END IF;

  v_is_admin := app_private.is_admin_or_super_admin();
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_uid AND m.status = 'active' AND m.role = 'bendahara'
  ) INTO v_is_bendahara;

  IF v_is_admin THEN
    v_requester_role := 'admin';
    v_required_second_role := 'bendahara';
  ELSIF v_is_bendahara THEN
    v_requester_role := 'bendahara';
    v_required_second_role := 'admin';
  ELSE
    RAISE EXCEPTION 'Akses ditolak: Hanya Admin atau Bendahara aktif yang dapat mengajukan reset keuangan.'
      USING ERRCODE = '42501';
  END IF;

  v_clean_reason := trim(coalesce(p_reason, ''));
  IF length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'Alasan reset keuangan wajib diisi (minimal 5 karakter).' USING ERRCODE = '22023';
  END IF;

  v_clean_key := NULLIF(trim(coalesce(p_idempotency_key, '')), '');
  IF v_clean_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.finance_reset_requests
    WHERE idempotency_key = v_clean_key;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.finance_reset_requests
    WHERE status IN ('pending', 'approved')
  ) THEN
    RAISE EXCEPTION 'Masih ada pengajuan reset keuangan yang sedang menunggu persetujuan.';
  END IF;

  SELECT * INTO v_snap FROM app_private.get_active_finance_snapshot();

  IF v_snap.open_loan_count > 0 THEN
    RAISE EXCEPTION 'Reset diblokir: Masih ada % peminjaman inventaris aktif/pending yang harus diselesaikan terlebih dahulu.', v_snap.open_loan_count;
  END IF;

  INSERT INTO public.finance_reset_requests (
    book_id,
    requester_id,
    requester_name,
    requester_role,
    reason,
    snapshot_balance,
    snapshot_total_income,
    snapshot_total_expense,
    snapshot_tx_count,
    snapshot_latest_tx_at,
    required_second_role,
    idempotency_key
  ) VALUES (
    v_snap.book_id,
    v_uid,
    v_requester_name,
    v_requester_role,
    v_clean_reason,
    v_snap.balance,
    v_snap.total_income,
    v_snap.total_expense,
    v_snap.tx_count,
    v_snap.latest_tx_at,
    v_required_second_role,
    v_clean_key
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.request_finance_reset(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_finance_reset(text, text) TO authenticated;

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

  SELECT COALESCE(is_active, true), COALESCE(NULLIF(trim(full_name), ''), 'Pengurus KKN')
  INTO v_is_active_profile, v_reviewer_name
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT v_is_active_profile THEN
    RAISE EXCEPTION 'Akun Anda tidak aktif.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req
  FROM public.finance_reset_requests
  WHERE id = p_request_id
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

  v_clean_notes := NULLIF(left(trim(coalesce(p_notes, '')), 300), '');

  IF v_slot = 'ketua' THEN
    UPDATE public.finance_reset_requests
    SET ketua_decision = p_decision,
        ketua_id = v_uid,
        ketua_name = v_reviewer_name,
        ketua_notes = v_clean_notes,
        ketua_decided_at = now(),
        status = CASE WHEN p_decision = 'rejected' THEN 'rejected' ELSE status END,
        updated_at = now()
    WHERE id = v_req.id
    RETURNING * INTO v_req;
  ELSE
    UPDATE public.finance_reset_requests
    SET second_decision = p_decision,
        second_approver_id = v_uid,
        second_approver_name = v_reviewer_name,
        second_approver_notes = v_clean_notes,
        second_decided_at = now(),
        status = CASE WHEN p_decision = 'rejected' THEN 'rejected' ELSE status END,
        updated_at = now()
    WHERE id = v_req.id
    RETURNING * INTO v_req;
  END IF;

  IF p_decision = 'rejected' THEN
    RETURN v_req;
  END IF;

  IF v_req.ketua_decision = 'approved' AND v_req.second_decision = 'approved' THEN
    UPDATE public.finance_reset_requests
    SET status = 'approved',
        updated_at = now()
    WHERE id = v_req.id
    RETURNING * INTO v_req;

    v_req := app_private.execute_finance_reset_internal(v_req.id, v_uid);
  END IF;

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.review_finance_reset_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_finance_reset_request(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_finance_reset_request(
  p_request_id uuid
)
RETURNS public.finance_reset_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.finance_reset_requests;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req
  FROM public.finance_reset_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan reset keuangan tidak ditemukan.';
  END IF;

  IF v_req.requester_id <> v_uid THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya pengaju yang dapat membatalkan pengajuan ini.' USING ERRCODE = '42501';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Hanya pengajuan berstatus pending yang dapat dibatalkan.';
  END IF;

  UPDATE public.finance_reset_requests
  SET status = 'cancelled',
      updated_at = now()
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_finance_reset_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_finance_reset_request(uuid) TO authenticated;

COMMIT;
