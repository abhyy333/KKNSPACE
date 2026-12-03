import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { getSupabaseAdmin, requireAuthenticatedUser } from '../_shared/supabaseAdmin.ts'
import { sendWebPushNotification } from '../_shared/webPush.ts'

interface NotificationRow {
  id: string
  user_id: string
  actor_id: string | null
  category: 'agenda' | 'announcement' | 'task' | 'approval' | 'workspace'
  title: string
  body: string
  action_url: string
  created_at: string
}

interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth_secret: string
  device_label: string | null
  platform: string
  is_active: boolean
}

interface NotificationPrefRow {
  user_id: string
  push_enabled: boolean
  category_agenda: boolean
  category_announcement: boolean
  category_task: boolean
  category_approval: boolean
  category_workspace: boolean
}

function isCategoryAllowed(
  pref: NotificationPrefRow | undefined,
  category: NotificationRow['category']
): boolean {
  if (!pref || !pref.push_enabled) return false
  switch (category) {
    case 'agenda':
      return pref.category_agenda
    case 'announcement':
      return pref.category_announcement
    case 'task':
      return pref.category_task
    case 'approval':
      return pref.category_approval
    case 'workspace':
      return pref.category_workspace
    default:
      return true
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405)
  }

  try {
    const supabaseAdmin = getSupabaseAdmin()
    const authHeader = (req.headers.get('authorization') || req.headers.get('Authorization') || '').trim()
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim()
    const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim()
    const isServiceRoleCall = Boolean(serviceRoleKey && bearerToken && bearerToken === serviceRoleKey)

    let caller: { id: string; email?: string } | null = null
    let isSuperAdmin = false

    if (!isServiceRoleCall) {
      caller = await requireAuthenticatedUser(req, supabaseAdmin)

      // Verify caller has active workspace access
      const [profileRes, adminRes, membershipRes] = await Promise.all([
        supabaseAdmin.from('profiles').select('is_active').eq('id', caller.id).maybeSingle(),
        supabaseAdmin.from('system_admins').select('user_id').eq('user_id', caller.id).maybeSingle(),
        supabaseAdmin
          .from('memberships')
          .select('role, status')
          .eq('user_id', caller.id)
          .eq('status', 'active')
          .maybeSingle(),
      ])

      if (profileRes.data && profileRes.data.is_active === false) {
        return errorResponse('Forbidden: Akun Anda sedang dinonaktifkan.', 403)
      }

      isSuperAdmin = Boolean(adminRes.data)
      const isActiveMember = Boolean(membershipRes.data)

      if (!isSuperAdmin && !isActiveMember) {
        return errorResponse('Forbidden: Akses workspace aktif diperlukan.', 403)
      }
    }

    const body = await req.json().catch(() => ({}))
    const webhookRecordId =
      body &&
      typeof body === 'object' &&
      body.type === 'INSERT' &&
      body.table === 'notifications' &&
      body.record &&
      typeof body.record.id === 'string'
        ? body.record.id
        : null
    const action = typeof body.action === 'string' ? body.action.trim() : 'dispatch_pending'

    const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim()
    const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim()
    const vapidSubject = (
      Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@kknspace.vercel.app'
    ).trim()

    if (!vapidPublicKey || !vapidPrivateKey) {
      return errorResponse(
        'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY belum dikonfigurasi pada Edge Function Secrets Supabase.',
        503,
        'VAPID_NOT_CONFIGURED'
      )
    }

    if (action === 'get_public_key') {
      return jsonResponse({
        configured: true,
        publicKey: vapidPublicKey,
      })
    }

    // Action: Send a real test notification to caller's active devices
    if (action === 'send_test') {
      if (!caller) {
        return errorResponse('send_test memerlukan sesi user terautentikasi.', 400)
      }
      const eventKey = `test_push:${caller.id}:${Date.now()}`
      const { data: insertedNotif, error: insertErr } = await supabaseAdmin
        .from('notifications')
        .insert({
          user_id: caller.id,
          actor_id: caller.id,
          category: 'workspace',
          event_key: eventKey,
          title: 'Uji Notifikasi Perangkat Berhasil',
          body: 'Perangkat ini siap menerima notifikasi KKN SPACE secara real-time meskipun tab sedang ditutup.',
          action_url: '/workspace/profile',
          entity_type: 'push_test',
          entity_id: caller.id,
          push_status: 'sending',
        })
        .select('id, user_id, actor_id, category, title, body, action_url, created_at')
        .single()

      if (insertErr || !insertedNotif) {
        return errorResponse(
          `Gagal membuat catatan notifikasi uji: ${insertErr?.message || 'Unknown error'}`,
          500
        )
      }

      const { data: subs, error: subsErr } = await supabaseAdmin
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth_secret, device_label, platform, is_active')
        .eq('user_id', caller.id)
        .eq('is_active', true)

      if (subsErr) {
        return errorResponse(`Gagal membaca subscription perangkat: ${subsErr.message}`, 500)
      }

      const activeSubs = (subs as PushSubscriptionRow[]) ?? []
      if (activeSubs.length === 0) {
        await supabaseAdmin
          .from('notifications')
          .update({ push_status: 'skipped' })
          .eq('id', insertedNotif.id)
        return jsonResponse({
          ok: true,
          configured: true,
          sent: 0,
          failed: 0,
          message: 'Tidak ada perangkat aktif terdaftar untuk akun Anda.',
        })
      }

      let sent = 0
      let failed = 0
      let deactivated = 0
      const errors: string[] = []

      for (const sub of activeSubs) {
        const res = await sendWebPushNotification({
          subscription: sub,
          payload: {
            title: insertedNotif.title,
            body: insertedNotif.body,
            url: insertedNotif.action_url,
            category: insertedNotif.category,
            notificationId: insertedNotif.id,
            tag: `kkn-test-${insertedNotif.id}`,
          },
          vapidPublicKey,
          vapidPrivateKey,
          vapidSubject,
        })

        if (res.ok) {
          sent++
          await supabaseAdmin
            .from('push_subscriptions')
            .update({ last_used_at: new Date().toISOString(), last_error: null })
            .eq('id', sub.id)
        } else {
          failed++
          if (res.error) errors.push(res.error)
          await supabaseAdmin
            .from('push_subscriptions')
            .update({
              is_active: res.shouldDeactivate ? false : sub.is_active,
              last_error: res.error || 'Push delivery failed',
              updated_at: new Date().toISOString(),
            })
            .eq('id', sub.id)
          if (res.shouldDeactivate) deactivated++
        }
      }

      await supabaseAdmin
        .from('notifications')
        .update({
          push_status: sent > 0 ? 'sent' : 'failed',
          push_sent_at: sent > 0 ? new Date().toISOString() : null,
        })
        .eq('id', insertedNotif.id)

      return jsonResponse({
        ok: true,
        configured: true,
        sent,
        failed,
        deactivated,
        errors: errors.slice(0, 3),
      })
    }

    // Action: Dispatch pending notifications triggered by caller (or any pending for Super Admin / recipient)
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString()

    // Mark stale pending notifications older than 15m as skipped to avoid delayed spam
    await supabaseAdmin
      .from('notifications')
      .update({ push_status: 'skipped' })
      .eq('push_status', 'pending')
      .lt('created_at', fifteenMinutesAgo)

    let pendingQuery = supabaseAdmin
      .from('notifications')
      .select('id, user_id, actor_id, category, title, body, action_url, created_at')
      .eq('push_status', 'pending')
      .gte('created_at', fifteenMinutesAgo)
      .order('created_at', { ascending: true })
      .limit(50)

    if (webhookRecordId) {
      pendingQuery = pendingQuery.eq('id', webhookRecordId)
    }

    if (!isServiceRoleCall && !isSuperAdmin && caller) {
      pendingQuery = pendingQuery.or(`actor_id.eq.${caller.id},user_id.eq.${caller.id}`)
    }

    const { data: candidates, error: candErr } = await pendingQuery
    if (candErr) {
      return errorResponse(`Gagal membaca antrean notifikasi: ${candErr.message}`, 500)
    }

    const candidateRows = (candidates as NotificationRow[]) ?? []
    if (candidateRows.length === 0) {
      return jsonResponse({ ok: true, configured: true, processed: 0, sent: 0 })
    }

    // Atomically claim pending rows to prevent duplicate delivery under concurrent requests
    const candidateIds = candidateRows.map((c) => c.id)
    const { data: claimedRows, error: claimErr } = await supabaseAdmin
      .from('notifications')
      .update({ push_status: 'sending' })
      .in('id', candidateIds)
      .eq('push_status', 'pending')
      .select('id, user_id, actor_id, category, title, body, action_url, created_at')

    if (claimErr) {
      return errorResponse(`Gagal mengunci antrean push: ${claimErr.message}`, 500)
    }

    const notificationsToSend = (claimedRows as NotificationRow[]) ?? []
    if (notificationsToSend.length === 0) {
      return jsonResponse({ ok: true, configured: true, processed: 0, sent: 0 })
    }

    const recipientIds = Array.from(new Set(notificationsToSend.map((n) => n.user_id)))

    const [prefsRes, subsRes] = await Promise.all([
      supabaseAdmin
        .from('notification_preferences')
        .select(
          'user_id, push_enabled, category_agenda, category_announcement, category_task, category_approval, category_workspace'
        )
        .in('user_id', recipientIds),
      supabaseAdmin
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth_secret, device_label, platform, is_active')
        .in('user_id', recipientIds)
        .eq('is_active', true),
    ])

    const prefMap = new Map<string, NotificationPrefRow>()
    for (const p of (prefsRes.data as NotificationPrefRow[]) ?? []) {
      prefMap.set(p.user_id, p)
    }

    const subMap = new Map<string, PushSubscriptionRow[]>()
    for (const s of (subsRes.data as PushSubscriptionRow[]) ?? []) {
      const list = subMap.get(s.user_id) || []
      list.push(s)
      subMap.set(s.user_id, list)
    }

    let totalSent = 0
    let totalFailed = 0
    let totalSkipped = 0

    for (const notif of notificationsToSend) {
      const pref = prefMap.get(notif.user_id)
      const userSubs = subMap.get(notif.user_id) || []

      if (!isCategoryAllowed(pref, notif.category) || userSubs.length === 0) {
        totalSkipped++
        await supabaseAdmin
          .from('notifications')
          .update({ push_status: 'skipped' })
          .eq('id', notif.id)
        continue
      }

      let deliveredForNotif = 0
      for (const sub of userSubs) {
        if (!sub.is_active) continue
        const res = await sendWebPushNotification({
          subscription: sub,
          payload: {
            title: notif.title,
            body: notif.body,
            url: notif.action_url,
            category: notif.category,
            notificationId: notif.id,
            tag: `kkn-${notif.id}`,
          },
          vapidPublicKey,
          vapidPrivateKey,
          vapidSubject,
        })

        if (res.ok) {
          deliveredForNotif++
          totalSent++
          await supabaseAdmin
            .from('push_subscriptions')
            .update({ last_used_at: new Date().toISOString(), last_error: null })
            .eq('id', sub.id)
        } else {
          totalFailed++
          if (res.shouldDeactivate) {
            sub.is_active = false
          }
          await supabaseAdmin
            .from('push_subscriptions')
            .update({
              is_active: res.shouldDeactivate ? false : sub.is_active,
              last_error: res.error || 'Push error',
              updated_at: new Date().toISOString(),
            })
            .eq('id', sub.id)
        }
      }

      await supabaseAdmin
        .from('notifications')
        .update({
          push_status: deliveredForNotif > 0 ? 'sent' : 'failed',
          push_sent_at: deliveredForNotif > 0 ? new Date().toISOString() : null,
        })
        .eq('id', notif.id)
    }

    // Prune long-inactive/expired subscriptions (>30 days) so stale endpoints do not accumulate
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    await supabaseAdmin
      .from('push_subscriptions')
      .delete()
      .eq('is_active', false)
      .lt('updated_at', thirtyDaysAgo)

    return jsonResponse({
      ok: true,
      configured: true,
      processed: notificationsToSend.length,
      sent: totalSent,
      skipped: totalSkipped,
      failed: totalFailed,
    })
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500
    const message =
      typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: string }).message)
        : 'Internal server error'
    return errorResponse(message, status)
  }
})
