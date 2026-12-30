import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PublicDocPhoto, usePublicDocumentationMedia } from '@/components/public/PublicDocPhoto'
import { useImageViewerZoom } from '@/hooks/useImageViewerZoom'
import {
  fetchPublicDocumentationDetail,
  fetchPublicDocumentationList,
} from '@/services/publicApi'
import { formatPublicDate } from '@/lib/publicFormat'
import { SeoHead } from '@/components/seo/SeoHead'
import { generateBreadcrumbSchema } from '@/config/seo'
import {
  ArrowLeft,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Images,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ─── Lightbox ────────────────────────────────────────────
interface LightboxProps {
  fileIds: string[]
  currentIndex: number
  onChangeIndex: (idx: number) => void
  assetId: string
  title: string
  onClose: () => void
}

const Lightbox: React.FC<LightboxProps> = ({
  fileIds,
  currentIndex,
  onChangeIndex,
  assetId,
  title,
  onClose,
}) => {
  const activeFileId = fileIds[currentIndex] ?? null
  const alt = `${title} — Media ${currentIndex + 1}`
  const { data: activeMedia } = usePublicDocumentationMedia(activeFileId, assetId)
  const isVideo = Boolean(activeMedia?.mimeType?.startsWith('video/'))

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) onChangeIndex(currentIndex - 1)
  }, [currentIndex, onChangeIndex])

  const handleNext = useCallback(() => {
    if (currentIndex < fileIds.length - 1) onChangeIndex(currentIndex + 1)
  }, [currentIndex, fileIds.length, onChangeIndex])

  const {
    scale,
    offset,
    isDragging,
    isFullscreen,
    canFullscreen,
    overlayRef,
    stageRef,
    zoomIn,
    zoomOut,
    resetZoom,
    toggleZoom,
    toggleFullscreen,
    pointerHandlers,
  } = useImageViewerZoom({
    open: true,
    onClose,
    onPrev: fileIds.length > 1 ? handlePrev : undefined,
    onNext: fileIds.length > 1 ? handleNext : undefined,
    resetKey: `${currentIndex}-${activeFileId ?? ''}`,
  })

  if (typeof document === 'undefined' || !activeFileId) return null

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[95] flex flex-col bg-charcoal/95 backdrop-blur-md text-white select-none overscroll-none"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-charcoal/70 border-b border-white/10 shrink-0 gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 pr-2">
          <p className="text-xs sm:text-sm font-medium text-white truncate max-w-xl">
            {alt}
          </p>
          {fileIds.length > 1 && (
            <p className="text-[11px] text-white/60">
              {currentIndex + 1} / {fileIds.length}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isVideo && (
            <div className="flex items-center gap-0.5 bg-white/10 rounded-lg p-0.5 border border-white/15">
              <button
                type="button"
                onClick={zoomOut}
                disabled={scale <= 1}
                className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30"
                aria-label="Perkecil zoom"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="px-2 text-[11px] font-mono min-w-10 text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={zoomIn}
                disabled={scale >= 4}
                className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30"
                aria-label="Perbesar zoom"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              {scale > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="p-1.5 rounded text-emerald-300 hover:text-white hover:bg-white/10"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {canFullscreen && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15"
              aria-label={isFullscreen ? 'Keluar fullscreen' : 'Layar penuh'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-red-500/70 text-white border border-white/15"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden touch-none"
      >
        {fileIds.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handlePrev()
              }}
              disabled={currentIndex === 0}
              aria-label="Foto sebelumnya"
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-charcoal/75 text-white hover:bg-charcoal border border-white/20 disabled:opacity-20 transition-all shadow-lg"
            >
              <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleNext()
              }}
              disabled={currentIndex === fileIds.length - 1}
              aria-label="Foto berikutnya"
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-charcoal/75 text-white hover:bg-charcoal border border-white/20 disabled:opacity-20 transition-all shadow-lg"
            >
              <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
          </>
        )}

        {isVideo ? (
          <div
            className="max-h-[84vh] max-w-[92vw] w-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <PublicDocPhoto
              key={activeFileId}
              fileId={activeFileId}
              assetId={assetId}
              alt={alt}
              aspectClass=""
              fit="contain"
              interactiveVideo
              className="max-h-[84vh] max-w-[92vw] w-full bg-transparent"
              imgClassName="max-h-[84vh] max-w-[92vw] rounded-lg"
              fallbackClassName="text-white/80"
            />
          </div>
        ) : (
          <div
            className={`max-h-[84vh] max-w-[92vw] flex items-center justify-center will-change-transform ${
              isDragging ? '' : 'transition-transform duration-150 ease-out'
            } ${
              scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
            }`}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            }}
            {...pointerHandlers}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation()
              toggleZoom()
            }}
          >
            <PublicDocPhoto
              key={activeFileId}
              fileId={activeFileId}
              assetId={assetId}
              alt={alt}
              aspectClass=""
              fit="contain"
              className="max-h-[84vh] max-w-[92vw] h-auto w-auto bg-transparent"
              imgClassName="max-h-[84vh] max-w-[92vw] w-auto h-auto rounded-md shadow-2xl"
              fallbackClassName="text-white/80"
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

