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
import { ExportMenuButton } from '@/components/common/ExportMenuButton'
import {
  buildExportFileName,
  exportToCsv,
  exportToDocx,
  exportToPdf,
  type ExportColumn,
  type ExportFormat,
} from '@/services/globalExportService'
import { useToast } from '@/components/ui/toast'
import { useAuth } from '@/hooks/useAuth'
import { fetchOfficialKknMembers, fetchWorkspaceMembers } from '@/services/dashboardApi'
import { fetchProgramsBundle } from '@/services/programsApi'
import { getPrivateFileSignedUrl } from '@/services/storageApi'
import {
  loadOfflineDocDrafts,
  removeOfflineDocDraft,
  syncPendingOfflineDocDrafts,
  type OfflineDocDraft,
} from '@/services/offlineDocDrafts'
import {
  CATEGORY_LABELS,
  DailyActivityFormModal,
} from '@/components/workspace/DailyActivityFormModal'
import {
  addDaysToDateKey,
  computeKknDayNumber,
  deleteDailyActivity,
  fetchDailyActivities,
  fetchOfficialKknDateRange,
  formatIndonesianDate,
  getLocalDateKey,
  removeDailyActivityMedia,
} from '@/services/dailyDocumentationApi'
import type {
  ActivityDocumentation,
  ActivityDocumentationPhoto,
  PublicationStatus,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  AlertCircle,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  Film,
  Filter,
  FolderKanban,
  Image as ImageIcon,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react'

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

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

function parseMonthFromDateKey(dateKey: string): { year: number; month: number } {
  const [y, m] = dateKey.split('-').map((n) => Number(n))
  return { year: y || 2026, month: m || 1 }
}

function getMonthBounds(year: number, month: number) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthKey = `${year}-${String(month).padStart(2, '0')}`
  return {
    monthKey,
    daysInMonth,
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${String(daysInMonth).padStart(2, '0')}`,
  }
}

function formatMonthYearIndonesian(year: number, month: number): string {
  const dt = new Date(Date.UTC(year, month - 1, 1))
  return dt.toLocaleDateString('id-ID', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
}

export const DocumentationWorkspacePage: React.FC = () => {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user, membership, isSuperAdmin } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const isLeadOrAdmin =
    isSuperAdmin || membership?.role === 'ketua' || membership?.role === 'sekretaris'
  const isReadOnlyRole = membership?.role === 'dpl' && !isSuperAdmin

  // Calendar state (local Indonesia YYYY-MM-DD, zero UTC drift)
  const initialTodayKey = getLocalDateKey('Asia/Makassar')
  const [activeMonth, setActiveMonth] = useState<{ year: number; month: number }>(() =>
    parseMonthFromDateKey(initialTodayKey)
  )
  const [selectedDate, setSelectedDate] = useState<string>(initialTodayKey)

  // Filters
  const [searchTerm, setSearchTerm] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [dayNumberFilter, setDayNumberFilter] = useState('')
  const [programFilter, setProgramFilter] = useState(searchParams.get('programId') ?? '')
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [picFilter, setPicFilter] = useState('')
  const [memberFilter, setMemberFilter] = useState('')
  const [showFiltersPanel, setShowFiltersPanel] = useState(false)

  // Offline Draft Sync State
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDocDraft[]>(() =>
    loadOfflineDocDrafts()
  )
  const [isSyncingDrafts, setIsSyncingDrafts] = useState(false)

  const handleSyncOfflineDrafts = async () => {
    if (!navigator.onLine || isSyncingDrafts) return
    const current = loadOfflineDocDrafts()
    if (current.length === 0) return
    setIsSyncingDrafts(true)
    try {
      const res = await syncPendingOfflineDocDrafts()
      setOfflineDrafts(res.remaining)
      if (res.syncedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] }),
          queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard'] }),
          queryClient.invalidateQueries({ queryKey: ['public', 'docs'] }),
        ])
        toast({
          title: 'Draf Offline Tersinkron',
          description: `${res.syncedCount} draf dokumentasi berhasil disinkronkan ke server.`,
          variant: 'success',
        })
      }
      if (res.failedCount > 0) {
        toast({
          title: 'Sebagian Draf Gagal Disinkronkan',
          description: `${res.failedCount} draf masih disimpan lokal untuk dicoba ulang.`,
          variant: 'error',
        })
      }
    } finally {
      setIsSyncingDrafts(false)
    }
  }

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true)
      void handleSyncOfflineDrafts()
    }
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [presetDate, setPresetDate] = useState<string | undefined>(undefined)
  const [editingActivity, setEditingActivity] = useState<ActivityDocumentation | null>(null)
  const [detailActivity, setDetailActivity] = useState<ActivityDocumentation | null>(null)
  const [deletingActivity, setDeletingActivity] = useState<ActivityDocumentation | null>(null)
  const [previewState, setPreviewState] = useState<{
    open: boolean
    items: PreviewableDocument[]
    initialIndex: number
  }>({ open: false, items: [], initialIndex: 0 })

  useEffect(() => {
    const paramProgramId = searchParams.get('programId')
    if (paramProgramId && paramProgramId !== programFilter) {
      setProgramFilter(paramProgramId)
    }
  }, [searchParams, programFilter])

  const {
    data: dateConfig,
  } = useQuery({
    queryKey: ['workspace', 'kkn-date-range'],
    queryFn: fetchOfficialKknDateRange,
    staleTime: 120_000,
  })

  const todayDateKey = getLocalDateKey(dateConfig?.timezone || 'Asia/Makassar')
  const { monthKey: activeMonthKey, daysInMonth, startDate: monthStartDate, endDate: monthEndDate } =
    useMemo(() => getMonthBounds(activeMonth.year, activeMonth.month), [activeMonth])

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      dateFilter ||
      dayNumberFilter ||
      programFilter ||
      categoryFilter ||
      picFilter ||
      memberFilter
  )

  const hasCrossMonthFilter = Boolean(
    searchTerm.trim() ||
      dayNumberFilter.trim() ||
      programFilter ||
      categoryFilter ||
      picFilter ||
      memberFilter
  )

  const {
    data: activities = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: hasCrossMonthFilter
      ? ['workspace', 'daily-activities', 'filtered', programFilter || 'all']
      : ['workspace', 'daily-activities', activeMonthKey],
    queryFn: () =>
      hasCrossMonthFilter
        ? fetchDailyActivities({ workProgramId: programFilter || undefined })
        : fetchDailyActivities({ startDate: monthStartDate, endDate: monthEndDate }),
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

  const filteredActivities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    const dayNumTarget = dayNumberFilter.trim() ? Number(dayNumberFilter.trim()) : null

    return activities.filter((act) => {
      if (q) {
        const hay = `${act.title} ${act.description} ${act.results ?? ''} ${act.location_name}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (dateFilter && act.activity_date !== dateFilter) return false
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
    dayNumberFilter,
    programFilter,
    categoryFilter,
    picFilter,
    memberFilter,
    kknStartDate,
  ])

  const activitiesByDate = useMemo(() => {
    const map = new Map<string, ActivityDocumentation[]>()
    for (const act of filteredActivities) {
      const list = map.get(act.activity_date) ?? []
      list.push(act)
      map.set(act.activity_date, list)
    }
    return map
  }, [filteredActivities])

  const calendarCells = useMemo(() => {
    const firstDow = (new Date(Date.UTC(activeMonth.year, activeMonth.month - 1, 1)).getUTCDay() + 6) % 7
    const cells: Array<{ dateKey: string; dayOfMonth: number; dayNumber: number | null } | null> = []
    for (let i = 0; i < firstDow; i++) cells.push(null)
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${activeMonthKey}-${String(day).padStart(2, '0')}`
      cells.push({
        dateKey,
        dayOfMonth: day,
        dayNumber: computeKknDayNumber(dateKey, kknStartDate),
      })
    }
    return cells
  }, [activeMonth.year, activeMonth.month, daysInMonth, activeMonthKey, kknStartDate])

  const selectedDayActivities = activitiesByDate.get(selectedDate) ?? []
  const selectedDayNumber = computeKknDayNumber(selectedDate, kknStartDate)

  const matchingDatesSummary = useMemo(() => {
    if (!hasActiveFilters) return []
    return Array.from(activitiesByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, list]) => ({ dateKey, count: list.length }))
  }, [hasActiveFilters, activitiesByDate])

  const selectDateAndSyncMonth = (dateKey: string) => {
    setSelectedDate(dateKey)
    setActiveMonth(parseMonthFromDateKey(dateKey))
  }

  const goToPrevMonth = () => {
    const next =
      activeMonth.month === 1
        ? { year: activeMonth.year - 1, month: 12 }
        : { year: activeMonth.year, month: activeMonth.month - 1 }
    setActiveMonth(next)
    const nextBounds = getMonthBounds(next.year, next.month)
    setSelectedDate(
      todayDateKey.startsWith(nextBounds.monthKey) ? todayDateKey : nextBounds.startDate
    )
  }

  const goToNextMonth = () => {
    const next =
      activeMonth.month === 12
        ? { year: activeMonth.year + 1, month: 1 }
        : { year: activeMonth.year, month: activeMonth.month + 1 }
    setActiveMonth(next)
    const nextBounds = getMonthBounds(next.year, next.month)
    setSelectedDate(
      todayDateKey.startsWith(nextBounds.monthKey) ? todayDateKey : nextBounds.startDate
    )
  }

  const goToToday = () => {
    selectDateAndSyncMonth(todayDateKey)
  }

  const openCreateModal = (nextPresetDate?: string) => {
    setEditingActivity(null)
    setPresetDate(nextPresetDate)
    setFormOpen(true)
  }

  const openEditModal = (act: ActivityDocumentation) => {
    setEditingActivity(act)
    setPresetDate(undefined)
    setFormOpen(true)
  }

  const deleteMutation = useMutation({
    mutationFn: deleteDailyActivity,
    onSuccess: async () => {
      setDeletingActivity(null)
      setDetailActivity(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'docs'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'doc-categories'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'doc-detail'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'home-overview'] }),
      ])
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'daily-activities'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'docs'] }),
        queryClient.invalidateQueries({ queryKey: ['public', 'doc-detail'] }),
      ])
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
    if (act.source_table === 'media_assets') return false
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
    setProgramFilter('')
    setCategoryFilter('')
    setPicFilter('')
    setMemberFilter('')
    if (searchParams.has('programId')) {
      searchParams.delete('programId')
      setSearchParams(searchParams, { replace: true })
    }
  }

  const handleExportDocs = async (format: ExportFormat, scope: 'filtered' | 'all') => {
    const targetRows = scope === 'filtered' ? filteredActivities : await fetchDailyActivities()
    if (targetRows.length === 0) {
      throw new Error('Tidak ada dokumentasi kegiatan pada cakupan yang dipilih.')
    }

    const periodSlug = scope === 'filtered' && !hasCrossMonthFilter ? activeMonthKey : '2026-2027'
    const fileName = buildExportFileName('Rekap_Dokumentasi', format, periodSlug)
    const columns: ExportColumn<ActivityDocumentation>[] = [
      { header: 'Tanggal', accessor: (d) => d.activity_date },
      {
        header: 'Hari KKN',
        accessor: (d) => {
          const n = computeKknDayNumber(d.activity_date, kknStartDate)
          return n !== null && n >= 1 ? `Hari ${n}` : n !== null ? `Pra-KKN (H${n})` : '-'
        },
      },
      { header: 'Judul Kegiatan', accessor: (d) => d.title },
      { header: 'Kategori', accessor: (d) => d.source_category_label || CATEGORY_LABELS[d.category] || d.category },
      { header: 'Lokasi', accessor: (d) => d.location_name },
      { header: 'Penanggung Jawab', accessor: (d) => (d.pic_user_id ? memberMap.get(d.pic_user_id)?.full_name : null) || '-' },
      { header: 'Publikasi', accessor: (d) => PUB_META[d.publication_status].label },
      { header: 'Jumlah Media', accessor: (d) => d.photos?.length ?? 0, align: 'right' },
      { header: 'Deskripsi', accessor: (d) => d.description },
    ]

    const payload = {
      fileName,
      title: 'Rekapitulasi Dokumentasi Kegiatan KKN',
      subtitle: 'Catatan kegiatan harian, lokasi, penanggung jawab, dan jumlah lampiran media',
      periodLabel: scope === 'filtered' ? formatMonthYearIndonesian(activeMonth.year, activeMonth.month) : 'Semua Periode',
      scopeLabel: scope === 'filtered' ? 'Bulan / Filter Aktif' : 'Semua Dokumentasi',
      columns,
      rows: targetRows,
    }

    if (format === 'csv') exportToCsv(payload)
    else if (format === 'pdf') exportToPdf(payload)
    else await exportToDocx(payload)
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
          <ExportMenuButton
            onExport={handleExportDocs}
            hasActiveFilter={true}
            filteredCount={filteredActivities.length}
          />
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

      {/* Offline / Pending Draft Sync Banner */}
      {(!isOnline || offlineDrafts.length > 0) && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
            !isOnline
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-sage-200 bg-sage-50 text-sage-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {!isOnline && <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />}
            <span>
              {!isOnline
                ? `Mode Offline aktif. ${offlineDrafts.length} draf menunggu sinkronisasi.`
                : `${offlineDrafts.length} draf offline menunggu sinkronisasi ke server.`}
            </span>
          </div>
          {isOnline && offlineDrafts.length > 0 && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleSyncOfflineDrafts}
                disabled={isSyncingDrafts}
                className="h-7 px-2.5 text-[11px] bg-sage-700 text-white"
              >
                {isSyncingDrafts ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  for (const d of offlineDrafts) removeOfflineDocDraft(d.clientDraftId)
                  setOfflineDrafts([])
                }}
                className="h-7 px-2 text-[11px] text-red-700"
              >
                Hapus Draf
              </Button>
            </div>
          )}
        </div>
      )}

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
                  onChange={(e) => {
                    const val = e.target.value
                    setDateFilter(val)
                    if (val) selectDateAndSyncMonth(val)
                  }}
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
                  onChange={(e) => {
                    const val = e.target.value
                    setDayNumberFilter(val)
                    const num = Number(val)
                    if (val.trim() && Number.isFinite(num) && num >= 1 && kknStartDate) {
                      selectDateAndSyncMonth(addDaysToDateKey(kknStartDate, Math.floor(num) - 1))
                    }
                  }}
                  className="h-8 text-xs bg-white"
                />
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
            </CardContent>
          </Card>
        )}
      </div>

      {/* Monthly Calendar & Selected-Date Detail */}
      {isError ? (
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
      ) : (
        <div className="space-y-5">
          {/* Monthly Calendar Card */}
          <Card className="border-warm-200 bg-white">
            <CardContent className="p-4 sm:p-5 space-y-4">
              {/* Calendar Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-sage-700" />
                  <h2 className="text-base sm:text-lg font-serif font-semibold text-charcoal capitalize">
                    {formatMonthYearIndonesian(activeMonth.year, activeMonth.month)}
                  </h2>
                  {isLoading && (
                    <span className="text-[11px] text-charcoal-muted">Memuat...</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={goToPrevMonth}
                    className="h-8 w-8 p-0"
                    aria-label="Bulan sebelumnya"
                    title="Bulan sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={goToToday}
                    className="h-8 px-2.5 text-xs"
                  >
                    Hari Ini
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={goToNextMonth}
                    className="h-8 w-8 p-0"
                    aria-label="Bulan berikutnya"
                    title="Bulan berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Weekday Labels */}
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
                {WEEKDAY_LABELS.map((label) => (
                  <div
                    key={label}
                    className="py-1 text-[11px] font-medium text-charcoal-muted uppercase tracking-wide"
                  >
                    {label}
                  </div>
                ))}

                {/* Calendar Date Cells */}
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} className="min-h-[54px] sm:min-h-[70px]" />
                  }

                  const dayActivities = activitiesByDate.get(cell.dateKey) ?? []
                  const count = dayActivities.length
                  const isSelected = cell.dateKey === selectedDate
                  const isToday = cell.dateKey === todayDateKey
                  const hasDocs = count > 0

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateKey)}
                      aria-label={`${formatIndonesianDate(cell.dateKey)}, ${count} kegiatan`}
                      aria-pressed={isSelected}
                      className={`group relative flex flex-col justify-between rounded-lg border p-1.5 sm:p-2 text-left transition-colors min-h-[54px] sm:min-h-[70px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-700 ${
                        isSelected
                          ? 'border-sage-700 bg-sage-700 text-white'
                          : isToday
                            ? 'border-sage-600 bg-sage-50/70 text-charcoal hover:bg-sage-50'
                            : hasDocs
                              ? 'border-warm-200 bg-white text-charcoal hover:border-sage-400 hover:bg-warm-50/60'
                              : 'border-warm-200/80 bg-white text-charcoal hover:border-warm-300 hover:bg-warm-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1 w-full">
                        <span
                          className={`text-xs sm:text-sm font-semibold leading-none ${
                            isSelected ? 'text-white' : 'text-charcoal'
                          }`}
                        >
                          {cell.dayOfMonth}
                        </span>
                        {cell.dayNumber !== null && cell.dayNumber >= 1 && (
                          <span
                            className={`text-[9px] sm:text-[10px] font-mono leading-none ${
                              isSelected ? 'text-white/85' : 'text-sage-700'
                            }`}
                          >
                            H{cell.dayNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-end w-full mt-1">
                        {count === 1 ? (
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isSelected ? 'bg-white' : 'bg-sage-700'
                            }`}
                            title="1 kegiatan"
                          />
                        ) : count > 1 ? (
                          <span
                            className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                              isSelected
                                ? 'bg-white text-sage-800'
                                : 'bg-sage-700 text-white'
                            }`}
                            title={`${count} kegiatan`}
                          >
                            {count}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Cross-month Filter Match Helper */}
              {hasActiveFilters && (
                <div className="pt-2 border-t border-warm-200 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-charcoal-muted">
                    {filteredActivities.length === 0
                      ? 'Tidak ada kegiatan yang cocok dengan filter.'
                      : `Ditemukan ${filteredActivities.length} kegiatan:`}
                  </span>
                  {matchingDatesSummary.slice(0, 8).map((item) => (
                    <button
                      key={item.dateKey}
                      type="button"
                      onClick={() => selectDateAndSyncMonth(item.dateKey)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        item.dateKey === selectedDate
                          ? 'border-sage-700 bg-sage-700 text-white'
                          : 'border-warm-300 bg-warm-50 text-charcoal hover:border-sage-500'
                      }`}
                    >
                      {item.dateKey} ({item.count})
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Selected-Date Detail Panel */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warm-200 bg-warm-50/70 px-4 py-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <Badge variant="success" className="text-xs font-semibold px-2.5 py-0.5">
                  {selectedDayNumber !== null && selectedDayNumber >= 1
                    ? `Hari ${selectedDayNumber}`
                    : selectedDayNumber !== null
                      ? `Pra-KKN (H${selectedDayNumber})`
                      : 'Tanggal Kegiatan'}
                </Badge>
                <h3 className="text-sm font-serif font-semibold text-charcoal">
                  {formatIndonesianDate(selectedDate)}
                </h3>
                <span className="text-[11px] font-mono text-charcoal-muted">
                  ({selectedDate})
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-xs text-charcoal-muted">
                  {selectedDayActivities.length} kegiatan
                </span>
                {!isReadOnlyRole && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openCreateModal(selectedDate)}
                    className="h-8 px-3 text-xs gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Catat Kegiatan</span>
                  </Button>
                )}
              </div>
            </div>

            {selectedDayActivities.length === 0 ? (
              <Card className="border-dashed border-warm-300 bg-white">
                <CardContent className="p-8 text-center space-y-2.5">
                  <Camera className="h-7 w-7 text-warm-400 mx-auto" />
                  <p className="text-xs font-medium text-charcoal">
                    Belum ada dokumentasi kegiatan pada tanggal ini.
                  </p>
                  {!isReadOnlyRole && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openCreateModal(selectedDate)}
                      className="text-xs gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Catat Kegiatan</span>
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {selectedDayActivities.map((act) => {
                  const pic = act.pic_user_id ? memberMap.get(act.pic_user_id) : null
                  const linkedProgramTitle = act.work_program_id
                    ? programMap.get(act.work_program_id)
                    : null
                  const mediaList = act.photos ?? []

                  return (
                    <Card key={act.id} className="flex flex-col overflow-hidden border-warm-200">
                      <CardContent className="p-4 flex-1 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-[10px]">
                                {act.source_category_label || CATEGORY_LABELS[act.category] || act.category}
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
                {detailActivity.source_category_label || CATEGORY_LABELS[detailActivity.category] || detailActivity.category}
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
      <DailyActivityFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
          setEditingActivity(null)
          setOfflineDrafts(loadOfflineDocDrafts())
        }}
        editingActivity={editingActivity}
        presetDate={presetDate}
        defaultProgramId={programFilter}
      />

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
