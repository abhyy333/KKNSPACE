-- ============================================================================
-- KKN SPACE: Document Preview, Daily Activity Documentation & Program Monitoring
-- Migration: 20261204050000_document_preview_daily_docs_program_monitoring.sql
-- Non-destructive additive schema extension
-- ============================================================================

-- 1. Extend activity_documentations for Daily Activity Documentation & Program linkage
ALTER TABLE public.activity_documentations
  ADD COLUMN IF NOT EXISTS work_program_id uuid NULL REFERENCES public.work_programs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pic_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS involved_member_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS activity_type text NOT NULL DEFAULT 'program_kerja';

CREATE INDEX IF NOT EXISTS idx_activity_docs_date
  ON public.activity_documentations(activity_date ASC);

CREATE INDEX IF NOT EXISTS idx_activity_docs_program
  ON public.activity_documentations(work_program_id);

CREATE INDEX IF NOT EXISTS idx_activity_docs_pic
  ON public.activity_documentations(pic_user_id);

-- Support photo & video media types on activity_documentation_photos
ALTER TABLE public.activity_documentation_photos
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'image';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_activity_doc_photo_media_type'
  ) THEN
    ALTER TABLE public.activity_documentation_photos
      ADD CONSTRAINT chk_activity_doc_photo_media_type
      CHECK (media_type IN ('image', 'video'));
  END IF;
END $$;

-- Tighten delete policy on activity_documentations: creator, PIC, Lead (ketua/sekretaris), or Super Admin
DROP POLICY IF EXISTS "Members can delete activity documentations" ON public.activity_documentations;
CREATE POLICY "Members can delete activity documentations"
ON public.activity_documentations
FOR DELETE
TO authenticated
USING (
  created_by = auth.uid()
  OR pic_user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.system_admins sa WHERE sa.user_id = auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = auth.uid()
      AND m.status = 'active'
      AND m.role IN ('ketua', 'sekretaris')
  )
);

-- Ensure active members can manage activity_documentation_photos safely
DROP POLICY IF EXISTS "Members can insert activity documentation photos" ON public.activity_documentation_photos;
CREATE POLICY "Members can insert activity documentation photos"
ON public.activity_documentation_photos
FOR INSERT
TO authenticated
WITH CHECK (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Members can update activity documentation photos" ON public.activity_documentation_photos;
CREATE POLICY "Members can update activity documentation photos"
ON public.activity_documentation_photos
FOR UPDATE
TO authenticated
USING (public.is_active_kkn_member(auth.uid()))
WITH CHECK (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Members can delete activity documentation photos" ON public.activity_documentation_photos;
CREATE POLICY "Members can delete activity documentation photos"
ON public.activity_documentation_photos
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.activity_documentations a
    WHERE a.id = activity_documentation_photos.activity_id
      AND (
        a.created_by = auth.uid()
        OR a.pic_user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.system_admins sa WHERE sa.user_id = auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.memberships m
          WHERE m.user_id = auth.uid()
            AND m.status = 'active'
            AND m.role IN ('ketua', 'sekretaris')
        )
      )
  )
);

-- 2. Extend work_programs with full monitoring & planning fields
ALTER TABLE public.work_programs
  ADD COLUMN IF NOT EXISTS background text NULL,
  ADD COLUMN IF NOT EXISTS objectives text NULL,
  ADD COLUMN IF NOT EXISTS target_beneficiaries text NULL,
  ADD COLUMN IF NOT EXISTS category text NULL,
  ADD COLUMN IF NOT EXISTS location text NULL,
  ADD COLUMN IF NOT EXISTS planned_budget numeric(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS success_indicators text NULL,
  ADD COLUMN IF NOT EXISTS target_output text NULL,
  ADD COLUMN IF NOT EXISTS actual_result text NULL,
  ADD COLUMN IF NOT EXISTS manual_progress_override numeric(5,2) NULL,
  ADD COLUMN IF NOT EXISTS manual_progress_reason text NULL,
  ADD COLUMN IF NOT EXISTS manual_progress_updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS manual_progress_updated_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_work_programs_manual_progress_range'
  ) THEN
    ALTER TABLE public.work_programs
      ADD CONSTRAINT chk_work_programs_manual_progress_range
      CHECK (manual_progress_override IS NULL OR (manual_progress_override >= 0 AND manual_progress_override <= 100));
  END IF;
END $$;

-- Helper: check if caller can manage a specific work_program (Super Admin, Ketua, Sekretaris, creator, or assigned PIC)
CREATE OR REPLACE FUNCTION public.can_manage_work_program(p_program_id uuid, p_user_id uuid)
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
  ) OR EXISTS (
    SELECT 1 FROM public.work_programs wp
    WHERE wp.id = p_program_id AND wp.created_by = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.program_assignments pa
    WHERE pa.program_id = p_program_id
      AND pa.user_id = p_user_id
      AND pa.assignment_type = 'pic'
  );
$$;

