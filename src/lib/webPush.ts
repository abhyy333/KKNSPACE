import type { PushPlatform } from '@/types/database'
import {
  fetchVapidPublicKey,
  saveMyPushSubscription,
  unsubscribeMyPushSubscriptionByEndpoint,
  updateMyNotificationPreferences,
} from '@/services/notificationsApi'

export interface PushCapabilityReport {
  supported: boolean
  isSecureContext: boolean
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotificationApi: boolean
  isIos: boolean
  isStandalonePwa: boolean
  requiresIosHomeScreenInstall: boolean
  permission: NotificationPermission | 'unsupported'
  reason: string | null
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration> | null = null

export function detectPushCapabilities(): PushCapabilityReport {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      hasServiceWorker: false,
      hasPushManager: false,
      hasNotificationApi: false,
      isIos: false,
      isStandalonePwa: false,
      requiresIosHomeScreenInstall: false,
      permission: 'unsupported',
      reason: 'Lingkungan browser tidak tersedia.',
    }
  }

  const ua = navigator.userAgent || ''
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  const isStandalonePwa = Boolean(navStandalone || displayStandalone)

  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  const secure = Boolean(window.isSecureContext || isLocalhost)

  const hasServiceWorker = 'serviceWorker' in navigator
  const hasPushManager = 'PushManager' in window
  const hasNotificationApi = 'Notification' in window

  const requiresIosHomeScreenInstall = isIos && !isStandalonePwa

  let reason: string | null = null
  if (!secure) {
    reason = 'Web Push memerlukan koneksi HTTPS yang aman.'
  } else if (requiresIosHomeScreenInstall) {
    reason =
      'Di iPhone/iPad, tambahkan KKN SPACE ke Layar Utama (Add to Home Screen) terlebih dahulu agar Web Push dapat diaktifkan.'
  } else if (!hasServiceWorker || !hasPushManager || !hasNotificationApi) {
    reason = 'Browser atau perangkat ini belum mendukung Web Push Notification.'
  }

  const supported =
    secure && !requiresIosHomeScreenInstall && hasServiceWorker && hasPushManager && hasNotificationApi

  return {
    supported,
    isSecureContext: secure,
    hasServiceWorker,
    hasPushManager,
    hasNotificationApi,
    isIos,
    isStandalonePwa,
    requiresIosHomeScreenInstall,
    permission: hasNotificationApi ? Notification.permission : 'unsupported',
    reason,
  }
}

