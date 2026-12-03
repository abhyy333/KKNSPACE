import { supabase } from '@/lib/supabase'
import { env } from '@/lib/env'
import type {
  NotificationCategory,
  NotificationPreferences,
  PushSubscriptionRecord,
  WorkspaceNotification,
} from '@/types/database'

const DEFAULT_PREF_FLAGS = {
  push_enabled: false,
  category_agenda: true,
  category_announcement: true,
  category_task: true,
  category_approval: true,
  category_workspace: true,
}

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationCategory,
  { label: string; description: string }
> = {
  agenda: {
    label: 'Agenda & Jadwal Kegiatan',
    description: 'Agenda kegiatan baru, perubahan jam/lokasi, atau penundaan jadwal.',
  },
  announcement: {
    label: 'Pengumuman Penting',
    description: 'Pengumuman resmi yang dipublikasikan oleh Ketua, Sekretaris, atau DPL.',
  },
  task: {
    label: 'Tugas & Deadline Proker',
    description: 'Penugasan baru, perubahan status tugas, dan pengingat batas waktu.',
  },
  approval: {
    label: 'Persetujuan & Review',
    description: 'Permintaan review dokumentasi, dokumen, survei, peminjaman barang, atau laporan.',
  },
  workspace: {
    label: 'Aktivitas Workspace',
    description: 'Rapat baru, publikasi program kerja, dan dokumentasi piket posko.',
  },
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.')
  }
  return data.session.access_token
}