-- 3. Create work_program_milestones
CREATE TABLE IF NOT EXISTS public.work_program_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.work_programs(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NULL,
  due_date date NULL,
  pic_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'not_started',
  weight numeric(6,2) NOT NULL DEFAULT 0,
  evaluation_notes text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  linked_task_id uuid NULL REFERENCES public.tasks(id) ON DELETE SET NULL,
  linked_event_id uuid NULL REFERENCES public.calendar_events(id) ON DELETE SET NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_milestone_status CHECK (status IN ('not_started', 'in_progress', 'completed', 'delayed')),
  CONSTRAINT chk_milestone_weight CHECK (weight >= 0 AND weight <= 100)
);

CREATE INDEX IF NOT EXISTS idx_wp_milestones_program_sort
  ON public.work_program_milestones(program_id, sort_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_wp_milestones_due_date
  ON public.work_program_milestones(due_date);

CREATE INDEX IF NOT EXISTS idx_wp_milestones_pic
  ON public.work_program_milestones(pic_user_id);

ALTER TABLE public.work_program_milestones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active members can read work program milestones" ON public.work_program_milestones;
CREATE POLICY "Active members can read work program milestones"
ON public.work_program_milestones
FOR SELECT
TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Authorized managers can insert work program milestones" ON public.work_program_milestones;
CREATE POLICY "Authorized managers can insert work program milestones"
ON public.work_program_milestones
FOR INSERT
TO authenticated
WITH CHECK (public.can_manage_work_program(program_id, auth.uid()));

DROP POLICY IF EXISTS "Authorized managers can update work program milestones" ON public.work_program_milestones;
CREATE POLICY "Authorized managers can update work program milestones"
ON public.work_program_milestones
FOR UPDATE
TO authenticated
USING (
  public.can_manage_work_program(program_id, auth.uid())
  OR pic_user_id = auth.uid()
)
WITH CHECK (
  public.can_manage_work_program(program_id, auth.uid())
  OR pic_user_id = auth.uid()
);

DROP POLICY IF EXISTS "Authorized managers can delete work program milestones" ON public.work_program_milestones;
CREATE POLICY "Authorized managers can delete work program milestones"
ON public.work_program_milestones
FOR DELETE
TO authenticated
USING (public.can_manage_work_program(program_id, auth.uid()));

-- 4. Milestone attachments table (references file_objects safely)
CREATE TABLE IF NOT EXISTS public.work_program_milestone_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  milestone_id uuid NOT NULL REFERENCES public.work_program_milestones(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES public.file_objects(id) ON DELETE CASCADE,
  caption text NULL,
  uploaded_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wp_milestone_files_milestone
  ON public.work_program_milestone_files(milestone_id);

CREATE INDEX IF NOT EXISTS idx_wp_milestone_files_file
  ON public.work_program_milestone_files(file_id);

ALTER TABLE public.work_program_milestone_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active members can read milestone files" ON public.work_program_milestone_files;
CREATE POLICY "Active members can read milestone files"
ON public.work_program_milestone_files
FOR SELECT
TO authenticated
USING (public.is_active_kkn_member(auth.uid()));

DROP POLICY IF EXISTS "Authorized managers can manage milestone files" ON public.work_program_milestone_files;
CREATE POLICY "Authorized managers can manage milestone files"
ON public.work_program_milestone_files
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.work_program_milestones m
    WHERE m.id = work_program_milestone_files.milestone_id
      AND (public.can_manage_work_program(m.program_id, auth.uid()) OR m.pic_user_id = auth.uid())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.work_program_milestones m
    WHERE m.id = work_program_milestone_files.milestone_id
      AND (public.can_manage_work_program(m.program_id, auth.uid()) OR m.pic_user_id = auth.uid())
  )
);

-- 5. Audit trigger when manual_progress_override is changed on work_programs
CREATE OR REPLACE FUNCTION public.audit_work_program_manual_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (OLD.manual_progress_override IS DISTINCT FROM NEW.manual_progress_override)
     OR (OLD.manual_progress_reason IS DISTINCT FROM NEW.manual_progress_reason) THEN
    IF to_regclass('public.audit_events') IS NOT NULL THEN
      INSERT INTO public.audit_events (
        actor_id,
        actor_email,
        actor_authority,
        action,
        table_name,
        record_id,
        old_values,
        new_values,
        description
      )
      VALUES (
        auth.uid(),
        NULL,
        'workspace',
        'work_program.manual_progress_override',
        'work_programs',
        NEW.id::text,
        jsonb_build_object('manual_progress_override', OLD.manual_progress_override),
        jsonb_build_object('manual_progress_override', NEW.manual_progress_override, 'reason', NEW.manual_progress_reason),
        'Koreksi progres manual program kerja: ' || NEW.title
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_work_program_manual_progress ON public.work_programs;
CREATE TRIGGER trg_audit_work_program_manual_progress
  AFTER UPDATE ON public.work_programs
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_work_program_manual_progress();
