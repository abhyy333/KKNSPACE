import React, { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { ExportMenuButton } from '@/components/common/ExportMenuButton'
import {
  buildExportFileName,
  exportToCsv,
  exportToDocx,
  exportToPdf,
  type ExportColumn,
  type ExportFormat,
} from '@/services/globalExportService'
import { StakeholderDetailModal } from '@/components/stakeholders/StakeholderDetailModal'
import { useToast } from '@/components/ui/toast'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import {
  buildMailtoUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  parseStakeholderCsv,
  type CsvContactPreviewRow,
} from '@/lib/contactPhone'
import { fetchOfficialKknMembers } from '@/services/dashboardApi'
import { fetchProgramsBundle } from '@/services/programsApi'
import { fetchDailyActivities } from '@/services/dailyDocumentationApi'
import {
  createStakeholderCategory,
  createStakeholderContact,
  deleteStakeholderCategory,
  deleteStakeholderContact,
  detectDuplicatesInMemory,
  fetchStakeholderDirectoryBundle,
  importStakeholderCsvRows,
  stakeholderContactSchema,
  updateStakeholderContact,
  type StakeholderContactFormInput,
} from '@/services/stakeholdersApi'
import type {
  CalendarEvent,
  Meeting,
  StakeholderContact,
  StakeholderEntityType,
  WorkspaceMemberSummary,
} from '@/types/database'
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Contact,
  Edit3,
  Eye,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Star,
  Tags,
  Trash2,
  Upload,
  User,
} from 'lucide-react'

const FALLBACK_CATEGORIES = [
  'Pemerintah Desa',
  'Perangkat Dusun',
  'DPL dan Kampus',
  'Tokoh Masyarakat',
  'UMKM',
  'Mitra',
  'Sponsor',
  'Kontributor',
  'Organisasi',
  'Lainnya',
]

