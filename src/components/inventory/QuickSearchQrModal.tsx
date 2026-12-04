import React, { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  SwitchCamera,
} from 'lucide-react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { InventoryItem, InventoryItemStatus, InventoryOwnershipType } from '@/types/database'

interface OwnershipMetaItem {
  label: string
  badgeClass: string
}

interface StatusMetaItem {
  label: string
}

const CONDITION_LABELS: Record<string, string> = {
  good: 'Baik',
  minor_damage: 'Rusak Ringan',
  heavy_damage: 'Rusak Berat',
  lost: 'Hilang',
  baik: 'Baik',
  rusak_ringan: 'Rusak Ringan',
  rusak_berat: 'Rusak Berat',
  hilang: 'Hilang',
}

export interface QuickSearchQrModalProps {
  open: boolean
  onClose: () => void
  items: InventoryItem[]
  photoUrls: Record<string, string>
  ownershipMeta: Record<InventoryOwnershipType, OwnershipMetaItem>
  statusMeta: Record<InventoryItemStatus, StatusMetaItem>
  onOpenGallery: (item: InventoryItem) => void
}

type ScanMode = 'camera' | 'manual'

type CameraPhase =
  | 'idle'
  | 'requesting_permission'
  | 'connecting'
  | 'ready'
  | 'scanning'
  | 'detected'
  | 'error'

const PHASE_BADGE_META: Record<
  Exclude<CameraPhase, 'idle'>,
  { label: string; dotClass: string }
> = {
  requesting_permission: { label: 'Meminta Izin Kamera', dotClass: 'bg-amber-400' },
  connecting: { label: 'Menghubungkan Kamera', dotClass: 'bg-amber-400' },
  ready: { label: 'Kamera Siap', dotClass: 'bg-emerald-400' },
  scanning: { label: 'Memindai QR', dotClass: 'bg-emerald-400' },
  detected: { label: 'QR Berhasil Dibaca', dotClass: 'bg-emerald-400' },
  error: { label: 'Kamera Gagal', dotClass: 'bg-red-400' },
}

export function extractInventoryCodeFromQr(rawText: string): string {
  const trimmed = rawText.trim()
  if (!trimmed) return ''

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { code?: unknown; item_code?: unknown }
      if (typeof parsed.code === 'string' && parsed.code.trim()) {
        return parsed.code.trim()
      }
      if (typeof parsed.item_code === 'string' && parsed.item_code.trim()) {
        return parsed.item_code.trim()
      }
    } catch {
      // Fallback to raw trimmed string when QR content is not valid JSON
    }
  }

  return trimmed
}

function mapCameraError(err: unknown): string {
  const name = err instanceof Error ? err.name : ''
  const msg = err instanceof Error ? err.message : String(err || '')
  const lower = `${name} ${msg}`.toLowerCase()

  if (
    lower.includes('notallowederror') ||
    lower.includes('permissiondenied') ||
    lower.includes('permission denied') ||
    lower.includes('dismissed')
  ) {
    return 'Izin kamera ditolak. Izinkan akses kamera pada pengaturan browser Anda atau gunakan Input Manual.'
  }
  if (
    lower.includes('notfounderror') ||
    lower.includes('devicesnotfound') ||
    lower.includes('requested device not found') ||
    lower.includes('no camera')
  ) {
    return 'Kamera tidak ditemukan pada perangkat ini. Silakan gunakan tab Input Manual.'
  }
  if (
    lower.includes('notreadableerror') ||
    lower.includes('trackstart') ||
    lower.includes('could not start video source') ||
    lower.includes('in use')
  ) {
    return 'Kamera sedang digunakan oleh aplikasi lain atau tidak dapat diakses. Tutup aplikasi lain lalu coba lagi.'
  }
  if (lower.includes('autoplay') || lower.includes('play()')) {
    return 'Browser memblokir pemutaran preview video kamera. Tekan Coba Lagi untuk memulai ulang kamera.'
  }
  if (lower.includes('secure context') || lower.includes('https')) {
    return 'Akses kamera memerlukan koneksi HTTPS yang aman.'
  }
  return msg || 'Gagal mengakses kamera. Silakan coba lagi atau gunakan Input Manual.'
}

