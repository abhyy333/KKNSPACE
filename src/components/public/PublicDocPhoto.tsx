import React, { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  WifiOff,
} from 'lucide-react'
import {
  fetchPublicDocumentationMedia,
  PublicMediaError,
  type PublicDocumentationMedia,
} from '@/services/publicApi'

const EXPIRY_BUFFER_MS = 15_000
const MEDIA_STALE_TIME_MS = 240_000 // 4 min — safely within 5-min signed URL lifetime

export function getPublicDocMediaQueryKey(fileId: string | null | undefined, assetId?: string) {
  return ['public-doc-media', fileId ?? null, assetId ?? null] as const
}

/**
 * Shared React Query hook for public documentation media (image or video).
 * Guarantees thumbnail, main preview, and lightbox reuse the exact same signed URL
 * and refreshes automatically when the cached URL is close to expiry.
 */
export function usePublicDocumentationMedia(
  fileId: string | null | undefined,
  assetId?: string
) {
  const queryClient = useQueryClient()
  const queryKey = getPublicDocMediaQueryKey(fileId, assetId)

  const query = useQuery<PublicDocumentationMedia, PublicMediaError>({
    queryKey,
    queryFn: () => {
      if (!fileId) {
        return Promise.reject(
          new PublicMediaError('MISSING_URL', 'Referensi berkas media belum tersedia.', {
            retryable: false,
          })
        )
      }
      return fetchPublicDocumentationMedia(fileId, assetId)
    },
    enabled: Boolean(fileId),
    staleTime: MEDIA_STALE_TIME_MS,
    gcTime: 270_000,
    retry: (failureCount, err) => {
      if (err instanceof PublicMediaError && !err.retryable) return false
      return failureCount < 1
    },
  })

  // If cached URL is already expired or within buffer when component mounts/switches, refresh immediately
  useEffect(() => {
    if (query.data && Date.now() >= query.data.expiresAt - EXPIRY_BUFFER_MS && !query.isFetching) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }, [query.data, query.isFetching, queryClient, queryKey])

  const refreshSignedUrl = useCallback(async () => {
    if (!fileId) return
    await queryClient.invalidateQueries({ queryKey })
    await query.refetch()
  }, [fileId, query, queryClient, queryKey])

  return {
    ...query,
    refreshSignedUrl,
  }
}

interface Props {
  fileId: string | null
  assetId?: string
  alt?: string
  className?: string
  fallbackClassName?: string
  /** If true, fill parent container. Otherwise use aspect-ratio */
  fill?: boolean
  /** Aspect ratio class e.g. 'aspect-[4/3]'. Only used when fill=false */
  aspectClass?: string
  imgClassName?: string
  fit?: 'cover' | 'contain'
  /** Interactive video controls (true for detail preview & lightbox, false for cards/thumbnails) */
  interactiveVideo?: boolean
  /** Compact mode hides verbose retry UI on small cards */
  compact?: boolean
  /** Optional callback when media type is resolved */
  onMediaResolved?: (media: PublicDocumentationMedia) => void
}

type MediaLoadFailure = 'EXPIRED' | 'LOAD_FAILED' | null

function describeQueryError(error: unknown): {
  title: string
  detail: string
  retryable: boolean
  isNetwork: boolean
} {
  if (error instanceof PublicMediaError) {
    switch (error.code) {
      case 'MISSING_URL':
        return {
          title: 'URL media belum tersedia',
          detail: error.message,
          retryable: error.retryable,
          isNetwork: false,
        }
      case 'FORBIDDEN':
        return {
          title: 'Akses ditolak',
          detail: error.message,
          retryable: false,
          isNetwork: false,
        }
      case 'NOT_FOUND':
        return {
          title: 'Media tidak ditemukan',
          detail: error.message,
          retryable: false,
          isNetwork: false,
        }
      case 'NETWORK_ERROR':
        return {
          title: 'Koneksi jaringan gagal',
          detail: error.message,
          retryable: true,
          isNetwork: true,
        }
      case 'SIGNED_URL_FAILED':
      default:
        return {
          title: 'Tautan media gagal dibuat',
          detail: error.message,
          retryable: true,
          isNetwork: false,
        }
    }
  }
  return {
    title: 'Gagal memuat media',
    detail: error instanceof Error ? error.message : 'Terjadi kendala saat mengambil tautan media.',
    retryable: true,
    isNetwork: false,
  }
}

/**
 * Renders a documentation photo or video for the public portal.
 * Fetches a short-lived signed URL via the public-documentation-photo Edge Function,
 * shares cache across thumbnails/preview/lightbox, resets errors on file change,
 * and auto-refreshes once if a signed URL has expired.
 */
