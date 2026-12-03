import React from 'react'
import { createPortal } from 'react-dom'
import { X, ZoomIn, ZoomOut, RotateCcw, Download, Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useImageViewerZoom } from '@/hooks/useImageViewerZoom'

interface OrganizationStructureLightboxProps {
  open: boolean
  onClose: () => void
  imageUrl: string
  title?: string
}

export const OrganizationStructureLightbox: React.FC<OrganizationStructureLightboxProps> = ({
  open,
  onClose,
  imageUrl,
  title = 'Struktur Pengurus KKN Desa Pringgasela Selatan',
}) => {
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
    open,
    onClose,
    resetKey: imageUrl,
  })

  if (!open) return null
  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Tampilan Besar Struktur Pengurus KKN"
      className="fixed inset-0 z-[95] flex flex-col bg-charcoal/95 backdrop-blur-md text-white select-none overscroll-none animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Lightbox Header */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-charcoal-dark/70 border-b border-white/10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 pr-4">
          <h2 className="text-sm sm:text-base font-serif font-semibold text-warm-100 truncate">
            {title}
          </h2>
          <p className="text-[11px] text-warm-300/80 truncate">
            Gunakan scroll mouse, pinch, atau tombol kontrol untuk memperbesar dan menggeser bagan
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1 bg-white/10 rounded-lg p-0.5 border border-white/10 mr-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={zoomOut}
              disabled={scale <= 1}
              className="h-8 w-8 text-white hover:bg-white/20"
              title="Perkecil (–)"
              aria-label="Perkecil zoom"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <span className="text-xs font-mono font-medium px-2 py-1 min-w-[50px] text-center text-warm-200">
              {Math.round(scale * 100)}%
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={zoomIn}
              disabled={scale >= 4}
              className="h-8 w-8 text-white hover:bg-white/20"
              title="Perbesar (+)"
              aria-label="Perbesar zoom"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={resetZoom}
              disabled={scale === 1}
              className="h-8 w-8 text-white hover:bg-white/20"
              title="Reset Ukuran (0)"
              aria-label="Reset ukuran zoom"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>

          {canFullscreen && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void toggleFullscreen()}
              className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              title={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
              aria-label={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          )}

          <a
            href={imageUrl}
            download="struktur-pengurus-kkn-desa-pringgasela-selatan.png"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Unduh / Buka Gambar Asli"
            aria-label="Unduh gambar struktur"
          >
            <Download className="h-4 w-4" />
          </a>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-white hover:bg-red-500/20 hover:text-red-300"
            title="Tutup (Esc)"
            aria-label="Tutup tampilan lightbox"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Main Lightbox Stage with Wheel Zoom, Pinch, & Pan */}
      <div
        ref={stageRef}
        className="flex-1 overflow-hidden p-4 flex items-center justify-center touch-none"
      >
        <div
          className={`relative will-change-transform ${
            isDragging ? '' : 'transition-transform duration-150 ease-out'
          } ${
            scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
          }`}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transformOrigin: 'center center',
          }}
          {...pointerHandlers}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation()
            toggleZoom()
          }}
        >
          <img
            src={imageUrl}
            alt="Bagan Struktur Pengurus KKN Desa Pringgasela Selatan Periode 2026–2027 Universitas Mataram"
            className="max-w-[92vw] max-h-[82vh] w-auto h-auto object-contain rounded-lg shadow-2xl bg-warm-100"
            draggable={false}
          />
        </div>
      </div>

      {/* Mobile Zoom Bar */}
      <div
        className="sm:hidden flex items-center justify-center gap-2 p-3 bg-charcoal-dark/90 border-t border-white/10 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={zoomOut}
          disabled={scale <= 1}
          className="border-white/20 text-white bg-white/5 hover:bg-white/10 text-xs gap-1"
        >
          <ZoomOut className="h-3.5 w-3.5" />
          <span>Kecil</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={resetZoom}
          className="border-white/20 text-white bg-white/5 hover:bg-white/10 text-xs min-w-[70px]"
        >
          {Math.round(scale * 100)}%
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={zoomIn}
          disabled={scale >= 4}
          className="border-white/20 text-white bg-white/5 hover:bg-white/10 text-xs gap-1"
        >
          <ZoomIn className="h-3.5 w-3.5" />
          <span>Besar</span>
        </Button>
      </div>
    </div>,
    document.body
  )
}
