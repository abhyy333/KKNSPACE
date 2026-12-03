import React, { useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Image as ImageIcon,
  MapPin,
  X,
  ChevronLeft,
  ChevronRight,
  Info,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { VillageSubnav } from '@/components/village/VillageSubnav'
import { fetchVillageGalleryItems } from '@/services/villageApi'
import type { VillageGalleryItem } from '@/types/village'
import { SeoHead } from '@/components/seo/SeoHead'
import { SEO_DICTIONARY, generateBreadcrumbSchema, generateVillagePlaceSchema } from '@/config/seo'
import { useLocale } from '@/i18n'
import { useImageViewerZoom } from '@/hooks/useImageViewerZoom'

export const VillageGalleryPage: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const { locale } = useLocale()
  const seo = SEO_DICTIONARY[locale].villageGallery
  const breadcrumbs = [
    { name: 'Beranda', url: '/' },
    { name: 'Profil Desa', url: '/profil-desa' },
    { name: 'Galeri Foto Desa', url: '/profil-desa/galeri' },
  ]

  const { data: galleryItems = [] } = useQuery({
    queryKey: ['village-gallery', selectedCategory],
    queryFn: () => fetchVillageGalleryItems(selectedCategory),
  })

  const categories = [
    { id: 'all', label: 'Semua Koleksi' },
    { id: 'kerajinan', label: 'Tenun & Kerajinan' },
    { id: 'budaya', label: 'Adat & Budaya' },
    { id: 'festival', label: 'Festival Dongdala' },
    { id: 'alam', label: 'Alam & Air Terjun' },
    { id: 'masyarakat', label: 'Kehidupan Masyarakat' },
  ]

  const activePhoto: VillageGalleryItem | null =
    lightboxIndex !== null ? galleryItems[lightboxIndex] : null

  const handleCloseLightbox = useCallback(() => setLightboxIndex(null), [])
  const handlePrevLightbox = useCallback(() => {
    setLightboxIndex((prev) =>
      prev !== null && galleryItems.length > 0
        ? (prev - 1 + galleryItems.length) % galleryItems.length
        : null
    )
  }, [galleryItems.length])
  const handleNextLightbox = useCallback(() => {
    setLightboxIndex((prev) =>
      prev !== null && galleryItems.length > 0 ? (prev + 1) % galleryItems.length : null
    )
  }, [galleryItems.length])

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
    open: Boolean(activePhoto && lightboxIndex !== null),
    onClose: handleCloseLightbox,
    onPrev: galleryItems.length > 1 ? handlePrevLightbox : undefined,
    onNext: galleryItems.length > 1 ? handleNextLightbox : undefined,
    resetKey: lightboxIndex ?? -1,
  })

  return (
    <div className="min-h-screen bg-warm-100/60 pb-20">
      <SeoHead
        title={seo.title}
        description={seo.description}
        canonicalPath="/profil-desa/galeri"
        keywords={seo.keywords}
        structuredData={[generateVillagePlaceSchema(), generateBreadcrumbSchema(breadcrumbs)]}
      />
      <VillageSubnav />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 space-y-10">
        {/* Header Section */}
        <div className="border-b border-warm-300 pb-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sage-700">
            <ImageIcon className="h-4 w-4" />
            <span>Dokumentasi Visual Terverifikasi</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-charcoal">
            Galeri Fotografi Desa Pringgasela Selatan
          </h1>
          <p className="text-sm text-charcoal-muted max-w-3xl leading-relaxed">
            Kumpulan potret otentik lanskap, perajin tenun gedogan, kehangatan masyarakat, dan
            perhelatan budaya dari arsip resmi Pemerintah Desa dan media nasional terpercaya.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all duration-200 ${
                selectedCategory === cat.id
                  ? 'bg-sage-800 text-white shadow-sm ring-1 ring-sage-900/20'
                  : 'bg-white text-charcoal-muted border border-warm-300 hover:border-sage-400 hover:text-charcoal'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Gallery Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {galleryItems.map((item, idx) => (
            <div
              key={item.id}
              onClick={() => setLightboxIndex(idx)}
              className="group cursor-pointer rounded-2xl overflow-hidden bg-white border border-warm-300 shadow-sm hover:shadow-xl hover:border-sage-500 transition-all duration-300 flex flex-col justify-between"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-warm-200">
                <img
                  src={item.image_url}
                  alt={item.alt_text}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-charcoal/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                  <span className="text-white text-xs font-medium flex items-center gap-1.5">
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Perbesar Foto</span>
                  </span>
                </div>
                <div className="absolute top-3 left-3">
                  <Badge className="bg-charcoal/80 text-white backdrop-blur-sm border-none text-[9px] uppercase font-serif">
                    {item.category}
                  </Badge>
                </div>
              </div>

              <div className="p-4 space-y-2">
                <h3 className="font-serif font-bold text-charcoal text-sm group-hover:text-sage-800 transition-colors line-clamp-1">
                  {item.title}
                </h3>
                <p className="text-xs text-charcoal-muted line-clamp-2 leading-relaxed">
                  {item.caption}
                </p>
                <div className="pt-2 border-t border-warm-100 flex items-center justify-between text-[10px] text-charcoal-muted">
                  <span className="flex items-center gap-1 truncate max-w-[150px]">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{item.location}</span>
                  </span>
                  <span>Tahun {item.year_taken}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Ethical Photography Notice */}
        <div className="p-4 rounded-xl bg-warm-50 border border-warm-200 text-xs text-charcoal-muted flex items-start gap-2.5">
          <Info className="h-4 w-4 text-sage-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-charcoal">Jaminan Keaslian Visual: </span>
            Seluruh foto yang ditampilkan merupakan dokumentasi asli Desa Pringgasela Selatan dari
            kegiatan lapangan, arsip resmi Kemendikbudristek RI, Kompas.id, Massmedia.id, dan Kick
            News. Tidak ada penggunaan foto stok generik atau hasil generasi AI.
          </div>
        </div>
      </div>

      {/* Lightbox Modal (Portaled with Wheel/Pinch Zoom & Scroll Lock) */}
      {activePhoto && lightboxIndex !== null && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={overlayRef}
            role="dialog"
            aria-modal="true"
            aria-label={activePhoto.title}
            className="fixed inset-0 z-[95] bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 text-white select-none overscroll-none animate-in fade-in duration-200"
            onClick={handleCloseLightbox}
          >
            {/* Top Bar */}
            <div
              className="flex items-center justify-between gap-3 z-10 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-0.5 min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider text-sage-300">
                  Foto {lightboxIndex + 1} dari {galleryItems.length}
                </span>
                <h4 className="text-sm font-serif font-bold text-white max-w-xl truncate">
                  {activePhoto.title}
                </h4>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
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

                {canFullscreen && (
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition-colors"
                    aria-label={isFullscreen ? 'Keluar fullscreen' : 'Layar penuh'}
                  >
                    {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseLightbox}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition-colors"
                  aria-label="Tutup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Center Image with Prev / Next Navigation + Zoom/Pan */}
            <div
              ref={stageRef}
              className="relative flex-1 flex items-center justify-center my-2 min-h-0 overflow-hidden touch-none"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handlePrevLightbox()
                }}
                className="absolute left-2 sm:left-4 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/20 flex items-center justify-center text-white transition-colors"
                aria-label="Foto sebelumnya"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>

              <div
                className={`max-h-[72vh] max-w-[90vw] flex items-center justify-center will-change-transform ${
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
                <img
                  src={activePhoto.image_url}
                  alt={activePhoto.alt_text}
                  className="max-h-[72vh] max-w-[90vw] w-auto h-auto object-contain rounded-lg shadow-2xl"
                  draggable={false}
                />
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleNextLightbox()
                }}
                className="absolute right-2 sm:right-4 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/20 flex items-center justify-center text-white transition-colors"
                aria-label="Foto berikutnya"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>

            {/* Bottom Bar: Metadata & Credits */}
            <div
              className="bg-black/60 backdrop-blur-md rounded-xl p-4 border border-white/10 max-w-3xl mx-auto w-full text-xs space-y-1.5 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-warm-100 font-sans leading-relaxed">
                {activePhoto.caption}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-warm-300">
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-sage-400" />
                  <span>{activePhoto.location}</span>
                </span>
                <span>Kredit Foto: {activePhoto.credit}</span>
                <span>Tahun {activePhoto.year_taken}</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
