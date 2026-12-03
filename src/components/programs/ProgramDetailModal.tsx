import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Modal } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DocumentPreviewModal, type PreviewableDocument } from '@/components/common/DocumentPreviewModal'
import { useToast } from '@/components/ui/toast'
import { formatRupiah } from '@/lib/finance'
import {
  computeKknDayNumber,
  fetchDailyActivities,
  fetchOfficialKknDateRange,
  formatIndonesianDate,
  getLocalDateKey,
} from '@/services/dailyDocumentationApi'
import { fetchStakeholderDirectoryBundle } from '@/services/stakeholdersApi'
import {
  computeProgramProgress,
  createProgramMilestone,
  deleteProgramMilestone,
  fetchMilestoneFiles,
  syncMilestoneToCalendar,
  syncMilestoneToTask,
  updateProgramManualProgress,
  updateProgramMilestone,
  uploadMilestoneAttachment,
  type MilestoneFormInput,
} from '@/services/programsApi'
import type {
  CalendarEvent,
  FinanceTransaction,
  MilestoneStatus,
  ProgramAssignment,
  TaskItem,
  WorkProgram,
  WorkProgramMilestone,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  AlertTriangle,
  Calendar,
  Camera,
  ClipboardList,
  Edit3,
  Eye,
  Loader2,
  MapPin,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react'

const MILESTONE_STATUS_META: Record<
  MilestoneStatus,
  { label: string; variant: 'outline' | 'secondary' | 'success' | 'destructive' }
> = {
  not_started: { label: 'Belum Dimulai', variant: 'outline' },
  in_progress: { label: 'Berjalan', variant: 'secondary' },
  completed: { label: 'Selesai', variant: 'success' },
  delayed: { label: 'Terlambat', variant: 'destructive' },
}

interface ProgramDetailModalProps {
  open: boolean
  onClose: () => void
  program: WorkProgram | null
  milestones: WorkProgramMilestone[]
  assignments: ProgramAssignment[]
  tasks: TaskItem[]
  calendarEvents: CalendarEvent[]
  financeTransactions: FinanceTransaction[]
  unallocatedExpenseTotal: number
  unallocatedCount: number
  memberMap: Map<string, WorkspaceMemberSummary>
  canManage: boolean
  canOverrideProgress: boolean
}

export const ProgramDetailModal: React.FC<ProgramDetailModalProps> = ({
  open,
  onClose,
  program,
  milestones,
  assignments,
  tasks,
  calendarEvents,
  financeTransactions,
  unallocatedExpenseTotal,
  unallocatedCount,
  memberMap,
  canManage,
  canOverrideProgress,
}) => {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState<'overview' | 'milestones' | 'finance' | 'docs' | 'tasks'>('overview')
  const [milestoneFormOpen, setMilestoneFormOpen] = useState(false)
  const [editingMilestone, setEditingMilestone] = useState<WorkProgramMilestone | null>(null)
  const [mTitle, setMTitle] = useState('')
  const [mDescription, setMDescription] = useState('')
  const [mDueDate, setMDueDate] = useState('')
  const [mPicUserId, setMPicUserId] = useState('')
  const [mStatus, setMStatus] = useState<MilestoneStatus>('not_started')
  const [mWeight, setMWeight] = useState('0')
  const [mEvalNotes, setMEvalNotes] = useState('')

  const [overrideOpen, setOverrideOpen] = useState(false)
  const [overrideValue, setOverrideValue] = useState('')
  const [overrideReason, setOverrideReason] = useState('')

  const [previewDoc, setPreviewDoc] = useState<PreviewableDocument | null>(null)

  const todayDateKey = useMemo(() => getLocalDateKey('Asia/Makassar'), [])

  const { data: dateConfig } = useQuery({
    queryKey: ['workspace', 'kkn-date-range'],
    queryFn: fetchOfficialKknDateRange,
    enabled: open,
    staleTime: 120_000,
  })

  const { data: programActivities = [] } = useQuery({
    queryKey: ['workspace', 'daily-activities', 'program', program?.id],
    queryFn: () => fetchDailyActivities(program!.id),
    enabled: open && Boolean(program?.id),
    staleTime: 30_000,
  })

  const { data: stakeholderBundle } = useQuery({
    queryKey: ['workspace', 'stakeholder-directory'],
    queryFn: fetchStakeholderDirectoryBundle,
    enabled: open && Boolean(program?.id),
    staleTime: 30_000,
  })

  const linkedStakeholders = useMemo(() => {
    if (!program?.id || !stakeholderBundle) return []
    const ids = new Set(
      stakeholderBundle.programLinks
        .filter((l) => l.program_id === program.id)
        .map((l) => l.contact_id)
    )
    return stakeholderBundle.contacts.filter((c) => ids.has(c.id))
  }, [program, stakeholderBundle])

  const milestoneIds = useMemo(() => milestones.map((m) => m.id), [milestones])
  const { data: milestoneFilesMap } = useQuery({
    queryKey: ['workspace', 'milestone-files', milestoneIds],
    queryFn: () => fetchMilestoneFiles(milestoneIds),
    enabled: open && milestoneIds.length > 0,
    staleTime: 30_000,
  })

  const progress = useMemo(
    () =>
      program
        ? computeProgramProgress(program, milestones, todayDateKey)
        : null,
    [program, milestones, todayDateKey]
  )

  const programFinance = useMemo(() => {
    if (!program) return { income: 0, expense: 0, items: [] as FinanceTransaction[] }
    const linked = financeTransactions.filter(
      (tx) => tx.program_id === program.id && !tx.is_archived
    )
    const reversedIds = new Set(
      linked
        .map((t) => t.reversal_of_transaction_id)
        .filter((id): id is string => Boolean(id))
    )
    let income = 0
    let expense = 0
    for (const tx of linked) {
      if (reversedIds.has(tx.id) || tx.reversal_of_transaction_id) continue
      const amt = Number(tx.amount) || 0
      if (tx.type === 'income') income += amt
      else if (tx.type === 'expense') expense += amt
    }
    return { income, expense, items: linked }
  }, [program, financeTransactions])

  const openMilestoneCreate = () => {
    setEditingMilestone(null)
    setMTitle('')
    setMDescription('')
    setMDueDate('')
    setMPicUserId('')
    setMStatus('not_started')
    setMWeight('0')
    setMEvalNotes('')
    setMilestoneFormOpen(true)
  }

  const openMilestoneEdit = (m: WorkProgramMilestone) => {
    setEditingMilestone(m)
    setMTitle(m.title)
    setMDescription(m.description ?? '')
    setMDueDate(m.due_date ?? '')
    setMPicUserId(m.pic_user_id ?? '')
    setMStatus(m.status)
    setMWeight(String(m.weight ?? 0))
    setMEvalNotes(m.evaluation_notes ?? '')
    setMilestoneFormOpen(true)
  }

  const saveMilestoneMutation = useMutation({
    mutationFn: async () => {
      if (!program) return
      const payload: MilestoneFormInput = {
        title: mTitle,
        description: mDescription || undefined,
        dueDate: mDueDate || undefined,
        picUserId: mPicUserId || undefined,
        status: mStatus,
        weight: Number(mWeight) || 0,
        evaluationNotes: mEvalNotes || undefined,
        sortOrder: editingMilestone ? editingMilestone.sort_order : milestones.length,
      }
      if (editingMilestone) {
        return updateProgramMilestone(editingMilestone.id, payload)
      }
      return createProgramMilestone(program.id, payload)
    },
    onSuccess: async () => {
      setMilestoneFormOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'program-milestones'] })
      toast({
        title: editingMilestone ? 'Milestone Diperbarui' : 'Milestone Ditambahkan',
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menyimpan Milestone',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const quickStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MilestoneStatus }) =>
      updateProgramMilestone(id, { status }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'program-milestones'] })
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] })
    },
  })

  const deleteMilestoneMutation = useMutation({
    mutationFn: deleteProgramMilestone,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'program-milestones'] })
      toast({ title: 'Milestone Dihapus', variant: 'success' })
    },
  })

  const syncTaskMutation = useMutation({
    mutationFn: (m: WorkProgramMilestone) => syncMilestoneToTask(m, program!.title),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'program-milestones'] })
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] })
      toast({ title: 'Tugas Tim Terhubung', description: 'Milestone disinkronkan ke modul Tugas.', variant: 'success' })
    },
    onError: (err) => {
      toast({ title: 'Gagal Sinkronisasi Tugas', description: err instanceof Error ? err.message : 'Gagal.', variant: 'error' })
    },
  })

  const syncCalendarMutation = useMutation({
    mutationFn: (m: WorkProgramMilestone) => syncMilestoneToCalendar(m, program!.title),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'program-milestones'] })
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'calendar-events'] })
      toast({ title: 'Agenda Kalender Ditambahkan', description: 'Deadline milestone tampil di kalender KKN.', variant: 'success' })
    },
    onError: (err) => {
      toast({ title: 'Gagal Menambah ke Kalender', description: err instanceof Error ? err.message : 'Gagal.', variant: 'error' })
    },
  })

  const uploadFileMutation = useMutation({
    mutationFn: ({ milestoneId, file }: { milestoneId: string; file: File }) =>
      uploadMilestoneAttachment(milestoneId, file),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'milestone-files'] })
      toast({ title: 'Dokumentasi Milestone Diunggah', variant: 'success' })
    },
    onError: (err) => {
      toast({ title: 'Gagal Mengunggah', description: err instanceof Error ? err.message : 'Gagal.', variant: 'error' })
    },
  })

  const overrideMutation = useMutation({
    mutationFn: async () => {
      if (!program) return
      const trimmed = overrideValue.trim()
      const num = trimmed === '' ? null : Number(trimmed)
      if (num !== null && (Number.isNaN(num) || num < 0 || num > 100)) {
        throw new Error('Nilai progres harus di antara 0 sampai 100.')
      }
      return updateProgramManualProgress(program.id, num, overrideReason)
    },
    onSuccess: async () => {
      setOverrideOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'programs-bundle'] })
      toast({
        title: 'Koreksi Progres Disimpan',
        description: 'Perubahan progres manual dicatat ke audit log.',
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Memperbarui Progres',
        description: err instanceof Error ? err.message : 'Gagal.',
        variant: 'error',
      })
    },
  })

  if (!program || !progress) return null

  const plannedBudget = Number(program.planned_budget ?? 0)
  const membersList = Array.from(memberMap.values())

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={program.title}
        description={
          program.category
            ? `${program.category}${program.location ? ` · ${program.location}` : ''}`
            : program.location || 'Detail & Monitoring Program Kerja'
        }
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4">
          {/* Progress Summary Banner */}
          <div className="rounded-xl border border-warm-200 bg-warm-50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-charcoal">
                  Progres Keseluruhan: {progress.effectivePercent}%
                </span>
                {progress.isManualOverride ? (
                  <Badge variant="warning" className="text-[10px]">
                    Koreksi Manual (Otomatis: {progress.calculatedPercent}%)
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    {progress.usesWeights ? 'Berbasis Bobot Milestone' : 'Proporsi Milestone Selesai'}
                  </Badge>
                )}
              </div>
              {canOverrideProgress && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOverrideValue(
                      program.manual_progress_override !== null &&
                        program.manual_progress_override !== undefined
                        ? String(program.manual_progress_override)
                        : ''
                    )
                    setOverrideReason(program.manual_progress_reason ?? '')
                    setOverrideOpen((v) => !v)
                  }}
                  className="h-7 px-2.5 text-[11px] gap-1"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Koreksi Manual</span>
                </Button>
              )}
            </div>

            <div className="h-2.5 w-full rounded-full bg-warm-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-sage-600 transition-all duration-300"
                style={{ width: `${progress.effectivePercent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
              <div className="rounded-lg bg-white border border-warm-200 px-2.5 py-1.5">
                <span className="text-charcoal-muted">Milestone Selesai:</span>{' '}
                <strong className="text-emerald-700">{progress.completedCount}</strong>
              </div>
              <div className="rounded-lg bg-white border border-warm-200 px-2.5 py-1.5">
                <span className="text-charcoal-muted">Berjalan:</span>{' '}
                <strong className="text-charcoal">{progress.inProgressCount}</strong>
              </div>
              <div className="rounded-lg bg-white border border-warm-200 px-2.5 py-1.5">
                <span className="text-charcoal-muted">Terlambat:</span>{' '}
                <strong className="text-red-600">{progress.delayedCount}</strong>
              </div>
              <div className="rounded-lg bg-white border border-warm-200 px-2.5 py-1.5">
                <span className="text-charcoal-muted">Sisa Pekerjaan:</span>{' '}
                <strong className="text-charcoal">{progress.remainingCount}</strong>
              </div>
            </div>

            {overrideOpen && canOverrideProgress && (
              <div className="rounded-lg border border-warm-300 bg-white p-3 space-y-2 mt-2">
                <p className="text-[11px] font-semibold text-charcoal">
                  Koreksi Progres Manual (Tercatat di Audit Log)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Kosongkan untuk otomatis"
                    value={overrideValue}
                    onChange={(e) => setOverrideValue(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Input
                    placeholder="Alasan koreksi progres..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    className="h-8 text-xs sm:col-span-2"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setOverrideOpen(false)} className="h-7 text-xs">
                    Batal
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => overrideMutation.mutate()}
                    disabled={overrideMutation.isPending}
                    className="h-7 text-xs"
                  >
                    Simpan Koreksi
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-warm-200 pb-2">
            {[
              { id: 'overview', label: 'Informasi Program' },
              { id: 'milestones', label: `Milestone (${milestones.length})` },
              { id: 'finance', label: `Anggaran (${programFinance.items.length})` },
              { id: 'docs', label: `Dokumentasi (${programActivities.length})` },
              { id: 'tasks', label: `Tugas & Kalender (${tasks.length + calendarEvents.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-sage-600 text-white'
                    : 'bg-warm-100 text-charcoal hover:bg-warm-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab: Overview */}
          {activeTab === 'overview' && (
            <div className="space-y-3 text-xs">
              {program.description && (
                <div>
                  <h4 className="font-semibold text-charcoal mb-1">Deskripsi Program</h4>
                  <p className="text-charcoal-muted leading-relaxed whitespace-pre-wrap">{program.description}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Latar Belakang</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.background || 'Belum diisi'}</p>
                </div>
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Tujuan</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.objectives || 'Belum diisi'}</p>
                </div>
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Sasaran / Penerima Manfaat</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.target_beneficiaries || 'Belum diisi'}</p>
                </div>
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Indikator Keberhasilan</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.success_indicators || 'Belum diisi'}</p>
                </div>
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Target Output</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.target_output || 'Belum diisi'}</p>
                </div>
                <div className="rounded-lg border border-warm-200 p-3 space-y-1">
                  <p className="font-semibold text-charcoal">Hasil Aktual</p>
                  <p className="text-charcoal-muted whitespace-pre-wrap">{program.actual_result || 'Belum dicatat'}</p>
                </div>
              </div>
              <div className="rounded-lg border border-warm-200 bg-warm-50/50 p-3 flex flex-wrap gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-sage-700" />
                  Periode: {program.start_date || '—'} s/d {program.end_date || '—'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-sage-700" />
                  Lokasi: {program.location || 'Desa Posko'}
                </span>
                <span>
                  Tim: {assignments.length > 0 ? assignments.map((a) => memberMap.get(a.user_id)?.full_name || 'Anggota').join(', ') : 'Belum ditetapkan'}
                </span>
              </div>
              <div className="rounded-lg border border-warm-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-charcoal">Stakeholder Terlibat ({linkedStakeholders.length})</p>
                  <Link to="/workspace/contacts" onClick={onClose} className="text-sage-700 hover:underline">
                    Buka Direktori Kontak &rarr;
                  </Link>
                </div>
                {linkedStakeholders.length === 0 ? (
                  <p className="text-charcoal-muted">Belum ada stakeholder ditautkan ke program ini.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedStakeholders.map((s) => (
                      <Badge key={s.id} variant="outline" className="text-[10px]">
                        {s.full_name}{s.organization ? ` (${s.organization})` : ''}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab: Milestones */}
          {activeTab === 'milestones' && (
            <div className="space-y-3">
              {canManage && (
                <div className="flex justify-end">
                  <Button size="sm" onClick={openMilestoneCreate} className="text-xs gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Milestone</span>
                  </Button>
                </div>
              )}

              {milestoneFormOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    saveMilestoneMutation.mutate()
                  }}
                  className="rounded-xl border border-sage-200 bg-warm-50 p-3.5 space-y-3"
                >
                  <p className="text-xs font-semibold text-charcoal">
                    {editingMilestone ? 'Edit Milestone' : 'Tambah Milestone Baru'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="sm:col-span-2">
                      <Input
                        value={mTitle}
                        onChange={(e) => setMTitle(e.target.value)}
                        placeholder="Nama tahapan/milestone..."
                        required
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                    <Input
                      type="date"
                      value={mDueDate}
                      onChange={(e) => setMDueDate(e.target.value)}
                      className="h-8 text-xs bg-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={mStatus}
                        onChange={(e) => setMStatus(e.target.value as MilestoneStatus)}
                        className="h-8 rounded-md border border-warm-300 bg-white px-2 text-xs"
                      >
                        <option value="not_started">Belum Dimulai</option>
                        <option value="in_progress">Berjalan</option>
                        <option value="completed">Selesai</option>
                        <option value="delayed">Terlambat</option>
                      </select>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={mWeight}
                        onChange={(e) => setMWeight(e.target.value)}
                        placeholder="Bobot %"
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                    <select
                      value={mPicUserId}
                      onChange={(e) => setMPicUserId(e.target.value)}
                      className="h-8 rounded-md border border-warm-300 bg-white px-2 text-xs"
                    >
                      <option value="">Penanggung jawab milestone...</option>
                      {membersList.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.full_name}
                        </option>
                      ))}
                    </select>
                    <Input
                      value={mEvalNotes}
                      onChange={(e) => setMEvalNotes(e.target.value)}
                      placeholder="Catatan evaluasi (opsional)"
                      className="h-8 text-xs bg-white"
                    />
                    <div className="sm:col-span-2">
                      <textarea
                        rows={2}
                        value={mDescription}
                        onChange={(e) => setMDescription(e.target.value)}
                        placeholder="Deskripsi singkat tahapan..."
                        className="w-full rounded-md border border-warm-300 bg-white p-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setMilestoneFormOpen(false)} className="h-7 text-xs">
                      Batal
                    </Button>
                    <Button type="submit" size="sm" disabled={saveMilestoneMutation.isPending} className="h-7 text-xs gap-1">
                      {saveMilestoneMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      <span>Simpan</span>
                    </Button>
                  </div>
                </form>
              )}

              {milestones.length === 0 ? (
                <div className="rounded-xl border border-dashed border-warm-300 p-6 text-center text-xs text-charcoal-muted">
                  Belum ada milestone untuk program kerja ini. Tambahkan tahapan agar progres dapat dihitung secara objektif.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {milestones.map((m, idx) => {
                    const meta = MILESTONE_STATUS_META[m.status]
                    const isOverdue =
                      m.status !== 'completed' && Boolean(m.due_date && m.due_date < todayDateKey)
                    const mFiles = milestoneFilesMap?.get(m.id) ?? []

                    return (
                      <div key={m.id} className="rounded-xl border border-warm-200 bg-white p-3.5 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-mono text-charcoal-muted">#{idx + 1}</span>
                              <span className="text-xs font-semibold text-charcoal">{m.title}</span>
                              <Badge variant={meta.variant} className="text-[10px]">
                                {meta.label}
                              </Badge>
                              {Number(m.weight) > 0 && (
                                <Badge variant="outline" className="text-[10px] font-mono">
                                  Bobot {m.weight}%
                                </Badge>
                              )}
                              {isOverdue && (
                                <Badge variant="destructive" className="text-[10px] gap-1">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  Lewat Deadline
                                </Badge>
                              )}
                            </div>
                            {m.description && (
                              <p className="text-[11px] text-charcoal-muted">{m.description}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-charcoal-muted">
                              <span>Deadline: {m.due_date || '—'}</span>
                              <span>
                                PJ: {(m.pic_user_id && memberMap.get(m.pic_user_id)?.full_name) || 'Belum ditentukan'}
                              </span>
                            </div>
                            {m.evaluation_notes && (
                              <p className="text-[11px] text-sage-800 bg-sage-50 rounded px-2 py-1">
                                Evaluasi: {m.evaluation_notes}
                              </p>
                            )}
                          </div>

                          {canManage && (
                            <div className="flex flex-wrap items-center gap-1 shrink-0">
                              <select
                                value={m.status}
                                onChange={(e) =>
                                  quickStatusMutation.mutate({
                                    id: m.id,
                                    status: e.target.value as MilestoneStatus,
                                  })
                                }
                                className="h-7 rounded border border-warm-300 bg-white px-1.5 text-[11px]"
                                aria-label="Ubah status milestone"
                              >
                                <option value="not_started">Belum Dimulai</option>
                                <option value="in_progress">Berjalan</option>
                                <option value="completed">Selesai</option>
                                <option value="delayed">Terlambat</option>
                              </select>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openMilestoneEdit(m)}
                                className="h-7 w-7 p-0"
                                title="Edit Milestone"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => deleteMilestoneMutation.mutate(m.id)}
                                className="h-7 w-7 p-0 text-red-600"
                                title="Hapus Milestone"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>

                        {/* Milestone integration & files */}
                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-warm-100 text-[11px]">
                          {canManage && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => syncTaskMutation.mutate(m)}
                                disabled={Boolean(m.linked_task_id) || syncTaskMutation.isPending}
                                className="h-6 px-2 text-[10px] gap-1"
                              >
                                <ClipboardList className="h-3 w-3" />
                                <span>{m.linked_task_id ? 'Tugas Terhubung' : 'Buat Tugas Tim'}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => syncCalendarMutation.mutate(m)}
                                disabled={Boolean(m.linked_event_id) || !m.due_date || syncCalendarMutation.isPending}
                                className="h-6 px-2 text-[10px] gap-1"
                              >
                                <Calendar className="h-3 w-3" />
                                <span>{m.linked_event_id ? 'Di Kalender' : 'Tampilkan di Kalender'}</span>
                              </Button>
                              <label className="inline-flex items-center gap-1 rounded border border-warm-300 bg-white px-2 py-0.5 text-[10px] cursor-pointer hover:bg-warm-50">
                                <Upload className="h-3 w-3" />
                                <span>Lampiran</span>
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0]
                                    if (file) uploadFileMutation.mutate({ milestoneId: m.id, file })
                                  }}
                                />
                              </label>
                            </>
                          )}

                          {mFiles.map((mf) => (
                            <button
                              key={mf.id}
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  fileId: mf.file_id,
                                  title: mf.file?.original_name || 'Lampiran Milestone',
                                  fileName: mf.file?.original_name ?? null,
                                  mimeType: mf.file?.mime_type ?? null,
                                  fileSize: mf.file?.file_size ?? null,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-sage-50 border border-sage-200 px-2 py-0.5 text-[10px] text-sage-800 hover:bg-sage-100"
                            >
                              <Eye className="h-2.5 w-2.5" />
                              <span className="truncate max-w-[140px]">
                                {mf.file?.original_name || 'Lampiran'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab: Finance Integration */}
          {activeTab === 'finance' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-warm-200 bg-warm-50 p-3">
                  <p className="text-[11px] text-charcoal-muted">Anggaran Rencana</p>
                  <p className="text-sm font-semibold text-charcoal mt-0.5">
                    {formatRupiah(plannedBudget)}
                  </p>
                </div>
                <div className="rounded-xl border border-warm-200 bg-warm-50 p-3">
                  <p className="text-[11px] text-charcoal-muted">Realisasi Pengeluaran</p>
                  <p className="text-sm font-semibold text-red-700 mt-0.5">
                    {formatRupiah(programFinance.expense)}
                  </p>
                </div>
                <div className="rounded-xl border border-warm-200 bg-warm-50 p-3">
                  <p className="text-[11px] text-charcoal-muted">Sisa / Selisih Anggaran</p>
                  <p className="text-sm font-semibold text-sage-700 mt-0.5">
                    {formatRupiah(plannedBudget - programFinance.expense)}
                  </p>
                </div>
              </div>

              {unallocatedCount > 0 && (
                <div className="rounded-lg border border-warm-200 bg-warm-50/70 px-3 py-2 text-[11px] text-charcoal-muted flex items-center justify-between gap-2">
                  <span>
                    Catatan kas umum: terdapat {unallocatedCount} transaksi belum dialokasikan ke program ({formatRupiah(unallocatedExpenseTotal)} pengeluaran).
                  </span>
                  <Link to="/workspace/finance" onClick={onClose} className="font-medium text-sage-700 hover:underline shrink-0">
                    Buka Keuangan &rarr;
                  </Link>
                </div>
              )}

              {programFinance.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-warm-300 p-6 text-center text-charcoal-muted">
                  Belum ada transaksi keuangan yang dikaitkan dengan program ini.
                </div>
              ) : (
                <div className="divide-y divide-warm-200 rounded-xl border border-warm-200 overflow-hidden">
                  {programFinance.items.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="font-medium text-charcoal truncate">{tx.description}</p>
                        <p className="text-[11px] text-charcoal-muted">
                          {tx.transaction_date} · {tx.category_name_snapshot || 'Tanpa kategori'}
                        </p>
                      </div>
                      <span
                        className={`font-semibold shrink-0 ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'} {formatRupiah(Number(tx.amount) || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab: Documentation Integration */}
          {activeTab === 'docs' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="text-charcoal-muted">
                  Kronologi kegiatan harian yang terhubung ke program ini.
                </p>
                <Link
                  to={`/workspace/documentation?programId=${program.id}`}
                  onClick={onClose}
                  className="font-medium text-sage-700 hover:underline inline-flex items-center gap-1"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Buka di Dokumentasi Kegiatan &rarr;</span>
                </Link>
              </div>

              {programActivities.length === 0 ? (
                <div className="rounded-xl border border-dashed border-warm-300 p-6 text-center text-charcoal-muted">
                  Belum ada dokumentasi kegiatan yang dikaitkan dengan program kerja ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {programActivities.map((act) => {
                    const dayNum = computeKknDayNumber(
                      act.activity_date,
                      dateConfig?.startDate ?? null
                    )
                    return (
                      <div key={act.id} className="rounded-xl border border-warm-200 bg-white p-3 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {dayNum !== null && (
                            <Badge variant="success" className="text-[10px]">
                              Hari {dayNum}
                            </Badge>
                          )}
                          <span className="font-semibold text-charcoal">{act.title}</span>
                          <span className="text-[11px] text-charcoal-muted">
                            {formatIndonesianDate(act.activity_date)}
                          </span>
                        </div>
                        <p className="text-charcoal-muted line-clamp-2">{act.description}</p>
                        {act.results && (
                          <p className="text-[11px] text-emerald-800">Hasil: {act.results}</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab: Tasks & Calendar */}
          {activeTab === 'tasks' && (
            <div className="space-y-4 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-charcoal">Tugas Tim Terkait ({tasks.length})</h4>
                  <Link to="/workspace/tasks" onClick={onClose} className="text-sage-700 hover:underline">
                    Kelola Tugas &rarr;
                  </Link>
                </div>
                {tasks.length === 0 ? (
                  <p className="text-charcoal-muted">Belum ada tugas tim untuk program ini.</p>
                ) : (
                  <div className="divide-y divide-warm-200 rounded-xl border border-warm-200 overflow-hidden">
                    {tasks.map((tk) => (
                      <div key={tk.id} className="flex items-center justify-between bg-white px-3 py-2">
                        <span className="font-medium text-charcoal">{tk.title}</span>
                        <div className="flex items-center gap-2">
                          {tk.due_date && <span className="text-[11px] text-charcoal-muted">{tk.due_date}</span>}
                          <Badge variant={tk.status === 'done' ? 'success' : 'outline'} className="text-[10px]">
                            {tk.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-charcoal">Agenda Kalender Terkait ({calendarEvents.length})</h4>
                  <Link to="/workspace/agenda" onClick={onClose} className="text-sage-700 hover:underline">
                    Buka Kalender &rarr;
                  </Link>
                </div>
                {calendarEvents.length === 0 ? (
                  <p className="text-charcoal-muted">Belum ada agenda kalender untuk program ini.</p>
                ) : (
                  <div className="divide-y divide-warm-200 rounded-xl border border-warm-200 overflow-hidden">
                    {calendarEvents.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between bg-white px-3 py-2">
                        <span className="font-medium text-charcoal">{ev.title}</span>
                        <span className="text-[11px] text-charcoal-muted">
                          {ev.start_at.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        items={previewDoc ? [previewDoc] : []}
      />
    </>
  )
}
