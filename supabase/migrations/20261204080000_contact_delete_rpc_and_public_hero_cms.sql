-- ============================================================================
-- KKN SPACE: Atomic Stakeholder Contact Delete RPC + Public Hero CMS on group_settings
-- Migration: 20261204080000_contact_delete_rpc_and_public_hero_cms.sql
-- ============================================================================

-- 1. Atomic RPC for deleting a stakeholder contact and its exclusive/junction relations
--    Shared entities (work_programs, sponsors, calendar_events, meetings, activity_documentations)
--    are NEVER deleted.
CREATE OR REPLACE FUNCTION public.delete_stakeholder_contact_cascade(p_contact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_contact record;
  v_deleted_pics integer := 0;
  v_deleted_notes integer := 0;
  v_cleared_programs integer := 0;
  v_cleared_events integer := 0;
  v_cleared_meetings integer := 0;
  v_cleared_activities integer := 0;
  v_unlinked_sponsors integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: sesi login tidak ditemukan.';
  END IF;

  SELECT id, full_name, created_by
  INTO v_contact
  FROM public.stakeholder_contacts
  WHERE id = p_contact_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kontak tidak ditemukan.';
  END IF;

  IF NOT (
    public.can_admin_stakeholder_directory(v_uid)
    OR (public.can_write_stakeholder_directory(v_uid) AND v_contact.created_by = v_uid)
  ) THEN
    RAISE EXCEPTION 'Forbidden: Anda tidak memiliki izin untuk menghapus kontak ini.';
  END IF;

  -- Unlink shared sponsor references without deleting sponsors
  UPDATE public.sponsors
  SET stakeholder_contact_id = NULL,
      updated_at = now()
  WHERE stakeholder_contact_id = p_contact_id;
  GET DIAGNOSTICS v_unlinked_sponsors = ROW_COUNT;

  -- Delete exclusive child rows & junction links (preserving shared target records)
  DELETE FROM public.stakeholder_contact_notes WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_deleted_notes = ROW_COUNT;

  DELETE FROM public.stakeholder_contact_pics WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_deleted_pics = ROW_COUNT;

  DELETE FROM public.stakeholder_contact_programs WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_cleared_programs = ROW_COUNT;

  DELETE FROM public.stakeholder_contact_events WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_cleared_events = ROW_COUNT;

  DELETE FROM public.stakeholder_contact_meetings WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_cleared_meetings = ROW_COUNT;

  DELETE FROM public.stakeholder_contact_activities WHERE contact_id = p_contact_id;
  GET DIAGNOSTICS v_cleared_activities = ROW_COUNT;

  -- Delete the contact itself (triggers trg_audit_stakeholder_contacts)
  DELETE FROM public.stakeholder_contacts WHERE id = p_contact_id;

  RETURN jsonb_build_object(
    'deleted_contact_id', p_contact_id,
    'full_name', v_contact.full_name,
    'deleted_pics', v_deleted_pics,
    'deleted_notes', v_deleted_notes,
    'cleared_program_links', v_cleared_programs,
    'cleared_event_links', v_cleared_events,
    'cleared_meeting_links', v_cleared_meetings,
    'cleared_activity_links', v_cleared_activities,
    'unlinked_sponsors', v_unlinked_sponsors
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_stakeholder_contact_cascade(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_stakeholder_contact_cascade(uuid) TO authenticated;

-- 2. Public Hero CMS fields on existing group_settings (no duplicate CMS table)
ALTER TABLE public.group_settings
  ADD COLUMN IF NOT EXISTS hero_eyebrow text NULL,
  ADD COLUMN IF NOT EXISTS hero_title text NULL,
  ADD COLUMN IF NOT EXISTS hero_description text NULL,
  ADD COLUMN IF NOT EXISTS hero_primary_cta_label text NULL,
  ADD COLUMN IF NOT EXISTS hero_secondary_cta_label text NULL,
  ADD COLUMN IF NOT EXISTS hero_show_secondary_cta boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hero_show_logo boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hero_is_published boolean NOT NULL DEFAULT true;

UPDATE public.group_settings
SET
  hero_eyebrow = COALESCE(hero_eyebrow, 'KKN PRINGGASELA SELATAN 2026–2027 · UNIVERSITAS MATARAM'),
  hero_title = COALESCE(hero_title, 'Transformasi Digital & Gotong Royong Desa Pringgasela Selatan'),
  hero_description = COALESCE(hero_description, 'Portal transparansi pengabdian masyarakat mahasiswa Universitas Mataram. Dokumentasi terpadu program pemberdayaan UMKM tenun Sasak, geoportal desa, dan layanan publik.'),
  hero_primary_cta_label = COALESCE(hero_primary_cta_label, 'Masuk Workspace'),
  hero_secondary_cta_label = COALESCE(hero_secondary_cta_label, 'Lihat Tim KKN')
WHERE id = 1;

-- Safe public read RPC exposing ONLY published hero fields (never internal group_settings columns)
CREATE OR REPLACE FUNCTION public.get_public_hero_settings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'hero_eyebrow', gs.hero_eyebrow,
        'hero_title', gs.hero_title,
        'hero_description', gs.hero_description,
        'hero_primary_cta_label', gs.hero_primary_cta_label,
        'hero_secondary_cta_label', gs.hero_secondary_cta_label,
        'hero_show_secondary_cta', gs.hero_show_secondary_cta,
        'hero_show_logo', gs.hero_show_logo,
        'hero_is_published', gs.hero_is_published
      )
      FROM public.group_settings gs
      WHERE gs.id = 1 AND gs.hero_is_published = true
      LIMIT 1
    ),
    jsonb_build_object('hero_is_published', false)
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_hero_settings() FROM public;
GRANT EXECUTE ON FUNCTION public.get_public_hero_settings() TO anon, authenticated;
