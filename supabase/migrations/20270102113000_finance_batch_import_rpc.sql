-- ==============================================================================
-- KKN SPACE — ATOMIC FINANCE CSV/EXCEL BATCH IMPORT RPC
-- Migration: 20270102113000_finance_batch_import_rpc.sql
--
-- Inserts validated finance transactions atomically inside a single database
-- transaction so existing BEFORE INSERT validation triggers and AFTER INSERT
-- audit log triggers fire for every row, and any failure rolls back cleanly
-- with zero partial/half-saved rows.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.import_finance_transactions_batch(
  p_rows jsonb,
  p_book_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_super_admin boolean := false;
  v_is_bendahara boolean := false;
  v_target_book_id uuid := p_book_id;
  v_row jsonb;
  v_row_idx integer := 0;
  v_row_count integer := 0;
  v_type text;
  v_amount numeric;
  v_category_id uuid;
  v_category public.finance_categories;
  v_program_id uuid;
  v_tx_date date;
  v_description text;
  v_recipient text;
  v_purpose text;
  v_inserted_ids uuid[] := ARRAY[]::uuid[];
  v_new_id uuid;
  v_total_income numeric := 0;
  v_total_expense numeric := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  v_is_super_admin := app_private.is_super_admin();
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships m
    WHERE m.user_id = v_uid
      AND m.status = 'active'
      AND m.role = 'bendahara'
  ) INTO v_is_bendahara;

  IF NOT (v_is_super_admin OR v_is_bendahara) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Bendahara atau Super Admin yang dapat mengimpor transaksi keuangan.'
      USING ERRCODE = '42501';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Format data impor tidak valid (harus berupa daftar transaksi).' USING ERRCODE = '22023';
  END IF;

  v_row_count := jsonb_array_length(p_rows);
  IF v_row_count = 0 THEN
    RAISE EXCEPTION 'Tidak ada transaksi yang dapat diimpor.' USING ERRCODE = '22023';
  END IF;

  IF v_row_count > 500 THEN
    RAISE EXCEPTION 'Maksimal 500 transaksi per satu kali impor.' USING ERRCODE = '22023';
  END IF;

  IF v_target_book_id IS NULL THEN
    SELECT fb.id
    INTO v_target_book_id
    FROM public.finance_books fb
    WHERE fb.status = 'active'
    ORDER BY fb.book_number DESC
    LIMIT 1;
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_row_idx := v_row_idx + 1;

    v_type := lower(trim(coalesce(v_row->>'type', '')));
    IF v_type NOT IN ('income', 'expense') THEN
      RAISE EXCEPTION 'Baris %: Jenis transaksi tidak valid (%).', v_row_idx, v_type USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_amount := (v_row->>'amount')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Baris %: Nominal tidak valid.', v_row_idx USING ERRCODE = '22023';
    END;

    IF v_amount IS NULL OR v_amount <= 0 OR v_amount > 999999999999 THEN
      RAISE EXCEPTION 'Baris %: Nominal harus berupa angka positif.', v_row_idx USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_tx_date := (v_row->>'transaction_date')::date;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Baris %: Format tanggal transaksi tidak valid.', v_row_idx USING ERRCODE = '22023';
    END;

    IF v_tx_date IS NULL THEN
      RAISE EXCEPTION 'Baris %: Tanggal transaksi wajib diisi.', v_row_idx USING ERRCODE = '22023';
    END IF;

    v_description := trim(coalesce(v_row->>'description', ''));
    IF char_length(v_description) < 3 OR char_length(v_description) > 300 THEN
      RAISE EXCEPTION 'Baris %: Deskripsi harus 3 hingga 300 karakter.', v_row_idx USING ERRCODE = '22023';
    END IF;

    v_recipient := nullif(trim(coalesce(v_row->>'recipient_or_vendor', '')), '');
    IF v_recipient IS NOT NULL AND char_length(v_recipient) > 150 THEN
      RAISE EXCEPTION 'Baris %: Penerima/vendor maksimal 150 karakter.', v_row_idx USING ERRCODE = '22023';
    END IF;

    v_purpose := nullif(trim(coalesce(v_row->>'spending_purpose', '')), '');
    IF v_purpose IS NOT NULL AND char_length(v_purpose) > 300 THEN
      RAISE EXCEPTION 'Baris %: Tujuan penggunaan maksimal 300 karakter.', v_row_idx USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_category_id := nullif(trim(coalesce(v_row->>'category_id', '')), '')::uuid;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Baris %: ID kategori tidak valid.', v_row_idx USING ERRCODE = '22023';
    END;

    SELECT *
    INTO v_category
    FROM public.finance_categories fc
    WHERE fc.id = v_category_id
      AND fc.is_active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Baris %: Kategori keuangan tidak ditemukan atau nonaktif.', v_row_idx USING ERRCODE = '22023';
    END IF;

    IF v_category.type::text <> v_type THEN
      RAISE EXCEPTION 'Baris %: Kategori "%" tidak sesuai dengan jenis transaksi %.', v_row_idx, v_category.name, v_type
        USING ERRCODE = '22023';
    END IF;

    v_program_id := NULL;
    IF nullif(trim(coalesce(v_row->>'program_id', '')), '') IS NOT NULL THEN
      BEGIN
        v_program_id := (v_row->>'program_id')::uuid;
      EXCEPTION WHEN others THEN
        RAISE EXCEPTION 'Baris %: ID program kerja tidak valid.', v_row_idx USING ERRCODE = '22023';
      END;

      IF NOT EXISTS (SELECT 1 FROM public.work_programs wp WHERE wp.id = v_program_id) THEN
        RAISE EXCEPTION 'Baris %: Program kerja tidak ditemukan.', v_row_idx USING ERRCODE = '22023';
      END IF;
    END IF;

    INSERT INTO public.finance_transactions (
      category_id,
      category_name_snapshot,
      type,
      amount,
      description,
      spending_purpose,
      recipient_or_vendor,
      program_id,
      book_id,
      transaction_date,
      recorded_by,
      is_archived
    )
    VALUES (
      v_category.id,
      v_category.name,
      v_type::public.finance_transaction_type,
      v_amount,
      v_description,
      v_purpose,
      v_recipient,
      v_program_id,
      v_target_book_id,
      v_tx_date,
      v_uid,
      false
    )
    RETURNING id INTO v_new_id;

    v_inserted_ids := array_append(v_inserted_ids, v_new_id);
    IF v_type = 'income' THEN
      v_total_income := v_total_income + v_amount;
    ELSE
      v_total_expense := v_total_expense + v_amount;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'imported_count', v_row_count,
    'total_income', v_total_income,
    'total_expense', v_total_expense,
    'transaction_ids', to_jsonb(v_inserted_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_finance_transactions_batch(jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_finance_transactions_batch(jsonb, uuid) TO authenticated;

COMMIT;
