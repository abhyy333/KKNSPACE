-- ==============================================================================
-- KKN SPACE — UNIFIED NOTIFICATION CENTER, PREFERENCES & WEB PUSH SUBSCRIPTIONS
-- Migration: 20261203000000_notifications_and_web_push.sql
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. TABLES: notifications, notification_preferences, push_subscriptions
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (
    category IN ('agenda', 'announcement', 'task', 'approval', 'workspace')
  ),
  event_key text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  action_url text NOT NULL DEFAULT '/workspace',
  entity_type text,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  push_status text NOT NULL DEFAULT 'pending' CHECK (
    push_status IN ('pending', 'sending', 'sent', 'skipped', 'failed')
  ),
  push_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS notifications_user_event_key_uidx
  ON public.notifications (user_id, event_key);

CREATE INDEX IF NOT EXISTS notifications_user_unread_created_idx
  ON public.notifications (user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_push_pending_idx
  ON public.notifications (push_status, created_at DESC)
  WHERE push_status = 'pending';

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications FROM anon, PUBLIC;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS notifications_read_own ON public.notifications;
CREATE POLICY notifications_read_own
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS notifications_update_own_read_state ON public.notifications;
CREATE POLICY notifications_update_own_read_state
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS notifications_service_role_all ON public.notifications;
CREATE POLICY notifications_service_role_all
  ON public.notifications
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Prevent authenticated clients from tampering with immutable notification payload fields
CREATE OR REPLACE FUNCTION app_private.protect_notification_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
    OR NEW.category IS DISTINCT FROM OLD.category
    OR NEW.event_key IS DISTINCT FROM OLD.event_key
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.action_url IS DISTINCT FROM OLD.action_url
    OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
    OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
    OR NEW.metadata IS DISTINCT FROM OLD.metadata
    OR NEW.push_status IS DISTINCT FROM OLD.push_status
    OR NEW.push_sent_at IS DISTINCT FROM OLD.push_sent_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Hanya status baca notifikasi yang dapat diubah.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_notification_immutable_fields ON public.notifications;
CREATE TRIGGER trg_protect_notification_immutable_fields
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION app_private.protect_notification_immutable_fields();

-- ------------------------------------------------------------------------------
-- 2. NOTIFICATION PREFERENCES
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT false,
  category_agenda boolean NOT NULL DEFAULT true,
  category_announcement boolean NOT NULL DEFAULT true,
  category_task boolean NOT NULL DEFAULT true,
  category_approval boolean NOT NULL DEFAULT true,
  category_workspace boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notification_preferences FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;

DROP POLICY IF EXISTS notification_preferences_own_select ON public.notification_preferences;
CREATE POLICY notification_preferences_own_select
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS notification_preferences_own_insert ON public.notification_preferences;
CREATE POLICY notification_preferences_own_insert
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS notification_preferences_own_update ON public.notification_preferences;
CREATE POLICY notification_preferences_own_update
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS notification_preferences_service_role_all ON public.notification_preferences;
CREATE POLICY notification_preferences_service_role_all
  ON public.notification_preferences
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 3. PUSH SUBSCRIPTIONS (Multi-device per user)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth_secret text NOT NULL,
  device_label text,
  platform text NOT NULL DEFAULT 'unknown' CHECK (
    platform IN ('desktop', 'android', 'ios', 'unknown')
  ),
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_uidx
  ON public.push_subscriptions (endpoint);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_active_idx
  ON public.push_subscriptions (user_id, is_active, updated_at DESC);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.push_subscriptions FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;

DROP POLICY IF EXISTS push_subscriptions_own_select ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_select
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS push_subscriptions_own_insert ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_insert
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS push_subscriptions_own_update ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_update
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS push_subscriptions_own_delete ON public.push_subscriptions;
CREATE POLICY push_subscriptions_own_delete
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      (SELECT app_private.is_active_member())
      OR (SELECT app_private.is_super_admin())
    )
  );

