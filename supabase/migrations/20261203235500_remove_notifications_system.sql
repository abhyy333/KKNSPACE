-- ==============================================================================
-- KKN SPACE — REMOVE NOTIFICATION CENTER & WEB PUSH SYSTEM
-- Migration: 20261203235500_remove_notifications_system.sql
-- Safely drops only notification/web-push triggers, functions, RPCs, and tables.
-- ==============================================================================

BEGIN;

-- 1. Drop triggers attached to existing workspace tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'announcements') THEN
    DROP TRIGGER IF EXISTS trg_notify_announcements ON public.announcements;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_events') THEN
    DROP TRIGGER IF EXISTS trg_notify_calendar_events ON public.calendar_events;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'task_assignees') THEN
    DROP TRIGGER IF EXISTS trg_notify_task_assignees ON public.task_assignees;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tasks') THEN
    DROP TRIGGER IF EXISTS trg_notify_tasks_update ON public.tasks;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'work_programs') THEN
    DROP TRIGGER IF EXISTS trg_notify_work_programs ON public.work_programs;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'media_assets') THEN
    DROP TRIGGER IF EXISTS trg_notify_media_assets ON public.media_assets;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'documents') THEN
    DROP TRIGGER IF EXISTS trg_notify_documents ON public.documents;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'survey_responses') THEN
    DROP TRIGGER IF EXISTS trg_notify_survey_responses ON public.survey_responses;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory_loans') THEN
    DROP TRIGGER IF EXISTS trg_notify_inventory_loans ON public.inventory_loans;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'meetings') THEN
    DROP TRIGGER IF EXISTS trg_notify_meetings ON public.meetings;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'duty_shifts') THEN
    DROP TRIGGER IF EXISTS trg_notify_duty_shifts ON public.duty_shifts;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'report_versions') THEN
    DROP TRIGGER IF EXISTS trg_notify_report_versions ON public.report_versions;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'report_reviews') THEN
    DROP TRIGGER IF EXISTS trg_notify_report_reviews ON public.report_reviews;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    DROP TRIGGER IF EXISTS trg_protect_notification_immutable_fields ON public.notifications;
  END IF;
END $$;

-- 2. Drop notification tables (policies, indexes, and constraints are dropped with the tables)
DROP TABLE IF EXISTS public.push_subscriptions;
DROP TABLE IF EXISTS public.notification_preferences;
DROP TABLE IF EXISTS public.notifications;

-- 3. Drop public notification RPCs
DROP FUNCTION IF EXISTS public.upsert_my_push_subscription(text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.unsubscribe_my_push_subscription(text);
DROP FUNCTION IF EXISTS public.mark_notification_read(uuid);
DROP FUNCTION IF EXISTS public.mark_all_notifications_read();
DROP FUNCTION IF EXISTS public.sync_task_deadline_notifications();

-- 4. Drop internal app_private notification functions
DROP FUNCTION IF EXISTS app_private.notify_on_announcement();
DROP FUNCTION IF EXISTS app_private.notify_on_calendar_event();
DROP FUNCTION IF EXISTS app_private.notify_on_task_assignee();
DROP FUNCTION IF EXISTS app_private.notify_on_task_update();
DROP FUNCTION IF EXISTS app_private.notify_on_work_program();
DROP FUNCTION IF EXISTS app_private.notify_on_media_asset();
DROP FUNCTION IF EXISTS app_private.notify_on_document();
DROP FUNCTION IF EXISTS app_private.notify_on_survey_response();
DROP FUNCTION IF EXISTS app_private.notify_on_inventory_loan();
DROP FUNCTION IF EXISTS app_private.notify_on_meeting();
DROP FUNCTION IF EXISTS app_private.notify_on_duty_shift();
DROP FUNCTION IF EXISTS app_private.notify_on_report_version();
DROP FUNCTION IF EXISTS app_private.notify_on_report_review();
DROP FUNCTION IF EXISTS app_private.enqueue_notifications(text, uuid, text, text, text, text, text, text, text, text[], uuid[], boolean);
DROP FUNCTION IF EXISTS app_private.should_enqueue_push_for_user(uuid);
DROP FUNCTION IF EXISTS app_private.is_notification_category_enabled(uuid, text);
DROP FUNCTION IF EXISTS app_private.protect_notification_immutable_fields();

COMMIT;