async function acquireCameraStream(preferredDeviceId?: string): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = preferredDeviceId
    ? [
        { audio: false, video: { deviceId: { exact: preferredDeviceId } } },
        { audio: false, video: { deviceId: preferredDeviceId } },
      ]
    : [
        {
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        { audio: false, video: { facingMode: 'environment' } },
        { audio: false, video: true },
      ]

  let lastError: unknown = null
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints)
    } catch (err) {
      lastError = err
      const errName = err instanceof Error ? err.name : ''
      // Do not retry with weaker constraints if permission was explicitly denied
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        throw err
      }
    }
  }
  throw lastError ?? new Error('Tidak dapat membuka kamera perangkat.')
}

async function waitForVideoPreviewReady(
  video: HTMLVideoElement,
  stream: MediaStream,
  timeoutMs = 6000
): Promise<void> {
  const isStreamLive = () =>
    stream.getVideoTracks().some((track) => track.readyState === 'live')

  const isPreviewReady = () =>
    isStreamLive() &&
    video.srcObject === stream &&
    video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
    video.videoWidth > 0 &&
    video.videoHeight > 0 &&
    !video.paused

  // Configure attributes required by iOS Safari before attaching stream
  video.setAttribute('playsinline', 'true')
  video.setAttribute('webkit-playsinline', 'true')
  video.setAttribute('autoplay', 'true')
  video.setAttribute('muted', 'true')
  video.playsInline = true
  video.muted = true
  video.autoplay = true
  video.srcObject = stream

  await new Promise<void>((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Metadata video kamera tidak tersedia (timeout).'))
    }, timeoutMs)

    const cleanup = () => {
      window.clearTimeout(timer)
      video.removeEventListener('loadedmetadata', handleReadyEvent)
      video.removeEventListener('canplay', handleReadyEvent)
    }

    const handleReadyEvent = () => {
      if (settled) return
      if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        settled = true
        cleanup()
        resolve()
      }
    }

    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      settled = true
      cleanup()
      resolve()
      return
    }

    video.addEventListener('loadedmetadata', handleReadyEvent)
    video.addEventListener('canplay', handleReadyEvent)
  })

  await video.play()

  // Verify actual non-zero video dimensions and live playing state
  const startWait = Date.now()
  while (!isPreviewReady()) {
    if (Date.now() - startWait > 2500) {
      throw new Error('Preview kamera tidak menghasilkan frame video (dimensi 0x0).')
    }
    await new Promise((r) => window.setTimeout(r, 80))
  }
}