// ─── Photo Carousel ───────────────────────────────────────
interface CarouselProps {
  fileIds: string[]
  assetId: string
  title: string
}

const PhotoCarousel: React.FC<CarouselProps> = ({ fileIds, assetId, title }) => {
  const [current, setCurrent] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const touchStartX = useRef<number | null>(null)

  // Reset active slide when switching to another documentation album
  useEffect(() => {
    setCurrent(0)
    setLightboxOpen(false)
  }, [assetId])

  const safeCurrent = fileIds.length > 0 ? Math.min(current, fileIds.length - 1) : 0
  const currentFileId = fileIds[safeCurrent] ?? null

  const { data: activeMedia } = usePublicDocumentationMedia(currentFileId, assetId)
  const isCurrentVideo = Boolean(activeMedia?.mimeType?.startsWith('video/'))

  const goTo = useCallback(
    (idx: number) => {
      setCurrent(Math.max(0, Math.min(idx, fileIds.length - 1)))
    },
    [fileIds.length]
  )

  const prev = useCallback(() => goTo(safeCurrent - 1), [goTo, safeCurrent])
  const next = useCallback(() => goTo(safeCurrent + 1), [goTo, safeCurrent])

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (lightboxOpen) return
      if (e.key === 'ArrowLeft') prev()
      if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [prev, next, lightboxOpen])

  // Touch swipe
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return
    const delta = e.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(delta) > 50) {
      if (delta < 0) next()
      else prev()
    }
    touchStartX.current = null
  }

  if (fileIds.length === 0 || !currentFileId) {
    return (
      <div className="aspect-[4/3] rounded-xl bg-warm-200 flex items-center justify-center text-charcoal-muted">
        <Images className="h-10 w-10 opacity-30" />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Main slide */}
      <div
        className="relative select-none rounded-xl overflow-hidden bg-warm-100/80"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {isCurrentVideo ? (
          <div className="relative w-full">
            <PublicDocPhoto
              key={currentFileId}
              fileId={currentFileId}
              assetId={assetId}
              alt={`${title} — Video ${safeCurrent + 1}`}
              aspectClass="aspect-[4/3]"
              interactiveVideo
              className="w-full"
            />
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Perbesar video"
              title="Perbesar video"
              className="absolute top-3 right-3 z-10 rounded-full bg-charcoal/70 p-2 text-white hover:bg-charcoal/90 transition-colors backdrop-blur-sm"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            className="block w-full text-left"
            onClick={() => setLightboxOpen(true)}
            title="Klik untuk memperbesar"
            type="button"
          >
            <PublicDocPhoto
              key={currentFileId}
              fileId={currentFileId}
              assetId={assetId}
              alt={`${title} — Foto ${safeCurrent + 1}`}
              aspectClass="aspect-[4/3]"
              className="w-full cursor-zoom-in"
            />
          </button>
        )}

        {/* Prev / Next buttons */}
        {fileIds.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              disabled={safeCurrent === 0}
              aria-label="Foto sebelumnya"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 rounded-full bg-charcoal/60 p-2 text-white hover:bg-charcoal/80 disabled:opacity-30 transition-all"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={next}
              disabled={safeCurrent === fileIds.length - 1}
              aria-label="Foto berikutnya"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 rounded-full bg-charcoal/60 p-2 text-white hover:bg-charcoal/80 disabled:opacity-30 transition-all"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Counter */}
        <span className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-full bg-charcoal/70 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm">
          {safeCurrent + 1} / {fileIds.length}
        </span>
      </div>

      {/* Thumbnail strip */}
      {fileIds.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {fileIds.map((fid, idx) => (
            <button
              key={fid}
              onClick={() => goTo(idx)}
              type="button"
              aria-label={`Media ${idx + 1}`}
              aria-pressed={idx === safeCurrent}
              className={cn(
                'relative flex-none rounded-lg overflow-hidden border-2 transition-all',
                idx === safeCurrent
                  ? 'border-sage-700 ring-2 ring-sage-200 opacity-100'
                  : 'border-transparent opacity-65 hover:opacity-95'
              )}
              style={{ width: 76, height: 56 }}
            >
              <ThumbnailImg fileId={fid} assetId={assetId} idx={idx} title={title} />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightboxOpen && (
        <Lightbox
          fileIds={fileIds}
          currentIndex={safeCurrent}
          onChangeIndex={goTo}
          assetId={assetId}
          title={title}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  )
}

// Thumbnail sharing the exact same signed-URL cache as main preview and lightbox
const ThumbnailImg: React.FC<{ fileId: string; assetId: string; idx: number; title: string }> = ({
  fileId,
  assetId,
  idx,
  title,
}) => {
  const [err, setErr] = useState(false)
  const { data: media, isLoading } = usePublicDocumentationMedia(fileId, assetId)

  useEffect(() => {
    setErr(false)
  }, [fileId, media?.signedUrl])

  if (isLoading) {
    return (
      <div className="w-full h-full bg-warm-200 flex items-center justify-center">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-sage-500" />
      </div>
    )
  }

  if (!media?.signedUrl || err) {
    return (
      <div className="w-full h-full bg-warm-200 flex items-center justify-center text-[10px] font-medium text-charcoal-muted">
        {idx + 1}
      </div>
    )
  }

  if (media.mimeType?.startsWith('video/')) {
    return (
      <div className="relative w-full h-full bg-charcoal">
        <video
          src={media.signedUrl}
          muted
          playsInline
          preload="metadata"
          onError={() => setErr(true)}
          className="w-full h-full object-cover opacity-85"
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-charcoal/25">
          <Play className="h-4 w-4 text-white fill-current drop-shadow" />
        </span>
      </div>
    )
  }

  return (
    <img
      src={media.signedUrl}
      alt={`${title} thumbnail ${idx + 1}`}
      onError={() => setErr(true)}
      loading="lazy"
      decoding="async"
      className="w-full h-full object-cover"
    />
  )
}

// ─── Main Detail Page ─────────────────────────────────────
export const DocumentationDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()

  const {
    data: doc,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['public', 'doc-detail', slug],
    queryFn: () => (slug ? fetchPublicDocumentationDetail(slug) : Promise.resolve(null)),
    enabled: !!slug,
    staleTime: 60_000,
    retry: 1,
  })

  // Related docs (same category, exclude self)
  const { data: related = [] } = useQuery({
    queryKey: ['public', 'docs', doc?.category, null, 0],
    queryFn: () =>
      fetchPublicDocumentationList({ category: doc?.category ?? null, limit: 4 }),
    enabled: !!doc,
    staleTime: 60_000,
  })
  const relatedFiltered = related.filter((r) => r.id !== doc?.id).slice(0, 3)

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="aspect-[4/3] w-full rounded-xl" />
      </div>
    )
  }

  if (isError || !doc) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-warm-300 bg-white p-10 text-center space-y-3">
          <Images className="h-10 w-10 text-charcoal-muted mx-auto opacity-40" />
          <h2 className="text-lg font-semibold text-charcoal">Dokumentasi tidak tersedia</h2>
          <p className="text-sm text-charcoal-muted max-w-sm mx-auto">
            {error instanceof Error ? error.message : 'Album ini mungkin telah ditarik atau belum dipublikasikan.'}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/dokumentasi')}
            className="mt-2"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
            Kembali ke Galeri
          </Button>
        </div>
      </div>
    )
  }

  const photoFileIds: string[] =
    Array.isArray(doc.photo_file_ids) && doc.photo_file_ids.length > 0
      ? doc.photo_file_ids
      : doc.primary_file_id
      ? [doc.primary_file_id]
      : []

  const pageTitle = `${doc.title || 'Dokumentasi Kegiatan KKN'} | KKN SPACE`
  const pageDesc = doc.caption || `Dokumentasi kegiatan Kuliah Kerja Nyata Universitas Mataram di Desa Pringgasela Selatan: ${doc.title || ''}`
  const breadcrumbs = [
    { name: 'Beranda', url: '/' },
    { name: 'Dokumentasi', url: '/dokumentasi' },
    { name: doc.title || 'Detail Album', url: `/dokumentasi/${slug}` },
  ]

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: doc.title || 'Dokumentasi Kegiatan KKN',
    description: pageDesc,
    datePublished: doc.published_at || doc.event_date || doc.created_at,
    dateModified: doc.published_at || doc.event_date || doc.created_at,
    mainEntityOfPage: `https://kknspace.vercel.app/dokumentasi/${slug}`,
    author: {
      '@type': 'EducationalOrganization',
      '@id': 'https://kknspace.vercel.app/#organization',
      name: 'Kelompok Mahasiswa KKN Universitas Mataram — Desa Pringgasela Selatan 2026–2027',
    },
    publisher: {
      '@type': 'EducationalOrganization',
      '@id': 'https://kknspace.vercel.app/#organization',
      name: 'Kelompok Mahasiswa KKN Universitas Mataram — Desa Pringgasela Selatan 2026–2027',
    },
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <SeoHead
        title={pageTitle}
        description={pageDesc}
        canonicalPath={`/dokumentasi/${slug}`}
        ogType="article"
        structuredData={[generateBreadcrumbSchema(breadcrumbs), articleSchema]}
      />
      {/* ── Breadcrumb ── */}
      <nav className="flex items-center gap-1.5 text-xs text-charcoal-muted">
        <Link to="/" className="hover:text-charcoal transition-colors">Beranda</Link>
        <ChevronRight className="h-3.5 w-3.5 opacity-50" />
        <Link to="/dokumentasi" className="hover:text-charcoal transition-colors">Dokumentasi</Link>
        <ChevronRight className="h-3.5 w-3.5 opacity-50" />
        <span className="truncate text-charcoal max-w-[200px]">{doc.title ?? 'Kegiatan'}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-8">
        {/* ── Left: Carousel + Description ── */}
        <div className="space-y-6">
          {/* Header */}
          <div className="space-y-2">
            {doc.category && (
              <Badge variant="outline" className="text-xs text-sage-700 border-sage-200 bg-sage-50">
                <Tag className="h-3 w-3 mr-1" />
                {doc.category}
              </Badge>
            )}
            <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-charcoal leading-snug">
              {doc.title ?? 'Dokumentasi Kegiatan KKN'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-charcoal-muted">
              {doc.event_date && (
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-sage-600" />
                  {formatPublicDate(doc.event_date, 'Tanggal menyusul')}
                </span>
              )}
              {doc.location && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-sage-600" />
                  {doc.location}
                </span>
              )}
              {doc.photographer && (
                <span className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-sage-600" />
                  {doc.photographer}
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <Images className="h-3.5 w-3.5 text-sage-600" />
                {doc.photo_count} foto
              </span>
            </div>
          </div>

          {/* Carousel */}
          <PhotoCarousel
            fileIds={photoFileIds}
            assetId={doc.id}
            title={doc.title ?? 'Dokumentasi'}
          />

          {/* Description */}
          {(doc.description_long || doc.caption) && (
            <div className="rounded-xl border border-warm-300 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-charcoal">Tentang Kegiatan</h3>
              <p className="text-sm text-charcoal-muted leading-relaxed whitespace-pre-line">
                {doc.description_long || doc.caption}
              </p>
            </div>
          )}
        </div>

        {/* ── Right: Info sidebar ── */}
        <div className="space-y-5">
          {/* Detail info card */}
          <div className="rounded-xl border border-warm-300 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold text-charcoal border-b border-warm-200 pb-2">
              Informasi Kegiatan
            </h3>
            <dl className="space-y-3 text-sm">
              {doc.category && (
                <div>
                  <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Kategori</dt>
                  <dd className="mt-0.5 text-charcoal">{doc.category}</dd>
                </div>
              )}
              {doc.event_date && (
                <div>
                  <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Tanggal</dt>
                  <dd className="mt-0.5 text-charcoal">{formatPublicDate(doc.event_date, '—')}</dd>
                </div>
              )}
              {doc.location && (
                <div>
                  <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Lokasi</dt>
                  <dd className="mt-0.5 text-charcoal">{doc.location}</dd>
                </div>
              )}
              {doc.photographer && (
                <div>
                  <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Fotografer</dt>
                  <dd className="mt-0.5 text-charcoal">{doc.photographer}</dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Jumlah Foto</dt>
                <dd className="mt-0.5 text-charcoal">{doc.photo_count} foto</dd>
              </div>
              {doc.published_at && (
                <div>
                  <dt className="text-[11px] text-charcoal-muted uppercase tracking-wider font-medium">Dipublikasikan</dt>
                  <dd className="mt-0.5 text-charcoal">{formatPublicDate(doc.published_at, '—')}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Back button */}
          <Link
            to="/dokumentasi"
            className="flex items-center gap-2 text-sm text-sage-700 hover:text-sage-900 font-medium transition-colors group"
          >
            <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
            Kembali ke Galeri
          </Link>
        </div>
      </div>

      {/* ── Related ── */}
      {relatedFiltered.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-warm-300">
          <h3 className="text-sm font-semibold text-charcoal">Kegiatan Lainnya</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedFiltered.map((r) => (
              <Link
                key={r.id}
                to={`/dokumentasi/${r.slug || r.id}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-warm-300 bg-white hover:border-warm-400 hover:shadow-card transition-all"
              >
                <PublicDocPhoto
                  fileId={r.cover_file_id}
                  assetId={r.id}
                  alt={r.title ?? 'Kegiatan'}
                  aspectClass="aspect-[4/3]"
                  className="w-full group-hover:scale-105 transition-transform duration-300"
                />
                <div className="p-3">
                  <p className="text-xs font-medium text-charcoal line-clamp-2 group-hover:text-sage-800 transition-colors">
                    {r.title ?? 'Dokumentasi Kegiatan'}
                  </p>
                  {r.event_date && (
                    <p className="text-[11px] text-charcoal-muted mt-1">
                      {formatPublicDate(r.event_date, '')}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
