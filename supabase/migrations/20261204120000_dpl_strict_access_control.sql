-- Strict DPL Access Control at Database RLS Layer
-- DPL can supervise operational progress & published items, but is strictly blocked from:
-- 1. Finance (books, categories, transactions, attachments, reset requests)
-- 2. Meetings & minutes (meetings, agenda items, attendees, decisions, minutes, attachments)
-- 3. Unpublished / internal / draft activity documentations, media_assets, and documents
-- Meanwhile DPL is granted read-only SELECT on sponsors (Sponsor & Mitra).

CREATE OR REPLACE FUNCTION app_private.is_active_non_dpl_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
  SELECT app_private.is_super_admin()
    OR (app_private.is_active_member() AND NOT app_private.has_kkn_role('dpl'));
$$;

REVOKE ALL ON FUNCTION app_private.is_active_non_dpl_member() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.is_active_non_dpl_member() TO authenticated;

-- 1. Finance: block DPL from all finance tables
DROP POLICY IF EXISTS "finance_books_read_all" ON public.finance_books;
CREATE POLICY "finance_books_read_non_dpl"
  ON public.finance_books FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "finance_categories_read_members" ON public.finance_categories;
CREATE POLICY "finance_categories_read_members"
  ON public.finance_categories FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "finance_transactions_read_members" ON public.finance_transactions;
CREATE POLICY "finance_transactions_read_members"
  ON public.finance_transactions FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "finance_attachments_read_members" ON public.finance_attachments;
CREATE POLICY "finance_attachments_read_members"
  ON public.finance_attachments FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "finance_reset_requests_read_authorized" ON public.finance_reset_requests;
CREATE POLICY "finance_reset_requests_read_authorized"
  ON public.finance_reset_requests FOR SELECT TO authenticated
  USING (
    app_private.is_active_non_dpl_member()
    AND (
      requester_id = (SELECT auth.uid())
      OR (SELECT app_private.can_view_finance_reset_requests())
    )
  );

-- 2. Meetings & Minutes: block DPL from all meeting tables
DROP POLICY IF EXISTS "meetings_read_members" ON public.meetings;
CREATE POLICY "meetings_read_members"
  ON public.meetings FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "meeting_agenda_read_members" ON public.meeting_agenda_items;
CREATE POLICY "meeting_agenda_read_members"
  ON public.meeting_agenda_items FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "meeting_attendees_read_members" ON public.meeting_attendees;
CREATE POLICY "meeting_attendees_read_members"
  ON public.meeting_attendees FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "meeting_decisions_read_members" ON public.meeting_decisions;
CREATE POLICY "meeting_decisions_read_members"
  ON public.meeting_decisions FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "meeting_minutes_read_members" ON public.meeting_minutes;
CREATE POLICY "meeting_minutes_read_members"
  ON public.meeting_minutes FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "meeting_attachments_read_members" ON public.meeting_attachments;
CREATE POLICY "meeting_attachments_read_members"
  ON public.meeting_attachments FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

-- 3. Activity Documentations & Photos: DPL can ONLY read published rows
DROP POLICY IF EXISTS "Public can view published activity documentations" ON public.activity_documentations;
CREATE POLICY "Public can view published activity documentations"
  ON public.activity_documentations FOR SELECT TO public
  USING (
    publication_status = 'published'
    OR (auth.uid() IS NOT NULL AND app_private.is_active_non_dpl_member())
  );

DROP POLICY IF EXISTS "Public can view photos of published activities" ON public.activity_documentation_photos;
CREATE POLICY "Public can view photos of published activities"
  ON public.activity_documentation_photos FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.activity_documentations a
      WHERE a.id = activity_documentation_photos.activity_id
        AND (
          a.publication_status = 'published'
          OR (auth.uid() IS NOT NULL AND app_private.is_active_non_dpl_member())
        )
    )
  );

-- 4. Documents: DPL can ONLY read published documents
DROP POLICY IF EXISTS "documents_dpl_read" ON public.documents;
DROP POLICY IF EXISTS "documents_read_members" ON public.documents;
CREATE POLICY "documents_read_members"
  ON public.documents FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "documents_owner_read" ON public.documents;
CREATE POLICY "documents_owner_read"
  ON public.documents FOR SELECT TO authenticated
  USING (
    uploaded_by = (SELECT auth.uid())
    AND app_private.is_active_non_dpl_member()
  );

-- 5. Media Assets: DPL can ONLY read published media_assets
DROP POLICY IF EXISTS "media_dpl_read" ON public.media_assets;
DROP POLICY IF EXISTS "media_read_members" ON public.media_assets;
CREATE POLICY "media_read_members"
  ON public.media_assets FOR SELECT TO authenticated
  USING (app_private.is_active_non_dpl_member());

DROP POLICY IF EXISTS "media_owner_read" ON public.media_assets;
CREATE POLICY "media_owner_read"
  ON public.media_assets FOR SELECT TO authenticated
  USING (
    uploaded_by = (SELECT auth.uid())
    AND app_private.is_active_non_dpl_member()
  );

-- 6. Sponsors: allow DPL read-only SELECT
DROP POLICY IF EXISTS "sponsors_dpl_read" ON public.sponsors;
CREATE POLICY "sponsors_dpl_read"
  ON public.sponsors FOR SELECT TO authenticated
  USING (app_private.has_kkn_role('dpl'));

NOTIFY pgrst, 'reload schema';
