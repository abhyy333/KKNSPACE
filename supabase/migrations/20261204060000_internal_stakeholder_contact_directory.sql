-- ============================================================================
-- KKN SPACE — INTERNAL STAKEHOLDER & CONTACT DIRECTORY
-- Migration: 20261204060000_internal_stakeholder_contact_directory.sql
-- Internal-only directory for active KKN members & Super Admins
-- ============================================================================

-- 1. Manageable Stakeholder Categories
CREATE TABLE IF NOT EXISTS public.stakeholder_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.stakeholder_categories (slug, name, description, sort_order, is_system)
VALUES
  ('pemerintah-desa', 'Pemerintah Desa', 'Kepala Desa, Sekretaris Desa, dan jajaran pemerintahan desa', 1, true),
  ('perangkat-dusun', 'Perangkat Dusun', 'Kepala Dusun, RT/RW, dan pengurus wilayah dusun', 2, true),
  ('dpl-kampus', 'DPL dan Kampus', 'Dosen Pembimbing Lapangan, LPPM, dan pihak kampus', 3, true),
  ('tokoh-masyarakat', 'Tokoh Masyarakat', 'Tokoh agama, tokoh adat, pemuda, dan penggerak warga', 4, true),
  ('umkm', 'UMKM', 'Pelaku usaha mikro, kecil, dan menengah di desa', 5, true),
  ('mitra', 'Mitra', 'Mitra kolaborasi kegiatan dan instansi pendukung', 6, true),
  ('sponsor', 'Sponsor', 'Pihak sponsor dan donatur program KKN', 7, true),
  ('kontributor', 'Kontributor', 'Narasumber, relawan, dan kontributor kegiatan', 8, true),
  ('organisasi', 'Organisasi', 'Lembaga desa, karang taruna, PKK, dan komunitas', 9, true),
  ('lainnya', 'Lainnya', 'Kontak eksternal terkait lainnya', 10, true)
ON CONFLICT (slug) DO NOTHING;

-- 2. Main Internal Stakeholder & Contact Directory Table
CREATE TABLE IF NOT EXISTS public.stakeholder_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL DEFAULT 'individual' CHECK (entity_type IN ('individual', 'organization')),
  full_name text NOT NULL,
  job_title text NULL,
  organization text NULL,
  category_id uuid NULL REFERENCES public.stakeholder_categories(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'Lainnya',
  phone text NULL,
  phone_normalized text NULL,
  whatsapp_number text NULL,
  whatsapp_normalized text NULL,
  email text NULL,
  email_normalized text NULL,
  address text NULL,
  maps_url text NULL,
  photo_file_id uuid NULL REFERENCES public.file_objects(id) ON DELETE SET NULL,
  notes text NULL,
  is_important boolean NOT NULL DEFAULT false,
  contact_source text NOT NULL DEFAULT 'manual',
  sponsor_id uuid NULL REFERENCES public.sponsors(id) ON DELETE SET NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_name ON public.stakeholder_contacts(full_name);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_category ON public.stakeholder_contacts(category_id, category);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_org ON public.stakeholder_contacts(organization);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_phone_norm ON public.stakeholder_contacts(phone_normalized);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_wa_norm ON public.stakeholder_contacts(whatsapp_normalized);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_email_norm ON public.stakeholder_contacts(email_normalized);
CREATE INDEX IF NOT EXISTS idx_stakeholder_contacts_sponsor ON public.stakeholder_contacts(sponsor_id);

-- 3. Internal PICs (KKN members responsible for liaison, grants NO extra permissions)
CREATE TABLE IF NOT EXISTS public.stakeholder_contact_pics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_label text NOT NULL DEFAULT 'Penghubung Utama',
  responsibility_notes text NULL,
  assigned_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_stakeholder_pics_contact ON public.stakeholder_contact_pics(contact_id);
CREATE INDEX IF NOT EXISTS idx_stakeholder_pics_user ON public.stakeholder_contact_pics(user_id);

-- 4. Internal Communication Notes
CREATE TABLE IF NOT EXISTS public.stakeholder_contact_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  content text NOT NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stakeholder_notes_contact_date
  ON public.stakeholder_contact_notes(contact_id, note_date DESC, created_at DESC);

-- 5. Relational Integrations (Work Programs, Agenda, Meetings, Activity Documentations)
CREATE TABLE IF NOT EXISTS public.stakeholder_contact_programs (
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.work_programs(id) ON DELETE CASCADE,
  role_in_program text NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, program_id)
);

