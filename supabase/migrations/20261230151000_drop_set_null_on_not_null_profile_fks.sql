-- FIX: Drop ON DELETE SET NULL foreign keys attached to NOT NULL columns referencing public.profiles(id)
--
-- Root cause:
--   public.inventory_movements.user_id and public.calendar_events.created_by are both NOT NULL,
--   yet migrations 20261115180000 and 20261114180000 re-added FK constraints with ON DELETE SET NULL.
--   When auth.users is deleted, the CASCADE delete on public.profiles triggers ON DELETE SET NULL
--   on these NOT NULL columns, causing PostgreSQL error 23502 ("Database error deleting user").
--
-- Data preservation guarantee:
--   Dropping these two FK constraints preserves 100% of existing historical records and their
--   original user UUIDs intact (no NULLing, no cascade deletion), matching the pattern in
--   20261113080000_phase4_2_8_permanent_auth_account_deletion.sql.

ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_user_id_fkey;

ALTER TABLE public.calendar_events
  DROP CONSTRAINT IF EXISTS calendar_events_created_by_fkey;
