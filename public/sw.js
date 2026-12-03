/* KKN SPACE Service Worker — Web Push & Navigation Handler */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function sanitizeTargetPath(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return '/workspace'
  }
  const trimmed = rawUrl.trim()
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed, self.location.origin)
    if (parsed.origin === self.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`
    }
  } catch {
    // Ignore malformed URLs and fall back safely
  }
  return '/workspace'
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Notifikasi KKN SPACE',
    body: 'Ada pembaruan terbaru di workspace KKN SPACE.',
    url: '/workspace',
    category: 'workspace',
    notificationId: null,
    tag: undefined,
    icon: '/brand/pwa-192.png',
    badge: '/brand/favicon-32x32.png',
  }

  if (event.data) {
    try {
      const parsed = event.data.json()
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
          url: sanitizeTargetPath(parsed.url || (parsed.data && parsed.data.url)),
          notificationId:
            parsed.notificationId || (parsed.data && parsed.data.notificationId) || null,
          category: parsed.category || (parsed.data && parsed.data.category) || 'workspace',
        }
      }
    } catch {
      const text = event.data.text()
      if (text) {
        payload.body = text
      }
    }
  }

  const notificationOptions = {
    body: payload.body,
    icon: payload.icon || '/brand/pwa-192.png',
    badge: payload.badge || '/brand/favicon-32x32.png',
    tag: payload.tag || (payload.notificationId ? `kkn-${payload.notificationId}` : undefined),
    renotify: false,
    data: {
      url: payload.url,
      notificationId: payload.notificationId,
      category: payload.category,
    },
  }

  const broadcastAndShow = async () => {
    await self.registration.showNotification(payload.title, notificationOptions)
    const clientList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })
    for (const client of clientList) {
      client.postMessage({
        type: 'KKN_PUSH_RECEIVED',
        notificationId: payload.notificationId,
        category: payload.category,
      })
    }
  }

  event.waitUntil(broadcastAndShow())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const data = event.notification.data || {}
  const targetPath = sanitizeTargetPath(data.url)
  const targetAbsoluteUrl = new URL(targetPath, self.location.origin).href

  const handleOpen = async () => {
    const clientList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })

    for (const client of clientList) {
      if (client.url && client.url.startsWith(self.location.origin)) {
        await client.focus()
        if ('navigate' in client) {
          try {
            await client.navigate(targetAbsoluteUrl)
          } catch {
            client.postMessage({
              type: 'KKN_NAVIGATE',
              url: targetPath,
              notificationId: data.notificationId || null,
            })
          }
        } else {
          client.postMessage({
            type: 'KKN_NAVIGATE',
            url: targetPath,
            notificationId: data.notificationId || null,
          })
        }
        return
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(targetAbsoluteUrl)
    }
  }

  event.waitUntil(handleOpen())
})
