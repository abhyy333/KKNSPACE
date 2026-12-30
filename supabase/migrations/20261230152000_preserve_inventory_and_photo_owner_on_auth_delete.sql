-- FIX: Drop ON DELETE SET NULL foreign keys on inventory_items and inventory_photos
--
-- Root cause:
--   When DELETE FROM auth.users runs via Supabase Auth (supabase_auth_admin, auth.uid() IS NULL),
--   ON DELETE SET NULL on inventory_items (owner_member_id, current_holder_id, reconciliation_by,
--   archived_by) and inventory_photos (uploaded_by) triggers an internal UPDATE on those tables.
--   That fires app_private.protect_inventory_item_mutation() / protect_inventory_photo_mutation(),
--   which rejects unauthenticated mutations (auth.uid() IS NULL) and aborts user deletion.
--
-- Data preservation guarantee:
--   Dropping these FK constraints prevents the trigger failure AND preserves the original owner /
--   uploader UUIDs on historical inventory records (instead of wiping them to NULL), so names
--   continue to resolve cleanly via public.historical_account_snapshots.

ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_owner_member_id_fkey;
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_current_holder_id_fkey;
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_reconciliation_by_fkey;
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_archived_by_fkey;

ALTER TABLE public.inventory_photos
  DROP CONSTRAINT IF EXISTS inventory_photos_uploaded_by_fkey;