async function invokeWebPushFunction<T = Record<string, unknown>>(
  functionName: 'web-push-config' | 'web-push-dispatch',
  body?: Record<string, unknown>,
  options?: { keepalive?: boolean; method?: 'GET' | 'POST' }
): Promise<T> {
  const token = await getAccessToken()
  const url = `${env.VITE_SUPABASE_URL}/functions/v1/${functionName}`
  const method = options?.method ?? 'POST'

  let res: Response
  try {
    res = await fetch(url, {
      method,
      keepalive: options?.keepalive ?? false,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
    })
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Gagal terhubung ke server Supabase (${functionName}) karena kendala jaringan atau CORS preflight. Detail: ${rawMsg}`
    )
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string
    message?: string
    code?: string
  }

  if (!res.ok) {
    if (res.status === 404 || payload.code === 'NOT_FOUND') {
      throw new Error(
        `Edge Function '${functionName}' belum di-deploy ke Supabase (HTTP 404).`
      )
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        payload.error ||
          payload.message ||
          `Akses ke layanan notifikasi ditolak (HTTP ${res.status}). Pastikan Anda masuk dengan akun anggota aktif.`
      )
    }
    if (res.status === 503 || payload.code === 'VAPID_NOT_CONFIGURED') {
      throw new Error(
        payload.error ||
          payload.message ||
          'Konfigurasi VAPID server belum lengkap pada Edge Function Secrets Supabase (HTTP 503).'
      )
    }
    throw new Error(
      payload.error ||
        payload.message ||
        `Gagal memanggil layanan notifikasi '${functionName}' (HTTP ${res.status}).`
    )
  }

  return payload as T
}

export async function fetchMyNotifications(limit = 40): Promise<WorkspaceNotification[]> {
  const { data: authData } = await supabase.auth.getUser()
  if (!authData.user) return []

  const { data, error } = await supabase
    .from('notifications')
    .select(
      'id, user_id, actor_id, category, event_key, title, body, action_url, entity_type, entity_id, metadata, is_read, read_at, push_status, push_sent_at, created_at'
    )
    .eq('user_id', authData.user.id)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    // Gracefully fall back if migration hasn't been applied to remote database yet
    if (error.code === '42P01' || error.message.includes('does not exist')) {
      return []
    }
    throw new Error(`Gagal memuat notifikasi: ${error.message}`)
  }

  return (data as WorkspaceNotification[]) ?? []
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_notification_read', {
    p_notification_id: notificationId,
  })

  if (error) {
    throw new Error(`Gagal menandai notifikasi dibaca: ${error.message}`)
  }
}

export async function markAllNotificationsRead(): Promise<number> {
  const { data, error } = await supabase.rpc('mark_all_notifications_read')

  if (error) {
    throw new Error(`Gagal menandai semua notifikasi dibaca: ${error.message}`)
  }

  return typeof data === 'number' ? data : 0
}

export async function syncMyTaskDeadlineNotifications(): Promise<number> {
  const { data, error } = await supabase.rpc('sync_task_deadline_notifications')
  if (error) {
    return 0
  }
  return typeof data === 'number' ? data : 0
}

export async function fetchMyNotificationPreferences(): Promise<NotificationPreferences> {
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) {
    throw new Error('Sesi login tidak ditemukan.')
  }

  const { data, error } = await supabase
    .from('notification_preferences')
    .select(
      'user_id, push_enabled, category_agenda, category_announcement, category_task, category_approval, category_workspace, updated_at'
    )
    .eq('user_id', authData.user.id)
    .maybeSingle()

  if (error) {
    throw new Error(`Gagal memuat preferensi notifikasi: ${error.message}`)
  }

  if (data) {
    return data as NotificationPreferences
  }

  return {
    user_id: authData.user.id,
    ...DEFAULT_PREF_FLAGS,
    updated_at: new Date().toISOString(),
  }
}

export async function updateMyNotificationPreferences(
  patch: Partial<
    Pick<
      NotificationPreferences,
      | 'push_enabled'
      | 'category_agenda'
      | 'category_announcement'
      | 'category_task'
      | 'category_approval'
      | 'category_workspace'
    >
  >
): Promise<NotificationPreferences> {
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) {
    throw new Error('Sesi login tidak ditemukan.')
  }

  const existing = await fetchMyNotificationPreferences()
  const payload = {
    user_id: authData.user.id,
    push_enabled: patch.push_enabled ?? existing.push_enabled,
    category_agenda: patch.category_agenda ?? existing.category_agenda,
    category_announcement: patch.category_announcement ?? existing.category_announcement,
    category_task: patch.category_task ?? existing.category_task,
    category_approval: patch.category_approval ?? existing.category_approval,
    category_workspace: patch.category_workspace ?? existing.category_workspace,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('notification_preferences')
    .upsert(payload, { onConflict: 'user_id' })
    .select(
      'user_id, push_enabled, category_agenda, category_announcement, category_task, category_approval, category_workspace, updated_at'
    )
    .single()

  if (error || !data) {
    throw new Error(`Gagal menyimpan preferensi notifikasi: ${error?.message || 'Unknown error'}`)
  }

  return data as NotificationPreferences
}

export async function fetchMyPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) {
    throw new Error('Sesi login tidak ditemukan.')
  }

  const { data, error } = await supabase
    .from('push_subscriptions')
    .select(
      'id, user_id, endpoint, device_label, platform, user_agent, is_active, last_used_at, last_error, created_at, updated_at'
    )
    .eq('user_id', authData.user.id)
    .order('updated_at', { ascending: false })

  if (error) {
    throw new Error(`Gagal memuat daftar perangkat notifikasi: ${error.message}`)
  }

  return (data as PushSubscriptionRecord[]) ?? []
}

export async function saveMyPushSubscription(params: {
  endpoint: string
  p256dh: string
  authSecret: string
  deviceLabel: string
  platform: 'desktop' | 'android' | 'ios' | 'unknown'
  userAgent: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('upsert_my_push_subscription', {
    p_endpoint: params.endpoint,
    p_p256dh: params.p256dh,
    p_auth_secret: params.authSecret,
    p_device_label: params.deviceLabel,
    p_platform: params.platform,
    p_user_agent: params.userAgent,
  })

  if (error || !data) {
    if (error?.code === 'PGRST202' || error?.code === '42883' || error?.message?.includes('schema cache')) {
      throw new Error(
        'Fungsi database Web Push (upsert_my_push_subscription) belum tersedia. Pastikan migrasi database notifikasi sudah diterapkan di Supabase.'
      )
    }
    if (error?.code === '42501') {
      throw new Error(
        error.message ||
          'Endpoint perangkat ini masih terhubung ke akun lain. Keluar dari akun sebelumnya atau reset izin notifikasi browser terlebih dahulu.'
      )
    }
    throw new Error(`Gagal mendaftarkan perangkat ke server: ${error?.message || 'Unknown error'}`)
  }

  return String(data)
}

export async function unsubscribeMyPushSubscriptionByEndpoint(endpoint: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('unsubscribe_my_push_subscription', {
    p_endpoint: endpoint,
  })

  if (error) {
    throw new Error(`Gagal melepas subscription perangkat: ${error.message}`)
  }

  return Boolean(data)
}

export async function setPushSubscriptionActive(
  subscriptionId: string,
  isActive: boolean
): Promise<void> {
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) {
    throw new Error('Sesi login tidak ditemukan.')
  }

  const { error } = await supabase
    .from('push_subscriptions')
    .update({
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', subscriptionId)
    .eq('user_id', authData.user.id)

  if (error) {
    throw new Error(`Gagal memperbarui status perangkat: ${error.message}`)
  }
}

export async function deletePushSubscription(subscriptionId: string): Promise<void> {
  const { data: authData, error: authErr } = await supabase.auth.getUser()
  if (authErr || !authData.user) {
    throw new Error('Sesi login tidak ditemukan.')
  }

  const { error } = await supabase
    .from('push_subscriptions')
    .delete()
    .eq('id', subscriptionId)
    .eq('user_id', authData.user.id)

  if (error) {
    throw new Error(`Gagal menghapus perangkat notifikasi: ${error.message}`)
  }
}

export async function fetchVapidPublicKey(): Promise<{
  configured: boolean
  publicKey: string | null
}> {
  return invokeWebPushFunction<{ configured: boolean; publicKey: string | null }>(
    'web-push-config',
    undefined,
    { method: 'GET' }
  )
}

export async function sendTestDevicePushNotification(): Promise<{
  ok: boolean
  configured: boolean
  sent: number
  failed: number
  deactivated?: number
  message?: string
  errors?: string[]
}> {
  return invokeWebPushFunction('web-push-dispatch', {
    action: 'send_test',
  })
}

export async function dispatchPendingPushNotifications(): Promise<void> {
  try {
    await invokeWebPushFunction(
      'web-push-dispatch',
      { action: 'dispatch_pending' },
      { keepalive: true }
    )
  } catch {
    // Non-blocking best-effort dispatch; notifications remain persisted in notification center
  }
}
