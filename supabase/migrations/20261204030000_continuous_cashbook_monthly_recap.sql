-- ==============================================================================
-- KKN SPACE — CONTINUOUS CASH BOOK WITH AUTOMATIC MONTHLY REPORTING
-- Migration: 20261204030000_continuous_cashbook_monthly_recap.sql
-- Bookkeeping start date: 2026-12-01 (Asia/Makassar)
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_finance_monthly_recap(
  p_start_month text DEFAULT '2026-12'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_snap record;
  v_start_month text;
  v_current_month text;
  v_max_tx_month text;
  v_end_month text;
  v_start_date date;
  v_end_date date;
  v_running_balance numeric := 0;
  v_month_date date;
  v_month_key text;
  v_m_income numeric;
  v_m_expense numeric;
  v_m_count integer;
  v_m_closing numeric;
  v_months jsonb := '[]'::jsonb;
  v_reversed_ids uuid[];
  v_pre_income numeric := 0;
  v_pre_expense numeric := 0;
BEGIN
  IF v_uid IS NULL OR NOT (app_private.is_active_member() OR app_private.is_super_admin()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  v_start_month := CASE
    WHEN p_start_month ~ '^\d{4}-\d{2}$' THEN p_start_month
    ELSE '2026-12'
  END;

  v_current_month := to_char(now() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM');

  SELECT * INTO v_snap FROM app_private.get_active_finance_snapshot();

  SELECT COALESCE(array_agg(ft.reversal_of_transaction_id), ARRAY[]::uuid[])
  INTO v_reversed_ids
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_snap.book_id
    AND ft.is_archived = false
    AND ft.reversal_of_transaction_id IS NOT NULL;

  SELECT to_char(max(ft.transaction_date), 'YYYY-MM')
  INTO v_max_tx_month
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_snap.book_id
    AND ft.is_archived = false;

  v_end_month := GREATEST(v_start_month, v_current_month, COALESCE(v_max_tx_month, v_start_month));

  v_start_date := to_date(v_start_month || '-01', 'YYYY-MM-DD');
  v_end_date := to_date(v_end_month || '-01', 'YYYY-MM-DD');

  -- Include any pre-start effective transactions into starting running balance
  SELECT
    COALESCE(sum(CASE WHEN ft.type = 'income' THEN ft.amount ELSE 0 END), 0),
    COALESCE(sum(CASE WHEN ft.type = 'expense' THEN ft.amount ELSE 0 END), 0)
  INTO v_pre_income, v_pre_expense
  FROM public.finance_transactions ft
  WHERE ft.book_id = v_snap.book_id
    AND ft.is_archived = false
    AND ft.reversal_of_transaction_id IS NULL
    AND ft.id != ALL(v_reversed_ids)
    AND ft.transaction_date < v_start_date;

  v_running_balance := COALESCE(v_snap.initial_balance, 0) + v_pre_income - v_pre_expense;
  v_month_date := v_start_date;

  WHILE v_month_date <= v_end_date LOOP
    v_month_key := to_char(v_month_date, 'YYYY-MM');

    SELECT
      COALESCE(sum(CASE WHEN ft.type = 'income' THEN ft.amount ELSE 0 END), 0),
      COALESCE(sum(CASE WHEN ft.type = 'expense' THEN ft.amount ELSE 0 END), 0),
      count(*)::integer
    INTO v_m_income, v_m_expense, v_m_count
    FROM public.finance_transactions ft
    WHERE ft.book_id = v_snap.book_id
      AND ft.is_archived = false
      AND ft.reversal_of_transaction_id IS NULL
      AND ft.id != ALL(v_reversed_ids)
      AND ft.transaction_date >= v_month_date
      AND ft.transaction_date < (v_month_date + interval '1 month')::date;

    v_m_closing := v_running_balance + v_m_income - v_m_expense;

    v_months := v_months || jsonb_build_object(
      'month', v_month_key,
      'opening_balance', v_running_balance,
      'income', v_m_income,
      'expense', v_m_expense,
      'closing_balance', v_m_closing,
      'transaction_count', v_m_count
    );

    v_running_balance := v_m_closing;
    v_month_date := (v_month_date + interval '1 month')::date;
  END LOOP;

  RETURN jsonb_build_object(
    'start_date', to_char(v_start_date, 'YYYY-MM-DD'),
    'current_month', v_current_month,
    'overall', jsonb_build_object(
      'initial_balance', v_snap.initial_balance,
      'total_income', v_snap.total_income,
      'total_expense', v_snap.total_expense,
      'balance', v_snap.balance,
      'tx_count', v_snap.tx_count
    ),
    'months', v_months
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_finance_monthly_recap(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_monthly_recap(text) TO authenticated;

COMMIT;
