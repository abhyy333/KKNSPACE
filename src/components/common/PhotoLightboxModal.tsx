import React, { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { getPrivateFileSignedUrl } from '@/services/storageApi'
import { useToast } from '@/components/ui/toast'
import { useImageViewerZoom } from '@/hooks/useImageViewerZoom'
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  Eye,
  Maximize2,
  Minimize2,
} from 'lucide-react'

export interface LightboxPhotoItem {
  id?: string
  file_id: string
  caption?: string | null
  title?: string | null
  original_name?: string | null
}

interface PhotoLightboxModalProps {
  open: boolean
  onClose: () => void
  photos: LightboxPhotoItem[]
  initialIndex?: number
  onDownload?: (fileId: string) => void
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  open,
  onClose,
  photos,
  initialIndex = 0,
  onDownload,
}) => {
  const { toast } = useToast()
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex)

  useEffect(() => {
    if (open) {
      setCurrentIndex(initialIndex)
    }
  }, [open, initialIndex])

  const currentPhoto = photos[currentIndex] || null

  const { data: signedData, isLoading, isError } = useQuery({
    queryKey: ['signed-url', currentPhoto?.file_id, false],
    queryFn: () =>
      currentPhoto?.file_id ? getPrivateFileSignedUrl(currentPhoto.file_id, false) : null,
    enabled: Boolean(open && currentPhoto?.file_id),
    staleTime: 300_000,
    retry: 1,
  })

  const handleNext = useCallback(() => {
    if (currentIndex < photos.length - 1) {
      setCurrentIndex((prev) => prev + 1)
    }
  }, [currentIndex, photos.length])

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1)
    }
  }, [currentIndex])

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
    open: Boolean(open && currentPhoto),
    onClose,
    onNext: photos.length > 1 ? handleNext : undefined,
    onPrev: photos.length > 1 ? handlePrev : undefined,
    resetKey: `${currentIndex}-${currentPhoto?.file_id ?? ''}`,
  })

  const handleDownloadOriginal = async () => {
    if (!currentPhoto?.file_id) return
    if (onDownload) {
      onDownload(currentPhoto.file_id)
      return
    }

    try {
      const res = await getPrivateFileSignedUrl(currentPhoto.file_id, true)
      if (res?.signedUrl) {
        window.open(res.signedUrl, '_blank')
      }
    } catch {
      toast({
        title: 'Gagal Mengunduh Foto',
        description: 'Tautan unduhan berkas asli tidak dapat diakses.',
        variant: 'error',
      })
    }
  }

  if (!open || !currentPhoto) return null
  if (typeof document === 'undefined') return null

  const title =
    currentPhoto.caption ||
    currentPhoto.title ||
    currentPhoto.original_name ||
    'Dokumentasi Kegiatan'

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[95] flex flex-col bg-charcoal/95 backdrop-blur-md select-none overscroll-none"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between px-4 sm:px-6 py-3 bg-charcoal/70 border-b border-white/10 text-white z-10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0 pr-4">
          <Eye className="h-4 w-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-white truncate max-w-md sm:max-w-xl">
              {title}
            </h2>
            {photos.length > 1 && (
              <p className="text-[11px] text-white/60">
                Foto {currentIndex + 1} dari {photos.length}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center rounded-lg bg-white/10 p-0.5 mr-1 border border-white/15">
            <button
              type="button"
              onClick={zoomOut}
              disabled={scale <= 1}
              className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
              title="Perkecil (-)"
              aria-label="Perkecil zoom"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="px-2 text-[11px] font-mono text-white/90 min-w-11 text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={scale >= 4}
              className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
              title="Perbesar (+)"
              aria-label="Perbesar zoom"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            {scale > 1 && (
              <button
                type="button"
                onClick={resetZoom}
                className="p-1.5 rounded text-emerald-300 hover:text-white hover:bg-white/10 transition-colors"
                title="Reset Zoom (0)"
                aria-label="Reset zoom"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>

          {canFullscreen && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors border border-white/15"
              title={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
              aria-label={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadOriginal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs transition-colors border border-white/15"
            title="Unduh Berkas Asli"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Unduh Asli</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white transition-colors border border-white/15 ml-1"
            title="Tutup (Esc)"
            aria-label="Tutup viewer gambar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stage Area */}
      <div
        ref={stageRef}
        className="relative flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden touch-none"
      >
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handlePrev()
              }}
              disabled={currentIndex === 0}
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 p-2 sm:p-3 rounded-full bg-charcoal/70 text-white hover:bg-charcoal border border-white/20 disabled:opacity-20 transition-all shadow-lg"
              title="Foto Sebelumnya"
              aria-label="Foto sebelumnya"
            >
              <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleNext()
              }}
              disabled={currentIndex === photos.length - 1}
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 p-2 sm:p-3 rounded-full bg-charcoal/70 text-white hover:bg-charcoal border border-white/20 disabled:opacity-20 transition-all shadow-lg"
              title="Foto Berikutnya"
              aria-label="Foto berikutnya"
            >
              <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
          </>
        )}

        <div
          className="relative max-w-full max-h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 p-12 text-white">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
              <p className="text-xs text-white/70">Memuat berkas gambar resolusi penuh...</p>
            </div>
          ) : isError || !signedData?.signedUrl ? (
            <div className="p-8 text-center text-white bg-charcoal/60 rounded-xl border border-white/10 max-w-md">
              <AlertCircle className="h-8 w-8 text-rose-400 mx-auto mb-2" />
              <p className="text-sm font-semibold">Gagal Memuat Gambar</p>
              <p className="text-xs text-white/60 mt-1">
                Tautan berkas privat tidak dapat diakses atau telah kedaluwarsa.
              </p>
            </div>
          ) : (
            <div
              className={`select-none will-change-transform ${
                isDragging ? '' : 'transition-transform duration-150 ease-out'
              } ${
                scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
              }`}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              }}
              {...pointerHandlers}
              onDoubleClick={(e) => {
                e.stopPropagation()
                toggleZoom()
              }}
            >
              <img
                src={signedData.signedUrl}
                alt={title}
                className="max-h-[82vh] max-w-[92vw] w-auto h-auto object-contain rounded-md shadow-2xl pointer-events-auto"
                draggable={false}
              />
            </div>
          )}
        </div>
      </div>

      {/* Footer Hint */}
      <div
        className="px-4 py-2 bg-charcoal/80 border-t border-white/10 text-white/70 text-[11px] flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <span>Scroll mouse / pinch untuk zoom · Geser saat diperbesar · Klik ganda (1x &harr; 2x)</span>
        </div>
        <div className="text-white/50 text-[10px]">
          Tekan <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-white">Esc</kbd> untuk menutup
        </div>
      </div>
    </div>,
    document.body
  )
}
