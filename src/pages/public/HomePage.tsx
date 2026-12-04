import React, { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Users,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Megaphone,
  Award,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { PublicDocPhoto } from '@/components/public/PublicDocPhoto'
import { fetchHomePublicOverview, fetchPublicHeroSettings } from '@/services/publicApi'
import {
  formatPublicDate,
  formatPublicDateRange,
  PUBLIC_PROGRAM_STATUS_META,
} from '@/lib/publicFormat'
import {
  PublicCardGridSkeleton,
  PublicEmptyState,
  PublicSectionError,
} from '@/components/public/PublicQueryStates'
import { HomeSponsorsSection } from '@/components/public/HomeSponsorsSection'
import { useTranslation, useLocale } from '@/i18n'
import { SeoHead } from '@/components/seo/SeoHead'
import { SEO_DICTIONARY, generateVillagePlaceSchema } from '@/config/seo'
import { AnimatedHeading } from '@/components/motion/AnimatedHeading'
import { ScrollReveal } from '@/components/motion/ScrollReveal'
import { ensureGsapRegistered, getViewportMotionProfile, gsap } from '@/lib/motion'

export const HomePage: React.FC = () => {
  const { t } = useTranslation()
  const { locale } = useLocale()
  const seo = SEO_DICTIONARY[locale].home
  const {
    data: overview,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['public', 'home-overview'],
    queryFn: fetchHomePublicOverview,
    staleTime: 60_000,
    retry: 2,
  })

  const heroRef = useRef<HTMLDivElement | null>(null)

  const { data: heroSettings } = useQuery({
    queryKey: ['public', 'hero-settings'],
    queryFn: fetchPublicHeroSettings,
    staleTime: 60_000,
    retry: 1,
  })

  const heroEyebrow =
    heroSettings?.hero_eyebrow?.trim() ||
    'KKN PRINGGASELA SELATAN 2026–2027 · UNIVERSITAS MATARAM'
  const heroTitle = heroSettings?.hero_title?.trim() || t('publicHome.heroTitle')
  const heroDescription =
    heroSettings?.hero_description?.trim() || t('publicHome.heroSubtitle')
  const heroPrimaryCta =
    heroSettings?.hero_primary_cta_label?.trim() || t('nav.workspace')
  const heroSecondaryCta =
    heroSettings?.hero_secondary_cta_label?.trim() || t('publicHome.meetTeam')
  const showSecondaryCta = heroSettings?.hero_show_secondary_cta ?? true
  const showHeroLogo = heroSettings?.hero_show_logo ?? true

  useEffect(() => {
    const el = heroRef.current
    if (!el) return
    const profile = getViewportMotionProfile()
    if (profile === 'reduced') return

    ensureGsapRegistered()
    const isDesktop = profile === 'desktop'
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: isDesktop ? 18 : 10 },
        {
          opacity: 1,
          y: 0,
          duration: isDesktop ? 1.0 : 0.65,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      )

      const eyebrowEl = el.querySelector('[data-hero-eyebrow]')
      const descEl = el.querySelector('[data-hero-desc]')
      const ctaEls = el.querySelectorAll('[data-hero-cta]')
      const logoEl = el.querySelector('[data-hero-logo]')
      const bgPatternEl = el.querySelector('[data-hero-pattern]')

      if (eyebrowEl) {
        gsap.fromTo(
          eyebrowEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.7, delay: 0.08, ease: 'power3.out', clearProps: 'transform,opacity' }
        )
      }
      if (descEl) {
        gsap.fromTo(
          descEl,
          { opacity: 0, y: 16 },
          {
            opacity: 1,
            y: 0,
            duration: isDesktop ? 0.85 : 0.55,
            delay: isDesktop ? 0.45 : 0.25,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        )
      }
      if (ctaEls.length > 0) {
        gsap.fromTo(
          ctaEls,
          { opacity: 0, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: isDesktop ? 0.7 : 0.45,
            delay: isDesktop ? 0.68 : 0.35,
            stagger: isDesktop ? 0.14 : 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        )
      }
      if (logoEl) {
        gsap.fromTo(
          logoEl,
          { opacity: 0, scale: 0.92 },
          {
            opacity: 1,
            scale: 1,
            duration: isDesktop ? 1.1 : 0.65,
            delay: 0.32,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        )
      }
      if (bgPatternEl && isDesktop) {
        gsap.to(bgPatternEl, {
          y: 36,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        })
      }
    }, el)

    return () => {
      ctx.revert()
    }
  }, [])

  const programsCount = overview?.programsCount ?? 0
  const announcementsCount = overview?.announcementsCount ?? 0
  const mediaCount = overview?.mediaCount ?? 0

  return (
    <div className="space-y-12 pb-16">
      <SeoHead
        title={seo.title}
        exactTitle
        description={seo.description}
        canonicalPath="/"
        keywords={seo.keywords}
        structuredData={generateVillagePlaceSchema()}
      />
      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <div
          ref={heroRef}
          className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#23382B] to-[#1E3025] px-6 py-12 text-white shadow-lg sm:px-12 sm:py-16 md:px-16"
        >
          <div
            data-hero-pattern
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage: `radial-gradient(circle at 2px 2px, white 1px, transparent 0)`,
              backgroundSize: '24px 24px',
            }}
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-2xl space-y-6">
              <div
                data-hero-eyebrow
                className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-sage-300 uppercase"
              >
                <BrandLogo size="xs" variant="dark" className="h-5 w-5 lg:hidden" />
                <span>{heroEyebrow}</span>
              </div>

              <AnimatedHeading
                as="h1"
                immediate
                delay={0.18}
                text={heroTitle}
                className="text-3xl font-serif font-medium tracking-tight sm:text-4xl lg:text-5xl leading-tight"
              />

              <p
                data-hero-desc
                className="text-sm sm:text-base text-warm-200/90 leading-relaxed font-sans max-w-2xl"
              >
                {heroDescription}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link to="/workspace" data-hero-cta>
                  <Button
                    size="default"
                    className="bg-white text-charcoal hover:bg-warm-100 font-medium text-xs sm:text-sm gap-2 h-10 px-5 rounded-lg shadow-sm"
                  >
                    <ArrowRight className="h-4 w-4 text-sage-700" />
                    <span>{heroPrimaryCta}</span>
                  </Button>
                </Link>

                {showSecondaryCta && (
                  <Link to="/tim" data-hero-cta>
                    <Button
                      variant="subtle"
                      size="default"
                      className="text-xs sm:text-sm gap-2 h-10 px-4 rounded-lg bg-white/10 hover:bg-white/20 text-white border-white/20"
                    >
                      <Users className="h-4 w-4" />
                      <span>{heroSecondaryCta}</span>
                    </Button>
                  </Link>
                )}

                <Link to="/dokumentasi" data-hero-cta>
                  <Button
                    variant="subtle"
                    size="default"
                    className="text-xs sm:text-sm gap-2 h-10 px-4 rounded-lg bg-white/10 hover:bg-white/20 text-white border-white/20"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>{t('publicHome.viewDocumentation')}</span>
                  </Button>
                </Link>
              </div>
            </div>

            {showHeroLogo && (
              <div data-hero-logo className="hidden lg:flex shrink-0 items-center justify-center p-2">
                <BrandLogo
                  size="custom"
                  variant="dark"
                  className="h-48 w-48 xl:h-56 xl:w-56 drop-shadow-2xl hover:scale-105 transition-transform duration-300"
                />
              </div>
            )}
          </div>
        </div>

        {/* 4 Summary Stat Cards */}
        <ScrollReveal
          staggerSelector="[data-reveal-card]"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Card data-reveal-card className="border-warm-300 bg-white shadow-subtle">
            <CardContent className="p-5">
              <span className="text-[11px] font-medium text-charcoal-muted uppercase tracking-wider block">
                {t('publicHome.statsDays')}
              </span>
              <div className="mt-2 text-2xl font-serif font-semibold text-charcoal">
                45 {t('common.days')}
              </div>
              <p className="mt-1 text-xs text-charcoal-muted">Periode KKN 2026–2027</p>
            </CardContent>
          </Card>

          <Link to="/program-kerja" data-reveal-card className="block group">
            <Card className="border-warm-300 bg-white shadow-subtle group-hover:border-sage-400 transition-colors">
              <CardContent className="p-5">
                <span className="text-[11px] font-medium text-charcoal-muted uppercase tracking-wider block">
                  {t('publicHome.statsPrograms')}
                </span>
                <div className="mt-2 text-2xl font-serif font-semibold text-charcoal">
                  {isLoading ? <Skeleton className="h-8 w-24" /> : `${programsCount}`}
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs text-sage-700 font-medium group-hover:underline">
                  <span>{t('publicHome.explorePrograms')}</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link to="/dokumentasi" data-reveal-card className="block group">
            <Card className="border-warm-300 bg-white shadow-subtle group-hover:border-sage-400 transition-colors">
              <CardContent className="p-5">
                <span className="text-[11px] font-medium text-charcoal-muted uppercase tracking-wider block">
                  {t('publicHome.statsMedia')}
                </span>
                <div className="mt-2 text-2xl font-serif font-semibold text-charcoal">
                  {isLoading ? <Skeleton className="h-8 w-24" /> : `${mediaCount}`}
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs text-sage-700 font-medium group-hover:underline">
                  <span>{t('publicHome.viewDocumentation')}</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <a href="#pengumuman" data-reveal-card className="block group">
            <Card className="border-warm-300 bg-white shadow-subtle group-hover:border-sage-400 transition-colors">
              <CardContent className="p-5">
                <span className="text-[11px] font-medium text-charcoal-muted uppercase tracking-wider block">
                  {t('publicHome.statsAnnouncements')}
                </span>
                <div className="mt-2 text-2xl font-serif font-semibold text-charcoal">
                  {isLoading ? <Skeleton className="h-8 w-24" /> : `${announcementsCount}`}
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs text-sage-700 font-medium group-hover:underline">
                  <span>{t('publicHome.viewAll')}</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </CardContent>
            </Card>
          </a>
        </ScrollReveal>
      </section>

      {/* Pengumuman Terbaru Section */}
      <section id="pengumuman" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-warm-300 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sage-700">
              <Megaphone className="h-3.5 w-3.5" />
              <span>{t('publicHome.announcements')}</span>
            </div>
            <AnimatedHeading
              as="h2"
              text={t('publicHome.announcements')}
              className="text-xl font-serif font-semibold text-charcoal mt-1"
            />
          </div>
          <span className="text-xs text-charcoal-muted">
            Menampilkan pengumuman berstatus publikasi resmi
          </span>
        </div>

        {isLoading ? (
          <PublicCardGridSkeleton count={3} />
        ) : isError ? (
          <PublicSectionError
            message={error instanceof Error ? error.message : 'Terjadi kesalahan saat mengambil data.'}
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          />
        ) : overview && overview.announcements.length > 0 ? (
          <ScrollReveal staggerSelector="[data-reveal-card]" className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {overview.announcements.map((item) => (
              <Card data-reveal-card key={item.id} className="border-warm-300 bg-white hover:shadow-card transition-shadow">
                <CardContent className="p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-charcoal-muted">
                    <span className="inline-flex items-center gap-1 text-sage-700 font-medium">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatPublicDate(item.published_at || item.created_at, 'Terbaru')}
                    </span>
                    <Badge variant="success">Terpublikasi</Badge>
                  </div>
                  <h3 className="text-base font-semibold text-charcoal leading-snug break-words">
                    {item.title}
                  </h3>
                  <p className="text-xs text-charcoal-muted leading-relaxed line-clamp-4 break-words">
                    {item.content}
                  </p>
                </CardContent>
              </Card>
            ))}
          </ScrollReveal>
        ) : (
          <PublicEmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="Belum ada pengumuman yang dipublikasikan"
            description="Pengumuman resmi untuk warga dan mitra desa akan tampil di sini setelah diterbitkan oleh pengurus KKN atau DPL."
          />
        )}
      </section>

      {/* Program Kerja Unggulan Section */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-warm-300 pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-sage-700">
              <span>Program Kerja Prioritas</span>
            </div>
            <AnimatedHeading
              as="h2"
              text="Ringkasan Program Kerja Terpublikasi"
              className="text-xl font-serif font-semibold text-charcoal mt-1"
            />
          </div>
          <Link
            to="/program-kerja"
            className="text-xs font-medium text-sage-700 hover:text-sage-800 flex items-center gap-1"
          >
            <span>Seluruh Program Kerja</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <PublicCardGridSkeleton count={3} />
        ) : isError ? (
          <PublicSectionError
            message={error instanceof Error ? error.message : 'Gagal memuat program kerja.'}
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          />
        ) : overview && overview.programs.length > 0 ? (
          <ScrollReveal staggerSelector="[data-reveal-card]" className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {overview.programs.map((program) => {
              const statusMeta = PUBLIC_PROGRAM_STATUS_META[program.status]
              return (
                <Card data-reveal-card key={program.id} className="border-warm-300 bg-white hover:shadow-card transition-shadow">
                  <CardContent className="p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      <span className="text-[11px] text-charcoal-muted">
                        {formatPublicDateRange(program.start_date, program.end_date)}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-charcoal leading-snug">
                      {program.title}
                    </h3>
                    <p className="text-xs text-charcoal-muted leading-relaxed line-clamp-3">
                      {program.description || 'Deskripsi program kerja akan diperbarui oleh tim pengurus.'}
                    </p>
                  </CardContent>
                </Card>
              )
            })}
          </ScrollReveal>
        ) : (
          <PublicEmptyState
            icon={<Award className="h-5 w-5" />}
            title="Belum ada program kerja yang dipublikasikan"
            description="Daftar program kerja KKN akan muncul secara otomatis setelah disetujui untuk publikasi oleh Ketua atau Sekretaris KKN."
          />
        )}
      </section>

      {/* Dokumentasi Terbaru Section */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-warm-300 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sage-700">
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Dokumentasi Kegiatan</span>
            </div>
            <AnimatedHeading
              as="h2"
              text="Dokumentasi Terpublikasi Terbaru"
              className="text-xl font-serif font-semibold text-charcoal mt-1"
            />
          </div>
          <Link
            to="/dokumentasi"
            className="text-xs font-medium text-sage-700 hover:text-sage-800 flex items-center gap-1"
          >
            <span>Lihat Seluruh Dokumentasi</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <PublicCardGridSkeleton count={3} />
        ) : isError ? (
          <PublicSectionError
            message={error instanceof Error ? error.message : 'Gagal memuat dokumentasi.'}
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          />
        ) : overview && overview.media.length > 0 ? (
          <ScrollReveal staggerSelector="[data-reveal-card]" className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {overview.media.map((media) => (
              <Card
                data-reveal-card
                key={media.id}
                className="group border border-warm-300 bg-white overflow-hidden hover:border-sage-400 hover:shadow-card transition-all flex flex-col"
              >
                <Link
                  to={`/dokumentasi/${media.slug || media.id}`}
                  className="flex flex-col flex-1"
                >
                  <div className="relative h-44 sm:h-48 bg-warm-200 overflow-hidden">
                    <PublicDocPhoto
                      fileId={media.cover_file_id}
                      assetId={media.id}
                      alt={media.title || 'Dokumentasi KKN'}
                      fill
                      className="h-full w-full"
                      imgClassName="transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded text-[10px] text-white">
                        <ImageIcon className="h-2.5 w-2.5 text-sage-300" />
                        Album Posko
                      </span>
                      {media.photo_count && media.photo_count > 1 ? (
                        <span className="inline-flex items-center gap-1 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded text-[10px] text-warm-200">
                          {media.photo_count} foto
                        </span>
                      ) : null}
                    </div>
                    {media.category ? (
                      <div className="absolute top-2.5 right-2.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/90 text-charcoal border border-warm-200 backdrop-blur-xs shadow-xs">
                          {media.category}
                        </span>
                      </div>
                    ) : null}
                    <div className="absolute bottom-2 left-3 right-3 text-[11px] text-warm-100 truncate pointer-events-none">
                      <span>{formatPublicDate(media.event_date || media.published_at || media.created_at, 'Terbaru')}</span>
                    </div>
                  </div>
                  <CardContent className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-serif font-semibold text-charcoal leading-snug line-clamp-2 group-hover:text-sage-800 transition-colors">
                        {media.title || 'Dokumentasi Kegiatan KKN'}
                      </h3>
                      <p className="text-xs text-charcoal-muted leading-relaxed line-clamp-2">
                        {media.caption || 'Catatan kegiatan lapangan mahasiswa KKN Desa Pringgasela Selatan.'}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-warm-200 flex items-center justify-between text-[11px] font-medium text-sage-700 group-hover:text-sage-900">
                      <span>Buka Album</span>
                      <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </CardContent>
                </Link>
              </Card>
            ))}
          </ScrollReveal>
        ) : (
          <PublicEmptyState
            icon={<ImageIcon className="h-5 w-5" />}
            title="Belum ada dokumentasi kegiatan yang dipublikasikan"
            description="Dokumentasi visual dan catatan lapangan yang telah dipublikasikan oleh tim KKN akan tampil di sini."
          />
        )}
      </section>

      {/* Info Dusun & Desa */}
      <ScrollReveal>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-warm-300 bg-white p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs text-sage-700 font-semibold uppercase tracking-wider">
                <MapPin className="h-3.5 w-3.5" />
                <span>Wilayah Pengabdian</span>
              </div>
              <h3 className="text-lg font-serif font-semibold text-charcoal">
                Menjangkau 7 Dusun di Desa Pringgasela Selatan
              </h3>
              <p className="text-xs text-charcoal-muted max-w-xl leading-relaxed">
                Tim KKN hadir dan berbaur secara langsung dengan warga di seluruh dusun binaan
                untuk memastikan keberlanjutan program dan dampak nyata bagi masyarakat.
              </p>
            </div>
            <Link to="/profil-desa">
              <Button variant="outline" className="text-xs shrink-0">
                Lihat Profil Desa Selengkapnya
              </Button>
            </Link>
          </div>
        </section>
      </ScrollReveal>

      {/* Platform Digital & Authorship Showcase */}
      <ScrollReveal>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-warm-300 bg-gradient-to-r from-warm-50 via-white to-sage-50/50 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-xs text-sage-700 font-semibold uppercase tracking-wider">
                <BrandLogo size="xs" className="h-4 w-4" />
                <span>Platform Kolaborasi Digital</span>
              </div>
              <h3 className="text-xl font-serif font-semibold text-charcoal">
                Didukung Platform KKN SPACE
              </h3>
              <p className="text-xs sm:text-sm text-charcoal-muted leading-relaxed">
                Platform tata kelola dan transparansi kegiatan KKN Universitas Mataram di Desa Pringgasela Selatan.
                Dikembangkan oleh <strong>Abdul Habir Al Majdi</strong> (Teknik Elektro UNRAM) untuk
                mendukung manajemen program kerja, inventaris posko, dokumentasi kegiatan, dan geoportal 7 dusun.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link to="/projects/kkn-space">
                <Button variant="default" className="bg-sage-700 hover:bg-sage-800 text-xs">
                  Tentang KKN SPACE
                </Button>
              </Link>
              <Link to="/developer/abdul-habir-al-majdi">
                <Button variant="outline" className="text-xs">
                  Profil Developer
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Our Sponsors & Partners Section */}
      <HomeSponsorsSection />
    </div>
  )
}
