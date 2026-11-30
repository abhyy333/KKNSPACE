import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ZoomIn, ZoomOut, RotateCcw, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'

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
  const [scale, setScale] = useState(1)

  useEffect(() => {
    if (!open) {
      setScale(1)
      return
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === '+' || e.key === '=') {
        setScale((prev) => Math.min(prev + 0.25, 3))
      } else if (e.key === '-') {
        setScale((prev) => Math.max(prev - 0.25, 0.5))
      } else if (e.key === '0') {
        setScale(1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null
  if (typeof document === 'undefined') return null

  const handleZoomIn = () => setScale((prev) => Math.min(prev + 0.25, 3))
  const handleZoomOut = () => setScale((prev) => Math.max(prev - 0.25, 0.5))
  const handleResetZoom = () => setScale(1)

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tampilan Besar Struktur Pengurus KKN"
      className="fixed inset-0 z-50 flex flex-col bg-charcoal/95 backdrop-blur-md text-white select-none animate-in fade-in duration-200"
    >
      {/* Lightbox Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-charcoal-dark/70 border-b border-white/10 shrink-0">
        <div className="min-w-0 pr-4">
          <h2 className="text-sm sm:text-base font-serif font-semibold text-warm-100 truncate">
            {title}
          </h2>
          <p className="text-[11px] text-warm-300/80 truncate">
            Gunakan kontrol perbesaran untuk membaca detail nama dan divisi dengan jelas
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1 bg-white/10 rounded-lg p-0.5 border border-white/10 mr-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleZoomOut}
              disabled={scale <= 0.5}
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
              onClick={handleZoomIn}
              disabled={scale >= 3}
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
              onClick={handleResetZoom}
              className="h-8 w-8 text-white hover:bg-white/20"
              title="Reset Ukuran (0)"
              aria-label="Reset ukuran zoom"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>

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

      {/* Main Lightbox Body with Pan/Scroll */}
      <div
        className="flex-1 overflow-auto p-4 flex items-center justify-center cursor-zoom-out"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose()
          }
        }}
      >
        <div
          className="relative transition-transform duration-150 ease-out cursor-default"
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
          }}
          onClick={(e) => e.stopPropagation()}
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
      <div className="sm:hidden flex items-center justify-center gap-2 p-3 bg-charcoal-dark/90 border-t border-white/10 shrink-0">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleZoomOut}
          disabled={scale <= 0.5}
          className="border-white/20 text-white bg-white/5 hover:bg-white/10 text-xs gap-1"
        >
          <ZoomOut className="h-3.5 w-3.5" />
          <span>Kecil</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleResetZoom}
          className="border-white/20 text-white bg-white/5 hover:bg-white/10 text-xs min-w-[70px]"
        >
          {Math.round(scale * 100)}%
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleZoomIn}
          disabled={scale >= 3}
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
