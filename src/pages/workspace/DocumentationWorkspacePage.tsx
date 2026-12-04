import React, { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { DocumentPreviewModal, type PreviewableDocument } from '@/components/common/DocumentPreviewModal'
import { useToast } from '@/components/ui/toast'
import { useAuth } from '@/hooks/useAuth'
import { fetchOfficialKknMembers, fetchWorkspaceMembers } from '@/services/dashboardApi'
import { fetchProgramsBundle } from '@/services/programsApi'
import { formatBytes, getPrivateFileSignedUrl } from '@/services/storageApi'
import {
  buildKknDateRange,
  computeKknDayNumber,
  createDailyActivityWithMedia,
  deleteDailyActivity,
  fetchDailyActivities,
  fetchOfficialKknDateRange,
  formatIndonesianDate,
  getLocalDateKey,
  removeDailyActivityMedia,
  updateDailyActivityWithMedia,
  type DailyActivityFormInput,
} from '@/services/dailyDocumentationApi'
import type {
  ActivityDocCategory,
  ActivityDocumentation,
  ActivityDocumentationPhoto,
  PublicationStatus,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  AlertCircle,
  Calendar,
  Camera,
  Clock,
  Edit3,
  Eye,
  Film,
  Filter,
  FolderKanban,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react'

const CATEGORY_LABELS: Record<ActivityDocCategory, string> = {
  program_kerja: 'Program Kerja',
  observasi_survei: 'Observasi & Survei',
  kegiatan_desa: 'Kegiatan Desa',
  sosialisasi: 'Sosialisasi',
  lainnya: 'Lainnya',
}

const PUB_META: Record<PublicationStatus, { label: string; variant: 'outline' | 'success' | 'secondary' }> = {
  draft: { label: 'Internal (Draf)', variant: 'outline' },
  published: { label: 'Dipublikasikan', variant: 'success' },
  archived: { label: 'Diarsipkan', variant: 'secondary' },
}

const MediaThumbnail: React.FC<{
  photo: ActivityDocumentationPhoto
  alt: string
  onClick: () => void
}> = ({ photo, alt, onClick }) => {
  const isVideo = photo.media_type === 'video' || photo.file?.mime_type?.startsWith('video/')
  const fileId = photo.file_id
  const { data, isLoading, isError } = useQuery({
    queryKey: ['signed-url', fileId, false],
    queryFn: () => getPrivateFileSignedUrl(fileId as string, false),
    enabled: Boolean(fileId),
    staleTime: 240_000,
    retry: 1,
  })

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-warm-200 bg-warm-100 flex items-center justify-center cursor-pointer"
      title="Lihat media"
    >
      {!fileId ? (
        <ImageIcon className="h-5 w-5 text-warm-400" />
      ) : isLoading ? (
        <Skeleton className="h-full w-full rounded-none" />
      ) : isError || !data?.signedUrl ? (
        <div className="flex flex-col items-center gap-1 text-charcoal-muted p-2">
          <ImageIcon className="h-4 w-4" />
          <span className="text-[10px]">Gagal muat</span>
        </div>
      ) : isVideo ? (
        <div className="flex flex-col items-center gap-1 text-sage-800 p-2">
          <Film className="h-6 w-6" />
          <span className="text-[10px] font-medium">Putar Video</span>
        </div>
      ) : (
        <img
          src={data.signedUrl}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      )}
      <span className="absolute bottom-1.5 right-1.5 rounded bg-charcoal/75 px-1.5 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
        <Eye className="h-2.5 w-2.5" />
        Lihat
      </span>
    </button>
  )
}

interface DayGroup {
  dateKey: string
  dayNumber: number | null
  formattedDate: string
  activities: ActivityDocumentation[]
}

const INITIAL_DAYS_LIMIT = 14

export const DocumentationWorkspacePage: React.FC = () => {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user, membership, isSuperAdmin } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const isLeadOrAdmin =
    isSuperAdmin || membership?.role === 'ketua' || membership?.role === 'sekretaris'
  const isReadOnlyRole = membership?.role === 'dpl' && !isSuperAdmin

  // Filters
  const [searchTerm, setSearchTerm] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [dayNumberFilter, setDayNumberFilter] = useState('')
  const [monthFilter, setMonthFilter] = useState('')
  const [programFilter, setProgramFilter] = useState(searchParams.get('programId') ?? '')
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [picFilter, setPicFilter] = useState('')
  const [memberFilter, setMemberFilter] = useState('')
  const [showEmptyDays, setShowEmptyDays] = useState(true)
  const [showFiltersPanel, setShowFiltersPanel] = useState(false)
  const [visibleDaysLimit, setVisibleDaysLimit] = useState(INITIAL_DAYS_LIMIT)

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editingActivity, setEditingActivity] = useState<ActivityDocumentation | null>(null)
  const [detailActivity, setDetailActivity] = useState<ActivityDocumentation | null>(null)
  const [deletingActivity, setDeletingActivity] = useState<ActivityDocumentation | null>(null)
  const [previewState, setPreviewState] = useState<{
    open: boolean
    items: PreviewableDocument[]
    initialIndex: number
  }>({ open: false, items: [], initialIndex: 0 })

  // Form state
  const [title, setTitle] = useState('')
  const [activityDate, setActivityDate] = useState(() => getLocalDateKey('Asia/Makassar'))
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [locationName, setLocationName] = useState('')
  const [dusunName, setDusunName] = useState('')
  const [category, setCategory] = useState<ActivityDocCategory>('program_kerja')
  const [workProgramId, setWorkProgramId] = useState('')
  const [picUserId, setPicUserId] = useState('')
  const [involvedMemberIds, setInvolvedMemberIds] = useState<string[]>([])
  const [description, setDescription] = useState('')
  const [results, setResults] = useState('')
  const [publicationStatus, setPublicationStatus] = useState<PublicationStatus>('published')
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const paramProgramId = searchParams.get('programId')
    if (paramProgramId && paramProgramId !== programFilter) {
      setProgramFilter(paramProgramId)
    }
  }, [searchParams, programFilter])

  const { data: dateConfig } = useQuery({
    queryKey: ['workspace', 'kkn-date-range'],
    queryFn: fetchOfficialKknDateRange,
    staleTime: 120_000,
  })

  const {
    data: activities = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['workspace', 'daily-activities'],
    queryFn: () => fetchDailyActivities(),
    staleTime: 30_000,
  })

  const { data: members = [] } = useQuery({
    queryKey: ['workspace', 'members'],
    queryFn: fetchWorkspaceMembers,
    staleTime: 60_000,
  })

  const { data: officialMembers = [] } = useQuery({
    queryKey: ['workspace', 'official-members'],
    queryFn: fetchOfficialKknMembers,
    staleTime: 60_000,
  })

  const { data: programsBundle } = useQuery({
    queryKey: ['workspace', 'programs-bundle'],
    queryFn: fetchProgramsBundle,
    staleTime: 60_000,
  })

  const programs = programsBundle?.programs ?? []

  const memberMap = useMemo(() => {
    const map = new Map<string, WorkspaceMemberSummary>()
    for (const m of members) map.set(m.user_id, m)
    return map
  }, [members])

  const programMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of programs) map.set(p.id, p.title)
    return map
  }, [programs])

  const kknStartDate = dateConfig?.startDate ?? null
  const kknEndDate = dateConfig?.endDate ?? null

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      dateFilter ||
      dayNumberFilter ||
      monthFilter ||
      programFilter ||
      categoryFilter ||
      picFilter ||
      memberFilter
  )

  const filteredActivities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    const dayNumTarget = dayNumberFilter.trim() ? Number(dayNumberFilter.trim()) : null

    return activities.filter((act) => {
      if (q) {
        const hay = `${act.title} ${act.description} ${act.results ?? ''} ${act.location_name}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (dateFilter && act.activity_date !== dateFilter) return false
      if (monthFilter && !act.activity_date.startsWith(monthFilter)) return false
      if (dayNumTarget !== null && Number.isFinite(dayNumTarget)) {
        const dNum = computeKknDayNumber(act.activity_date, kknStartDate)
        if (dNum !== dayNumTarget) return false
      }
      if (programFilter && act.work_program_id !== programFilter) return false
      if (categoryFilter && act.category !== categoryFilter) return false
      if (picFilter && act.pic_user_id !== picFilter) return false
      if (memberFilter && !(act.involved_member_ids ?? []).includes(memberFilter)) return false
      return true
    })
  }, [
    activities,
    searchTerm,
    dateFilter,
    monthFilter,
    dayNumberFilter,
    programFilter,
    categoryFilter,
    picFilter,
    memberFilter,
    kknStartDate,
  ])

  const dayGroups = useMemo<DayGroup[]>(() => {
    const byDate = new Map<string, ActivityDocumentation[]>()
    for (const act of filteredActivities) {
      const list = byDate.get(act.activity_date) ?? []
      list.push(act)
      byDate.set(act.activity_date, list)
    }

    const allDatesSet = new Set<string>(byDate.keys())

    // Populate official KKN calendar days if not narrowed to only filled days or specific filters
    if (showEmptyDays && !hasActiveFilters && kknStartDate && kknEndDate) {
      for (const dk of buildKknDateRange(kknStartDate, kknEndDate)) {
        allDatesSet.add(dk)
      }
    }

    const sortedDates = Array.from(allDatesSet).sort((a, b) => a.localeCompare(b))
    return sortedDates.map((dateKey) => ({
      dateKey,
      dayNumber: computeKknDayNumber(dateKey, kknStartDate),
      formattedDate: formatIndonesianDate(dateKey),
      activities: byDate.get(dateKey) ?? [],
    }))
  }, [filteredActivities, showEmptyDays, hasActiveFilters, kknStartDate, kknEndDate])

  const visibleDayGroups = useMemo(() => {
    if (hasActiveFilters) return dayGroups
    return dayGroups.slice(0, visibleDaysLimit)
  }, [dayGroups, hasActiveFilters, visibleDaysLimit])

  const availableMonths = useMemo(() => {
    const months = new Set<string>()
    for (const act of activities) {
      months.add(act.activity_date.slice(0, 7))
    }
    if (kknStartDate && kknEndDate) {
      for (const dk of buildKknDateRange(kknStartDate, kknEndDate)) {
        months.add(dk.slice(0, 7))
      }
    }
    return Array.from(months).sort()
  }, [activities, kknStartDate, kknEndDate])

  const openCreateModal = (presetDate?: string) => {
    setEditingActivity(null)
    setTitle('')
    setActivityDate(presetDate || getLocalDateKey(dateConfig?.timezone || 'Asia/Makassar'))
    setStartTime('')
    setEndTime('')
    setLocationName('')
    setDusunName('')
    setCategory('program_kerja')
    setWorkProgramId(programFilter || '')
    setPicUserId(user?.id || '')
    setInvolvedMemberIds(user?.id ? [user.id] : [])
    setDescription('')
    setResults('')
    setPublicationStatus(isLeadOrAdmin ? 'published' : 'draft')
    setStagedFiles([])
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = (act: ActivityDocumentation) => {
    setEditingActivity(act)
    setTitle(act.title)
    setActivityDate(act.activity_date)
    setStartTime(act.start_time ?? '')
    setEndTime(act.end_time ?? '')
    setLocationName(act.location_name)
    setDusunName(act.dusun_name ?? '')
    setCategory(act.category)
    setWorkProgramId(act.work_program_id ?? '')
    setPicUserId(act.pic_user_id ?? act.created_by ?? '')
    setInvolvedMemberIds(act.involved_member_ids ?? [])
    setDescription(act.description)
    setResults(act.results ?? '')
    setPublicationStatus(act.publication_status)
    setStagedFiles([])
    setFormError(null)
    setFormOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: DailyActivityFormInput = {
        title,
        activity_date: activityDate,
        start_time: startTime || undefined,
        end_time: endTime || undefined,
        location_name: locationName,
        dusun_name: dusunName || undefined,
        category,
        work_program_id: workProgramId || undefined,
        pic_user_id: picUserId || undefined,
        involved_member_ids: involvedMemberIds,
        description,
        results: results || undefined,
        publication_status: publicationStatus,
      }
      if (editingActivity) {
        return updateDailyActivityWithMedia(
          editingActivity.id,
          payload,
          stagedFiles,
          isLeadOrAdmin
        )
      }
      return createDailyActivityWithMedia(payload, stagedFiles, isLeadOrAdmin)
    },
    onSuccess: async () => {
      setFormOpen(false)
      setEditingActivity(null)
      setStagedFiles([])
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] })
      toast({
        title: editingActivity ? 'Dokumentasi Diperbarui' : 'Dokumentasi Kegiatan Ditambahkan',
        description: 'Kronologi aktivitas KKN berhasil disimpan.',
        variant: 'success',
      })
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan dokumentasi.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteDailyActivity,
    onSuccess: async () => {
      setDeletingActivity(null)
      setDetailActivity(null)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] })
      toast({
        title: 'Dokumentasi Dihapus',
        description: 'Kegiatan dihapus dengan pemeriksaan keamanan referensi media.',
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menghapus',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const removePhotoMutation = useMutation({
    mutationFn: removeDailyActivityMedia,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] })
      toast({ title: 'Media Dihapus', variant: 'success' })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menghapus Media',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const canModifyActivity = (act: ActivityDocumentation) => {
    if (isReadOnlyRole) return false
    if (isLeadOrAdmin) return true
    return Boolean(user?.id && (act.created_by === user.id || act.pic_user_id === user.id))
  }

  const openMediaGallery = (act: ActivityDocumentation, startIndex = 0) => {
    const items: PreviewableDocument[] = (act.photos ?? [])
      .filter((p) => Boolean(p.file_id))
      .map((p, idx) => ({
        fileId: p.file_id as string,
        title: `${act.title} (${idx + 1}/${act.photos?.length ?? 1})`,
        fileName: p.file?.original_name ?? p.storage_path.split('/').pop() ?? 'media',
        mimeType:
          p.file?.mime_type ?? (p.media_type === 'video' ? 'video/mp4' : 'image/jpeg'),
        fileSize: p.file?.file_size ?? null,
      }))

    if (items.length === 0) return
    setPreviewState({ open: true, items, initialIndex: startIndex })
  }

  const clearFilters = () => {
    setSearchTerm('')
    setDateFilter('')
    setDayNumberFilter('')
    setMonthFilter('')
    setProgramFilter('')
    setCategoryFilter('')
    setPicFilter('')
    setMemberFilter('')
    if (searchParams.has('programId')) {
      searchParams.delete('programId')
      setSearchParams(searchParams, { replace: true })
    }
  }

  const toggleMemberSelection = (uid: string) => {
    setInvolvedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    )
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal">
            Dokumentasi Kegiatan Harian KKN
          </h1>
          <p className="text-xs text-charcoal-muted mt-1">
            Kronologi aktivitas posko berdasarkan urutan hari dan tanggal{' '}
            {kknStartDate && kknEndDate
              ? `(${formatIndonesianDate(kknStartDate)} – ${formatIndonesianDate(kknEndDate)}, ${dateConfig?.timezone || 'Asia/Makassar'})`
              : '(tanggal mengikuti pengaturan resmi KKN)'}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          {!isReadOnlyRole && (
            <Button size="sm" onClick={() => openCreateModal()} className="text-xs gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Dokumentasi</span>
            </Button>
          )}
        </div>
      </div>

      {/* Summary & Search/Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-charcoal-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari judul, deskripsi, hasil kegiatan, atau lokasi..."
              className="pl-8 h-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              className="h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal max-w-[220px]"
              aria-label="Filter Program Kerja"
            >
              <option value="">Semua Program Kerja</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <Button
              type="button"
              size="sm"
              variant={showFiltersPanel ? 'default' : 'outline'}
              onClick={() => setShowFiltersPanel((v) => !v)}
              className="h-9 text-xs gap-1.5"
            >
              <Filter className="h-3.5 w-3.5" />
              <span>Filter Lanjutan</span>
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={clearFilters}
                className="h-9 text-xs text-red-600 hover:text-red-700 gap-1"
              >
                <X className="h-3.5 w-3.5" />
                <span>Reset</span>
              </Button>
            )}
          </div>
        </div>

        {showFiltersPanel && (
          <Card className="bg-warm-50/70">
            <CardContent className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Tanggal</label>
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Hari Ke-</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="Contoh: 1"
                  value={dayNumberFilter}
                  onChange={(e) => setDayNumberFilter(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Bulan</label>
                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="w-full h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
                >
                  <option value="">Semua Bulan</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Jenis Kegiatan</label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
                >
                  <option value="">Semua Jenis</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Penanggung Jawab</label>
                <select
                  value={picFilter}
                  onChange={(e) => setPicFilter(e.target.value)}
                  className="w-full h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
                >
                  <option value="">Semua Penanggung Jawab</option>
                  {officialMembers.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-charcoal block mb-1">Anggota Terlibat</label>
                <select
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  className="w-full h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
                >
                  <option value="">Semua Anggota</option>
                  {officialMembers.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showEmptyDays}
                    onChange={(e) => setShowEmptyDays(e.target.checked)}
                    className="rounded border-warm-400 text-sage-600 focus:ring-sage-500"
                  />
                  <span>Tampilkan hari tanpa dokumentasi (menjaga kronologi hari tetap utuh)</span>
                </label>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Chronological Timeline */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardContent className="p-5 space-y-3">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : isError ? (
        <Card className="border-red-200 bg-red-50/40">
          <CardContent className="p-6 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-charcoal">Gagal Memuat Dokumentasi</p>
                <p className="text-xs text-charcoal-muted mt-1">
                  {error instanceof Error ? error.message : 'Terjadi kesalahan.'}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Coba Lagi
            </Button>
          </CardContent>
        </Card>
      ) : visibleDayGroups.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2.5">
            <Camera className="h-8 w-8 text-warm-400 mx-auto" />
            <h3 className="text-sm font-semibold text-charcoal">
              {hasActiveFilters
                ? 'Tidak ada dokumentasi kegiatan yang cocok dengan filter'
                : 'Belum ada dokumentasi kegiatan harian'}
            </h3>
            <p className="text-xs text-charcoal-muted max-w-md mx-auto">
              Catat aktivitas harian KKN beserta foto, video, penanggung jawab, dan keterkaitannya dengan program kerja.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {visibleDayGroups.map((group) => {
            const dayBadge =
              group.dayNumber !== null && group.dayNumber >= 1
                ? `Hari ${group.dayNumber}`
                : group.dayNumber !== null
                  ? `Pra-KKN (H${group.dayNumber})`
                  : 'Tanggal Kegiatan'

            return (
              <section key={group.dateKey} className="space-y-2.5">
                {/* Day Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warm-300 bg-warm-50 px-4 py-2.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Badge variant="success" className="text-xs font-semibold px-2.5 py-0.5">
                      {dayBadge}
                    </Badge>
                    <h2 className="text-sm font-serif font-semibold text-charcoal">
                      {group.formattedDate}
                    </h2>
                    <span className="text-[11px] font-mono text-charcoal-muted">
                      ({group.dateKey})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-charcoal-muted">
                      {group.activities.length} kegiatan
                    </span>
                    {!isReadOnlyRole && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openCreateModal(group.dateKey)}
                        className="h-7 px-2.5 text-[11px] gap-1"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Catat di Hari Ini</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Day Activities or Empty Day Notice */}
                {group.activities.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-warm-300 bg-white/60 px-4 py-4 text-xs text-charcoal-muted flex items-center justify-between">
                    <span>Belum ada dokumentasi kegiatan pada hari ini.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pl-0 sm:pl-2">
                    {group.activities.map((act) => {
                      const pic = act.pic_user_id ? memberMap.get(act.pic_user_id) : null
                      const linkedProgramTitle = act.work_program_id
                        ? programMap.get(act.work_program_id)
                        : null
                      const mediaList = act.photos ?? []

                      return (
                        <Card key={act.id} className="flex flex-col overflow-hidden">
                          <CardContent className="p-4 flex-1 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge variant="outline" className="text-[10px]">
                                    {CATEGORY_LABELS[act.category] || act.category}
                                  </Badge>
                                  <Badge
                                    variant={PUB_META[act.publication_status].variant}
                                    className="text-[10px]"
                                  >
                                    {PUB_META[act.publication_status].label}
                                  </Badge>
                                  {linkedProgramTitle && (
                                    <Link
                                      to={`/workspace/programs?programId=${act.work_program_id}`}
                                      className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-medium text-sage-800 hover:bg-sage-200 transition-colors"
                                    >
                                      <FolderKanban className="h-2.5 w-2.5" />
                                      <span className="truncate max-w-[160px]">{linkedProgramTitle}</span>
                                    </Link>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDetailActivity(act)}
                                  className="text-left text-sm font-semibold text-charcoal hover:text-sage-700 hover:underline block"
                                >
                                  {act.title}
                                </button>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setDetailActivity(act)}
                                  className="h-7 w-7 p-0"
                                  title="Lihat Detail"
                                  aria-label="Lihat detail kegiatan"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                {canModifyActivity(act) && (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => openEditModal(act)}
                                      className="h-7 w-7 p-0"
                                      title="Edit"
                                      aria-label="Edit kegiatan"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setDeletingActivity(act)}
                                      className="h-7 w-7 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                      title="Hapus"
                                      aria-label="Hapus kegiatan"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>

                            <p className="text-xs text-charcoal-muted line-clamp-2 leading-relaxed">
                              {act.description}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-charcoal-muted">
                              {(act.start_time || act.end_time) && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3 text-sage-700" />
                                  {act.start_time || '--:--'}
                                  {act.end_time ? ` - ${act.end_time}` : ''}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-sage-700" />
                                {act.location_name}
                              </span>
                              {pic && (
                                <span className="inline-flex items-center gap-1">
                                  <UserCheck className="h-3 w-3 text-sage-700" />
                                  PJ: {pic.full_name}
                                </span>
                              )}
                              {(act.involved_member_ids?.length ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3 w-3 text-sage-700" />
                                  {act.involved_member_ids?.length} anggota
                                </span>
                              )}
                            </div>

                            {/* Media thumbnails */}
                            {mediaList.length > 0 && (
                              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                                {mediaList.slice(0, 4).map((m, idx) => (
                                  <MediaThumbnail
                                    key={m.id}
                                    photo={m}
                                    alt={`${act.title} #${idx + 1}`}
                                    onClick={() => openMediaGallery(act, idx)}
                                  />
                                ))}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}

          {!hasActiveFilters && visibleDayGroups.length < dayGroups.length && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibleDaysLimit((n) => n + 14)}
                className="text-xs"
              >
                Muat 14 Hari Berikutnya ({dayGroups.length - visibleDayGroups.length} hari tersisa)
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailActivity)}
        onClose={() => setDetailActivity(null)}
        title={detailActivity?.title}
        description={
          detailActivity
            ? `${
                computeKknDayNumber(detailActivity.activity_date, kknStartDate) !== null
                  ? `Hari ${computeKknDayNumber(detailActivity.activity_date, kknStartDate)} · `
                  : ''
              }${formatIndonesianDate(detailActivity.activity_date)}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {detailActivity && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[11px]">
                {CATEGORY_LABELS[detailActivity.category] || detailActivity.category}
              </Badge>
              <Badge variant={PUB_META[detailActivity.publication_status].variant} className="text-[11px]">
                {PUB_META[detailActivity.publication_status].label}
              </Badge>
              {detailActivity.work_program_id && (
                <Link
                  to={`/workspace/programs?programId=${detailActivity.work_program_id}`}
                  onClick={() => setDetailActivity(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-0.5 text-[11px] font-medium text-sage-800 hover:bg-sage-200"
                >
                  <FolderKanban className="h-3 w-3" />
                  <span>
                    Program: {programMap.get(detailActivity.work_program_id) || 'Lihat Program Kerja'}
                  </span>
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-warm-200 bg-warm-50/70 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <Calendar className="h-4 w-4 text-sage-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-charcoal-muted">Tanggal & Waktu</p>
                  <p className="font-medium text-charcoal">
                    {formatIndonesianDate(detailActivity.activity_date)}
                    {(detailActivity.start_time || detailActivity.end_time) &&
                      ` · ${detailActivity.start_time || '--:--'}${detailActivity.end_time ? ` - ${detailActivity.end_time}` : ''}`}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-sage-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-charcoal-muted">Lokasi</p>
                  <p className="font-medium text-charcoal">
                    {detailActivity.location_name}
                    {detailActivity.dusun_name ? ` (${detailActivity.dusun_name})` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <UserCheck className="h-4 w-4 text-sage-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-charcoal-muted">Penanggung Jawab</p>
                  <p className="font-medium text-charcoal">
                    {(detailActivity.pic_user_id && memberMap.get(detailActivity.pic_user_id)?.full_name) ||
                      (detailActivity.created_by && memberMap.get(detailActivity.created_by)?.full_name) ||
                      'Anggota KKN'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Users className="h-4 w-4 text-sage-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-charcoal-muted">Anggota Terlibat</p>
                  <p className="font-medium text-charcoal">
                    {(detailActivity.involved_member_ids?.length ?? 0) > 0
                      ? detailActivity.involved_member_ids!
                          .map((uid) => memberMap.get(uid)?.full_name || 'Anggota')
                          .join(', ')
                      : 'Belum dicatat'}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold text-charcoal">Deskripsi Kegiatan</h4>
              <p className="text-xs text-charcoal leading-relaxed whitespace-pre-wrap">
                {detailActivity.description}
              </p>
            </div>

            {detailActivity.results && (
              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                <h4 className="text-xs font-semibold text-emerald-900">Hasil / Capaian Kegiatan</h4>
                <p className="text-xs text-emerald-950 leading-relaxed whitespace-pre-wrap">
                  {detailActivity.results}
                </p>
              </div>
            )}

            {(detailActivity.photos?.length ?? 0) > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-charcoal">
                  Galeri Foto &amp; Video ({detailActivity.photos!.length})
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {detailActivity.photos!.map((m, idx) => (
                    <div key={m.id} className="relative group">
                      <MediaThumbnail
                        photo={m}
                        alt={`${detailActivity.title} #${idx + 1}`}
                        onClick={() => openMediaGallery(detailActivity, idx)}
                      />
                      {canModifyActivity(detailActivity) && (
                        <button
                          type="button"
                          onClick={() => removePhotoMutation.mutate(m)}
                          className="absolute top-1.5 right-1.5 rounded bg-red-600/90 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Hapus media ini"
                          aria-label="Hapus media ini"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-warm-200 pt-3 text-[11px] text-charcoal-muted">
              <span>
                Dibuat:{' '}
                {new Date(detailActivity.created_at).toLocaleString('id-ID', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
              {canModifyActivity(detailActivity) && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = detailActivity
                      setDetailActivity(null)
                      openEditModal(target)
                    }}
                    className="h-8 text-xs gap-1"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => setDeletingActivity(detailActivity)}
                    className="h-8 text-xs gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingActivity ? 'Edit Dokumentasi Kegiatan' : 'Tambah Dokumentasi Kegiatan'}
        description="Catat aktivitas harian KKN lengkap dengan program kerja terkait, anggota terlibat, dan unggahan foto/video."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setFormError(null)
            saveMutation.mutate()
          }}
          className="space-y-4"
        >
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-charcoal block mb-1">
                Judul Kegiatan <span className="text-red-500">*</span>
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Sosialisasi Digitalisasi UMKM Desa"
                required
                className="text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                Tanggal Kegiatan <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                required
                className="text-xs"
              />
              {kknStartDate && activityDate && (
                <p className="text-[10px] text-sage-700 mt-1">
                  Terhitung sebagai Hari ke-{computeKknDayNumber(activityDate, kknStartDate)} KKN
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-charcoal block mb-1">Jam Mulai</label>
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-charcoal block mb-1">Jam Selesai</label>
                <Input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                Lokasi Kegiatan <span className="text-red-500">*</span>
              </label>
              <Input
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="Contoh: Aula Kantor Desa"
                required
                className="text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Jenis Kegiatan</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ActivityDocCategory)}
                className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                Program Kerja Terkait
              </label>
              <select
                value={workProgramId}
                onChange={(e) => setWorkProgramId(e.target.value)}
                className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
              >
                <option value="">Tidak terkait program tertentu</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                Penanggung Jawab
              </label>
              <select
                value={picUserId}
                onChange={(e) => setPicUserId(e.target.value)}
                className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
              >
                <option value="">
                  {officialMembers.length === 0 ? 'Belum ada anggota resmi aktif' : 'Pilih penanggung jawab'}
                </option>
                {officialMembers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1.5">
              Anggota yang Terlibat ({involvedMemberIds.length} dipilih)
            </label>
            <div className="max-h-28 overflow-y-auto rounded-lg border border-warm-300 bg-warm-50/50 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {officialMembers.length === 0 ? (
                <p className="text-xs text-warm-500 col-span-full py-1 px-1">
                  Tidak ada anggota resmi KKN yang aktif.
                </p>
              ) : (
                officialMembers.map((m) => (
                  <label
                    key={m.user_id}
                    className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer rounded px-1.5 py-1 hover:bg-warm-100"
                  >
                    <input
                      type="checkbox"
                      checked={involvedMemberIds.includes(m.user_id)}
                      onChange={() => toggleMemberSelection(m.user_id)}
                      className="rounded border-warm-400 text-sage-600 focus:ring-sage-500"
                    />
                    <span className="truncate">{m.full_name}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Deskripsi Kegiatan <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan rangkaian aktivitas yang dilaksanakan..."
              required
              className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1">
              Hasil atau Capaian Kegiatan
            </label>
            <textarea
              rows={2}
              value={results}
              onChange={(e) => setResults(e.target.value)}
              placeholder="Contoh: 15 pelaku UMKM berhasil membuat katalog digital..."
              className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-charcoal block mb-1.5">
              Unggah Foto &amp; Video (Langsung ke Penyimpanan Privat)
            </label>
            <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-warm-300 bg-warm-50/70 p-4 text-center cursor-pointer hover:border-sage-500 transition-colors">
              <Upload className="h-5 w-5 text-sage-700 mb-1" />
              <span className="text-xs font-medium text-charcoal">
                Pilih satu atau beberapa file foto / video
              </span>
              <span className="text-[11px] text-charcoal-muted mt-0.5">
                Maksimal 25 MB per file (JPG, PNG, WEBP, MP4, MOV)
              </span>
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  if (files.length > 0) setStagedFiles((prev) => [...prev, ...files])
                }}
              />
            </label>
            {stagedFiles.length > 0 && (
              <div className="mt-2 space-y-1">
                {stagedFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-md border border-warm-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate max-w-[260px]">
                      {f.name} ({formatBytes(f.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-red-600 hover:text-red-700 p-0.5"
                      aria-label="Batalkan file"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isLeadOrAdmin && (
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                Status Publikasi
              </label>
              <select
                value={publicationStatus}
                onChange={(e) => setPublicationStatus(e.target.value as PublicationStatus)}
                className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
              >
                <option value="published">Dipublikasikan</option>
                <option value="draft">Internal (Draf)</option>
                <option value="archived">Diarsipkan</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveMutation.isPending} className="gap-1.5">
              {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editingActivity ? 'Simpan Perubahan' : 'Simpan Dokumentasi'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingActivity)}
        onClose={() => setDeletingActivity(null)}
        onConfirm={() => {
          if (deletingActivity) deleteMutation.mutate(deletingActivity)
        }}
        title="Hapus Dokumentasi Kegiatan?"
        description={
          deletingActivity
            ? `Dokumentasi "${deletingActivity.title}" akan dihapus. File media yang masih direferensikan entitas lain tidak akan dihapus.`
            : ''
        }
        confirmLabel="Hapus Dokumentasi"
        cancelLabel="Batal"
        variant="destructive"
        isLoading={deleteMutation.isPending}
      />

      {/* Media Viewer */}
      <DocumentPreviewModal
        open={previewState.open}
        onClose={() => setPreviewState((prev) => ({ ...prev, open: false }))}
        items={previewState.items}
        initialIndex={previewState.initialIndex}
      />
    </div>
  )
}
