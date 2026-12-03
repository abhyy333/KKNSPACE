-- ==============================================================================
-- KKN SPACE — FIX REVERSAL ROWS WITH NULL book_id IN execute_finance_reset_internal()
-- Migration: 20261204012000_fix_finance_reset_null_book_reversals.sql
-- ==============================================================================

BEGIN;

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
  FROM public.finance_reset_requests frr
  WHERE frr.id = p_request_id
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

  PERFORM set_config('app.finance_reset_authorized', 'true', true);

  DELETE FROM public.finance_attachments fa
  WHERE fa.transaction_id IN (
    SELECT ft.id FROM public.finance_transactions ft
    WHERE (ft.book_id = v_req.book_id AND ft.is_archived = false)
       OR ft.reversal_of_transaction_id IN (
            SELECT orig.id FROM public.finance_transactions orig
            WHERE orig.book_id = v_req.book_id AND orig.is_archived = false
          )
  );

  -- Delete reversal rows (including any with NULL book_id) referencing active book transactions
  DELETE FROM public.finance_transactions ft
  WHERE ft.reversal_of_transaction_id IN (
    SELECT orig.id FROM public.finance_transactions orig
    WHERE orig.book_id = v_req.book_id AND orig.is_archived = false
  );

  DELETE FROM public.finance_transactions ft
  WHERE ft.book_id = v_req.book_id
    AND ft.is_archived = false;

  UPDATE public.finance_books fb
  SET initial_balance = 0,
      updated_at = now()
  WHERE fb.id = v_req.book_id;

  UPDATE public.finance_reset_requests frr
  SET status = 'completed',
      executed_at = now(),
      executed_by = p_executor_id,
      updated_at = now()
  WHERE frr.id = v_req.id
  RETURNING * INTO v_req;

  RETURN v_req;
END;
$$;

COMMIT;
