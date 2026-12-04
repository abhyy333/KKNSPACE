-- ============================================================================
-- Corrective Migration: Add organization_structure_url & organization_structure_file_id
-- to public.group_settings (preserving existing strict RLS policies)
-- Migration: 20261204090000_add_group_settings_org_structure_columns.sql
-- ============================================================================

ALTER TABLE public.group_settings
  ADD COLUMN IF NOT EXISTS organization_structure_url text DEFAULT '/assets/team/struktur-pengurus-kkn-desa-pringgasela-selatan.png',
  ADD COLUMN IF NOT EXISTS organization_structure_file_id uuid REFERENCES public.file_objects(id) ON DELETE SET NULL;

UPDATE public.group_settings
SET organization_structure_url = COALESCE(
  organization_structure_url,
  '/assets/team/struktur-pengurus-kkn-desa-pringgasela-selatan.png'
)
WHERE id = 1;
