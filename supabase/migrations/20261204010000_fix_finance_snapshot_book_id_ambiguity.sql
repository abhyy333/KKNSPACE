-- ==============================================================================
-- KKN SPACE — FIX AMBIGUOUS book_id IN app_private.get_active_finance_snapshot()
-- Migration: 20261204010000_fix_finance_snapshot_book_id_ambiguity.sql
-- ==============================================================================

BEGIN;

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
  SELECT fb.id, fb.initial_balance
  INTO v_book
  FROM public.finance_books fb
  WHERE fb.status = 'active'
  ORDER BY fb.book_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Buku kas aktif tidak ditemukan.';
  END IF;

  SELECT COALESCE(array_agg(ft.reversal_of_transaction_id), ARRAY[]::uuid[])
  INTO v_reversed_ids
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_book.id
    AND ft.is_archived = false
    AND ft.reversal_of_transaction_id IS NOT NULL;

  SELECT count(*)::integer, max(ft.created_at)
  INTO v_cnt, v_latest
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_book.id
    AND ft.is_archived = false;

  SELECT COALESCE(sum(ft.amount), 0)
  INTO v_income
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_book.id
    AND ft.is_archived = false
    AND ft.type = 'income'
    AND ft.reversal_of_transaction_id IS NULL
    AND ft.id != ALL(v_reversed_ids);

  SELECT COALESCE(sum(ft.amount), 0)
  INTO v_expense
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_book.id
    AND ft.is_archived = false
    AND ft.type = 'expense'
    AND ft.reversal_of_transaction_id IS NULL
    AND ft.id != ALL(v_reversed_ids);

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables it
    WHERE it.table_schema = 'public'
      AND it.table_name = 'inventory_loans'
  ) THEN
    SELECT count(*)::integer
    INTO v_loans
    FROM public.inventory_loans il
    WHERE il.status IN ('pending', 'approved', 'borrowed', 'overdue');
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

COMMIT;
