import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Users,
  ZoomIn,
  Edit3,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Download,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DEFAULT_ORGANIZATION_STRUCTURE_URL,
  fetchPublicOrganizationStructure,
} from '@/services/publicApi'
import { OrganizationStructureLightbox } from './OrganizationStructureLightbox'
import { EditOrganizationStructureModal } from './EditOrganizationStructureModal'

interface OrganizationStructureSectionProps {
  canManage?: boolean
}

export const OrganizationStructureSection: React.FC<OrganizationStructureSectionProps> = ({
  canManage = false,
}) => {
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageError, setImageError] = useState(false)

  const {
    data: structure = {
      imageUrl: DEFAULT_ORGANIZATION_STRUCTURE_URL,
      fileId: null,
      updatedAt: null,
      title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
      isCustom: false,
    },
    isLoading,
  } = useQuery({
    queryKey: ['public', 'organization-structure'],
    queryFn: fetchPublicOrganizationStructure,
    staleTime: 60_000,
  })

  const currentDisplayUrl = structure.imageUrl || DEFAULT_ORGANIZATION_STRUCTURE_URL

  return (
    <section aria-labelledby="struktur-pengurus-heading" className="space-y-4">
      <Card className="border-warm-300 bg-white shadow-card overflow-hidden">
        {/* Section Header */}
        <CardHeader className="p-5 sm:p-6 pb-4 border-b border-warm-200 bg-warm-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sage-800">
                <Users className="h-3.5 w-3.5" />
                <span>Bagan Kepengurusan Resmi</span>
              </span>
              <Badge variant="outline" className="border-sage-400 text-sage-800 bg-sage-50 text-[10px]">
                Periode 2026–2027
              </Badge>
              {structure.isCustom && (
                <Badge variant="sand" className="text-[10px] gap-1">
                  <Sparkles className="h-2.5 w-2.5" />
                  <span>Kustom</span>
                </Badge>
              )}
            </div>

            <h2
              id="struktur-pengurus-heading"
              className="text-xl sm:text-2xl font-serif font-semibold text-charcoal"
            >
              Struktur Pengurus KKN
            </h2>

            <p className="text-xs text-charcoal-muted max-w-3xl leading-relaxed">
              Bagan susunan hirarki organisasi Tim KKN Universitas Mataram di Desa Pringgasela Selatan.
              Mencakup Dosen Pembimbing Lapangan (DPL), Ketua, Bendahara, Sekretaris, serta seluruh divisi kerja.
            </p>
          </div>

          {/* Action buttons (Admin edit & Zoom hint) */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditModalOpen(true)}
                className="text-xs gap-1.5 border-sage-300 bg-sage-50 text-sage-800 hover:bg-sage-100 shadow-xs"
                title="Kelola atau unggah foto struktur organisasi baru"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Struktur Organisasi</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLightboxOpen(true)}
              className="text-xs gap-1.5 border-warm-300 bg-white text-charcoal hover:bg-warm-100 shadow-xs"
              title="Perbesar bagan struktur organisasi"
            >
              <ZoomIn className="h-3.5 w-3.5 text-sage-700" />
              <span>Perbesar Bagan</span>
            </Button>
          </div>
        </CardHeader>

        {/* Content Body: The Organization Structure Image */}
        <CardContent className="p-4 sm:p-6 lg:p-8 bg-warm-50/20">
          <div className="relative group rounded-xl border border-warm-200/90 bg-white overflow-hidden p-2 sm:p-4 md:p-6 flex items-center justify-center transition-all hover:border-sage-300 hover:shadow-subtle">
            {isLoading && (
              <div className="w-full h-80 sm:h-96 flex items-center justify-center">
                <Skeleton className="w-full h-full rounded-lg" />
              </div>
            )}

            {imageError ? (
              <div className="py-16 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warm-100 text-charcoal-muted">
                  <ImageIcon className="h-6 w-6" />
                </div>
                <p className="text-xs text-charcoal font-medium">
                  Bagan struktur organisasi sedang dalam pembaruan.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setImageError(false)
                    setImageLoaded(false)
                  }}
                  className="text-xs"
                >
                  Coba Muat Ulang
                </Button>
              </div>
            ) : (
              <div
                className="w-full cursor-pointer relative"
                onClick={() => setLightboxOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setLightboxOpen(true)
                  }
                }}
                aria-label="Klik untuk memperbesar bagan struktur pengurus KKN"
              >
                {/* 
                  Requirements:
                  - Tampilkan gambar struktur organisasi secara utuh, jangan dipotong atau diubah rasio aslinya.
                  - Gunakan object-fit: contain.
                  - Buat gambar responsif untuk desktop, tablet, dan mobile.
                */}
                <img
                  src={currentDisplayUrl}
                  alt="Bagan Struktur Pengurus KKN Desa Pringgasela Selatan Periode 2026–2027 Universitas Mataram"
                  style={{ objectFit: 'contain' }}
                  onLoad={() => setImageLoaded(true)}
                  onError={() => {
                    // If custom image fails to load, fallback safely to default
                    if (currentDisplayUrl !== DEFAULT_ORGANIZATION_STRUCTURE_URL) {
                      setImageError(false)
                    } else {
                      setImageError(true)
                    }
                  }}
                  className={`w-full h-auto max-h-[500px] sm:max-h-[640px] lg:max-h-[760px] mx-auto rounded transition-opacity duration-300 ${
                    imageLoaded ? 'opacity-100' : 'opacity-90'
                  }`}
                  loading="lazy"
                />

                {/* Subtle Hover Overlay Hint */}
                <div className="absolute inset-0 bg-charcoal/0 group-hover:bg-charcoal/10 transition-colors rounded flex items-end justify-center pb-4 pointer-events-none">
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-charcoal/85 text-white text-[11px] font-medium shadow-md backdrop-blur-xs">
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>Klik untuk melihat ukuran penuh / perbesar</span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Footer Caption */}
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-1 text-[11px] text-charcoal-muted">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-sage-600 shrink-0" />
              <span>Dokumen visual resmi Tim KKN Pemberdayaan Desa Pringgasela Selatan.</span>
            </div>
            <div className="flex items-center gap-3 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="text-sage-700 hover:text-sage-800 hover:underline font-medium inline-flex items-center gap-1"
              >
                <span>Buka Lightbox</span>
                <span>↗</span>
              </button>
              <span>·</span>
              <a
                href={currentDisplayUrl}
                download="struktur-pengurus-kkn-desa-pringgasela-selatan.png"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sage-700 hover:text-sage-800 hover:underline font-medium inline-flex items-center gap-1"
              >
                <Download className="h-3 w-3" />
                <span>Unduh Gambar</span>
              </a>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lightbox for large view */}
      <OrganizationStructureLightbox
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        imageUrl={currentDisplayUrl}
        title="Struktur Pengurus KKN Desa Pringgasela Selatan"
      />

      {/* Admin Edit Modal */}
      {canManage && (
        <EditOrganizationStructureModal
          open={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          currentImageUrl={currentDisplayUrl}
          isCustom={structure.isCustom}
        />
      )}
    </section>
  )
}
