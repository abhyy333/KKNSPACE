-- =============================================================================
-- Migration: 20261130220000_organization_structure.sql
-- Description: Adds organization structure columns to group_settings with public read RLS
-- =============================================================================

ALTER TABLE public.group_settings
  ADD COLUMN IF NOT EXISTS organization_structure_url text DEFAULT '/assets/team/struktur-pengurus-kkn-desa-pringgasela-selatan.png',
  ADD COLUMN IF NOT EXISTS organization_structure_file_id uuid REFERENCES public.file_objects(id) ON DELETE SET NULL;

-- Allow public read of group_settings if not already granted
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'group_settings' AND policyname = 'Allow public read group_settings'
  ) THEN
    CREATE POLICY "Allow public read group_settings" ON public.group_settings
      FOR SELECT TO public USING (true);
  END IF;
END $$;