export function detectDeviceMetadata(): {
  platform: PushPlatform
  deviceLabel: string
  userAgent: string
} {
  if (typeof navigator === 'undefined') {
    return { platform: 'unknown', deviceLabel: 'Perangkat Web', userAgent: '' }
  }

  const ua = navigator.userAgent || ''
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isAndroid = /Android/i.test(ua)

  let browser = 'Browser'
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge'
  else if (/CriOS\//i.test(ua)) browser = 'Chrome iOS'
  else if (/FxiOS\//i.test(ua)) browser = 'Firefox iOS'
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox'
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Google Chrome'
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari'

  let os = 'Desktop'
  let platform: PushPlatform = 'desktop'
  if (isIos) {
    platform = 'ios'
    os = /iPad/.test(ua) ? 'iPad (PWA)' : 'iPhone (PWA)'
  } else if (isAndroid) {
    platform = 'android'
    os = 'Android'
  } else if (/Windows/i.test(ua)) {
    os = 'Windows'
  } else if (/Mac OS X/i.test(ua)) {
    os = 'macOS'
  } else if (/Linux/i.test(ua)) {
    os = 'Linux'
  }

  return {
    platform,
    deviceLabel: `${browser} di ${os}`,
    userAgent: ua.slice(0, 280),
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('Browser tidak mendukung Service Worker.')
  }

  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(async (reg) => {
        await navigator.serviceWorker.ready
        return reg
      })
      .catch((err) => {
        swRegistrationPromise = null
        throw err
      })
  }

  return swRegistrationPromise
}

export async function getCurrentBrowserPushSubscription(): Promise<PushSubscription | null> {
  const cap = detectPushCapabilities()
  if (!cap.hasServiceWorker || !cap.hasPushManager || !cap.isSecureContext) {
    return null
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration('/')
    if (!registration) return null
    return await registration.pushManager.getSubscription()
  } catch {
    return null
  }
}

export async function enableDevicePushNotifications(): Promise<{
  subscriptionId: string
  endpoint: string
}> {
  const cap = detectPushCapabilities()
  if (!cap.supported) {
    throw new Error(cap.reason || 'Perangkat atau browser tidak mendukung Web Push.')
  }

  // Step 1: Request permission strictly inside this user-initiated click
  let permission = Notification.permission
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(`[Izin Notifikasi] Gagal meminta izin browser: ${msg}`)
    }
  }

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? '[Izin Notifikasi] Izin notifikasi ditolak di browser. Ubah izin situs ini ke "Izinkan" di pengaturan browser Anda.'
        : '[Izin Notifikasi] Izin notifikasi belum diberikan.'
    )
  }

  // Step 2: Fetch VAPID public key from server
  let vapidPublicKey = ''
  try {
    const vapidInfo = await fetchVapidPublicKey()
    if (!vapidInfo.configured || !vapidInfo.publicKey) {
      throw new Error(
        'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY belum dikonfigurasi pada Edge Function Secrets Supabase.'
      )
    }
    vapidPublicKey = vapidInfo.publicKey
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`[Ambil VAPID Key] ${msg}`)
  }

  // Step 3: Register unified Service Worker (/sw.js)
  let registration: ServiceWorkerRegistration
  try {
    registration = await registerAppServiceWorker()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`[Service Worker] Gagal mendaftarkan /sw.js: ${msg}`)
  }

  // Step 4: Create or reuse PushSubscription cleanly
  let subscription: PushSubscription | null = null
  try {
    subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey)
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: new Uint8Array(applicationServerKey),
      })
    }
  } catch (err) {
    // Handle VAPID key mismatch on stale browser subscription by recreating once
    if (err instanceof DOMException && err.name === 'InvalidStateError' && subscription) {
      try {
        await subscription.unsubscribe()
        const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey)
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: new Uint8Array(applicationServerKey),
        })
      } catch (retryErr) {
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr)
        throw new Error(`[Push Subscription] Gagal memperbarui subscription perangkat: ${msg}`)
      }
    } else {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(`[Push Subscription] Gagal membuat subscription di browser: ${msg}`)
    }
  }

  const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'))
  const authSecret = arrayBufferToBase64Url(subscription.getKey('auth'))

  if (!subscription.endpoint || !p256dh || !authSecret) {
    throw new Error('[Push Subscription] Browser gagal menghasilkan kunci enkripsi subscription yang valid.')
  }

  // Step 5: Persist subscription to Supabase
  try {
    const deviceMeta = detectDeviceMetadata()
    const subscriptionId = await saveMyPushSubscription({
      endpoint: subscription.endpoint,
      p256dh,
      authSecret,
      deviceLabel: deviceMeta.deviceLabel,
      platform: deviceMeta.platform,
      userAgent: deviceMeta.userAgent,
    })

    return {
      subscriptionId,
      endpoint: subscription.endpoint,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`[Simpan Subscription] ${msg}`)
  }
}

export async function unsubscribeBrowserPushOnly(): Promise<string | null> {
  const existing = await getCurrentBrowserPushSubscription()
  if (!existing) return null
  const endpoint = existing.endpoint
  await existing.unsubscribe()
  return endpoint
}

export async function disableGlobalPushPreference(): Promise<void> {
  await updateMyNotificationPreferences({ push_enabled: false })
}

export async function cleanupDevicePushOnLogout(): Promise<void> {
  try {
    const existing = await getCurrentBrowserPushSubscription()
    if (!existing) return

    if (existing.endpoint) {
      await Promise.race([
        unsubscribeMyPushSubscriptionByEndpoint(existing.endpoint).catch(() => false),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ])
    }

    await existing.unsubscribe().catch(() => false)
  } catch {
    // Non-blocking best-effort cleanup so sign-out never stalls
  }
}
