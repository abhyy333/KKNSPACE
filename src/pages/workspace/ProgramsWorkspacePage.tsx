import React, { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { ProgramDetailModal } from '@/components/programs/ProgramDetailModal'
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
import { supabase } from '@/lib/supabase'
import { formatRupiah } from '@/lib/finance'
import { fetchOfficialKknMembers } from '@/services/dashboardApi'
import { fetchFinanceLedgerData } from '@/services/financeApi'
import { getLocalDateKey } from '@/services/dailyDocumentationApi'
import {
  computeProgramProgress,
  createWorkProgram,
  deleteWorkProgram,
  fetchAllProgramMilestones,
  fetchProgramsBundle,
  saveProgramAssignments,
  updateWorkProgram,
  workProgramFormSchema,
  type WorkProgramFormInput,
} from '@/services/programsApi'
import type {
  CalendarEvent,
  ProgramAssignmentType,
  WorkProgram,
  WorkProgramMilestone,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'

const PROGRAM_STATUS_META: Record<
  WorkProgram['status'],
  { label: string; variant: 'warning' | 'secondary' | 'success' | 'destructive' }
> = {
  planned: { label: 'Terencana', variant: 'warning' },
  ongoing: { label: 'Berjalan', variant: 'secondary' },
  completed: { label: 'Selesai', variant: 'success' },
  cancelled: { label: 'Dibatalkan', variant: 'destructive' },
}

const PUBLICATION_META: Record<
  WorkProgram['publication_status'],
  { label: string; variant: 'outline' | 'success' | 'secondary' }
> = {
  draft: { label: 'Internal (Draf)', variant: 'outline' },
  published: { label: 'Publik di Portal', variant: 'success' },
  archived: { label: 'Diarsipkan', variant: 'secondary' },
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'Belum ditentukan'
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export const ProgramsWorkspacePage: React.FC = () => {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user, membership, isSuperAdmin } = useAuth()

  const isLeadOrAdmin =
    isSuperAdmin ||
    membership?.role === 'ketua' ||
    membership?.role === 'sekretaris'

  const [searchParams, setSearchParams] = useSearchParams()
  const [statusFilter, setStatusFilter] = useState<'all' | WorkProgram['status']>('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [picFilter, setPicFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [dateFromFilter, setDateFromFilter] = useState('')
  const [dateToFilter, setDateToFilter] = useState('')
  const [detailProgramId, setDetailProgramId] = useState<string | null>(
    searchParams.get('programId')
  )
  const [modalOpen, setModalOpen] = useState(false)
  const [editingProgram, setEditingProgram] = useState<WorkProgram | null>(null)
  const [deletingProgram, setDeletingProgram] = useState<WorkProgram | null>(null)
  const [assigningProgram, setAssigningProgram] = useState<WorkProgram | null>(null)
  const [assignmentDraft, setAssignmentDraft] = useState<
    Record<string, ProgramAssignmentType>
  >({})
  const [pjSwitchNotice, setPjSwitchNotice] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const todayDateKey = useMemo(() => getLocalDateKey('Asia/Makassar'), [])

  useEffect(() => {
    const paramId = searchParams.get('programId')
    if (paramId) setDetailProgramId(paramId)
  }, [searchParams])

  const {
    data: bundle,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['workspace', 'programs-bundle'],
    queryFn: fetchProgramsBundle,
    staleTime: 30_000,
  })

  const { data: members = [] } = useQuery({
    queryKey: ['workspace', 'official-members'],
    queryFn: fetchOfficialKknMembers,
    staleTime: 60_000,
  })

  const { data: allMilestones = [] } = useQuery({
    queryKey: ['workspace', 'program-milestones'],
    queryFn: () => fetchAllProgramMilestones(),
    staleTime: 30_000,
  })

  const { data: financeLedger } = useQuery({
    queryKey: ['workspace', 'finance-ledger'],
    queryFn: fetchFinanceLedgerData,
    staleTime: 30_000,
  })

  const { data: calendarEvents = [] } = useQuery({
    queryKey: ['workspace', 'calendar-events'],
    queryFn: async () => {
      const { data } = await supabase
        .from('calendar_events')
        .select('id, title, description, start_at, end_at, created_by, related_program_id, execution_status')
        .not('related_program_id', 'is', null)
      return (data ?? []) as CalendarEvent[]
    },
    staleTime: 30_000,
  })

  const memberMap = useMemo(() => {
    const map = new Map<string, WorkspaceMemberSummary>()
    for (const m of members) map.set(m.user_id, m)
    return map
  }, [members])

  const assignmentsByProgram = useMemo(() => {
    const map = new Map<
      string,
      Array<{ userId: string; type: ProgramAssignmentType; member?: WorkspaceMemberSummary }>
    >()
    for (const row of bundle?.assignments ?? []) {
      const list = map.get(row.program_id) ?? []
      list.push({
        userId: row.user_id,
        type: row.assignment_type,
        member: memberMap.get(row.user_id),
      })
      map.set(row.program_id, list)
    }
    return map
  }, [bundle?.assignments, memberMap])

  const taskStatsByProgram = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>()
    for (const t of bundle?.tasks ?? []) {
      if (!t.program_id || t.status === 'cancelled') continue
      const current = map.get(t.program_id) ?? { total: 0, done: 0 }
      current.total += 1
      if (t.status === 'done') current.done += 1
      map.set(t.program_id, current)
    }
    return map
  }, [bundle?.tasks])

  const canEditProgram = (prog: WorkProgram): boolean => {
    if (isLeadOrAdmin) return true
    if (
      (membership?.role === 'anggota' || membership?.role === 'bendahara') &&
      user?.id
    ) {
      const assigned = assignmentsByProgram.get(prog.id) ?? []
      return assigned.some((a) => a.userId === user.id)
    }
    return false
  }

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<WorkProgramFormInput>({
    resolver: zodResolver(workProgramFormSchema),
    defaultValues: {
      title: '',
      description: '',
      background: '',
      objectives: '',
      targetBeneficiaries: '',
      category: '',
      location: '',
      plannedBudget: 0,
      successIndicators: '',
      targetOutput: '',
      actualResult: '',
      status: 'planned',
      publicationStatus: 'draft',
      startDate: '',
      endDate: '',
    },
  })

  useEffect(() => {
    if (!modalOpen) return
    if (editingProgram) {
      reset({
        title: editingProgram.title,
        description: editingProgram.description ?? '',
        background: editingProgram.background ?? '',
        objectives: editingProgram.objectives ?? '',
        targetBeneficiaries: editingProgram.target_beneficiaries ?? '',
        category: editingProgram.category ?? '',
        location: editingProgram.location ?? '',
        plannedBudget: Number(editingProgram.planned_budget ?? 0),
        successIndicators: editingProgram.success_indicators ?? '',
        targetOutput: editingProgram.target_output ?? '',
        actualResult: editingProgram.actual_result ?? '',
        status: editingProgram.status,
        publicationStatus: editingProgram.publication_status,
        startDate: editingProgram.start_date ?? '',
        endDate: editingProgram.end_date ?? '',
      })
    } else {
      reset({
        title: '',
        description: '',
        background: '',
        objectives: '',
        targetBeneficiaries: '',
        category: '',
        location: '',
        plannedBudget: 0,
        successIndicators: '',
        targetOutput: '',
        actualResult: '',
        status: 'planned',
        publicationStatus: 'draft',
        startDate: '',
        endDate: '',
      })
    }
  }, [modalOpen, editingProgram, reset])

  const invalidateProgramQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] }),
      queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard-summary'] }),
    ])
  }

  const createMutation = useMutation({
    mutationFn: createWorkProgram,
    onSuccess: async () => {
      await invalidateProgramQueries()
      toast({
        title: 'Program Kerja Ditambahkan',
        description: 'Program kerja baru telah dicatat ke workspace.',
        variant: 'success',
      })
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: string
      values: WorkProgramFormInput
    }) => updateWorkProgram(id, values, isLeadOrAdmin),
    onSuccess: async () => {
      await invalidateProgramQueries()
      toast({
        title: 'Program Kerja Diperbarui',
        description: 'Perubahan progres program kerja berhasil disimpan.',
        variant: 'success',
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteWorkProgram,
    onSuccess: async () => {
      setDeletingProgram(null)
      await invalidateProgramQueries()
      toast({
        title: 'Program Kerja Dihapus',
        description: 'Program kerja telah dihapus.',
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menghapus Program',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const assignMutation = useMutation({
    mutationFn: ({
      programId,
      items,
    }: {
      programId: string
      items: Array<{ userId: string; assignmentType: ProgramAssignmentType }>
    }) => saveProgramAssignments(programId, items),
    onSuccess: async () => {
      setAssigningProgram(null)
      await invalidateProgramQueries()
      toast({
        title: 'Penugasan Tim Disimpan',
        description: 'Daftar PJ dan anggota program kerja telah diperbarui.',
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menyimpan Penugasan',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const handleCloseModal = () => {
    setFormError(null)
    setModalOpen(false)
    setEditingProgram(null)
  }

  const onSubmitProgram = async (values: WorkProgramFormInput) => {
    setFormError(null)
    try {
      if (editingProgram) {
        await updateMutation.mutateAsync({ id: editingProgram.id, values })
      } else {
        await createMutation.mutateAsync(values)
      }
      handleCloseModal()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan program kerja.'
      )
    }
  }

  const onProgramValidationError = (formErrors: typeof errors) => {
    const firstKey = Object.keys(formErrors)[0] as keyof typeof formErrors
    const msg = formErrors[firstKey]?.message || 'Periksa kembali isian program kerja yang wajib diisi.'
    setFormError(msg)
    toast({
      title: 'Validasi Formulir',
      description: msg,
      variant: 'error',
    })
  }

  const openAssignmentModal = (prog: WorkProgram) => {
    const existing = assignmentsByProgram.get(prog.id) ?? []
    const draft: Record<string, ProgramAssignmentType> = {}
    for (const item of existing) {
      draft[item.userId] = item.type
    }
    setAssignmentDraft(draft)
    setPjSwitchNotice(null)
    setAssigningProgram(prog)
  }

  const toggleMemberAssignment = (userId: string) => {
    setPjSwitchNotice(null)
    setAssignmentDraft((prev) => {
      const next = { ...prev }
      if (next[userId]) {
        delete next[userId]
      } else {
        const hasExistingPj = Object.values(next).includes('pj')
        next[userId] = hasExistingPj ? 'member' : 'pj'
      }
      return next
    })
  }

  const setMemberAssignmentRole = (userId: string, nextRole: ProgramAssignmentType) => {
    setAssignmentDraft((prev) => {
      const next = { ...prev }
      if (nextRole === 'pj') {
        const previousPjEntry = Object.entries(prev).find(
          ([uid, role]) => uid !== userId && role === 'pj'
        )
        if (previousPjEntry) {
          const [prevPjId] = previousPjEntry
          next[prevPjId] = 'member'
          const prevName = memberMap.get(prevPjId)?.full_name || 'PJ sebelumnya'
          const newName = memberMap.get(userId)?.full_name || 'anggota terpilih'
          setPjSwitchNotice(
            `PJ Utama dialihkan dari ${prevName} ke ${newName}. ${prevName} tetap terdaftar sebagai Tim Pelaksana.`
          )
        } else {
          setPjSwitchNotice(null)
        }
      } else {
        setPjSwitchNotice(null)
      }
      next[userId] = nextRole
      return next
    })
  }

  const milestonesByProgram = useMemo(() => {
    const map = new Map<string, WorkProgramMilestone[]>()
    for (const m of allMilestones) {
      const list = map.get(m.program_id) ?? []
      list.push(m)
      map.set(m.program_id, list)
    }
    return map
  }, [allMilestones])

  const financeByProgram = useMemo(() => {
    const map = new Map<string, number>()
    let unallocatedExpenseTotal = 0
    let unallocatedCount = 0
    const txs = (financeLedger?.transactions ?? []).filter((t) => !t.is_archived)
    const reversedIds = new Set(
      txs.map((t) => t.reversal_of_transaction_id).filter((id): id is string => Boolean(id))
    )
    for (const tx of txs) {
      if (reversedIds.has(tx.id) || tx.reversal_of_transaction_id) continue
      const amt = Number(tx.amount) || 0
      if (!tx.program_id) {
        unallocatedCount += 1
        if (tx.type === 'expense') unallocatedExpenseTotal += amt
        continue
      }
      if (tx.type === 'expense') {
        map.set(tx.program_id, (map.get(tx.program_id) ?? 0) + amt)
      }
    }
    return { map, unallocatedExpenseTotal, unallocatedCount }
  }, [financeLedger?.transactions])

  const monitoringStats = useMemo(() => {
    const list = bundle?.programs ?? []
    let planned = 0
    let ongoing = 0
    let completed = 0
    let overdue = 0
    let progressSum = 0
    let totalPlannedBudget = 0
    let totalRealizedBudget = 0

    for (const p of list) {
      if (p.status === 'planned') planned += 1
      else if (p.status === 'ongoing') ongoing += 1
      else if (p.status === 'completed') completed += 1

      const mList = milestonesByProgram.get(p.id) ?? []
      const metrics = computeProgramProgress(p, mList, todayDateKey)
      if (metrics.isOverdue || metrics.delayedCount > 0) overdue += 1
      progressSum += metrics.effectivePercent
      totalPlannedBudget += Number(p.planned_budget ?? 0)
      totalRealizedBudget += financeByProgram.map.get(p.id) ?? 0
    }

    return {
      total: list.length,
      planned,
      ongoing,
      completed,
      overdue,
      avgProgress: list.length > 0 ? Math.round(progressSum / list.length) : 0,
      totalPlannedBudget,
      totalRealizedBudget,
    }
  }, [bundle?.programs, milestonesByProgram, financeByProgram.map, todayDateKey])

  const availableCategories = useMemo(() => {
    const cats = new Set<string>()
    for (const p of bundle?.programs ?? []) {
      if (p.category?.trim()) cats.add(p.category.trim())
    }
    return Array.from(cats).sort()
  }, [bundle?.programs])

  const filteredPrograms = useMemo(() => {
    const list = bundle?.programs ?? []
    const q = searchTerm.trim().toLowerCase()
    return list.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (q && !`${p.title} ${p.description ?? ''} ${p.category ?? ''} ${p.location ?? ''}`.toLowerCase().includes(q)) {
        return false
      }
      if (categoryFilter && (p.category ?? '') !== categoryFilter) return false
      if (picFilter) {
        const assigned = assignmentsByProgram.get(p.id) ?? []
        if (!assigned.some((a) => a.userId === picFilter)) return false
      }
      if (dateFromFilter && p.end_date && p.end_date < dateFromFilter) return false
      if (dateToFilter && p.start_date && p.start_date > dateToFilter) return false
      return true
    })
  }, [
    bundle?.programs,
    statusFilter,
    searchTerm,
    categoryFilter,
    picFilter,
    dateFromFilter,
    dateToFilter,
    assignmentsByProgram,
  ])

  const handleExportPrograms = async (format: ExportFormat, scope: 'filtered' | 'all') => {
    const allList = bundle?.programs ?? []
    const targetRows = scope === 'filtered' ? filteredPrograms : allList
    if (targetRows.length === 0) {
      throw new Error('Tidak ada data program kerja pada cakupan yang dipilih.')
    }

    const fileName = buildExportFileName('Program_Kerja', format, '2026-2027')
    const columns: ExportColumn<WorkProgram>[] = [
      { header: 'Judul Program Kerja', accessor: (p) => p.title },
      { header: 'Kategori', accessor: (p) => p.category || '-' },
      { header: 'Status', accessor: (p) => PROGRAM_STATUS_META[p.status]?.label || p.status },
      { header: 'Publikasi', accessor: (p) => PUBLICATION_META[p.publication_status]?.label || p.publication_status },
      { header: 'Mulai', accessor: (p) => p.start_date || '-' },
      { header: 'Selesai', accessor: (p) => p.end_date || '-' },
      {
        header: 'Penanggung Jawab',
        accessor: (p) =>
          (assignmentsByProgram.get(p.id) ?? [])
            .map((a) => a.member?.full_name || 'Anggota')
            .join('; ') || 'Belum Ditentukan',
      },
      {
        header: format === 'csv' ? 'Anggaran Rencana (Angka)' : 'Anggaran Rencana',
        accessor: (p) => (format === 'csv' ? p.planned_budget ?? 0 : formatRupiah(p.planned_budget ?? 0)),
        align: 'right',
      },
      {
        header: 'Progres (%)',
        accessor: (p) => {
          const ms = allMilestones.filter((m) => m.program_id === p.id)
          const metrics = computeProgramProgress(p, ms, getLocalDateKey('Asia/Makassar'))
          return format === 'csv' ? metrics.effectivePercent : `${metrics.effectivePercent}%`
        },
        align: 'right',
      },
      { header: 'Hasil Aktual', accessor: (p) => p.actual_result || '-' },
    ]

    const payload = {
      fileName,
      title: 'Laporan Program Kerja & Monitoring KKN',
      subtitle: 'Rekapitulasi rencana, penanggung jawab, milestone, anggaran, dan hasil aktual',
      periodLabel: 'Periode 2026–2027',
      scopeLabel: scope === 'filtered' ? 'Program Terfilter' : 'Semua Program Kerja',
      columns,
      rows: targetRows,
    }

    if (format === 'csv') exportToCsv(payload)
    else if (format === 'pdf') exportToPdf(payload)
    else await exportToDocx(payload)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal">
            Program Kerja KKN
          </h1>
          <p className="text-xs text-charcoal-muted mt-1">
            Kelola rencana program kerja desa, penanggung jawab (PJ), progres tugas, serta persetujuan publikasi ke portal publik.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ExportMenuButton
            onExport={handleExportPrograms}
            hasActiveFilter={Boolean(searchTerm.trim() || statusFilter !== 'all')}
            filteredCount={filteredPrograms.length}
            totalCount={(bundle?.programs ?? []).length}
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
          {isLeadOrAdmin && (
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                setFormError(null)
                setEditingProgram(null)
                setModalOpen(true)
              }}
              className="text-xs gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Program Kerja</span>
            </Button>
          )}
        </div>
      </div>

      {/* Monitoring Dashboard Summary */}
      {!isLoading && !isError && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Total</p>
                <p className="text-lg font-semibold text-charcoal mt-0.5">{monitoringStats.total}</p>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Belum Mulai</p>
                <p className="text-lg font-semibold text-amber-700 mt-0.5">{monitoringStats.planned}</p>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Berjalan</p>
                <p className="text-lg font-semibold text-charcoal mt-0.5">{monitoringStats.ongoing}</p>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Selesai</p>
                <p className="text-lg font-semibold text-emerald-700 mt-0.5">{monitoringStats.completed}</p>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Terlambat</p>
                <p className="text-lg font-semibold text-red-600 mt-0.5">{monitoringStats.overdue}</p>
              </CardContent>
            </Card>
            <Card className="bg-white">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Rata Progres</p>
                <p className="text-lg font-semibold text-sage-700 mt-0.5">{monitoringStats.avgProgress}%</p>
              </CardContent>
            </Card>
            <Card className="bg-white col-span-2 sm:col-span-2 lg:col-span-1">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Rencana Biaya</p>
                <p className="text-xs sm:text-sm font-semibold text-charcoal mt-1 truncate">
                  {formatRupiah(monitoringStats.totalPlannedBudget)}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-white col-span-2 sm:col-span-2 lg:col-span-1">
              <CardContent className="p-3">
                <p className="text-[10px] text-charcoal-muted uppercase tracking-wide">Terealisasi</p>
                <p className="text-xs sm:text-sm font-semibold text-red-700 mt-1 truncate">
                  {formatRupiah(monitoringStats.totalRealizedBudget)}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-lg border border-warm-300 bg-warm-50 p-1">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'planned', label: 'Terencana' },
                { id: 'ongoing', label: 'Berjalan' },
                { id: 'completed', label: 'Selesai' },
                { id: 'cancelled', label: 'Dibatalkan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-sage-600 text-white shadow-xs'
                    : 'text-charcoal-muted hover:text-charcoal'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link to="/workspace/tasks">
            <Button size="sm" variant="outline" className="text-xs gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-sage-700" />
              <span>Kelola Tugas Tim</span>
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-charcoal-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari program kerja..."
              className="pl-8 h-8 text-xs"
            />
          </div>
          <select
            value={picFilter}
            onChange={(e) => setPicFilter(e.target.value)}
            className="h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
          >
            <option value="">Semua Penanggung Jawab</option>
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.full_name}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
          >
            <option value="">Semua Kategori</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <Input
            type="date"
            value={dateFromFilter}
            onChange={(e) => setDateFromFilter(e.target.value)}
            title="Rentang mulai"
            className="h-8 text-xs"
          />
          <Input
            type="date"
            value={dateToFilter}
            onChange={(e) => setDateToFilter(e.target.value)}
            title="Rentang selesai"
            className="h-8 text-xs"
          />
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx}>
              <CardContent className="p-5 space-y-3">
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-36" />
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
                <p className="text-sm font-semibold text-charcoal">
                  Gagal Memuat Program Kerja
                </p>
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
      ) : filteredPrograms.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2.5">
            <Award className="h-8 w-8 text-warm-400 mx-auto" />
            <h3 className="text-sm font-semibold text-charcoal">
              Belum ada program kerja untuk kategori ini
            </h3>
            <p className="text-xs text-charcoal-muted max-w-md mx-auto">
              {isLeadOrAdmin
                ? 'Tambahkan program kerja baru, tentukan PJ dari anggota atau bendahara, lalu kelola progres tugasnya.'
                : 'Ketua atau Sekretaris dapat menambahkan program kerja dan menunjuk anggota/bendahara sebagai penanggung jawab.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredPrograms.map((prog) => {
            const statusMeta = PROGRAM_STATUS_META[prog.status]
            const pubMeta = PUBLICATION_META[prog.publication_status]
            const assigned = assignmentsByProgram.get(prog.id) ?? []
            const taskStats = taskStatsByProgram.get(prog.id) ?? { total: 0, done: 0 }
            const editable = canEditProgram(prog)
            const progressPct =
              taskStats.total > 0
                ? Math.round((taskStats.done / taskStats.total) * 100)
                : null

            return (
              <Card key={prog.id} className="flex flex-col justify-between">
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-semibold text-charcoal leading-snug">
                        {prog.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={statusMeta.variant} className="text-[10px]">
                          {statusMeta.label}
                        </Badge>
                        <Badge variant={pubMeta.variant} className="text-[10px] gap-1">
                          <Globe className="h-2.5 w-2.5" />
                          {pubMeta.label}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {prog.description && (
                    <p className="text-xs text-charcoal-muted whitespace-pre-line line-clamp-3">
                      {prog.description}
                    </p>
                  )}

                  <div className="space-y-2 text-[11px] text-charcoal-muted border-t border-warm-200 pt-3">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-sage-700 shrink-0" />
                      <span>
                        {formatDate(prog.start_date)} – {formatDate(prog.end_date)}
                      </span>
                    </div>

                    <div className="flex items-start gap-1.5">
                      <Users className="h-3.5 w-3.5 text-sage-700 shrink-0 mt-0.5" />
                      <div className="flex flex-wrap gap-1">
                        {assigned.length === 0 ? (
                          <span>Belum ada PJ / tim ditugaskan</span>
                        ) : (
                          assigned.map((a) => (
                            <Badge
                              key={a.userId}
                              variant={a.type === 'pj' ? 'secondary' : 'outline'}
                              className="text-[10px]"
                            >
                              {a.member?.full_name || 'Anggota'} (
                              {a.type === 'pj' ? 'PJ' : 'Tim'})
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>

                    {(() => {
                      const progMilestones = milestonesByProgram.get(prog.id) ?? []
                      const progMetrics = computeProgramProgress(prog, progMilestones, todayDateKey)
                      const realizedAmt = financeByProgram.map.get(prog.id) ?? 0
                      const plannedAmt = Number(prog.planned_budget ?? 0)
                      const displayPct =
                        progMetrics.totalMilestones > 0 || progMetrics.isManualOverride
                          ? progMetrics.effectivePercent
                          : (progressPct ?? 0)

                      return (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1">
                              <BarChart3 className="h-3.5 w-3.5 text-sage-700" />
                              <span>
                                Progres ({progMetrics.totalMilestones > 0
                                  ? `${progMetrics.completedCount}/${progMetrics.totalMilestones} milestone`
                                  : `${taskStats.done}/${taskStats.total} tugas`})
                              </span>
                            </span>
                            <span className="font-semibold text-charcoal">{displayPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-warm-200 overflow-hidden">
                            <div
                              className="h-full bg-sage-600 rounded-full transition-all"
                              style={{ width: `${displayPct}%` }}
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                            <span className="inline-flex items-center gap-1">
                              <Wallet className="h-3 w-3 text-sage-700" />
                              Anggaran: {formatRupiah(realizedAmt)} / {formatRupiah(plannedAmt)}
                            </span>
                            {(progMetrics.isOverdue || progMetrics.delayedCount > 0) && (
                              <Badge variant="destructive" className="text-[10px] gap-1">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Perlu Perhatian
                              </Badge>
                            )}
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-warm-200">
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => setDetailProgramId(prog.id)}
                      className="h-8 px-2.5 text-xs gap-1"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Detail &amp; Monitoring</span>
                    </Button>

                    {(editable || isLeadOrAdmin) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isLeadOrAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openAssignmentModal(prog)}
                            className="h-8 px-2.5 text-xs gap-1"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>Atur PJ</span>
                          </Button>
                        )}
                      {editable && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setFormError(null)
                            setEditingProgram(prog)
                            setModalOpen(true)
                          }}
                          className="h-8 px-2.5 text-xs gap-1"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>{isLeadOrAdmin ? 'Edit' : 'Update Progres'}</span>
                        </Button>
                      )}
                      {isSuperAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeletingProgram(prog)}
                          className="h-8 px-2.5 text-xs gap-1 text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </Button>
                      )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Proker */}
      <Modal
        open={modalOpen}
        onClose={handleCloseModal}
        title={editingProgram ? 'Perbarui Program Kerja' : 'Tambah Program Kerja'}
        description={
          isLeadOrAdmin
            ? 'Atur detail target, jadwal pelaksanaan, dan status publikasi ke portal publik.'
            : 'Perbarui deskripsi atau status progres program kerja yang ditugaskan kepada Anda.'
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit(onSubmitProgram, onProgramValidationError)} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="prog-title" className="text-xs font-medium text-charcoal block">
              Nama Program Kerja <span className="text-red-500">*</span>
            </label>
            <Input
              id="prog-title"
              placeholder="Misal: Kelas Literasi Digital UMKM Desa"
              {...register('title')}
            />
            {errors.title && (
              <p className="text-[11px] text-red-600">{errors.title.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prog-desc" className="text-xs font-medium text-charcoal block">
              Deskripsi &amp; Indikator Capaian
            </label>
            <textarea
              id="prog-desc"
              rows={3}
              placeholder="Sasaran kegiatan, dusun lokasi, dan capaian yang ditargetkan..."
              className="flex w-full rounded-md border border-warm-300 bg-white px-3 py-2 text-xs text-charcoal placeholder:text-charcoal-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
              {...register('description')}
            />
            {errors.description && (
              <p className="text-[11px] text-red-600">{errors.description.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prog-category" className="text-xs font-medium text-charcoal block">
                Kategori Program
              </label>
              <Input id="prog-category" placeholder="Misal: Ekonomi & UMKM" {...register('category')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-location" className="text-xs font-medium text-charcoal block">
                Lokasi Pelaksanaan
              </label>
              <Input id="prog-location" placeholder="Misal: Dusun Barat" {...register('location')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-budget" className="text-xs font-medium text-charcoal block">
                Anggaran Rencana
              </label>
              <Input
                id="prog-budget"
                type="text"
                inputMode="numeric"
                placeholder="Rp 100.000"
                value={
                  Number(watch('plannedBudget') || 0) > 0
                    ? `Rp ${new Intl.NumberFormat('id-ID').format(Math.floor(Number(watch('plannedBudget'))))}`
                    : ''
                }
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '')
                  const parsed = digits ? Number(digits) : 0
                  setValue('plannedBudget', Number.isFinite(parsed) ? parsed : 0, {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }}
              />
              {errors.plannedBudget && (
                <p className="text-[11px] text-red-600">{errors.plannedBudget.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prog-start" className="text-xs font-medium text-charcoal block">
                Tanggal Mulai
              </label>
              <Input id="prog-start" type="date" {...register('startDate')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-end" className="text-xs font-medium text-charcoal block">
                Tanggal Selesai
              </label>
              <Input id="prog-end" type="date" {...register('endDate')} />
              {errors.endDate && (
                <p className="text-[11px] text-red-600">{errors.endDate.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prog-bg" className="text-xs font-medium text-charcoal block">
                Latar Belakang
              </label>
              <textarea
                id="prog-bg"
                rows={2}
                className="flex w-full rounded-md border border-warm-300 bg-white px-3 py-2 text-xs text-charcoal"
                {...register('background')}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-obj" className="text-xs font-medium text-charcoal block">
                Tujuan Program
              </label>
              <textarea
                id="prog-obj"
                rows={2}
                className="flex w-full rounded-md border border-warm-300 bg-white px-3 py-2 text-xs text-charcoal"
                {...register('objectives')}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-target" className="text-xs font-medium text-charcoal block">
                Sasaran / Penerima Manfaat
              </label>
              <Input id="prog-target" placeholder="Misal: 30 pelaku UMKM desa" {...register('targetBeneficiaries')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-indicators" className="text-xs font-medium text-charcoal block">
                Indikator Keberhasilan
              </label>
              <Input id="prog-indicators" placeholder="Misal: 80% peserta membuat akun bisnis" {...register('successIndicators')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-output" className="text-xs font-medium text-charcoal block">
                Target Output
              </label>
              <Input id="prog-output" placeholder="Misal: 1 katalog digital UMKM" {...register('targetOutput')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prog-actual" className="text-xs font-medium text-charcoal block">
                Hasil Aktual
              </label>
              <Input id="prog-actual" placeholder="Diisi setelah kegiatan berjalan" {...register('actualResult')} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prog-status" className="text-xs font-medium text-charcoal block">
                Status Pelaksanaan
              </label>
              <select
                id="prog-status"
                className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                {...register('status')}
              >
                <option value="planned">Terencana</option>
                <option value="ongoing">Sedang Berjalan</option>
                <option value="completed">Selesai</option>
                <option value="cancelled">Dibatalkan</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prog-pub" className="text-xs font-medium text-charcoal block">
                Status Publikasi Portal
              </label>
              <select
                id="prog-pub"
                disabled={!isLeadOrAdmin}
                className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:bg-warm-100 disabled:text-charcoal-muted"
                {...register('publicationStatus')}
              >
                <option value="draft">Internal (Draf)</option>
                <option value="published">Publikasikan ke Portal</option>
                <option value="archived">Arsipkan</option>
              </select>
              {!isLeadOrAdmin && (
                <p className="text-[10px] text-charcoal-muted">
                  Hanya Ketua atau Sekretaris yang dapat mempublikasikan ke portal.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-warm-200">
            <Button type="button" variant="ghost" size="sm" onClick={handleCloseModal} className="w-full sm:w-auto">
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={createMutation.isPending || updateMutation.isPending}
              className="gap-1.5 w-full sm:w-auto"
            >
              {(createMutation.isPending || updateMutation.isPending) && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              <span>{editingProgram ? 'Simpan Perubahan' : 'Simpan Program'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Atur PJ / Anggota */}
      <Modal
        open={Boolean(assigningProgram)}
        onClose={() => {
          setAssigningProgram(null)
          setPjSwitchNotice(null)
        }}
        title="Atur Penanggung Jawab & Tim Proker"
        description={
          assigningProgram
            ? `Tentukan PJ Utama dan tim pelaksana untuk "${assigningProgram.title}". Anggota dan Bendahara yang ditunjuk dapat memperbarui progres program ini.`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {(() => {
          const pjEntries = Object.entries(assignmentDraft).filter(([, r]) => r === 'pj')
          const teamEntries = Object.entries(assignmentDraft).filter(([, r]) => r === 'member')
          const currentPjName = pjEntries[0]
            ? memberMap.get(pjEntries[0][0])?.full_name || 'Terpilih'
            : null
          const hasDuplicatePj = pjEntries.length > 1

          return (
            <div className="space-y-3.5">
              {/* Single PJ Utama Rule & Live Summary */}
              <div className="rounded-lg border border-sage-200 bg-sage-50/70 px-3 py-2.5 text-[11px] text-sage-900 space-y-1">
                <p className="font-medium">
                  Aturan penugasan: setiap program kerja hanya memiliki <strong>1 PJ Utama</strong>. Anggota lainnya otomatis menjadi <strong>Tim Pelaksana</strong>.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-charcoal-muted">
                  <span>
                    PJ Utama:{' '}
                    <strong className="text-charcoal">
                      {currentPjName || 'Belum dipilih'}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Tim Pelaksana:{' '}
                    <strong className="text-charcoal">{teamEntries.length} orang</strong>
                  </span>
                </div>
              </div>

              {pjSwitchNotice && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  {pjSwitchNotice}
                </div>
              )}

              {hasDuplicatePj && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 font-medium">
                  Hanya satu anggota yang boleh menjadi PJ Utama. Ubah anggota lain menjadi Tim Pelaksana.
                </div>
              )}

              <div className="max-h-64 overflow-y-auto divide-y divide-warm-200 border border-warm-200 rounded-md">
                {members.length === 0 ? (
                  <p className="p-4 text-xs text-charcoal-muted text-center">
                    Belum ada anggota aktif yang tersedia.
                  </p>
                ) : (
                  members.map((member) => {
                    const selectedType = assignmentDraft[member.user_id]
                    const isSelected = Boolean(selectedType)

                    return (
                      <div
                        key={member.user_id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                          selectedType === 'pj' ? 'bg-sage-50/50' : ''
                        }`}
                      >
                        <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleMemberAssignment(member.user_id)}
                            className="rounded border-warm-300 text-sage-600 focus:ring-sage-500"
                          />
                          <span className="truncate font-medium text-charcoal">
                            {member.full_name}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {member.role}
                          </Badge>
                        </label>

                        {isSelected && (
                          <select
                            aria-label={`Peran ${member.full_name}`}
                            value={selectedType}
                            onChange={(e) =>
                              setMemberAssignmentRole(
                                member.user_id,
                                e.target.value as ProgramAssignmentType
                              )
                            }
                            className={`h-7 rounded border px-2 text-[11px] ${
                              selectedType === 'pj'
                                ? 'border-sage-500 bg-sage-50 font-semibold text-sage-900'
                                : 'border-warm-300 bg-white text-charcoal'
                            }`}
                          >
                            <option value="pj">PJ Utama</option>
                            <option value="member">Tim Pelaksana</option>
                          </select>
                        )}
                      </div>
                    )
                  })
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAssigningProgram(null)
                    setPjSwitchNotice(null)
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={assignMutation.isPending || hasDuplicatePj}
                  onClick={() => {
                    if (!assigningProgram || hasDuplicatePj) return
                    const items = Object.entries(assignmentDraft).map(
                      ([userId, assignmentType]) => ({
                        userId,
                        assignmentType,
                      })
                    )
                    assignMutation.mutate({
                      programId: assigningProgram.id,
                      items,
                    })
                  }}
                  className="gap-1.5"
                >
                  {assignMutation.isPending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Simpan Penugasan</span>
                </Button>
              </div>
            </div>
          )
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingProgram)}
        onClose={() => setDeletingProgram(null)}
        onConfirm={() => {
          if (deletingProgram) deleteMutation.mutate(deletingProgram.id)
        }}
        title="Hapus Program Kerja?"
        description={
          deletingProgram
            ? `Program kerja "${deletingProgram.title}" akan dihapus secara permanen.`
            : ''
        }
        confirmLabel="Hapus Program"
        cancelLabel="Batal"
        variant="destructive"
        isLoading={deleteMutation.isPending}
      />

      <ProgramDetailModal
        open={Boolean(detailProgramId)}
        onClose={() => {
          setDetailProgramId(null)
          if (searchParams.has('programId')) {
            searchParams.delete('programId')
            setSearchParams(searchParams, { replace: true })
          }
        }}
        program={(bundle?.programs ?? []).find((p) => p.id === detailProgramId) ?? null}
        milestones={detailProgramId ? (milestonesByProgram.get(detailProgramId) ?? []) : []}
        assignments={
          detailProgramId
            ? (bundle?.assignments ?? []).filter((a) => a.program_id === detailProgramId)
            : []
        }
        tasks={
          detailProgramId
            ? (bundle?.tasks ?? []).filter((t) => t.program_id === detailProgramId)
            : []
        }
        calendarEvents={
          detailProgramId
            ? calendarEvents.filter((ev) => ev.related_program_id === detailProgramId)
            : []
        }
        financeTransactions={financeLedger?.transactions ?? []}
        unallocatedExpenseTotal={financeByProgram.unallocatedExpenseTotal}
        unallocatedCount={financeByProgram.unallocatedCount}
        memberMap={memberMap}
        canManage={Boolean(
          detailProgramId &&
            (() => {
              const p = (bundle?.programs ?? []).find((x) => x.id === detailProgramId)
              return p ? canEditProgram(p) : false
            })()
        )}
        canOverrideProgress={isLeadOrAdmin}
      />
    </div>
  )
}