export const PublicDocPhoto: React.FC<Props> = ({
  fileId,
  assetId,
  alt = 'Foto dokumentasi kegiatan',
  className = '',
  fallbackClassName = '',
  fill = false,
  aspectClass = 'aspect-[4/3]',
  imgClassName = '',
  fit = 'contain',
  interactiveVideo = false,
  compact = false,
  onMediaResolved,
}) => {
  const [loadFailure, setLoadFailure] = useState<MediaLoadFailure>(null)
  const [hasAutoRefreshed, setHasAutoRefreshed] = useState(false)

  const {
    data: media,
    isLoading,
    isFetching,
    isError,
    error,
    refreshSignedUrl,
  } = usePublicDocumentationMedia(fileId, assetId)

  // Reset local media error whenever the target file or signed URL changes
  useEffect(() => {
    setLoadFailure(null)
    setHasAutoRefreshed(false)
  }, [fileId, assetId])

  useEffect(() => {
    if (media?.signedUrl) {
      setLoadFailure(null)
      onMediaResolved?.(media)
    }
  }, [media, onMediaResolved])

  const handleElementError = useCallback(() => {
    const isLikelyExpired = Boolean(media && Date.now() >= media.expiresAt - EXPIRY_BUFFER_MS)

    // Attempt one silent signed-URL refresh before showing an error
    if (!hasAutoRefreshed) {
      setHasAutoRefreshed(true)
      void refreshSignedUrl()
      return
    }

    setLoadFailure(isLikelyExpired ? 'EXPIRED' : 'LOAD_FAILED')
  }, [hasAutoRefreshed, media, refreshSignedUrl])

  const handleManualRetry = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      setLoadFailure(null)
      setHasAutoRefreshed(false)
      void refreshSignedUrl()
    },
    [refreshSignedUrl]
  )

  const isVideo = Boolean(media?.mimeType?.startsWith('video/'))
  const containerClass = fill ? 'h-full w-full' : aspectClass
  const fitClass = fit === 'contain' ? 'object-contain' : 'object-cover'

  // 1. No file reference at all
  if (!fileId) {
    return (
      <div
        className={`relative overflow-hidden bg-warm-100/80 flex items-center justify-center ${containerClass} ${className}`}
      >
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-2 text-charcoal-muted px-4 text-center ${fallbackClassName}`}
        >
          <ImageIcon className="h-8 w-8 opacity-40" />
          <span className="text-xs opacity-70">URL foto belum tersedia</span>
        </div>
      </div>
    )
  }

  // 2. Initial loading or silent auto-refresh in progress (never flash error prematurely)
  if (isLoading || (isFetching && !media) || (isFetching && hasAutoRefreshed && !loadFailure)) {
    return (
      <div
        className={`relative overflow-hidden bg-warm-100/80 flex items-center justify-center ${containerClass} ${className}`}
      >
        <div className="flex flex-col items-center justify-center gap-2 text-charcoal-muted">
          <Loader2 className="h-5 w-5 animate-spin text-sage-600" />
          {!compact && <span className="text-xs opacity-70">Memuat media...</span>}
        </div>
      </div>
    )
  }

  // 3. Query error (403, 404, 500, network, missing URL)
  if (isError || !media?.signedUrl) {
    const info = describeQueryError(error)
    return (
      <div
        className={`relative overflow-hidden bg-warm-100/80 flex items-center justify-center ${containerClass} ${className}`}
      >
        <div
          className={`flex flex-col items-center justify-center gap-2 text-charcoal-muted px-4 py-6 text-center max-w-xs ${fallbackClassName}`}
        >
          {info.isNetwork ? (
            <WifiOff className="h-7 w-7 opacity-50" />
          ) : (
            <AlertCircle className="h-7 w-7 opacity-50" />
          )}
          <span className="text-xs font-medium">{info.title}</span>
          {!compact && <span className="text-[11px] opacity-70">{info.detail}</span>}
          {info.retryable && !compact && (
            <button
              type="button"
              onClick={handleManualRetry}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-warm-50 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Coba Lagi
            </button>
          )}
        </div>
      </div>
    )
  }

  // 4. Media element failed to decode/load even after refresh
  if (loadFailure) {
    const title =
      loadFailure === 'EXPIRED'
        ? 'Tautan media telah kedaluwarsa'
        : isVideo
        ? 'Video tidak dapat diputar di browser ini'
        : 'Gambar gagal dimuat'
    return (
      <div
        className={`relative overflow-hidden bg-warm-100/80 flex items-center justify-center ${containerClass} ${className}`}
      >
        <div
          className={`flex flex-col items-center justify-center gap-2 text-charcoal-muted px-4 py-6 text-center max-w-xs ${fallbackClassName}`}
        >
          <ImageIcon className="h-7 w-7 opacity-45" />
          <span className="text-xs font-medium">{title}</span>
          {!compact && (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleManualRetry}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-white px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-warm-50 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Lagi
              </button>
              {isVideo && (
                <a
                  href={media.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sage-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sage-800 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka Video
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  // 5. Render video or image
  return (
    <div
      className={`relative overflow-hidden bg-warm-100/80 flex items-center justify-center ${containerClass} ${className}`}
    >
      {isVideo ? (
        <>
          <video
            key={media.signedUrl}
            src={media.signedUrl}
            controls={interactiveVideo}
            muted={!interactiveVideo}
            playsInline
            preload="metadata"
            onError={handleElementError}
            className={`h-full w-full ${fitClass} bg-charcoal/95 ${imgClassName}`}
          />
          {!interactiveVideo && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-charcoal/25">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-charcoal/75 text-white shadow-md">
                <Play className="h-4 w-4 fill-current ml-0.5" />
              </span>
            </div>
          )}
        </>
      ) : (
        <img
          key={media.signedUrl}
          src={media.signedUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={handleElementError}
          className={`h-full w-full ${fitClass} ${imgClassName}`}
        />
      )}
    </div>
  )
}