DROP POLICY IF EXISTS push_subscriptions_service_role_all ON public.push_subscriptions;
CREATE POLICY push_subscriptions_service_role_all
  ON public.push_subscriptions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 4. SAFE RPCs FOR SUBSCRIPTION & READ MANAGEMENT
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.upsert_my_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth_secret text,
  p_device_label text DEFAULT NULL,
  p_platform text DEFAULT 'unknown',
  p_user_agent text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub_id uuid;
  v_platform text;
  v_existing_owner uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Login diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF NOT (app_private.is_active_member() OR app_private.is_super_admin()) THEN
    RAISE EXCEPTION 'Forbidden: Akun Anda tidak memiliki akses workspace aktif.' USING ERRCODE = '42501';
  END IF;

  IF p_endpoint IS NULL OR length(trim(p_endpoint)) < 16 OR p_endpoint NOT LIKE 'https://%' THEN
    RAISE EXCEPTION 'Endpoint Web Push tidak valid (wajib HTTPS).' USING ERRCODE = '22023';
  END IF;

  IF p_p256dh IS NULL OR length(trim(p_p256dh)) < 10 OR p_auth_secret IS NULL OR length(trim(p_auth_secret)) < 6 THEN
    RAISE EXCEPTION 'Kunci enkripsi subscription Web Push tidak lengkap.' USING ERRCODE = '22023';
  END IF;

  v_platform := CASE
    WHEN p_platform IN ('desktop', 'android', 'ios', 'unknown') THEN p_platform
    ELSE 'unknown'
  END;

  SELECT user_id INTO v_existing_owner FROM public.push_subscriptions WHERE endpoint = trim(p_endpoint) FOR UPDATE;
  IF v_existing_owner IS NOT NULL AND v_existing_owner <> v_uid THEN
    RAISE EXCEPTION 'Endpoint Web Push sudah terdaftar pada akun lain.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.push_subscriptions (
    user_id,
    endpoint,
    p256dh,
    auth_secret,
    device_label,
    platform,
    user_agent,
    is_active,
    last_error,
    updated_at
  ) VALUES (
    v_uid,
    trim(p_endpoint),
    trim(p_p256dh),
    trim(p_auth_secret),
    NULLIF(left(trim(coalesce(p_device_label, '')), 120), ''),
    v_platform,
    NULLIF(left(trim(coalesce(p_user_agent, '')), 300), ''),
    true,
    NULL,
    now()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    p256dh = EXCLUDED.p256dh,
    auth_secret = EXCLUDED.auth_secret,
    device_label = COALESCE(EXCLUDED.device_label, public.push_subscriptions.device_label),
    platform = EXCLUDED.platform,
    user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
    is_active = true,
    last_error = NULL,
    updated_at = now()
  WHERE public.push_subscriptions.user_id = v_uid
  RETURNING id INTO v_sub_id;

  IF v_sub_id IS NULL THEN
    RAISE EXCEPTION 'Endpoint Web Push tidak dapat diklaim oleh akun ini.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.notification_preferences (user_id, push_enabled, updated_at)
  VALUES (v_uid, true, now())
  ON CONFLICT (user_id) DO UPDATE SET
    push_enabled = true,
    updated_at = now();

  RETURN v_sub_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_my_push_subscription(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_my_push_subscription(text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unsubscribe_my_push_subscription(p_endpoint text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp AS $unsubscribe$
DECLARE v_uid uuid := auth.uid(); v_deleted integer := 0;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
 DELETE FROM public.push_subscriptions WHERE endpoint = trim(p_endpoint) AND user_id = v_uid;
 GET DIAGNOSTICS v_deleted = ROW_COUNT;
 RETURN v_deleted > 0;
END;
$unsubscribe$;
REVOKE ALL ON FUNCTION public.unsubscribe_my_push_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unsubscribe_my_push_subscription(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET is_read = true,
      read_at = COALESCE(read_at, now())
  WHERE id = p_notification_id
    AND user_id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET is_read = true,
      read_at = COALESCE(read_at, now())
  WHERE user_id = v_uid
    AND is_read = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_all_notifications_read() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. INTERNAL NOTIFICATION FAN-OUT HELPER (ROLE-AWARE & DEDUPLICATED)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_private.is_notification_category_enabled(
  p_user_id uuid,
  p_category text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT CASE p_category
        WHEN 'agenda' THEN np.category_agenda
        WHEN 'announcement' THEN np.category_announcement
        WHEN 'task' THEN np.category_task
        WHEN 'approval' THEN np.category_approval
        WHEN 'workspace' THEN np.category_workspace
        ELSE true
      END
      FROM public.notification_preferences np
      WHERE np.user_id = p_user_id
    ),
    true
  );
$$;

CREATE OR REPLACE FUNCTION app_private.should_enqueue_push_for_user(
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.notification_preferences np
    JOIN public.push_subscriptions ps ON ps.user_id = np.user_id
    WHERE np.user_id = p_user_id
      AND np.push_enabled = true
      AND ps.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION app_private.enqueue_notifications(
  p_scope text,
  p_actor_id uuid,
  p_category text,
  p_event_key text,
  p_title text,
  p_body text,
  p_action_url text DEFAULT '/workspace',
  p_entity_type text DEFAULT NULL,
  p_entity_id text DEFAULT NULL,
  p_roles text[] DEFAULT NULL,
  p_explicit_users uuid[] DEFAULT NULL,
  p_exclude_actor boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_recipient uuid;
  v_push_status text;
BEGIN
  IF p_category NOT IN ('agenda', 'announcement', 'task', 'approval', 'workspace') THEN
    RETURN;
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT u_id
    FROM (
      -- Active workspace members
      SELECT m.user_id AS u_id
      FROM public.memberships m
      JOIN public.profiles p ON p.id = m.user_id
      WHERE m.status = 'active'
        AND p.is_active = true
        AND (
          p_scope = 'all_active'
          OR (p_scope = 'roles' AND p_roles IS NOT NULL AND m.role = ANY(p_roles))
          OR (p_scope = 'explicit' AND p_explicit_users IS NOT NULL AND m.user_id = ANY(p_explicit_users))
        )

      UNION

      -- Active Super Admins
      SELECT sa.user_id AS u_id
      FROM public.system_admins sa
      JOIN public.profiles p ON p.id = sa.user_id
      WHERE p.is_active = true
        AND (
          p_scope IN ('all_active', 'roles')
          OR (p_scope = 'explicit' AND p_explicit_users IS NOT NULL AND sa.user_id = ANY(p_explicit_users))
        )
    ) recipients
    WHERE (NOT p_exclude_actor OR p_actor_id IS NULL OR recipients.u_id <> p_actor_id)
  LOOP
    IF app_private.is_notification_category_enabled(v_recipient, p_category) THEN
      v_push_status := CASE
        WHEN app_private.should_enqueue_push_for_user(v_recipient) THEN 'pending'
        ELSE 'skipped'
      END;

      INSERT INTO public.notifications (
        user_id,
        actor_id,
        category,
        event_key,
        title,
        body,
        action_url,
        entity_type,
        entity_id,
        push_status
      ) VALUES (
        v_recipient,
        p_actor_id,
        p_category,
        p_event_key,
        left(coalesce(nullif(trim(p_title), ''), 'Notifikasi KKN SPACE'), 160),
        left(coalesce(nullif(trim(p_body), ''), 'Ada pembaruan baru di KKN SPACE.'), 400),
        coalesce(nullif(trim(p_action_url), ''), '/workspace'),
        p_entity_type,
        p_entity_id,
        v_push_status
      )
      ON CONFLICT (user_id, event_key) DO NOTHING;
    END IF;
  END LOOP;
END;
$$;

-- Task deadline reminder sync RPC (idempotent per task per due date)
CREATE OR REPLACE FUNCTION public.sync_task_deadline_notifications()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_task record;
  v_inserted integer := 0;
  v_event_key text;
  v_title text;
  v_body text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  IF NOT (app_private.is_active_member() OR app_private.is_super_admin()) THEN
    RETURN 0;
  END IF;

  IF NOT app_private.is_notification_category_enabled(v_uid, 'task') THEN
    RETURN 0;
  END IF;

  FOR v_task IN
    SELECT DISTINCT t.id, t.title, t.due_date
    FROM public.tasks t
    LEFT JOIN public.task_assignees ta ON ta.task_id = t.id
    WHERE t.status IN ('todo', 'in_progress')
      AND t.due_date IS NOT NULL
      AND (t.due_date::date <= (CURRENT_DATE + 1))
      AND (ta.user_id = v_uid OR t.created_by = v_uid)
  LOOP
    v_event_key := 'task_deadline:' || v_task.id::text || ':' || to_char(v_task.due_date::date, 'YYYY-MM-DD');

    IF v_task.due_date::date < CURRENT_DATE THEN
      v_title := 'Deadline Tugas Terlewat: ' || v_task.title;
      v_body := 'Tugas ini melewati batas waktu ' || to_char(v_task.due_date::date, 'DD Mon YYYY') || '. Segera perbarui progresnya.';
    ELSIF v_task.due_date::date = CURRENT_DATE THEN
      v_title := 'Deadline Tugas Hari Ini: ' || v_task.title;
      v_body := 'Batas waktu tugas jatuh pada hari ini. Pastikan seluruh progres sudah diselesaikan.';
    ELSE
      v_title := 'Pengingat Deadline Besok: ' || v_task.title;
      v_body := 'Tugas jatuh tempo besok (' || to_char(v_task.due_date::date, 'DD Mon YYYY') || ').';
    END IF;

    INSERT INTO public.notifications (
      user_id,
      actor_id,
      category,
      event_key,
      title,
      body,
      action_url,
      entity_type,
      entity_id,
      push_status
    ) VALUES (
      v_uid,
      v_uid,
      'task',
      v_event_key,
      left(v_title, 160),
      left(v_body, 400),
      '/workspace/tasks',
      'task',
      v_task.id::text,
      CASE WHEN app_private.should_enqueue_push_for_user(v_uid) THEN 'pending' ELSE 'skipped' END
    )
    ON CONFLICT (user_id, event_key) DO NOTHING;

    IF FOUND THEN
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_task_deadline_notifications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_task_deadline_notifications() TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. TABLE TRIGGERS FOR REALTIME WORKSPACE NOTIFICATIONS
-- ------------------------------------------------------------------------------

-- 6a. Announcements -> category 'announcement'
CREATE OR REPLACE FUNCTION app_private.notify_on_announcement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      COALESCE(NEW.published_by, NEW.created_by, auth.uid()),
      'announcement',
      'announcement_published:' || NEW.id::text,
      'Pengumuman: ' || NEW.title,
      left(NEW.content, 240),
      '/workspace',
      'announcement',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  END IF;
  RETURN NEW;
END;
$$;

-- 6b. Calendar Events -> category 'agenda'
CREATE OR REPLACE FUNCTION app_private.notify_on_calendar_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_actor uuid := COALESCE(auth.uid(), NEW.created_by);
  v_date_label text;
  v_hash text;
BEGIN
  IF COALESCE(NEW.publication_status, 'internal') NOT IN ('internal', 'published') THEN
    RETURN NEW;
  END IF;

  v_date_label := to_char(NEW.start_at AT TIME ZONE 'Asia/Makassar', 'DD Mon YYYY HH24:MI');

  IF TG_OP = 'INSERT' OR OLD.publication_status = 'draft' THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      v_actor,
      'agenda',
      'agenda_new:' || NEW.id::text,
      'Agenda Baru: ' || NEW.title,
      format('Jadwal: %s WITA · Lokasi: %s', v_date_label, COALESCE(NULLIF(NEW.location, ''), 'Posko KKN')),
      '/workspace/agenda',
      'calendar_event',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  ELSIF TG_OP = 'UPDATE' AND (
    OLD.start_at IS DISTINCT FROM NEW.start_at
    OR OLD.end_at IS DISTINCT FROM NEW.end_at
    OR OLD.location IS DISTINCT FROM NEW.location
    OR OLD.execution_status IS DISTINCT FROM NEW.execution_status
  ) THEN
    v_hash := md5(
      coalesce(NEW.start_at::text, '') || '|' ||
      coalesce(NEW.end_at::text, '') || '|' ||
      coalesce(NEW.location, '') || '|' ||
      coalesce(NEW.execution_status, '')
    );

    PERFORM app_private.enqueue_notifications(
      'all_active',
      v_actor,
      'agenda',
      'agenda_chg:' || NEW.id::text || ':' || v_hash,
      CASE
        WHEN NEW.execution_status = 'postponed' AND OLD.execution_status IS DISTINCT FROM 'postponed'
          THEN 'Agenda Ditunda: ' || NEW.title
        ELSE 'Perubahan Jadwal: ' || NEW.title
      END,
      format('Jadwal terbaru: %s WITA · Lokasi: %s', v_date_label, COALESCE(NULLIF(NEW.location, ''), 'Posko KKN')),
      '/workspace/agenda',
      'calendar_event',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6c. Task Assignees -> category 'task'
CREATE OR REPLACE FUNCTION app_private.notify_on_task_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_task record;
BEGIN
  SELECT id, title, due_date INTO v_task
  FROM public.tasks
  WHERE id = NEW.task_id;

  IF FOUND THEN
    PERFORM app_private.enqueue_notifications(
      'explicit',
      COALESCE(NEW.assigned_by, auth.uid()),
      'task',
      'task_assign:' || NEW.task_id::text || ':' || NEW.user_id::text,
      'Tugas Baru: ' || v_task.title,
      CASE
        WHEN v_task.due_date IS NOT NULL
          THEN 'Anda ditugaskan pada pekerjaan ini. Tenggat: ' || to_char(v_task.due_date::date, 'DD Mon YYYY')
        ELSE 'Anda baru saja ditugaskan pada item pekerjaan ini.'
      END,
      '/workspace/tasks',
      'task',
      v_task.id::text,
      NULL,
      ARRAY[NEW.user_id],
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6d. Tasks Update -> category 'task'
CREATE OR REPLACE FUNCTION app_private.notify_on_task_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_assignees uuid[];
  v_hash text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date THEN
    RETURN NEW;
  END IF;

  SELECT ARRAY_AGG(DISTINCT u_id) INTO v_assignees
  FROM (
    SELECT ta.user_id AS u_id FROM public.task_assignees ta WHERE ta.task_id = NEW.id
    UNION
    SELECT NEW.created_by AS u_id
  ) sub
  WHERE u_id IS NOT NULL;

  IF v_assignees IS NULL OR array_length(v_assignees, 1) IS NULL THEN
    RETURN NEW;
  END IF;

  v_hash := md5(coalesce(NEW.status, '') || '|' || coalesce(NEW.due_date::text, ''));

  PERFORM app_private.enqueue_notifications(
    'explicit',
    auth.uid(),
    'task',
    'task_upd:' || NEW.id::text || ':' || v_hash,
    'Pembaruan Tugas: ' || NEW.title,
    CASE
      WHEN NEW.status = 'done' THEN 'Status tugas telah ditandai Selesai.'
      WHEN NEW.due_date IS DISTINCT FROM OLD.due_date AND NEW.due_date IS NOT NULL
        THEN 'Tenggat tugas diperbarui menjadi ' || to_char(NEW.due_date::date, 'DD Mon YYYY')
      ELSE 'Status tugas diperbarui menjadi ' || NEW.status
    END,
    '/workspace/tasks',
    'task',
    NEW.id::text,
    NULL,
    v_assignees,
    true
  );

  RETURN NEW;
END;
$$;

-- 6e. Work Programs -> category 'approval' (draft request) or 'workspace'
CREATE OR REPLACE FUNCTION app_private.notify_on_work_program()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_actor uuid := COALESCE(auth.uid(), NEW.created_by);
BEGIN
  IF TG_OP = 'INSERT' AND NEW.publication_status = 'draft' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      v_actor,
      'approval',
      'program_review:' || NEW.id::text,
      'Usulan Program Kerja Baru: ' || NEW.title,
      'Program kerja baru disimpan sebagai draf dan menunggu review/publikasi pengurus.',
      '/workspace/programs',
      'work_program',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris'],
      NULL,
      true
    );
  ELSIF NEW.publication_status = 'published'
    AND (TG_OP = 'INSERT' OR OLD.publication_status IS DISTINCT FROM 'published') THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      v_actor,
      'workspace',
      'program_published:' || NEW.id::text,
      'Program Kerja Dipublikasikan: ' || NEW.title,
      'Program kerja telah disetujui dan dipublikasikan ke portal KKN SPACE.',
      '/workspace/programs',
      'work_program',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      v_actor,
      'workspace',
      'program_completed:' || NEW.id::text,
      'Program Kerja Selesai: ' || NEW.title,
      'Pelaksanaan program kerja ini telah ditandai selesai.',
      '/workspace/programs',
      'work_program',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6f. Media Assets (Documentation Approval & Publication) -> category 'approval' / 'workspace'
CREATE OR REPLACE FUNCTION app_private.notify_on_media_asset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_title text := COALESCE(NULLIF(NEW.title, ''), 'Dokumentasi Kegiatan');
BEGIN
  IF TG_OP = 'INSERT' AND NEW.publication_status = 'draft' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.submitted_by,
      'approval',
      'media_review:' || NEW.id::text,
      'Review Publikasi Dokumentasi: ' || v_title,
      'Dokumentasi baru diunggah sebagai draf internal dan menunggu persetujuan publikasi.',
      '/workspace/documentation',
      'media_asset',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris'],
      NULL,
      true
    );
  ELSIF TG_OP = 'UPDATE'
    AND OLD.publication_status = 'draft'
    AND NEW.publication_status = 'published' THEN
    PERFORM app_private.enqueue_notifications(
      'explicit',
      COALESCE(NEW.published_by, auth.uid()),
      'approval',
      'media_approved:' || NEW.id::text,
      'Dokumentasi Disetujui: ' || v_title,
      'Dokumentasi yang Anda unggah telah disetujui dan dipublikasikan ke galeri.',
      '/workspace/documentation',
      'media_asset',
      NEW.id::text,
      NULL,
      ARRAY[NEW.submitted_by],
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6g. Documents (Approval & Publication) -> category 'approval'
CREATE OR REPLACE FUNCTION app_private.notify_on_document()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.publication_status = 'draft' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.submitted_by,
      'approval',
      'doc_review:' || NEW.id::text,
      'Review Dokumen Baru: ' || NEW.title,
      'Dokumen baru telah diunggah dan memerlukan peninjauan pengurus.',
      '/workspace/documents',
      'document',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris'],
      NULL,
      true
    );
  ELSIF TG_OP = 'UPDATE'
    AND OLD.publication_status = 'draft'
    AND NEW.publication_status = 'published' THEN
    PERFORM app_private.enqueue_notifications(
      'explicit',
      COALESCE(NEW.published_by, auth.uid()),
      'approval',
      'doc_approved:' || NEW.id::text,
      'Dokumen Disetujui: ' || NEW.title,
      'Dokumen Anda telah disetujui dan dipublikasikan di arsip.',
      '/workspace/documents',
      'document',
      NEW.id::text,
      NULL,
      ARRAY[NEW.submitted_by],
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6h. Survey Responses -> category 'approval' for Ketua & Sekretaris
CREATE OR REPLACE FUNCTION app_private.notify_on_survey_response()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF NEW.status = 'submitted' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'submitted') THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.submitted_by,
      'approval',
      'survey_verify:' || NEW.id::text,
      'Verifikasi Data Survei Lapangan',
      format(
        'Entri survei baru%s dikirim dan menunggu verifikasi pengurus.',
        CASE WHEN NEW.dusun IS NOT NULL THEN ' (' || NEW.dusun || ')' ELSE '' END
      ),
      '/workspace/surveys',
      'survey_response',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris'],
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6i. Inventory Loans -> category 'approval'
CREATE OR REPLACE FUNCTION app_private.notify_on_inventory_loan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
DECLARE
  v_item_name text;
BEGIN
  SELECT name INTO v_item_name FROM public.inventory_items WHERE id = NEW.item_id;
  v_item_name := COALESCE(v_item_name, 'Barang Inventaris');

  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.borrower_id,
      'approval',
      'loan_request:' || NEW.id::text,
      'Permintaan Peminjaman: ' || v_item_name,
      format('Pengajuan peminjaman %s unit untuk: %s', NEW.quantity, left(NEW.purpose, 150)),
      '/workspace/inventory',
      'inventory_loan',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris', 'bendahara'],
      NULL,
      true
    );
  ELSIF TG_OP = 'UPDATE'
    AND NEW.status IN ('approved', 'rejected', 'borrowed')
    AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM app_private.enqueue_notifications(
      'explicit',
      COALESCE(NEW.approved_by, auth.uid()),
      'approval',
      'loan_decision:' || NEW.id::text || ':' || NEW.status,
      CASE NEW.status
        WHEN 'approved' THEN 'Peminjaman Disetujui: ' || v_item_name
        WHEN 'borrowed' THEN 'Barang Diserahkan: ' || v_item_name
        ELSE 'Peminjaman Ditolak: ' || v_item_name
      END,
      CASE NEW.status
        WHEN 'rejected' THEN COALESCE('Alasan: ' || NEW.rejection_reason, 'Pengajuan peminjaman ditolak pengelola.')
        ELSE 'Status peminjaman inventaris Anda telah diperbarui.'
      END,
      '/workspace/inventory',
      'inventory_loan',
      NEW.id::text,
      NULL,
      ARRAY[NEW.borrower_id],
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6j. Meetings -> category 'workspace'
CREATE OR REPLACE FUNCTION app_private.notify_on_meeting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status IN ('planned', 'in_progress') THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      NEW.created_by,
      'workspace',
      'meeting_new:' || NEW.id::text,
      'Rapat Terjadwal: ' || NEW.title,
      format(
        'Tanggal %s WITA%s',
        to_char(NEW.meeting_date AT TIME ZONE 'Asia/Makassar', 'DD Mon YYYY HH24:MI'),
        CASE WHEN NEW.location IS NOT NULL THEN ' · ' || NEW.location ELSE '' END
      ),
      '/workspace/meetings',
      'meeting',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6k. Duty Shifts Visual Documentation -> category 'workspace'
CREATE OR REPLACE FUNCTION app_private.notify_on_duty_shift()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM app_private.enqueue_notifications(
      'all_active',
      COALESCE(NEW.created_by, auth.uid()),
      'workspace',
      'duty_new:' || NEW.id::text,
      'Dokumentasi Piket Baru: ' || COALESCE(NULLIF(NEW.title, ''), 'Piket Posko'),
      COALESCE(NULLIF(left(NEW.notes, 200), ''), 'Dokumentasi kegiatan piket posko baru telah ditambahkan.'),
      '/workspace/duty',
      'duty_shift',
      NEW.id::text,
      NULL,
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 6l. Reports & Reviews -> category 'approval'
CREATE OR REPLACE FUNCTION app_private.notify_on_report_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.submitted_by,
      'approval',
      'report_ver:' || NEW.id::text,
      format('Laporan Baru (Versi %s) Menunggu Review', NEW.version_number),
      'Versi terbaru laporan telah diunggah untuk ditinjau oleh DPL dan pengurus.',
      '/workspace/final-report',
      'report_version',
      NEW.id::text,
      ARRAY['dpl', 'ketua'],
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.notify_on_report_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM app_private.enqueue_notifications(
      'roles',
      NEW.reviewer_id,
      'approval',
      'report_review:' || NEW.id::text,
      'Hasil Review Laporan DPL',
      format('Keputusan peninjauan laporan: %s', NEW.decision),
      '/workspace/final-report',
      'report_review',
      NEW.id::text,
      ARRAY['ketua', 'sekretaris'],
      NULL,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Attach all triggers safely if target tables exist
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'announcements') THEN
    DROP TRIGGER IF EXISTS trg_notify_announcements ON public.announcements;
    CREATE TRIGGER trg_notify_announcements
      AFTER INSERT OR UPDATE ON public.announcements
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_announcement();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_events') THEN
    DROP TRIGGER IF EXISTS trg_notify_calendar_events ON public.calendar_events;
    CREATE TRIGGER trg_notify_calendar_events
      AFTER INSERT OR UPDATE ON public.calendar_events
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_calendar_event();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'task_assignees') THEN
    DROP TRIGGER IF EXISTS trg_notify_task_assignees ON public.task_assignees;
    CREATE TRIGGER trg_notify_task_assignees
      AFTER INSERT ON public.task_assignees
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_task_assignee();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tasks') THEN
    DROP TRIGGER IF EXISTS trg_notify_tasks_update ON public.tasks;
    CREATE TRIGGER trg_notify_tasks_update
      AFTER UPDATE ON public.tasks
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_task_update();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'work_programs') THEN
    DROP TRIGGER IF EXISTS trg_notify_work_programs ON public.work_programs;
    CREATE TRIGGER trg_notify_work_programs
      AFTER INSERT OR UPDATE ON public.work_programs
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_work_program();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'media_assets') THEN
    DROP TRIGGER IF EXISTS trg_notify_media_assets ON public.media_assets;
    CREATE TRIGGER trg_notify_media_assets
      AFTER INSERT OR UPDATE ON public.media_assets
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_media_asset();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'documents') THEN
    DROP TRIGGER IF EXISTS trg_notify_documents ON public.documents;
    CREATE TRIGGER trg_notify_documents
      AFTER INSERT OR UPDATE ON public.documents
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_document();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'survey_responses') THEN
    DROP TRIGGER IF EXISTS trg_notify_survey_responses ON public.survey_responses;
    CREATE TRIGGER trg_notify_survey_responses
      AFTER INSERT OR UPDATE ON public.survey_responses
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_survey_response();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'inventory_loans') THEN
    DROP TRIGGER IF EXISTS trg_notify_inventory_loans ON public.inventory_loans;
    CREATE TRIGGER trg_notify_inventory_loans
      AFTER INSERT OR UPDATE ON public.inventory_loans
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_inventory_loan();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'meetings') THEN
    DROP TRIGGER IF EXISTS trg_notify_meetings ON public.meetings;
    CREATE TRIGGER trg_notify_meetings
      AFTER INSERT ON public.meetings
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_meeting();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'duty_shifts') THEN
    DROP TRIGGER IF EXISTS trg_notify_duty_shifts ON public.duty_shifts;
    CREATE TRIGGER trg_notify_duty_shifts
      AFTER INSERT ON public.duty_shifts
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_duty_shift();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'report_versions') THEN
    DROP TRIGGER IF EXISTS trg_notify_report_versions ON public.report_versions;
    CREATE TRIGGER trg_notify_report_versions
      AFTER INSERT ON public.report_versions
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_report_version();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'report_reviews') THEN
    DROP TRIGGER IF EXISTS trg_notify_report_reviews ON public.report_reviews;
    CREATE TRIGGER trg_notify_report_reviews
      AFTER INSERT ON public.report_reviews
      FOR EACH ROW EXECUTE FUNCTION app_private.notify_on_report_review();
  END IF;
END $$;

COMMIT;