CREATE INDEX IF NOT EXISTS idx_stakeholder_programs_program ON public.stakeholder_contact_programs(program_id);

CREATE TABLE IF NOT EXISTS public.stakeholder_contact_events (
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, event_id)
);

CREATE TABLE IF NOT EXISTS public.stakeholder_contact_meetings (
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, meeting_id)
);

CREATE TABLE IF NOT EXISTS public.stakeholder_contact_activities (
  contact_id uuid NOT NULL REFERENCES public.stakeholder_contacts(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL REFERENCES public.activity_documentations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contact_id, activity_id)
);

-- Link sponsors to stakeholder_contacts without duplicating sponsor data
ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS stakeholder_contact_id uuid NULL REFERENCES public.stakeholder_contacts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sponsors_stakeholder_contact ON public.sponsors(stakeholder_contact_id);

-- 6. Strict Security & RLS (NEVER expose to anon or public)
REVOKE ALL ON public.stakeholder_categories FROM anon, public;
REVOKE ALL ON public.stakeholder_contacts FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_pics FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_notes FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_programs FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_events FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_meetings FROM anon, public;
REVOKE ALL ON public.stakeholder_contact_activities FROM anon, public;

ALTER TABLE public.stakeholder_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_pics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stakeholder_contact_activities ENABLE ROW LEVEL SECURITY;

