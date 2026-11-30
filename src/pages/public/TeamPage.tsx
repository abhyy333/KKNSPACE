import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Building2,
  GraduationCap,
  Users,
  Code2,
  ArrowRight,
  Maximize2,
  Edit,
  GitBranch,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react'
import {
  PublicCardGridSkeleton,
  PublicEmptyState,
  PublicSectionError,
} from '@/components/public/PublicQueryStates'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { ACADEMIC_STATUS_LABELS } from '@/lib/directory'
import { BrandLogo } from '@/components/brand/BrandLogo'
import {
  fetchPublicTeamDirectory,
  fetchPublicTeamPhotoUrl,
  fetchPublicTeamStructurePhoto,
  DEFAULT_TEAM_STRUCTURE_IMAGE,
  type PublicTeamMember,
} from '@/services/publicApi'
import { SeoHead } from '@/components/seo/SeoHead'
import { SEO_DICTIONARY, generateBreadcrumbSchema } from '@/config/seo'
import { useLocale } from '@/i18n'
import { useAuth } from '@/hooks/useAuth'
import { StructureUploadModal } from '@/components/team/StructureUploadModal'

function getAvatarInitial(fullName: string): string {
  const initial = fullName.trim().charAt(0).toUpperCase()
  return initial || 'K'
}

function getRoleBadgeVariant(role: PublicTeamMember['role']): 'sand' | 'default' | 'secondary' {
  if (role === 'dpl') return 'sand'
  if (role === 'ketua') return 'default'
  return 'secondary'
}

