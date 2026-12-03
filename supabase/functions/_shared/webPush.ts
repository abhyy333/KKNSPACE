const textEncoder = new TextEncoder()

export interface WebPushSubscriptionKeys {
  endpoint: string
  p256dh: string
  auth_secret: string
}

export interface WebPushPayload {
  title: string
  body: string
  url?: string
  category?: string
  notificationId?: string | null
  tag?: string
  icon?: string
  badge?: string
}

export interface WebPushSendResult {
  ok: boolean
  status: number
  shouldDeactivate: boolean
  error?: string
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/')
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  const binary = atob(normalized + padding)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const keyCopy = new Uint8Array(keyBytes)
  const dataCopy = new Uint8Array(data)
  const key = await crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, dataCopy)
  return new Uint8Array(sig)
}

async function importVapidPrivateKey(
  publicKeyB64: string,
  privateKeyB64: string
): Promise<CryptoKey> {
  const pubBytes = base64UrlDecode(publicKeyB64)
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY must be an uncompressed 65-byte P-256 EC key.')
  }
  const privBytes = base64UrlDecode(privateKeyB64)
  if (privBytes.length !== 32) {
    throw new Error('VAPID_PRIVATE_KEY must be a raw 32-byte P-256 EC private key.')
  }

  const x = base64UrlEncode(pubBytes.slice(1, 33))
  const y = base64UrlEncode(pubBytes.slice(33, 65))
  const d = base64UrlEncode(privBytes)

  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )
}

export async function createVapidAuthHeader(params: {
  endpoint: string
  subject: string
  publicKey: string
  privateKey: string
}): Promise<string> {
  const endpointUrl = new URL(params.endpoint)
  const audience = `${endpointUrl.protocol}//${endpointUrl.host}`
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60

  const headerB64 = base64UrlEncode(
    textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  )
  const payloadB64 = base64UrlEncode(
    textEncoder.encode(
      JSON.stringify({
        aud: audience,
        exp,
        sub: params.subject,
      })
    )
  )

  const signingInput = `${headerB64}.${payloadB64}`
  const signingKey = await importVapidPrivateKey(params.publicKey, params.privateKey)
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    textEncoder.encode(signingInput)
  )
  const signatureB64 = base64UrlEncode(new Uint8Array(sigBuf))
  const jwt = `${signingInput}.${signatureB64}`
  return `vapid t=${jwt}, k=${params.publicKey.trim()}`
}

export async function encryptWebPushPayload(
  subscription: Pick<WebPushSubscriptionKeys, 'p256dh' | 'auth_secret'>,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(subscription.p256dh)
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh public key.')
  }
  const authSecret = base64UrlDecode(subscription.auth_secret)
  if (authSecret.length < 16) {
    throw new Error('Invalid subscription auth secret.')
  }

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )

  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey)
  )
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  )

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  )

  const salt = crypto.getRandomValues(new Uint8Array(16))

  // RFC 8291 key derivation (aes128gcm)
  const prkKey = await hmacSha256(authSecret, ecdhSecret)
  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  )
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])))

  const prk = await hmacSha256(salt, ikm)
  const cek = (
    await hmacSha256(
      prk,
      concatBytes(textEncoder.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([0x01]))
    )
  ).slice(0, 16)
  const nonce = (
    await hmacSha256(
      prk,
      concatBytes(textEncoder.encode('Content-Encoding: nonce\0'), new Uint8Array([0x01]))
    )
  ).slice(0, 12)

  // RFC 8188 single-record padding delimiter 0x02
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([0x02]))

  const cekKey = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(cek),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  )
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: new Uint8Array(nonce), tagLength: 128 },
      cekKey,
      new Uint8Array(paddedPlaintext)
    )
  )

  // RFC 8188 86-byte content header: salt(16) || rs(4 BE = 4096) || idlen(1 = 65) || keyid(65)
  const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.length)
  header.set(salt, 0)
  const view = new DataView(header.buffer)
  view.setUint32(16, 4096, false)
  header[20] = asPublicBytes.length
  header.set(asPublicBytes, 21)

  return concatBytes(header, ciphertext)
}

export async function sendWebPushNotification(params: {
  subscription: WebPushSubscriptionKeys
  payload: WebPushPayload
  vapidPublicKey: string
  vapidPrivateKey: string
  vapidSubject: string
}): Promise<WebPushSendResult> {
  const endpoint = params.subscription.endpoint.trim()
  if (!endpoint.startsWith('https://')) {
    return {
      ok: false,
      status: 400,
      shouldDeactivate: true,
      error: 'Endpoint Web Push tidak menggunakan HTTPS.',
    }
  }

  const authHeader = await createVapidAuthHeader({
    endpoint,
    subject: params.vapidSubject,
    publicKey: params.vapidPublicKey,
    privateKey: params.vapidPrivateKey,
  })

  const plaintext = textEncoder.encode(JSON.stringify(params.payload))
  const encryptedBody = await encryptWebPushPayload(params.subscription, plaintext)

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      TTL: '86400',
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      Urgency: 'normal',
    },
    body: new Uint8Array(encryptedBody),
  })

  if (response.ok) {
    return { ok: true, status: response.status, shouldDeactivate: false }
  }

  const errText = await response.text().catch(() => '')
  const shouldDeactivate = response.status === 404 || response.status === 410
  return {
    ok: false,
    status: response.status,
    shouldDeactivate,
    error: `HTTP ${response.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`,
  }
}