-- Helper: active operational team member (excludes suspended/revoked, DPL is read-only)
CREATE OR REPLACE FUNCTION public.can_write_stakeholder_directory(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.system_admins sa WHERE sa.user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = p_user_id
      AND m.status = 'active'
      AND m.role IN ('ketua', 'sekretaris', 'bendahara', 'anggota')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_admin_stakeholder_directory(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.system_admins sa WHERE sa.user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = p_user_id
      AND m.status = 'active'
      AND m.role IN ('ketua', 'sekretaris')
  );
$$;

-- Categories RLS
DROP POLICY IF EXISTS "Active members read stakeholder categories" ON public.stakeholder_categories;
CREATE POLICY "Active members read stakeholder categories"
ON public.stakeholder_categories FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Admins manage stakeholder categories" ON public.stakeholder_categories;
CREATE POLICY "Admins manage stakeholder categories"
ON public.stakeholder_categories FOR ALL TO authenticated
USING (public.can_admin_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_admin_stakeholder_directory(auth.uid()));

-- Contacts RLS
DROP POLICY IF EXISTS "Active members read stakeholder contacts" ON public.stakeholder_contacts;
CREATE POLICY "Active members read stakeholder contacts"
ON public.stakeholder_contacts FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members insert stakeholder contacts" ON public.stakeholder_contacts;
CREATE POLICY "Operational members insert stakeholder contacts"
ON public.stakeholder_contacts FOR INSERT TO authenticated
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Operational members update stakeholder contacts" ON public.stakeholder_contacts;
CREATE POLICY "Operational members update stakeholder contacts"
ON public.stakeholder_contacts FOR UPDATE TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Admins or creator delete stakeholder contacts" ON public.stakeholder_contacts;
CREATE POLICY "Admins or creator delete stakeholder contacts"
ON public.stakeholder_contacts FOR DELETE TO authenticated
USING (
  public.can_admin_stakeholder_directory(auth.uid())
  OR (public.can_write_stakeholder_directory(auth.uid()) AND created_by = auth.uid())
);

-- PICs RLS
DROP POLICY IF EXISTS "Active members read stakeholder pics" ON public.stakeholder_contact_pics;
CREATE POLICY "Active members read stakeholder pics"
ON public.stakeholder_contact_pics FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members manage stakeholder pics" ON public.stakeholder_contact_pics;
CREATE POLICY "Operational members manage stakeholder pics"
ON public.stakeholder_contact_pics FOR ALL TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

-- Notes RLS
DROP POLICY IF EXISTS "Active members read stakeholder notes" ON public.stakeholder_contact_notes;
CREATE POLICY "Active members read stakeholder notes"
ON public.stakeholder_contact_notes FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members insert stakeholder notes" ON public.stakeholder_contact_notes;
CREATE POLICY "Operational members insert stakeholder notes"
ON public.stakeholder_contact_notes FOR INSERT TO authenticated
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Creator or admin delete stakeholder notes" ON public.stakeholder_contact_notes;
CREATE POLICY "Creator or admin delete stakeholder notes"
ON public.stakeholder_contact_notes FOR DELETE TO authenticated
USING (
  public.can_admin_stakeholder_directory(auth.uid())
  OR created_by = auth.uid()
);

-- Junction tables RLS (programs, events, meetings, activities)
DROP POLICY IF EXISTS "Active members read stakeholder programs" ON public.stakeholder_contact_programs;
CREATE POLICY "Active members read stakeholder programs"
ON public.stakeholder_contact_programs FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members manage stakeholder programs" ON public.stakeholder_contact_programs;
CREATE POLICY "Operational members manage stakeholder programs"
ON public.stakeholder_contact_programs FOR ALL TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Active members read stakeholder events" ON public.stakeholder_contact_events;
CREATE POLICY "Active members read stakeholder events"
ON public.stakeholder_contact_events FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members manage stakeholder events" ON public.stakeholder_contact_events;
CREATE POLICY "Operational members manage stakeholder events"
ON public.stakeholder_contact_events FOR ALL TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Active members read stakeholder meetings" ON public.stakeholder_contact_meetings;
CREATE POLICY "Active members read stakeholder meetings"
ON public.stakeholder_contact_meetings FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members manage stakeholder meetings" ON public.stakeholder_contact_meetings;
CREATE POLICY "Operational members manage stakeholder meetings"
ON public.stakeholder_contact_meetings FOR ALL TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

DROP POLICY IF EXISTS "Active members read stakeholder activities" ON public.stakeholder_contact_activities;
CREATE POLICY "Active members read stakeholder activities"
ON public.stakeholder_contact_activities FOR SELECT TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Operational members manage stakeholder activities" ON public.stakeholder_contact_activities;
CREATE POLICY "Operational members manage stakeholder activities"
ON public.stakeholder_contact_activities FOR ALL TO authenticated
USING (public.can_write_stakeholder_directory(auth.uid()))
WITH CHECK (public.can_write_stakeholder_directory(auth.uid()));

-- 7. Audit trigger for stakeholder_contacts
CREATE OR REPLACE FUNCTION public.audit_stakeholder_contact_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text;
  v_record_id text;
  v_meta jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'stakeholder_contact.created';
    v_record_id := NEW.id::text;
    v_meta := jsonb_build_object(
      'full_name', NEW.full_name,
      'organization', NEW.organization,
      'category', NEW.category
    );
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'stakeholder_contact.updated';
    v_record_id := NEW.id::text;
    v_meta := jsonb_build_object(
      'full_name', NEW.full_name,
      'organization', NEW.organization,
      'category', NEW.category,
      'previous_name', OLD.full_name
    );
  ELSE
    v_action := 'stakeholder_contact.deleted';
    v_record_id := OLD.id::text;
    v_meta := jsonb_build_object(
      'full_name', OLD.full_name,
      'organization', OLD.organization
    );
  END IF;

  IF to_regclass('public.audit_events') IS NOT NULL THEN
    INSERT INTO public.audit_events (
      actor_id,
      actor_email,
      actor_authority,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      auth.uid(),
      NULL,
      'workspace',
      v_action,
      'stakeholder_contacts',
      v_record_id,
      v_meta
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_stakeholder_contacts ON public.stakeholder_contacts;
CREATE TRIGGER trg_audit_stakeholder_contacts
  AFTER INSERT OR UPDATE OR DELETE ON public.stakeholder_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_stakeholder_contact_changes();
