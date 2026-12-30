-- FIX: Drop restrictive / NO ACTION foreign keys on historical activity tables
-- that were added after migration 20261113080000_phase4_2_8_permanent_auth_account_deletion.sql.
--
-- Root cause:
--   Deleting an auth.users login identity cascades to public.profiles (ON DELETE CASCADE),
--   which is blocked with PostgreSQL FK violation ("Database error deleting user") whenever
--   the user has rows in any of the tables below.
--
-- Data preservation guarantee:
--   Dropping these FK constraints keeps 100% of historical records and their original user UUIDs
--   intact in place (no cascade deletion, no NULLing of NOT NULL audit columns). Historical
--   attribution continues to resolve cleanly through public.historical_account_snapshots.

-- 1. Duty shift documentations (direct cause of Dini Aminarti deletion failure)
ALTER TABLE public.duty_shift_documentations
  DROP CONSTRAINT IF EXISTS duty_shift_documentations_uploaded_by_fkey;

-- 2. Finance reset approval requests
ALTER TABLE public.finance_reset_requests
  DROP CONSTRAINT IF EXISTS finance_reset_requests_requester_id_fkey;
ALTER TABLE public.finance_reset_requests
  DROP CONSTRAINT IF EXISTS finance_reset_requests_ketua_id_fkey;
ALTER TABLE public.finance_reset_requests
  DROP CONSTRAINT IF EXISTS finance_reset_requests_second_approver_id_fkey;
ALTER TABLE public.finance_reset_requests
  DROP CONSTRAINT IF EXISTS finance_reset_requests_executed_by_fkey;

-- 3. Inventory handovers & loans
ALTER TABLE public.inventory_handovers
  DROP CONSTRAINT IF EXISTS inventory_handovers_created_by_fkey;
ALTER TABLE public.inventory_loans
  DROP CONSTRAINT IF EXISTS inventory_loans_borrower_id_fkey;
ALTER TABLE public.inventory_loans
  DROP CONSTRAINT IF EXISTS inventory_loans_approved_by_fkey;

-- 4. Sponsors, communications, agreements & proposals
ALTER TABLE public.sponsors
  DROP CONSTRAINT IF EXISTS sponsors_created_by_fkey;
ALTER TABLE public.sponsors
  DROP CONSTRAINT IF EXISTS sponsors_approved_by_fkey;
ALTER TABLE public.sponsors
  DROP CONSTRAINT IF EXISTS sponsors_created_by_profile_fkey;
ALTER TABLE public.sponsor_communications
  DROP CONSTRAINT IF EXISTS sponsor_communications_user_id_fkey;
ALTER TABLE public.sponsor_agreements
  DROP CONSTRAINT IF EXISTS sponsor_agreements_created_by_fkey;
ALTER TABLE public.sponsor_agreements
  DROP CONSTRAINT IF EXISTS sponsor_agreements_updated_by_fkey;
ALTER TABLE public.sponsor_proposals
  DROP CONSTRAINT IF EXISTS sponsor_proposals_created_by_fkey;

-- 5. Survey responses
ALTER TABLE public.survey_responses
  DROP CONSTRAINT IF EXISTS survey_responses_submitted_by_fkey;