export const StakeholdersPage: React.FC = () => {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user, membership, isSuperAdmin } = useAuth()

  const canAdmin =
    isSuperAdmin || membership?.role === 'ketua' || membership?.role === 'sekretaris'
  const canWrite =
    isSuperAdmin ||
    membership?.role === 'ketua' ||
    membership?.role === 'sekretaris' ||
    membership?.role === 'bendahara' ||
    membership?.role === 'anggota'

  // Filters & sorting
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [orgFilter, setOrgFilter] = useState('')
  const [programFilter, setProgramFilter] = useState('')
  const [sortMode, setSortMode] = useState<'important' | 'az' | 'za'>('important')

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editingContact, setEditingContact] = useState<StakeholderContact | null>(null)
  const [detailContactId, setDetailContactId] = useState<string | null>(null)
  const [deletingContact, setDeletingContact] = useState<StakeholderContact | null>(null)
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [csvPreviewRows, setCsvPreviewRows] = useState<CsvContactPreviewRow[]>([])
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [importReport, setImportReport] = useState<{
    succeeded: number
    failed: number
    skipped: number
    errors: string[]
  } | null>(null)

  // Contact form state
  const [entityType, setEntityType] = useState<StakeholderEntityType>('individual')
  const [fullName, setFullName] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [organization, setOrganization] = useState('')
  const [category, setCategory] = useState('Pemerintah Desa')
  const [phone, setPhone] = useState('')
  const [whatsappNumber, setWhatsappNumber] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [isImportant, setIsImportant] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const {
    data: bundle,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['workspace', 'stakeholder-directory'],
    queryFn: fetchStakeholderDirectoryBundle,
    staleTime: 30_000,
  })

  const { data: members = [] } = useQuery({
    queryKey: ['workspace', 'official-members'],
    queryFn: fetchOfficialKknMembers,
    staleTime: 60_000,
  })

  const { data: programsBundle } = useQuery({
    queryKey: ['workspace', 'programs-bundle'],
    queryFn: fetchProgramsBundle,
    staleTime: 60_000,
  })

  const { data: events = [] } = useQuery({
    queryKey: ['workspace', 'stakeholder-events-list'],
    queryFn: async () => {
      const { data } = await supabase
        .from('calendar_events')
        .select('id, title, start_at, end_at, created_by')
        .order('start_at', { ascending: false })
        .limit(50)
      return (data ?? []) as CalendarEvent[]
    },
    staleTime: 60_000,
  })

  const { data: meetings = [] } = useQuery({
    queryKey: ['workspace', 'stakeholder-meetings-list'],
    queryFn: async () => {
      const { data } = await supabase
        .from('meetings')
        .select('id, title, meeting_date, created_by')
        .order('meeting_date', { ascending: false })
        .limit(50)
      return (data ?? []) as Meeting[]
    },
    staleTime: 60_000,
  })

  const { data: activities = [] } = useQuery({
    queryKey: ['workspace', 'daily-activities'],
    queryFn: () => fetchDailyActivities(),
    staleTime: 60_000,
  })

  const memberMap = useMemo(() => {
    const map = new Map<string, WorkspaceMemberSummary>()
    for (const m of members) map.set(m.user_id, m)
    return map
  }, [members])

  const contacts = bundle?.contacts ?? []
  const categories = bundle?.categories ?? []
  const pics = bundle?.pics ?? []
  const notesList = bundle?.notes ?? []
  const programLinks = bundle?.programLinks ?? []
  const eventLinks = bundle?.eventLinks ?? []
  const meetingLinks = bundle?.meetingLinks ?? []
  const activityLinks = bundle?.activityLinks ?? []
  const programs = programsBundle?.programs ?? []

  const categoryNames = useMemo(() => {
    if (categories.length > 0) return categories.map((c) => c.name)
    return FALLBACK_CATEGORIES
  }, [categories])

  const organizationsList = useMemo(() => {
    const set = new Set<string>()
    for (const c of contacts) {
      if (c.organization?.trim()) set.add(c.organization.trim())
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))
  }, [contacts])

  const filteredContacts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    const list = contacts.filter((c) => {
      if (q) {
        const hay = `${c.full_name} ${c.job_title ?? ''} ${c.organization ?? ''} ${c.category} ${c.phone ?? ''} ${c.whatsapp_number ?? ''} ${c.email ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (categoryFilter && c.category !== categoryFilter) return false
      if (orgFilter && (c.organization ?? '') !== orgFilter) return false
      if (programFilter) {
        const linked = programLinks.some(
          (l) => l.contact_id === c.id && l.program_id === programFilter
        )
        if (!linked) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortMode === 'important' && a.is_important !== b.is_important) {
        return a.is_important ? -1 : 1
      }
      if (sortMode === 'za') {
        return b.full_name.localeCompare(a.full_name, 'id')
      }
      return a.full_name.localeCompare(b.full_name, 'id')
    })
  }, [contacts, searchTerm, categoryFilter, orgFilter, programFilter, programLinks, sortMode])

  const liveDuplicates = useMemo(() => {
    if (!formOpen) return []
    return detectDuplicatesInMemory(
      contacts,
      phone,
      whatsappNumber,
      email,
      editingContact?.id
    )
  }, [formOpen, contacts, phone, whatsappNumber, email, editingContact?.id])

  const openCreateModal = () => {
    setEditingContact(null)
    setEntityType('individual')
    setFullName('')
    setJobTitle('')
    setOrganization('')
    setCategory(categoryNames[0] || 'Pemerintah Desa')
    setPhone('')
    setWhatsappNumber('')
    setEmail('')
    setAddress('')
    setMapsUrl('')
    setNotes('')
    setIsImportant(false)
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = (c: StakeholderContact) => {
    setEditingContact(c)
    setEntityType(c.entity_type)
    setFullName(c.full_name)
    setJobTitle(c.job_title ?? '')
    setOrganization(c.organization ?? '')
    setCategory(c.category)
    setPhone(c.phone ?? '')
    setWhatsappNumber(c.whatsapp_number ?? '')
    setEmail(c.email ?? '')
    setAddress(c.address ?? '')
    setMapsUrl(c.maps_url ?? '')
    setNotes(c.notes ?? '')
    setIsImportant(c.is_important)
    setFormError(null)
    setFormOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const catObj = categories.find((c) => c.name === category)
      const payload: StakeholderContactFormInput = {
        entity_type: entityType,
        full_name: fullName,
        job_title: jobTitle || undefined,
        organization: organization || undefined,
        category_id: catObj?.id,
        category,
        phone: phone || undefined,
        whatsapp_number: whatsappNumber || undefined,
        email: email || undefined,
        address: address || undefined,
        maps_url: mapsUrl || undefined,
        notes: notes || undefined,
        is_important: isImportant,
      }
      stakeholderContactSchema.parse(payload)
      if (editingContact) {
        return updateStakeholderContact(editingContact.id, payload)
      }
      return createStakeholderContact(payload, 'manual')
    },
    onSuccess: async () => {
      setFormOpen(false)
      setEditingContact(null)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({
        title: editingContact ? 'Kontak Diperbarui' : 'Kontak Ditambahkan',
        variant: 'success',
      })
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Periksa kembali isian kontak.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteStakeholderContact,
    onSuccess: async (res) => {
      setDeletingContact(null)
      setDetailContactId(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['sponsors'] }),
      ])
      toast({
        title: 'Kontak & Relasi Eksklusif Dihapus',
        description: `${res.full_name} dihapus (${res.deleted_notes} catatan & ${res.deleted_pics} PIC dibersihkan; data Program/Sponsor tetap utuh).`,
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menghapus Kontak',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    },
  })

  const toggleImportantMutation = useMutation({
    mutationFn: (c: StakeholderContact) =>
      updateStakeholderContact(c.id, {
        entity_type: c.entity_type,
        full_name: c.full_name,
        job_title: c.job_title ?? undefined,
        organization: c.organization ?? undefined,
        category_id: c.category_id ?? undefined,
        category: c.category,
        phone: c.phone ?? undefined,
        whatsapp_number: c.whatsapp_number ?? undefined,
        email: c.email ?? undefined,
        address: c.address ?? undefined,
        maps_url: c.maps_url ?? undefined,
        notes: c.notes ?? undefined,
        is_important: !c.is_important,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
    },
  })

  const createCatMutation = useMutation({
    mutationFn: () => createStakeholderCategory(newCatName),
    onSuccess: async () => {
      setNewCatName('')
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({ title: 'Kategori Ditambahkan', variant: 'success' })
    },
    onError: (err) => {
      toast({
        title: 'Gagal Menambah Kategori',
        description: err instanceof Error ? err.message : 'Gagal.',
        variant: 'error',
      })
    },
  })

  const deleteCatMutation = useMutation({
    mutationFn: deleteStakeholderCategory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({ title: 'Kategori Dihapus', variant: 'success' })
    },
  })

  const importMutation = useMutation({
    mutationFn: () => importStakeholderCsvRows(csvPreviewRows, categories, skipDuplicates),
    onSuccess: async (report) => {
      setImportReport(report)
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'stakeholder-directory'] })
      toast({
        title: 'Import CSV Selesai',
        description: `${report.succeeded} berhasil, ${report.skipped} duplikat dilewati, ${report.failed} gagal.`,
        variant: report.failed > 0 ? 'warning' : 'success',
      })
    },
  })

  const handleCsvFileChange = async (file: File) => {
    const text = await file.text()
    const existingPhones = new Set<string>()
    const existingEmails = new Set<string>()
    for (const c of contacts) {
      if (c.phone_normalized) existingPhones.add(c.phone_normalized)
      if (c.whatsapp_normalized) existingPhones.add(c.whatsapp_normalized)
      if (c.email_normalized) existingEmails.add(c.email_normalized)
    }
    const parsed = parseStakeholderCsv(text, {
      phones: existingPhones,
      emails: existingEmails,
    })
    setCsvPreviewRows(parsed)
    setImportReport(null)
  }

  const handleExportContacts = async (format: ExportFormat, scope: 'filtered' | 'all') => {
    const targetRows = scope === 'filtered' ? filteredContacts : contacts
    if (targetRows.length === 0) {
      throw new Error('Tidak ada kontak pada cakupan yang dipilih.')
    }

    const fileName = buildExportFileName('Direktori_Stakeholder', format)
    const columns: ExportColumn<(typeof targetRows)[number]>[] = [
      { header: 'Tipe', accessor: (c) => (c.entity_type === 'organization' ? 'Organisasi' : 'Individu') },
      { header: 'Nama', accessor: (c) => c.full_name },
      { header: 'Jabatan', accessor: (c) => c.job_title || '-' },
      { header: 'Instansi', accessor: (c) => c.organization || '-' },
      { header: 'Kategori', accessor: (c) => c.category },
      { header: 'Telepon', accessor: (c) => c.phone || '-' },
      { header: 'WhatsApp', accessor: (c) => c.whatsapp_number || '-' },
      { header: 'Email', accessor: (c) => c.email || '-' },
      { header: 'Alamat', accessor: (c) => c.address || '-' },
      { header: 'Catatan', accessor: (c) => c.notes || '-' },
    ]

    const payload = {
      fileName,
      title: 'Direktori Kontak & Stakeholder Internal KKN',
      subtitle: 'Dokumen internal tim posko — tidak untuk distribusi publik',
      scopeLabel: scope === 'filtered' ? 'Kontak Terfilter' : 'Semua Kontak',
      columns,
      rows: targetRows,
    }

    if (format === 'csv') exportToCsv(payload)
    else if (format === 'pdf') exportToPdf(payload)
    else await exportToDocx(payload)
  }

  const detailContact = contacts.find((c) => c.id === detailContactId) ?? null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal">
              Direktori Kontak &amp; Stakeholder
            </h1>
            <Badge variant="outline" className="text-[10px] gap-1 border-sage-400 text-sage-800 bg-sage-50">
              <Lock className="h-2.5 w-2.5" />
              Internal Tim KKN
            </Badge>
          </div>
          <p className="text-xs text-charcoal-muted mt-1">
            Direktori kontak internal desa, perangkat dusun, DPL, mitra, sponsor, dan pihak terkait KKN. Tidak terekspos ke halaman publik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCsvPreviewRows([])
                setImportReport(null)
                setImportModalOpen(true)
              }}
              className="text-xs gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import CSV</span>
            </Button>
          )}
          <ExportMenuButton
            onExport={handleExportContacts}
            hasActiveFilter={Boolean(searchTerm.trim() || categoryFilter !== 'all')}
            filteredCount={filteredContacts.length}
            totalCount={contacts.length}
          />
          {canAdmin && (
            <Button size="sm" variant="outline" onClick={() => setCatModalOpen(true)} className="text-xs gap-1.5">
              <Tags className="h-3.5 w-3.5" />
              <span>Kategori</span>
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
          {canWrite && (
            <Button size="sm" onClick={openCreateModal} className="text-xs gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Kontak</span>
            </Button>
          )}
        </div>
      </div>

      {/* Summary & Search/Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wide text-charcoal-muted">Total Kontak</p>
            <p className="text-lg font-semibold text-charcoal mt-0.5">{contacts.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wide text-charcoal-muted">Kontak Penting</p>
            <p className="text-lg font-semibold text-amber-700 mt-0.5">
              {contacts.filter((c) => c.is_important).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wide text-charcoal-muted">Organisasi</p>
            <p className="text-lg font-semibold text-charcoal mt-0.5">
              {contacts.filter((c) => c.entity_type === 'organization').length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-wide text-charcoal-muted">Terhubung Proker</p>
            <p className="text-lg font-semibold text-sage-700 mt-0.5">
              {new Set(programLinks.map((l) => l.contact_id)).size}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-charcoal-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama, instansi, nomor..."
            className="pl-8 h-9 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
        >
          <option value="">Semua Kategori</option>
          {categoryNames.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
        >
          <option value="">Semua Instansi</option>
          {organizationsList.map((org) => (
            <option key={org} value={org}>
              {org}
            </option>
          ))}
        </select>
        <select
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value)}
          className="h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
        >
          <option value="">Semua Program Kerja</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
          className="h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
        >
          <option value="important">Urutkan: Penting &amp; A–Z</option>
          <option value="az">Urutkan: Nama A–Z</option>
          <option value="za">Urutkan: Nama Z–A</option>
        </select>
      </div>

      {/* Contact List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardContent className="p-4 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : isError ? (
        <Card className="border-red-200 bg-red-50/40">
          <CardContent className="p-6 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-charcoal">Gagal Memuat Direktori Kontak</p>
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
      ) : filteredContacts.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2.5">
            <Contact className="h-8 w-8 text-warm-400 mx-auto" />
            <h3 className="text-sm font-semibold text-charcoal">
              {searchTerm || categoryFilter || orgFilter || programFilter
                ? 'Tidak ada kontak yang cocok dengan filter'
                : 'Direktori kontak internal masih kosong'}
            </h3>
            <p className="text-xs text-charcoal-muted max-w-md mx-auto">
              Tambahkan kontak Kepala Desa, Kepala Dusun, DPL, pelaku UMKM, mitra, atau impor dari file CSV.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="divide-y divide-warm-200 rounded-xl border border-warm-300 bg-white overflow-hidden">
          {filteredContacts.map((c) => {
            const waUrl = buildWhatsAppUrl(c.whatsapp_number || c.phone || '')
            const telUrl = buildTelUrl(c.phone || c.whatsapp_number)
            const mailUrl = c.email ? buildMailtoUrl(c.email) : null
            const cPics = pics.filter((p) => p.contact_id === c.id)
            const canDel = canAdmin || (canWrite && c.created_by === user?.id)

            return (
              <div
                key={c.id}
                className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-warm-50/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-800 mt-0.5">
                    {c.entity_type === 'organization' ? (
                      <Building2 className="h-4 w-4" />
                    ) : (
                      <User className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDetailContactId(c.id)}
                        className="text-left text-sm font-semibold text-charcoal hover:text-sage-700 hover:underline truncate"
                      >
                        {c.full_name}
                      </button>
                      <Badge variant="outline" className="text-[10px]">
                        {c.category}
                      </Badge>
                      {c.is_important && (
                        <Badge variant="warning" className="text-[10px]">
                          Penting
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-charcoal-muted truncate">
                      {[c.job_title, c.organization].filter(Boolean).join(' · ') || '—'}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-charcoal-muted">
                      {(c.whatsapp_number || c.phone) && (
                        <span className="font-mono">{c.whatsapp_number || c.phone}</span>
                      )}
                      {c.email && <span>{c.email}</span>}
                      {cPics.length > 0 && (
                        <span className="text-sage-800">
                          PIC: {cPics.map((p) => memberMap.get(p.user_id)?.full_name || 'Anggota').join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-center">
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      title="Buka WhatsApp"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {telUrl && (
                    <a
                      href={telUrl}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-warm-300 bg-white text-charcoal hover:bg-warm-100"
                      title="Telepon"
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {mailUrl && (
                    <a
                      href={mailUrl}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-warm-300 bg-white text-charcoal hover:bg-warm-100"
                      title="Kirim Email"
                    >
                      <Mail className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {canWrite && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleImportantMutation.mutate(c)}
                      className={`h-8 w-8 p-0 ${c.is_important ? 'text-amber-600' : 'text-charcoal-muted'}`}
                      title="Tandai Penting"
                    >
                      <Star className={`h-3.5 w-3.5 ${c.is_important ? 'fill-current' : ''}`} />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDetailContactId(c.id)}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Detail</span>
                  </Button>
                  {canWrite && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => openEditModal(c)}
                      className="h-8 w-8 p-0"
                      title="Edit"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {canDel && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeletingContact(c)}
                      className="h-8 w-8 p-0 text-red-600 hover:bg-red-50"
                      title="Hapus"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add / Edit Contact Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingContact ? 'Edit Kontak Stakeholder' : 'Tambah Kontak Stakeholder'}
        description="Simpan kontak individu atau organisasi/instansi untuk koordinasi internal KKN."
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

          {liveDuplicates.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-semibold">Kemungkinan Kontak Duplikat Terdeteksi</p>
                <p className="mt-0.5">
                  Nomor atau email mirip dengan:{' '}
                  {liveDuplicates.map((d) => d.full_name).join(', ')}. Pastikan tidak menggandakan kontak yang sama.
                </p>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEntityType('individual')}
              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                entityType === 'individual'
                  ? 'border-sage-600 bg-sage-50 text-sage-900'
                  : 'border-warm-300 bg-white text-charcoal-muted'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>Individu / Personal</span>
            </button>
            <button
              type="button"
              onClick={() => setEntityType('organization')}
              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                entityType === 'organization'
                  ? 'border-sage-600 bg-sage-50 text-sage-900'
                  : 'border-warm-300 bg-white text-charcoal-muted'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Organisasi / Instansi</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">
                {entityType === 'organization' ? 'Nama Instansi / Kontak Utama' : 'Nama Lengkap'}{' '}
                <span className="text-red-500">*</span>
              </label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={entityType === 'organization' ? 'Contoh: Karang Taruna Desa' : 'Contoh: H. Ahmad Fauzi'}
                required={entityType === 'individual'}
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs text-charcoal"
              >
                {categoryNames.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Jabatan / Peran</label>
              <Input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Contoh: Kepala Desa / Ketua UMKM"
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Instansi / Organisasi</label>
              <Input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Contoh: Pemerintah Desa Pringgasela Selatan"
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Nomor Telepon</label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-3456-7890 atau +62812..."
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Nomor WhatsApp</label>
              <Input
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="0812-3456-7890"
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Email</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@contoh.id"
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-charcoal block mb-1">Tautan Peta (Opsional)</label>
              <Input
                value={mapsUrl}
                onChange={(e) => setMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className="text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-charcoal block mb-1">Alamat</label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Dusun, RT/RW, Desa..."
                className="text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-charcoal block mb-1">Catatan</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Informasi koordinasi yang relevan..."
                className="w-full rounded-md border border-warm-300 bg-white p-2.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                <input
                  type="checkbox"
                  checked={isImportant}
                  onChange={(e) => setIsImportant(e.target.checked)}
                  className="rounded border-warm-400 text-sage-600"
                />
                <span>Tandai sebagai kontak penting / prioritas</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveMutation.isPending}>
              {editingContact ? 'Simpan Perubahan' : 'Simpan Kontak'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <StakeholderDetailModal
        open={Boolean(detailContact)}
        onClose={() => setDetailContactId(null)}
        contact={detailContact}
        pics={detailContact ? pics.filter((p) => p.contact_id === detailContact.id) : []}
        notes={detailContact ? notesList.filter((n) => n.contact_id === detailContact.id) : []}
        programLinks={
          detailContact ? programLinks.filter((l) => l.contact_id === detailContact.id) : []
        }
        eventIds={
          detailContact
            ? eventLinks.filter((l) => l.contact_id === detailContact.id).map((l) => l.event_id)
            : []
        }
        meetingIds={
          detailContact
            ? meetingLinks.filter((l) => l.contact_id === detailContact.id).map((l) => l.meeting_id)
            : []
        }
        activityIds={
          detailContact
            ? activityLinks.filter((l) => l.contact_id === detailContact.id).map((l) => l.activity_id)
            : []
        }
        programs={programs}
        events={events}
        meetings={meetings}
        activities={activities}
        memberMap={memberMap}
        canWrite={canWrite}
        canAdmin={canAdmin}
        currentUserId={user?.id}
        onEdit={openEditModal}
      />

      {/* Category Manager Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Kelola Kategori Stakeholder"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (newCatName.trim()) createCatMutation.mutate()
            }}
            className="flex gap-2"
          >
            <Input
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nama kategori baru..."
              className="h-8 text-xs"
              required
            />
            <Button type="submit" size="sm" disabled={createCatMutation.isPending} className="h-8 text-xs">
              Tambah
            </Button>
          </form>

          <div className="divide-y divide-warm-200 rounded-xl border border-warm-200 overflow-hidden">
            {categories.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between px-3 py-2 bg-white">
                <span className="font-medium text-charcoal">{cat.name}</span>
                {cat.is_system ? (
                  <Badge variant="outline" className="text-[10px]">Bawaan</Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => deleteCatMutation.mutate(cat.id)}
                    className="text-red-600 hover:text-red-700 p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import Kontak Stakeholder dari CSV"
        description="Kolom yang didukung: Nama, Jabatan, Instansi, Kategori, Telepon, WhatsApp, Email, Alamat, Catatan, Tipe."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleCsvFileChange(f)
            }}
            className="block w-full text-xs text-charcoal file:mr-3 file:rounded-md file:border file:border-warm-300 file:bg-warm-50 file:px-3 file:py-1.5 file:text-xs file:font-medium"
          />

          {csvPreviewRows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Preview: <strong>{csvPreviewRows.length}</strong> baris (
                  {csvPreviewRows.filter((r) => r.errors.length > 0).length} error,{' '}
                  {csvPreviewRows.filter((r) => r.isDuplicate).length} duplikat)
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  <span>Lewati baris duplikat</span>
                </label>
              </div>

              <div className="max-h-60 overflow-auto rounded-xl border border-warm-200">
                <table className="w-full border-collapse text-[11px]">
                  <thead className="bg-warm-50 text-left">
                    <tr>
                      <th className="border-b border-warm-200 p-2">#</th>
                      <th className="border-b border-warm-200 p-2">Nama</th>
                      <th className="border-b border-warm-200 p-2">Instansi</th>
                      <th className="border-b border-warm-200 p-2">Telepon / WA</th>
                      <th className="border-b border-warm-200 p-2">Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {csvPreviewRows.map((r) => (
                      <tr key={r.rowIndex} className="border-b border-warm-100">
                        <td className="p-2">{r.rowIndex}</td>
                        <td className="p-2 font-medium">{r.full_name}</td>
                        <td className="p-2">{r.organization || '—'}</td>
                        <td className="p-2 font-mono">{r.whatsapp_number || r.phone || '—'}</td>
                        <td className="p-2">
                          {r.errors.length > 0 ? (
                            <span className="text-red-600">{r.errors.join('; ')}</span>
                          ) : r.isDuplicate ? (
                            <span className="text-amber-700">{r.duplicateReason}</span>
                          ) : (
                            <span className="text-emerald-700">Siap impor</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setImportModalOpen(false)}>
                  Tutup
                </Button>
                <Button
                  size="sm"
                  onClick={() => importMutation.mutate()}
                  disabled={importMutation.isPending}
                >
                  Simpan Kontak Valid
                </Button>
              </div>
            </>
          )}

          {importReport && (
            <div className="rounded-xl border border-warm-300 bg-warm-50 p-3 space-y-1">
              <p className="font-semibold text-charcoal">
                Hasil Impor: {importReport.succeeded} berhasil · {importReport.skipped} dilewati ·{' '}
                {importReport.failed} gagal
              </p>
              {importReport.errors.map((err, i) => (
                <p key={i} className="text-[11px] text-red-700">
                  {err}
                </p>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingContact)}
        onClose={() => setDeletingContact(null)}
        onConfirm={() => {
          if (deletingContact) deleteMutation.mutate(deletingContact.id)
        }}
        title="Hapus Kontak Stakeholder?"
        description={
          deletingContact
            ? `Kontak "${deletingContact.full_name}" beserta data eksklusifnya (PIC internal, catatan komunikasi, dan tautan relasi) akan dihapus. Program Kerja, Sponsor & Mitra, Agenda, Rapat, dan Dokumentasi terkait tetap dipertahankan.`
            : ''
        }
        confirmLabel="Hapus Kontak"
        cancelLabel="Batal"
        variant="destructive"
        isLoading={deleteMutation.isPending}
      />
    </div>
  )
}