const PublicMemberAvatar: React.FC<{ member: PublicTeamMember }> = ({ member }) => {
  const [imageError, setImageError] = useState(false)

  const { data: photoUrl } = useQuery({
    queryKey: ['public', 'team-photo', member.id],
    queryFn: () => fetchPublicTeamPhotoUrl(member.id),
    enabled: member.has_photo && !imageError,
    staleTime: 240_000,
    retry: 1,
  })

  if (member.has_photo && photoUrl && !imageError) {
    return (
      <img
        src={photoUrl}
        alt={`Foto profil ${member.full_name}`}
        onError={() => setImageError(true)}
        className="h-12 w-12 shrink-0 rounded-full object-cover border border-sage-200 bg-sage-50"
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sage-100 text-sage-800 font-serif font-bold text-lg border border-sage-200"
    >
      {getAvatarInitial(member.full_name)}
    </div>
  )
}

export const TeamPage: React.FC = () => {
  const { locale } = useLocale()
  const { isSuperAdmin, membership } = useAuth()
  const seo = SEO_DICTIONARY[locale].team

  // Permission: Super Admin or Ketua/Sekretaris KKN
  const canManageStructure = Boolean(
    isSuperAdmin ||
      (membership?.status === 'active' &&
        (membership.role === 'ketua' || membership.role === 'sekretaris'))
  )

  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [adminModalOpen, setAdminModalOpen] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(1)

  const {
    data: members = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['public', 'team-directory'],
    queryFn: fetchPublicTeamDirectory,
    staleTime: 60_000,
    retry: 2,
  })

  const { data: structurePhotoUrl = DEFAULT_TEAM_STRUCTURE_IMAGE } = useQuery({
    queryKey: ['public', 'team-structure-photo'],
    queryFn: fetchPublicTeamStructurePhoto,
    staleTime: 60_000,
    retry: 1,
  })

  const breadcrumbs = [
    { name: 'Beranda', url: '/' },
    { name: 'Tim KKN', url: '/tim' },
  ]

  const handleOpenLightbox = () => {
    setZoomLevel(1)
    setLightboxOpen(true)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      <SeoHead
        title={seo.title}
        description={seo.description}
        canonicalPath="/tim"
        keywords={seo.keywords}
        structuredData={[generateBreadcrumbSchema(breadcrumbs)]}
      />

      {/* Header Banner */}
      <div className="border-b border-warm-300 pb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <BrandLogo size="lg" className="h-14 w-14 shrink-0 drop-shadow-xs hidden sm:block mt-0.5" />
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sage-700">
              <Users className="h-3.5 w-3.5" />
              <span>KKN Pringgasela Selatan 2026–2027 · Universitas Mataram</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-charcoal mt-1">
              Tim Pengabdian Mahasiswa KKN
            </h1>
            <p className="text-xs text-charcoal-muted mt-1.5 max-w-2xl">
              Kolaborasi multidisiplin 10 mahasiswa Universitas Mataram dan Dosen Pembimbing Lapangan untuk memajukan Desa Pringgasela Selatan.
            </p>
          </div>
        </div>
        {!isLoading && !isError && members.length > 0 && (
          <div className="text-xs font-medium text-sage-800 bg-sage-100 border border-sage-200 rounded-full px-3 py-1 self-start sm:self-auto shrink-0">
            {members.length} Anggota Aktif
          </div>
        )}
      </div>

      {/* ================= BAGIAN 1: STRUKTUR PENGURUS KKN ================= */}
      <Card className="border-warm-300 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-5 sm:p-6 pb-3 border-b border-warm-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-sage-500 text-sage-800 bg-sage-50 text-[10px] font-semibold uppercase tracking-wider">
                <GitBranch className="h-3 w-3 mr-1" />
                Bagan Kepengurusan
              </Badge>
              <span className="text-xs text-charcoal-muted">Periode II 2026</span>
            </div>
            <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-charcoal mt-1">
              Struktur Pengurus KKN
            </CardTitle>
            <CardDescription className="text-xs text-charcoal-muted mt-0.5">
              Bagan resmi struktur personalia dan hierarki pembagian tugas tim KKN Desa Pringgasela Selatan.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            {canManageStructure && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAdminModalOpen(true)}
                className="text-xs gap-1.5 border-sage-300 bg-sage-50 text-sage-800 hover:bg-sage-100 font-medium"
                title="Kelola foto bagan struktur organisasi"
              >
                <Edit className="h-3.5 w-3.5" />
                <span>Ganti Foto Bagan</span>
              </Button>
            )}

            <Button
              size="sm"
              onClick={handleOpenLightbox}
              className="text-xs gap-1.5 bg-sage-700 hover:bg-sage-800 text-white shadow-subtle"
              title="Perbesar tampilan bagan struktur"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Perbesar Bagan</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6 bg-warm-50/40">
          <div
            onClick={handleOpenLightbox}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                handleOpenLightbox()
              }
            }}
            aria-label="Klik untuk memperbesar tampilan struktur pengurus KKN"
            className="group relative cursor-pointer overflow-hidden rounded-xl border border-warm-300 bg-white p-2 sm:p-4 transition-all hover:border-sage-400 hover:shadow-md focus:outline-hidden focus:ring-2 focus:ring-sage-500"
          >
            {/* Image Container with strict object-fit: contain */}
            <div className="w-full flex items-center justify-center min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] max-h-[600px] overflow-hidden">
              <img
                src={structurePhotoUrl}
                alt="Bagan Struktur Pengurus KKN Desa Pringgasela Selatan Universitas Mataram"
                className="w-full h-auto max-h-[560px] object-contain transition-transform duration-200 group-hover:scale-[1.01]"
                loading="eager"
              />
            </div>

            {/* Hover Indicator Overlay */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-gradient-to-t from-charcoal/60 via-charcoal/20 to-transparent p-4 opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity">
              <span className="flex items-center gap-1.5 rounded-full bg-charcoal/80 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-xs shadow-md">
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Klik untuk memperbesar &amp; membaca nama jabatan</span>
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-charcoal-muted">
            <p>
              * Klik gambar untuk membuka tampilan resolusi penuh agar nama, NIM, dan jabatan dapat dibaca dengan jelas.
            </p>
            <span className="shrink-0 font-medium text-sage-800">
              10 Mahasiswa &amp; 1 DPL
            </span>
          </div>
        </CardContent>
      </Card>

      {/* ================= BAGIAN 2: DAFTAR ANGGOTA TIM KKN ================= */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-warm-200 pb-2">
          <div>
            <h2 className="text-xl font-serif font-bold text-charcoal">
              Personalia Tim Mahasiswa &amp; DPL
            </h2>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Profil resmi dan program studi masing-masing pengurus tim KKN.
            </p>
          </div>
        </div>

        {isLoading ? (
          <PublicCardGridSkeleton
            count={6}
            columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          />
        ) : isError ? (
          <PublicSectionError
            title="Direktori tim belum dapat dimuat"
            message={
              error instanceof Error
                ? error.message
                : 'Terjadi kendala saat mengambil daftar resmi anggota tim KKN.'
            }
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          />
        ) : members.length === 0 ? (
          <PublicEmptyState
            icon={<Users className="h-5 w-5" />}
            title="Belum ada anggota tim yang ditampilkan"
            description="Daftar resmi anggota aktif tim KKN akan muncul di sini setelah tersedia di direktori kelompok."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {members.map((member) => (
              <Card key={member.id} className="border-warm-300 bg-white hover:shadow-card transition-shadow">
                <CardContent className="p-5 flex items-start gap-4">
                  <PublicMemberAvatar member={member} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={getRoleBadgeVariant(member.role)}>
                        {member.position_label}
                      </Badge>
                      {member.full_name.toLowerCase().includes('abdul habir') && (
                        <Badge variant="outline" className="border-sage-400 text-sage-800 bg-sage-50 text-[10px]">
                          Developer
                        </Badge>
                      )}
                    </div>
                    {member.full_name.toLowerCase().includes('abdul habir') ? (
                      <Link
                        to="/developer/abdul-habir-al-majdi"
                        className="group block pt-1 text-sm font-semibold text-sage-800 hover:text-sage-900 transition-colors"
                        title="Lihat Profil Developer Abdul Habir Al Majdi"
                      >
                        <span>{member.full_name}</span>
                        <span className="block text-[11px] font-normal text-sage-600 group-hover:underline">
                          Lihat Profil Developer →
                        </span>
                      </Link>
                    ) : (
                      <h3 className="text-sm font-semibold text-charcoal pt-1 break-words">
                        {member.full_name}
                      </h3>
                    )}
                    <div className="flex items-start gap-1.5 text-xs text-charcoal-muted pt-0.5">
                      <Building2 className="h-3.5 w-3.5 text-sage-600 shrink-0 mt-0.5" />
                      <span className="break-words">
                        {member.university || 'Universitas Mataram'}
                      </span>
                    </div>
                    <div className="flex items-start gap-1.5 text-xs text-charcoal-muted">
                      <GraduationCap className="h-3.5 w-3.5 text-sage-600 shrink-0 mt-0.5" />
                      <span className="break-words">{member.study_program}</span>
                    </div>
                    <div className="text-[11px] text-charcoal-muted">
                      {ACADEMIC_STATUS_LABELS[member.academic_status]}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Project Authorship Notice */}
      <div className="rounded-2xl border border-warm-200 bg-white/80 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage-100 text-sage-800 border border-sage-200">
            <Code2 className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-charcoal">
              Pengembangan Sistem &amp; Digital Workspace
            </h4>
            <p className="text-[11px] text-charcoal-muted">
              Platform KKN SPACE dirancang dan dikembangkan oleh <strong>Abdul Habir Al Majdi</strong> (Teknik Elektro UNRAM).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/projects/kkn-space"
            className="inline-flex items-center gap-1 text-xs font-medium text-sage-700 hover:text-sage-800 underline underline-offset-4"
          >
            <span>Detail Project</span>
          </Link>
          <span className="text-warm-300">·</span>
          <Link
            to="/developer/abdul-habir-al-majdi"
            className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 hover:text-sage-800 underline underline-offset-4"
          >
            <span>Profil Developer</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* ================= LIGHTBOX MODAL ================= */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-charcoal/95 backdrop-blur-md select-none overscroll-none animate-in fade-in duration-200"
          onClick={() => setLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between px-4 sm:px-6 py-3 bg-charcoal/80 border-b border-white/10 text-white z-10 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 min-w-0 pr-4">
              <GitBranch className="h-4 w-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">
                  Struktur Pengurus KKN Desa Pringgasela Selatan
                </h3>
                <p className="text-[11px] text-white/60">
                  Universitas Mataram 2026–2027 · Tampilan Penuh
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Zoom Controls */}
              <div className="flex items-center rounded-lg bg-white/10 p-0.5 border border-white/15">
                <button
                  type="button"
                  onClick={() => setZoomLevel((prev) => Math.max(prev - 0.5, 1))}
                  disabled={zoomLevel <= 1}
                  className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                  title="Perkecil"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="px-2 text-[11px] font-mono text-white/90 min-w-10 text-center">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomLevel((prev) => Math.min(prev + 0.5, 3))}
                  disabled={zoomLevel >= 3}
                  className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                  title="Perbesar"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                {zoomLevel > 1 && (
                  <button
                    type="button"
                    onClick={() => setZoomLevel(1)}
                    className="p-1.5 rounded text-emerald-300 hover:text-white hover:bg-white/10 transition-colors"
                    title="Reset Zoom"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>

              {canManageStructure && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxOpen(false)
                    setAdminModalOpen(true)
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs transition-colors border border-white/15"
                  title="Ganti Foto Struktur"
                >
                  <Edit className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ganti Foto</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white transition-colors border border-white/15 ml-1"
                title="Tutup (Esc)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Lightbox Image Center Area */}
          <div
            className="relative flex-1 flex items-center justify-center p-3 sm:p-6 overflow-auto"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="max-w-full max-h-full flex items-center justify-center transition-transform duration-150 ease-out"
              style={{ transform: `scale(${zoomLevel})` }}
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={structurePhotoUrl}
                alt="Struktur Pengurus KKN Desa Pringgasela Selatan - Tampilan Penuh"
                className="max-h-[82vh] max-w-[94vw] w-auto h-auto object-contain rounded-lg shadow-2xl bg-white/5"
              />
            </div>
          </div>

          {/* Bottom Footer Info */}
          <div
            className="px-4 py-2.5 bg-charcoal/85 border-t border-white/10 text-white/70 text-[11px] flex flex-wrap items-center justify-between gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <span>Bagan Struktur Pengurus KKN Desa Pringgasela Selatan · Format Utuh (object-fit: contain)</span>
            <div className="text-white/50 text-[10px]">
              Tekan <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-white">Esc</kbd> untuk menutup
            </div>
          </div>
        </div>
      )}

      {/* Admin Structure Upload Modal */}
      {canManageStructure && (
        <StructureUploadModal
          open={adminModalOpen}
          onClose={() => setAdminModalOpen(false)}
          currentPhotoUrl={structurePhotoUrl}
        />
      )}
    </div>
  )
}
