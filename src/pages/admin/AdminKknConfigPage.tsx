import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { fetchGroupSettings, updateGroupSettings } from '@/services/dashboardApi'
import type { GroupSettings } from '@/types/database'
import { BrandLogo } from '@/components/brand/BrandLogo'
import {
  Save,
  RefreshCw,
  Upload,
} from 'lucide-react'
import {
  DEFAULT_ORGANIZATION_STRUCTURE_URL,
} from '@/services/publicApi'
import { EditOrganizationStructureModal } from '@/components/team/EditOrganizationStructureModal'

export const AdminKknConfigPage: React.FC = () => {
  const { toast } = useToast()
  const queryClient = useQueryClient()

  const {
    data: settings,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['admin-group-settings'],
    queryFn: fetchGroupSettings,
  })

  // Form State
  const [formData, setFormData] = useState<Partial<GroupSettings>>({})
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [editOrgModalOpen, setEditOrgModalOpen] = useState(false)

  useEffect(() => {
    if (settings) {
      setFormData({
        group_name: settings.group_name || 'KKN SPACE',
        platform_name: settings.platform_name || 'KKN SPACE',
        university: settings.university || 'Universitas Mataram',
        academic_year: settings.academic_year || '2026/2027',
        kkn_batch: settings.kkn_batch || 'Periode II 2026',
        province: settings.province || 'Nusa Tenggara Barat',
        regency: settings.regency || 'Lombok Timur',
        district: settings.district || 'Pringgasela',
        village: settings.village || 'Pringgasela Selatan',
        village_name: settings.village || 'Pringgasela Selatan',
        posko_dusun: settings.posko_dusun || 'Pringgasela Daye',
        posko_address:
          settings.posko_address ||
          'Desa Pringgasela Selatan, Kec. Pringgasela, Kab. Lombok Timur',
        latitude: settings.latitude ?? undefined,
        longitude: settings.longitude ?? undefined,
        maps_url: settings.maps_url || '',
        prep_date: settings.prep_date || '',
        period_start: settings.period_start || '',
        period_end: settings.period_end || '',
        withdrawal_date: settings.withdrawal_date || '',
        dpl_name: settings.dpl_name || 'Lalu Muhammad Aby Dujana, M.Si.',
        dpl_nip: settings.dpl_nip || '',
        dpl_contact: settings.dpl_contact || '',
        emergency_contact: settings.emergency_contact || '',
        important_notes: settings.important_notes || '',
        posko_description: settings.posko_description || '',
        organization_structure_url:
          settings.organization_structure_url || DEFAULT_ORGANIZATION_STRUCTURE_URL,
        hero_eyebrow:
          settings.hero_eyebrow || 'KKN PRINGGASELA SELATAN 2026–2027 · UNIVERSITAS MATARAM',
        hero_title:
          settings.hero_title || 'Transformasi Digital & Gotong Royong Desa Pringgasela Selatan',
        hero_description:
          settings.hero_description ||
          'Portal transparansi pengabdian masyarakat mahasiswa Universitas Mataram. Dokumentasi terpadu program pemberdayaan UMKM tenun Sasak, geoportal desa, dan layanan publik.',
        hero_primary_cta_label: settings.hero_primary_cta_label || 'Masuk Workspace',
        hero_secondary_cta_label: settings.hero_secondary_cta_label || 'Lihat Tim KKN',
        hero_show_secondary_cta: settings.hero_show_secondary_cta ?? true,
        hero_show_logo: settings.hero_show_logo ?? true,
        hero_is_published: settings.hero_is_published ?? true,
      })
    }
  }, [settings])

  const updateMutation = useMutation({
    mutationFn: updateGroupSettings,
    onSuccess: (updated) => {
      toast({
        title: 'Konfigurasi Posko Berhasil Disimpan',
        description: 'Perubahan telah tersimpan dan disinkronkan ke seluruh modul KKN SPACE.',
        variant: 'success',
      })
      queryClient.setQueryData(['admin-group-settings'], updated)
      queryClient.invalidateQueries({ queryKey: ['workspace', 'group-settings'] })
      queryClient.invalidateQueries({ queryKey: ['public', 'hero-settings'] })
    },
    onError: (err: any) => {
      toast({
        title: 'Gagal Menyimpan Konfigurasi',
        description: err.message,
        variant: 'error',
      })
    },
  })

  const handleChange = (field: keyof GroupSettings, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validation
    const errors: Record<string, string> = {}
    if (formData.period_start && formData.period_end && formData.period_end < formData.period_start) {
      errors.period_end = 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.'
    }
    if (
      formData.prep_date &&
      formData.period_start &&
      formData.period_start < formData.prep_date
    ) {
      errors.period_start = 'Tanggal mulai pelaksanaan tidak boleh lebih awal dari persiapan.'
    }
    const heroTitleLen = (formData.hero_title || '').trim().length
    if (heroTitleLen > 0 && (heroTitleLen < 10 || heroTitleLen > 140)) {
      errors.hero_title = 'Judul hero harus antara 10 sampai 140 karakter.'
    }
    const heroDescLen = (formData.hero_description || '').trim().length
    if (heroDescLen > 0 && (heroDescLen < 20 || heroDescLen > 360)) {
      errors.hero_description = 'Deskripsi hero harus antara 20 sampai 360 karakter.'
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors)
      toast({
        title: 'Validasi Form Gagal',
        description: 'Silakan periksa kembali rentang tanggal periode KKN.',
        variant: 'error',
      })
      return
    }

    // Sync village_name with village
    const payload = {
      ...formData,
      village_name: formData.village || formData.village_name,
    }

    await updateMutation.mutateAsync(payload)
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-charcoal text-charcoal bg-warm-100">
              Admin Console
            </Badge>
            <span className="text-xs text-charcoal-muted">Single Source of Truth Posko</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal mt-1">
            Konfigurasi KKN &amp; Identitas Posko
          </h1>
          <p className="text-xs text-charcoal-muted mt-1">
            Pusat konfigurasi resmi identitas kelompok KKN, wilayah desa penempatan, periode kalender, DPL, dan fasilitas posko.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </Button>

          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={updateMutation.isPending}
            className="text-xs gap-1.5 bg-sage-700 hover:bg-sage-800 text-white shadow-subtle"
          >
            <Save className="h-4 w-4" />
            <span>{updateMutation.isPending ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section A: Identitas Kelompok */}
          <Card className="bg-white">
            <CardHeader className="p-5 pb-3 border-b border-warm-200">
              <CardTitle className="text-sm font-serif font-semibold text-charcoal">
                <span>A. Identitas Kelompok KKN</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Nama kelompok, institusi perguruan tinggi, dan angkatan pengabdian.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4 text-xs">
              <div className="flex items-center gap-3.5 p-3 rounded-lg bg-warm-50 border border-warm-200">
                <BrandLogo size="lg" className="h-12 w-12 drop-shadow-xs shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-charcoal">Identitas Visual Resmi Kelompok KKN</p>
                  <p className="text-[11px] text-charcoal-muted truncate">
                    KKN Pringgasela Selatan 2026–2027 · Universitas Mataram (Logo aktif di seluruh portal &amp; workspace)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Nama Kelompok KKN *</label>
                  <Input
                    value={formData.group_name || ''}
                    onChange={(e) => handleChange('group_name', e.target.value)}
                    required
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Nama Platform Sistem</label>
                  <Input
                    value={formData.platform_name || ''}
                    onChange={(e) => handleChange('platform_name', e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Perguruan Tinggi *</label>
                  <Input
                    value={formData.university || ''}
                    onChange={(e) => handleChange('university', e.target.value)}
                    required
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Tahun Akademik</label>
                  <Input
                    value={formData.academic_year || ''}
                    onChange={(e) => handleChange('academic_year', e.target.value)}
                    placeholder="2026/2027"
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Periode / Angkatan</label>
                  <Input
                    value={formData.kkn_batch || ''}
                    onChange={(e) => handleChange('kkn_batch', e.target.value)}
                    placeholder="Periode II 2026"
                    className="text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section B: Lokasi Penempatan Posko */}
          <Card className="bg-white">
            <CardHeader className="p-5 pb-3 border-b border-warm-200">
              <CardTitle className="text-sm font-serif font-semibold text-charcoal">
                <span>B. Lokasi Penempatan Wilayah &amp; Posko</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Wilayah administrasi desa penempatan dan lokasi fisik posko utama.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Desa *</label>
                  <Input
                    value={formData.village || ''}
                    onChange={(e) => handleChange('village', e.target.value)}
                    required
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Kecamatan</label>
                  <Input
                    value={formData.district || ''}
                    onChange={(e) => handleChange('district', e.target.value)}
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Kabupaten / Kota</label>
                  <Input
                    value={formData.regency || ''}
                    onChange={(e) => handleChange('regency', e.target.value)}
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Provinsi</label>
                  <Input
                    value={formData.province || ''}
                    onChange={(e) => handleChange('province', e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Nama Dusun Posko</label>
                  <Input
                    value={formData.posko_dusun || ''}
                    onChange={(e) => handleChange('posko_dusun', e.target.value)}
                    placeholder="Contoh: Pringgasela Daye"
                    className="text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="font-semibold text-charcoal block mb-1">Alamat Lengkap Posko</label>
                  <Input
                    value={formData.posko_address || ''}
                    onChange={(e) => handleChange('posko_address', e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-charcoal block mb-1">Tautan Lokasi Google Maps</label>
                <Input
                  value={formData.maps_url || ''}
                  onChange={(e) => handleChange('maps_url', e.target.value)}
                  placeholder="https://maps.app.goo.gl/..."
                  className="text-xs font-mono"
                />
              </div>
            </CardContent>
          </Card>

          {/* Section C: Periode KKN */}
          <Card className="bg-white">
            <CardHeader className="p-5 pb-3 border-b border-warm-200">
              <CardTitle className="text-sm font-serif font-semibold text-charcoal">
                <span>C. Periode Waktu KKN</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Jadwal resmi tahapan persiapan, penerjunan lapangan, dan penarikan tim.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Tahap Persiapan</label>
                  <Input
                    type="date"
                    value={formData.prep_date || ''}
                    onChange={(e) => handleChange('prep_date', e.target.value)}
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Tanggal Mulai Lapangan</label>
                  <Input
                    type="date"
                    value={formData.period_start || ''}
                    onChange={(e) => handleChange('period_start', e.target.value)}
                    className="text-xs"
                  />
                  {formErrors.period_start && (
                    <p className="text-[10px] text-red-600 mt-1">{formErrors.period_start}</p>
                  )}
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Tanggal Selesai Lapangan</label>
                  <Input
                    type="date"
                    value={formData.period_end || ''}
                    onChange={(e) => handleChange('period_end', e.target.value)}
                    className="text-xs"
                  />
                  {formErrors.period_end && (
                    <p className="text-[10px] text-red-600 mt-1">{formErrors.period_end}</p>
                  )}
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Tanggal Penarikan</label>
                  <Input
                    type="date"
                    value={formData.withdrawal_date || ''}
                    onChange={(e) => handleChange('withdrawal_date', e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section D: Pembimbing & Posko */}
          <Card className="bg-white">
            <CardHeader className="p-5 pb-3 border-b border-warm-200">
              <CardTitle className="text-sm font-serif font-semibold text-charcoal">
                <span>D. Dosen Pembimbing (DPL) &amp; Informasi Posko</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Data resmi dosen pembimbing lapangan dan kontak darurat posko.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="font-semibold text-charcoal block mb-1">Nama Lengkap DPL</label>
                  <Input
                    value={formData.dpl_name || ''}
                    onChange={(e) => handleChange('dpl_name', e.target.value)}
                    className="text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">NIP / NIDN DPL</label>
                  <Input
                    value={formData.dpl_nip || ''}
                    onChange={(e) => handleChange('dpl_nip', e.target.value)}
                    className="text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="font-semibold text-charcoal block mb-1">Kontak Darurat Posko</label>
                  <Input
                    value={formData.emergency_contact || ''}
                    onChange={(e) => handleChange('emergency_contact', e.target.value)}
                    placeholder="Nomor telepon / WA posko"
                    className="text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-charcoal block mb-1">Deskripsi Posko</label>
                <textarea
                  rows={2}
                  value={formData.posko_description || ''}
                  onChange={(e) => handleChange('posko_description', e.target.value)}
                  placeholder="Keterangan fasilitas posko..."
                  className="w-full p-2 border border-warm-300 rounded text-xs"
                />
              </div>

              <div>
                <label className="font-semibold text-charcoal block mb-1">Catatan Khusus</label>
                <textarea
                  rows={2}
                  value={formData.important_notes || ''}
                  onChange={(e) => handleChange('important_notes', e.target.value)}
                  placeholder="Informasi penting bagi seluruh anggota..."
                  className="w-full p-2 border border-warm-300 rounded text-xs"
                />
              </div>
            </CardContent>
          </Card>

          {/* Section E: Struktur Pengurus KKN */}
          <Card className="bg-white">
            <CardHeader className="p-5 pb-3 border-b border-warm-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-serif font-semibold text-charcoal">
                    <span>E. Bagan Struktur Pengurus KKN</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Foto bagan struktur organisasi pengurus yang ditampilkan secara publik pada halaman Tim KKN.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditOrgModalOpen(true)}
                  className="text-xs gap-1.5 border-sage-300 bg-sage-50 text-sage-800 hover:bg-sage-100 self-start sm:self-auto shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Ganti Foto / Upload</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-4 text-xs">
              <div className="flex flex-col md:flex-row items-center gap-6 p-4 rounded-xl border border-warm-200 bg-warm-50/50">
                <div className="w-full md:w-80 h-48 rounded-lg border border-warm-300 bg-white p-2 flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={formData.organization_structure_url || DEFAULT_ORGANIZATION_STRUCTURE_URL}
                    alt="Bagan Struktur Pengurus KKN"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex-1 space-y-2 w-full">
                  <label className="font-semibold text-charcoal block">Tautan URL Berkas Bagan</label>
                  <Input
                    value={formData.organization_structure_url || ''}
                    onChange={(e) => handleChange('organization_structure_url', e.target.value)}
                    placeholder="/assets/team/struktur-pengurus-kkn-desa-pringgasela-selatan.png"
                    className="text-xs font-mono"
                  />
                  <p className="text-[11px] text-charcoal-muted leading-relaxed">
                    Bagan ini ditampilkan utuh dengan <code>object-fit: contain</code> tanpa dipotong. Pengunjung dapat mengeklik bagan untuk membuka tampilan besar (lightbox).
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 7. Konten Hero Halaman Publik */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <CardTitle className="text-base font-serif">Konten Hero Halaman Publik</CardTitle>
                  <CardDescription className="text-xs">
                    Kelola judul, deskripsi, label kecil, dan tombol pada bagian utama halaman depan publik.
                  </CardDescription>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-charcoal cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.hero_is_published ?? true}
                    onChange={(e) => handleChange('hero_is_published', e.target.checked)}
                    className="rounded border-warm-400 text-sage-600"
                  />
                  <span>Publikasikan ke Halaman Depan</span>
                </label>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-charcoal block">
                    Label Kecil di Atas Judul (Eyebrow)
                  </label>
                  <Input
                    value={formData.hero_eyebrow || ''}
                    maxLength={100}
                    onChange={(e) => handleChange('hero_eyebrow', e.target.value)}
                    placeholder="KKN PRINGGASELA SELATAN 2026–2027 · UNIVERSITAS MATARAM"
                    className="text-xs"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-charcoal">Judul Utama Hero</label>
                    <span className="text-[10px] text-charcoal-muted">
                      {(formData.hero_title || '').length}/140
                    </span>
                  </div>
                  <Input
                    value={formData.hero_title || ''}
                    maxLength={140}
                    onChange={(e) => handleChange('hero_title', e.target.value)}
                    placeholder="Transformasi Digital & Gotong Royong Desa Pringgasela Selatan"
                    className="text-xs"
                  />
                  {formErrors.hero_title && (
                    <p className="text-[10px] text-red-600">{formErrors.hero_title}</p>
                  )}
                </div>

                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-charcoal">Deskripsi Hero</label>
                    <span className="text-[10px] text-charcoal-muted">
                      {(formData.hero_description || '').length}/360
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={360}
                    value={formData.hero_description || ''}
                    onChange={(e) => handleChange('hero_description', e.target.value)}
                    className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
                  />
                  {formErrors.hero_description && (
                    <p className="text-[10px] text-red-600">{formErrors.hero_description}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-charcoal block">Teks Tombol Utama</label>
                  <Input
                    value={formData.hero_primary_cta_label || ''}
                    maxLength={40}
                    onChange={(e) => handleChange('hero_primary_cta_label', e.target.value)}
                    placeholder="Masuk Workspace"
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-charcoal block">Teks Tombol Sekunder</label>
                  <Input
                    value={formData.hero_secondary_cta_label || ''}
                    maxLength={40}
                    onChange={(e) => handleChange('hero_secondary_cta_label', e.target.value)}
                    placeholder="Lihat Tim KKN"
                    className="text-xs"
                  />
                </div>

                <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.hero_show_secondary_cta ?? true}
                      onChange={(e) => handleChange('hero_show_secondary_cta', e.target.checked)}
                      className="rounded border-warm-400 text-sage-600"
                    />
                    <span>Tampilkan Tombol Sekunder</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.hero_show_logo ?? true}
                      onChange={(e) => handleChange('hero_show_logo', e.target.checked)}
                      className="rounded border-warm-400 text-sage-600"
                    />
                    <span>Tampilkan Logo Besar di Samping Hero</span>
                  </label>
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="space-y-1.5 pt-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted block">
                  Pratinjau Langsung Hero Publik
                </span>
                <div className="rounded-xl bg-gradient-to-b from-[#23382B] to-[#1E3025] p-5 text-white flex items-center justify-between gap-4">
                  <div className="space-y-2.5 max-w-xl">
                    {formData.hero_eyebrow && (
                      <p className="text-[10px] font-semibold tracking-wider text-sage-300 uppercase">
                        {formData.hero_eyebrow}
                      </p>
                    )}
                    <h4 className="text-lg sm:text-xl font-serif font-medium leading-snug">
                      {formData.hero_title || 'Transformasi Digital & Gotong Royong Desa Pringgasela Selatan'}
                    </h4>
                    <p className="text-xs text-warm-200/90 leading-relaxed">
                      {formData.hero_description || 'Portal transparansi pengabdian masyarakat...'}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <span className="inline-flex items-center rounded-md bg-white px-3 py-1.5 text-[11px] font-medium text-charcoal">
                        {formData.hero_primary_cta_label || 'Masuk Workspace'}
                      </span>
                      {(formData.hero_show_secondary_cta ?? true) && (
                        <span className="inline-flex items-center rounded-md bg-white/10 border border-white/20 px-3 py-1.5 text-[11px] font-medium text-white">
                          {formData.hero_secondary_cta_label || 'Lihat Tim KKN'}
                        </span>
                      )}
                    </div>
                  </div>
                  {(formData.hero_show_logo ?? true) && (
                    <BrandLogo size="custom" variant="dark" className="hidden sm:block h-20 w-20 shrink-0" />
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Submit Footer */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-charcoal-muted">
              Terakhir diperbarui:{' '}
              {settings?.updated_at
                ? new Date(settings.updated_at).toLocaleString('id-ID')
                : 'Belum pernah'}
            </span>

            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
            >
              <Save className="h-4 w-4" />
              <span>{updateMutation.isPending ? 'Menyimpan...' : 'Simpan Semua Konfigurasi'}</span>
            </Button>
          </div>
        </form>
      )}

      {/* Admin Edit Modal */}
      <EditOrganizationStructureModal
        open={editOrgModalOpen}
        onClose={() => {
          setEditOrgModalOpen(false)
          refetch()
        }}
        currentImageUrl={formData.organization_structure_url || DEFAULT_ORGANIZATION_STRUCTURE_URL}
        isCustom={
          Boolean(formData.organization_structure_url) &&
          formData.organization_structure_url !== DEFAULT_ORGANIZATION_STRUCTURE_URL
        }
      />
    </div>
  )
}