export const QuickSearchQrModal: React.FC<QuickSearchQrModalProps> = ({
  open,
  onClose,
  items,
  photoUrls,
  ownershipMeta,
  statusMeta,
  onOpenGallery,
}) => {
  const [mode, setMode] = useState<ScanMode>('camera')
  const [cameraPhase, setCameraPhase] = useState<CameraPhase>('idle')
  const [queryCode, setQueryCode] = useState('')
  const [searchedCode, setSearchedCode] = useState<string | null>(null)
  const [foundItem, setFoundItem] = useState<InventoryItem | null>(null)
  const [scanStatusText, setScanStatusText] = useState<string | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const sessionTokenRef = useRef(0)
  const isHandlingDecodeRef = useRef(false)

  const stopCamera = useCallback((options?: { preservePhase?: boolean }) => {
    sessionTokenRef.current += 1

    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }

    const activeStream = streamRef.current
    streamRef.current = null
    if (activeStream) {
      activeStream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore track stop errors during cleanup
        }
      })
    }

    const videoEl = videoRef.current
    if (videoEl) {
      const attachedStream = videoEl.srcObject as MediaStream | null
      if (attachedStream) {
        attachedStream.getTracks().forEach((track) => {
          try {
            track.stop()
          } catch {
            // Ignore track stop errors during cleanup
          }
        })
      }
      try {
        videoEl.pause()
      } catch {
        // Ignore pause errors
      }
      videoEl.srcObject = null
    }

    if (!options?.preservePhase) {
      setCameraPhase('idle')
    }
  }, [])

  const lookupInventoryByCode = useCallback(
    (rawInput: string) => {
      const extractedCode = extractInventoryCodeFromQr(rawInput)
      if (!extractedCode) return
      setQueryCode(extractedCode)
      setSearchedCode(extractedCode)
      const match = items.find(
        (i) => i.item_code?.trim().toLowerCase() === extractedCode.toLowerCase()
      )
      setFoundItem(match || null)
    },
    [items]
  )

  const startScanLoop = useCallback(
    (token: number) => {
      let lastScanTime = 0

      const tick = (timestamp: number) => {
        if (sessionTokenRef.current !== token) return
        const video = videoRef.current
        const canvas = canvasRef.current

        if (
          video &&
          canvas &&
          !isHandlingDecodeRef.current &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          !video.paused &&
          timestamp - lastScanTime >= 85
        ) {
          lastScanTime = timestamp
          const maxWidth = 640
          const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1
          const targetW = Math.max(1, Math.floor(video.videoWidth * scale))
          const targetH = Math.max(1, Math.floor(video.videoHeight * scale))

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW
            canvas.height = targetH
          }

          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            ctx.drawImage(video, 0, 0, targetW, targetH)
            const imageData = ctx.getImageData(0, 0, targetW, targetH)
            const decoded = jsQR(imageData.data, targetW, targetH, {
              inversionAttempts: 'attemptBoth',
            })

            if (decoded?.data) {
              const extracted = extractInventoryCodeFromQr(decoded.data)
              if (extracted) {
                isHandlingDecodeRef.current = true
                setCameraPhase('detected')
                setScanStatusText(`QR berhasil dibaca: ${extracted}`)
                stopCamera({ preservePhase: true })
                lookupInventoryByCode(decoded.data)
                return
              }
            }
          }
        }

        rafIdRef.current = window.requestAnimationFrame(tick)
      }

      rafIdRef.current = window.requestAnimationFrame(tick)
    },
    [lookupInventoryByCode, stopCamera]
  )

  const startCamera = useCallback(
    async (preferredDeviceId?: string) => {
      if (
        cameraPhase === 'requesting_permission' ||
        cameraPhase === 'connecting' ||
        cameraPhase === 'ready' ||
        cameraPhase === 'scanning'
      ) {
        return
      }

      if (
        typeof window === 'undefined' ||
        !window.isSecureContext ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          'Browser tidak mendukung akses kamera atau halaman tidak berjalan di konteks aman (HTTPS).'
        )
        setCameraPhase('error')
        return
      }

      stopCamera({ preservePhase: true })
      const myToken = sessionTokenRef.current
      isHandlingDecodeRef.current = false
      setCameraError(null)
      setScanStatusText(null)
      setCameraPhase('requesting_permission')

      let acquiredStream: MediaStream | null = null
      try {
        acquiredStream = await acquireCameraStream(preferredDeviceId)

        // Abort immediately if modal closed or another session started while waiting for permission
        if (sessionTokenRef.current !== myToken) {
          acquiredStream.getTracks().forEach((t) => t.stop())
          return
        }

        streamRef.current = acquiredStream
        setCameraPhase('connecting')

        const videoEl = videoRef.current
        if (!videoEl) {
          throw new Error('Elemen preview video belum tersedia.')
        }

        await waitForVideoPreviewReady(videoEl, acquiredStream)

        if (sessionTokenRef.current !== myToken) {
          stopCamera()
          return
        }

        // All 5 readiness checks passed: live stream, attached, metadata, non-zero dimensions, playing
        setCameraPhase('ready')

        // Enumerate devices cleanly after stream is active
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices()
          const videoDevices = allDevices.filter((d) => d.kind === 'videoinput')
          setCameras(videoDevices)
          const activeTrackSettings = acquiredStream.getVideoTracks()[0]?.getSettings()
          if (activeTrackSettings?.deviceId) {
            setActiveDeviceId(activeTrackSettings.deviceId)
          } else if (preferredDeviceId) {
            setActiveDeviceId(preferredDeviceId)
          }
        } catch {
          // Device enumeration is optional
        }

        setCameraPhase('scanning')
        startScanLoop(myToken)
      } catch (err) {
        if (acquiredStream) {
          acquiredStream.getTracks().forEach((t) => t.stop())
        }
        if (sessionTokenRef.current === myToken) {
          stopCamera({ preservePhase: true })
          setCameraError(mapCameraError(err))
          setCameraPhase('error')
        }
      }
    },
    [cameraPhase, startScanLoop, stopCamera]
  )

  const handleSwitchCamera = useCallback(async () => {
    if (cameras.length < 2) return
    const currentIndex = cameras.findIndex((c) => c.deviceId === activeDeviceId)
    const nextCamera = cameras[(currentIndex + 1) % cameras.length]
    if (!nextCamera) return
    stopCamera({ preservePhase: true })
    setCameraPhase('idle')
    window.setTimeout(() => {
      void startCamera(nextCamera.deviceId)
    }, 50)
  }, [activeDeviceId, cameras, startCamera, stopCamera])

  const handleModeChange = (nextMode: ScanMode) => {
    if (nextMode === mode) return
    if (nextMode === 'manual') {
      stopCamera()
    }
    setMode(nextMode)
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!queryCode.trim()) return
    lookupInventoryByCode(queryCode)
  }

  const handleRescan = () => {
    setFoundItem(null)
    setSearchedCode(null)
    setScanStatusText(null)
    setCameraError(null)
    setMode('camera')
    stopCamera()
    window.setTimeout(() => {
      void startCamera(activeDeviceId || undefined)
    }, 50)
  }

  const handleCloseModal = () => {
    stopCamera()
    onClose()
  }

  useEffect(() => {
    if (!open) {
      stopCamera()
      setCameraError(null)
      setScanStatusText(null)
    }
  }, [open, stopCamera])

  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  const isPreviewLive = cameraPhase === 'ready' || cameraPhase === 'scanning'
  const isBusyStarting =
    cameraPhase === 'requesting_permission' || cameraPhase === 'connecting'
  const conditionLabel = foundItem
    ? CONDITION_LABELS[foundItem.condition] || foundItem.condition
    : ''

  return (
    <Modal
      open={open}
      onClose={handleCloseModal}
      title="Cari / Pindai Kode QR Inventaris"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        {/* Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-1.5 rounded-lg bg-warm-100 p-1 border border-warm-200"
          role="tablist"
          aria-label="Metode pencarian inventaris"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            onClick={() => handleModeChange('camera')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'camera'
                ? 'bg-white text-sage-900 shadow-sm border border-warm-200'
                : 'text-charcoal-muted hover:text-charcoal'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>Scan Kamera</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            onClick={() => handleModeChange('manual')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'manual'
                ? 'bg-white text-sage-900 shadow-sm border border-warm-200'
                : 'text-charcoal-muted hover:text-charcoal'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Input Manual</span>
          </button>
        </div>

        {/* Camera Scanner Panel */}
        {mode === 'camera' && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl border border-warm-300 bg-warm-100 aspect-[4/3] w-full">
              {/* Native HTML5 Video Preview (always mounted for iOS Safari WebKit compatibility) */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="block w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

              {/* Center Target Frame only when live video dimensions & playback are verified */}
              {isPreviewLive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-48 w-48 sm:h-52 sm:w-52 rounded-lg border border-white/30">
                    <span className="absolute -top-0.5 -left-0.5 h-5 w-5 border-t-2 border-l-2 border-emerald-400 rounded-tl" />
                    <span className="absolute -top-0.5 -right-0.5 h-5 w-5 border-t-2 border-r-2 border-emerald-400 rounded-tr" />
                    <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 border-b-2 border-l-2 border-emerald-400 rounded-bl" />
                    <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 border-b-2 border-r-2 border-emerald-400 rounded-br" />
                  </div>
                </div>
              )}

              {/* Accurate Status Badge */}
              {cameraPhase !== 'idle' && (
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                  <span
                    className={`h-2 w-2 rounded-full ${PHASE_BADGE_META[cameraPhase].dotClass}`}
                  />
                  <span>{PHASE_BADGE_META[cameraPhase].label}</span>
                </div>
              )}

              {/* Idle / Connecting / Detected / Error Overlay */}
              {!isPreviewLive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-warm-50 text-charcoal">
                  {isBusyStarting ? (
                    <>
                      <Loader2 className="h-8 w-8 text-sage-700 animate-spin mb-2" />
                      <p className="font-semibold text-sm">
                        {cameraPhase === 'requesting_permission'
                          ? 'Meminta Izin Kamera...'
                          : 'Menghubungkan Kamera...'}
                      </p>
                      <p className="text-[11px] text-charcoal-muted mt-1 max-w-xs">
                        {cameraPhase === 'requesting_permission'
                          ? 'Mohon izinkan akses kamera pada dialog browser Anda.'
                          : 'Memastikan aliran video kamera aktif dan siap memindai.'}
                      </p>
                    </>
                  ) : cameraPhase === 'detected' ? (
                    <>
                      <CheckCircle2 className="h-9 w-9 text-emerald-600 mb-2" />
                      <p className="font-semibold text-sm text-charcoal">QR Berhasil Dibaca</p>
                      <p className="text-[11px] text-charcoal-muted mt-1">
                        {scanStatusText || 'Menampilkan detail barang inventaris.'}
                      </p>
                    </>
                  ) : cameraPhase === 'error' ? (
                    <>
                      <AlertCircle className="h-8 w-8 text-red-600 mb-2" />
                      <p className="font-semibold text-sm text-charcoal">Kamera Gagal</p>
                      <p className="text-[11px] text-charcoal-muted mt-1 max-w-xs">
                        {cameraError}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void startCamera(activeDeviceId || undefined)}
                          className="bg-sage-700 hover:bg-sage-800 text-white gap-1.5"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Coba Lagi</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleModeChange('manual')}
                          className="text-xs gap-1.5"
                        >
                          <Keyboard className="h-3.5 w-3.5" />
                          <span>Input Manual</span>
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-sage-800 mb-3">
                        <Camera className="h-6 w-6" />
                      </div>
                      <p className="font-semibold text-sm text-charcoal">
                        Pindai Label QR Barang
                      </p>
                      <p className="text-[11px] text-charcoal-muted mt-1 max-w-xs">
                        Tekan tombol di bawah untuk menyalakan kamera dan mengarahkannya ke QR Code barang inventaris.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void startCamera(activeDeviceId || undefined)}
                        className="mt-4 bg-sage-700 hover:bg-sage-800 text-white gap-1.5"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Mulai Kamera</span>
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Camera Controls & Status */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-charcoal-muted">
                {scanStatusText
                  ? scanStatusText
                  : isPreviewLive
                    ? 'Arahkan kamera ke kode QR hingga terbaca otomatis.'
                    : 'Kamera hanya aktif saat Anda menekan Mulai Kamera.'}
              </p>

              {(isPreviewLive || isBusyStarting) && (
                <div className="flex items-center gap-2">
                  {isPreviewLive && cameras.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleSwitchCamera()}
                      className="text-xs gap-1"
                    >
                      <SwitchCamera className="h-3.5 w-3.5" />
                      <span>Ganti Kamera</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => stopCamera()}
                    className="text-xs gap-1 text-red-700 border-red-200 hover:bg-red-50"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    <span>Matikan Kamera</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Manual Search Panel */}
        {mode === 'manual' && (
          <form onSubmit={handleSearch} className="flex gap-2">
            <Input
              value={queryCode}
              onChange={(e) => setQueryCode(e.target.value)}
              placeholder="Masukkan kode inventaris (misal: INV-PRB-438489)"
              className="text-xs"
              autoFocus
            />
            <Button
              type="submit"
              size="sm"
              className="bg-sage-700 hover:bg-sage-800 text-white gap-1.5 shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Cari</span>
            </Button>
          </form>
        )}

        {/* Search / Scan Result */}
        {foundItem ? (
          <div className="rounded-xl border border-sage-300 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-sage-900 bg-sage-50 px-2 py-0.5 rounded border border-sage-200">
                  {foundItem.item_code}
                </span>
                <h3 className="font-serif font-bold text-charcoal text-base mt-1.5">
                  {foundItem.name}
                </h3>
              </div>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                  ownershipMeta[foundItem.ownership_type]?.badgeClass || ''
                }`}
              >
                {ownershipMeta[foundItem.ownership_type]?.label || foundItem.ownership_type}
              </span>
            </div>

            {foundItem.photo_file_id && photoUrls[foundItem.photo_file_id] ? (
              <div className="relative overflow-hidden rounded-lg border border-warm-200 bg-warm-100 h-44 w-full">
                <img
                  src={photoUrls[foundItem.photo_file_id]}
                  alt={foundItem.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px] px-2 py-0.5 rounded backdrop-blur-sm flex items-center gap-1">
                  <Camera className="h-3 w-3" />
                  <span>Foto Fisik Resmi</span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-warm-200 bg-warm-50 p-3 text-center text-xs text-charcoal-muted">
                Belum ada foto fisik terdaftar untuk barang ini.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs border-t border-warm-200 pt-2.5 text-charcoal">
              <p>
                <strong className="text-charcoal-muted">Kepemilikan:</strong>{' '}
                {ownershipMeta[foundItem.ownership_type]?.label || foundItem.ownership_type}
              </p>
              <p>
                <strong className="text-charcoal-muted">Pemilik Resmi:</strong>{' '}
                {foundItem.owner_name || 'Kelompok KKN'}
              </p>
              <p>
                <strong className="text-charcoal-muted">Lokasi Terkini:</strong>{' '}
                {foundItem.current_location}
              </p>
              <p>
                <strong className="text-charcoal-muted">Penanggung Jawab:</strong>{' '}
                {foundItem.current_holder_name || foundItem.responsible_person || 'Posko'}
              </p>
              <p>
                <strong className="text-charcoal-muted">Jumlah &amp; Kondisi:</strong>{' '}
                {foundItem.quantity} {foundItem.unit} ({conditionLabel})
              </p>
              <p>
                <strong className="text-charcoal-muted">Status:</strong>{' '}
                {statusMeta[foundItem.item_status]?.label || foundItem.item_status}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onOpenGallery(foundItem)
                  handleCloseModal()
                }}
                className="flex-1 text-xs gap-1.5 text-sage-900 border-sage-300 hover:bg-sage-50"
              >
                <Camera className="h-3.5 w-3.5 text-sage-700" />
                <span>Buka Galeri Foto Lengkap</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRescan}
                className="text-xs gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Scan Ulang</span>
              </Button>
            </div>
          </div>
        ) : (
          searchedCode && (
            <div className="p-4 rounded-xl border border-warm-200 bg-warm-50 text-center space-y-3">
              <p className="text-xs text-charcoal">
                Kode inventaris <strong>&quot;{searchedCode}&quot;</strong> tidak ditemukan.
              </p>
              <div className="flex items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleRescan}
                  className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Scan Ulang</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleModeChange('manual')}
                  className="text-xs gap-1.5"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>Input Manual</span>
                </Button>
              </div>
            </div>
          )
        )}
      </div>
    </Modal>
  )
}
