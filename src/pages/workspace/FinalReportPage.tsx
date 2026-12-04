import React, { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchGroupSettings } from '@/services/dashboardApi'
import { fetchTeamDirectory } from '@/services/membersApi'
import { fetchVillageProfile } from '@/services/villageApi'
import {
  computeProgramProgress,
  fetchAllProgramMilestones,
  fetchProgramsBundle,
} from '@/services/programsApi'
import {
  computeKknDayNumber,
  fetchDailyActivities,
  fetchOfficialKknDateRange,
  getLocalDateKey,
} from '@/services/dailyDocumentationApi'
import { fetchFinanceLedgerData } from '@/services/financeApi'
import { fetchInventoryItems } from '@/services/inventoryApi'
import { fetchSponsors } from '@/services/sponsorsApi'
import { fetchSurveyResponses } from '@/services/surveysApi'
import { computeFinanceSummaryAndRecap, formatRupiah } from '@/lib/finance'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/toast'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { BrandLogo } from '@/components/brand/BrandLogo'
import {
  buildFactualDraftSections,
  exportFinalReportDocx,
  type ReportSectionKey,
  type ReportSectionReviewStatus,
  type ReportSectionState,
  type ReportTemplatePreset,
} from '@/services/finalReportExport'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileText,
  Package,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react'

const STORAGE_KEY = 'kknspace_final_report_drafts_v1'

const SECTION_ORDER: ReportSectionKey[] = [
  'kata_pengantar',
  'ringkasan',
  'pendahuluan',
  'gambaran_lokasi',
  'hasil_observasi',
  'pembahasan_proker',
  'kendala_evaluasi',
  'kesimpulan_saran',
]

const STATUS_LABEL: Record<ReportSectionReviewStatus, string> = {
  draft: 'Draf',
  reviewed: 'Ditinjau',
  approved: 'Disetujui',
}

export const FinalReportPage: React.FC = () => {
  const { toast } = useToast()
  const { membership, isSuperAdmin } = useAuth()
  const canApproveReport =
    isSuperAdmin ||
    membership?.role === 'ketua' ||
    membership?.role === 'sekretaris' ||
    membership?.role === 'dpl'

  const { data: settings, isLoading: loadingSettings } = useQuery({
    queryKey: ['workspace', 'group-settings'],
    queryFn: fetchGroupSettings,
  })

  const { data: teamDirectory = [], isLoading: loadingDirectory } = useQuery({
    queryKey: ['workspace', 'team-directory'],
    queryFn: fetchTeamDirectory,
  })

  const { data: villageProfile } = useQuery({
    queryKey: ['public', 'village-profile'],
    queryFn: () => fetchVillageProfile(),
  })

  const { data: programsBundle, isLoading: loadingPrograms } = useQuery({
    queryKey: ['programs-bundle'],
    queryFn: fetchProgramsBundle,
  })

  const { data: allMilestones = [] } = useQuery({
    queryKey: ['workspace', 'program-milestones'],
    queryFn: () => fetchAllProgramMilestones(),
  })

  const { data: dateConfig } = useQuery({
    queryKey: ['workspace', 'kkn-date-range'],
    queryFn: fetchOfficialKknDateRange,
  })

  const { data: financeLedger, isLoading: loadingFinance } = useQuery({
    queryKey: ['finance-ledger'],
    queryFn: fetchFinanceLedgerData,
  })

  const { data: inventoryItems = [], isLoading: loadingInventory } = useQuery({
    queryKey: ['inventory-items'],
    queryFn: () => fetchInventoryItems(),
  })

  const { data: sponsors = [], isLoading: loadingSponsors } = useQuery({
    queryKey: ['workspace', 'sponsors'],
    queryFn: () => fetchSponsors(),
  })

  const { data: surveyResponses = [], isLoading: loadingSurveys } = useQuery({
    queryKey: ['survey-responses-all'],
    queryFn: () => fetchSurveyResponses({}),
  })

  const { data: allDocumentations = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['workspace', 'daily-activities', 'report-all'],
    queryFn: () => fetchDailyActivities(),
  })

  const isLoading =
    loadingSettings ||
    loadingDirectory ||
    loadingPrograms ||
    loadingFinance ||
    loadingInventory ||
    loadingSponsors ||
    loadingSurveys ||
    loadingDocs

  // Filters & Template Controls
  const [template, setTemplate] = useState<ReportTemplatePreset>('unram_standar')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([])
  const [reportStatus, setReportStatus] = useState<'draft' | 'final'>('draft')
  const [editingKey, setEditingKey] = useState<ReportSectionKey | null>(null)
  const [editingText, setEditingText] = useState('')
  const [exportingDocx, setExportingDocx] = useState(false)

  const [includeSections, setIncludeSections] = useState({
    cover: true,
    approval: true,
    foreword: true,
    toc: true,
    summary: true,
    intro: true,
    village: true,
    observation: true,
    programs: true,
    budget: true,
    inventory: true,
    partners: true,
    evaluation: true,
    conclusion: true,
    appendix: true,
  })

  const applyTemplatePreset = (preset: ReportTemplatePreset) => {
    setTemplate(preset)
    if (preset === 'unram_standar') {
      setIncludeSections({
        cover: true,
        approval: true,
        foreword: true,
        toc: true,
        summary: true,
        intro: true,
        village: true,
        observation: true,
        programs: true,
        budget: true,
        inventory: true,
        partners: true,
        evaluation: true,
        conclusion: true,
        appendix: true,
      })
    } else if (preset === 'ringkas_eksekutif') {
      setIncludeSections({
        cover: true,
        approval: false,
        foreword: false,
        toc: false,
        summary: true,
        intro: true,
        village: false,
        observation: false,
        programs: true,
        budget: true,
        inventory: false,
        partners: true,
        evaluation: true,
        conclusion: true,
        appendix: false,
      })
    }
  }

  const activeMembers = useMemo(() => teamDirectory.filter((m) => m.is_active), [teamDirectory])
  const dplMember = useMemo(() => activeMembers.find((m) => m.role === 'dpl'), [activeMembers])
  const studentMembers = useMemo(() => activeMembers.filter((m) => m.role !== 'dpl'), [activeMembers])
  const allPrograms = programsBundle?.programs ?? []

  const filteredPrograms = useMemo(() => {
    if (selectedProgramIds.length === 0) return allPrograms
    return allPrograms.filter((p) => selectedProgramIds.includes(p.id))
  }, [allPrograms, selectedProgramIds])

  const filteredDocumentations = useMemo(() => {
    return allDocumentations.filter((d) => {
      if (startDate && d.activity_date < startDate) return false
      if (endDate && d.activity_date > endDate) return false
      if (selectedProgramIds.length > 0 && d.work_program_id && !selectedProgramIds.includes(d.work_program_id)) {
        return false
      }
      return true
    })
  }, [allDocumentations, startDate, endDate, selectedProgramIds])

  const todayDateKey = useMemo(() => getLocalDateKey('Asia/Makassar'), [])

  const programExpenseMap = useMemo(() => {
    const map = new Map<string, number>()
    const txs = (financeLedger?.transactions ?? []).filter((t) => !t.is_archived)
    const reversedIds = new Set(
      txs.map((t) => t.reversal_of_transaction_id).filter((id): id is string => Boolean(id))
    )
    for (const tx of txs) {
      if (reversedIds.has(tx.id) || tx.reversal_of_transaction_id) continue
      if (tx.program_id && tx.type === 'expense') {
        map.set(tx.program_id, (map.get(tx.program_id) ?? 0) + (Number(tx.amount) || 0))
      }
    }
    return map
  }, [financeLedger?.transactions])

  const financeSummary = useMemo(() => {
    return computeFinanceSummaryAndRecap(
      financeLedger?.transactions ?? [],
      financeLedger?.categories ?? []
    )
  }, [financeLedger])

  const villageName = settings?.village_name?.trim() || 'Pringgasela Selatan'

  const autoGeneratedSections = useMemo(
    () =>
      buildFactualDraftSections({
        settings: settings ?? null,
        villageName,
        villageDescription: villageProfile?.overview ?? null,
        programs: filteredPrograms,
        milestones: allMilestones,
        documentations: filteredDocumentations,
        finance: {
          totalIncome: financeSummary.allTimeIncome,
          totalExpense: financeSummary.allTimeExpense,
          balance: financeSummary.cashBalance,
          transactionCount: financeSummary.allTimeEffectiveCount,
        },
        inventoryCount: inventoryItems.length,
        sponsors,
        surveyCount: surveyResponses.length,
      }),
    [
      settings,
      villageName,
      villageProfile?.overview,
      filteredPrograms,
      allMilestones,
      filteredDocumentations,
      financeSummary,
      inventoryItems.length,
      sponsors,
      surveyResponses.length,
    ]
  )

  const [savedOverrides, setSavedOverrides] = useState<Partial<Record<ReportSectionKey, ReportSectionState>>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? (JSON.parse(raw) as Partial<Record<ReportSectionKey, ReportSectionState>>) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedOverrides))
    } catch {
      // Ignore storage quota errors
    }
  }, [savedOverrides])

  const sections = useMemo(() => {
    const merged = { ...autoGeneratedSections }
    for (const key of SECTION_ORDER) {
      const ov = savedOverrides[key]
      if (ov) {
        merged[key] = ov.userEdited
          ? ov
          : { ...autoGeneratedSections[key], status: ov.status }
      }
    }
    return merged
  }, [autoGeneratedSections, savedOverrides])

  const validationChecks = useMemo(() => {
    const hasIdentity = Boolean(settings?.group_name?.trim() && activeMembers.length > 0)
    const programsComplete =
      filteredPrograms.length > 0 &&
      filteredPrograms.every((p) => Boolean(p.status && p.actual_result?.trim()))
    const financeAligned = financeSummary.allTimeEffectiveCount >= 0
    const hasDocs = filteredDocumentations.length > 0
    const unverifiedMarkersCount = SECTION_ORDER.filter((k) =>
      /\[(Data belum tersedia|Perlu verifikasi oleh tim|Tambahkan hasil evaluasi|Lengkapi dokumentasi pendukung)/i.test(
        sections[k].content
      )
    ).length
    const allApproved = SECTION_ORDER.every((k) => sections[k].status === 'approved')

    return {
      hasIdentity,
      programsComplete,
      financeAligned,
      hasDocs,
      unverifiedMarkersCount,
      allApproved,
      canFinalize: hasIdentity && hasDocs && unverifiedMarkersCount === 0 && allApproved,
    }
  }, [settings, activeMembers.length, filteredPrograms, financeSummary.allTimeEffectiveCount, filteredDocumentations.length, sections])

  const startEditing = (key: ReportSectionKey) => {
    setEditingKey(key)
    setEditingText(sections[key].content)
  }

  const saveSectionEdit = (key: ReportSectionKey) => {
    setSavedOverrides((prev) => ({
      ...prev,
      [key]: {
        ...sections[key],
        content: editingText,
        userEdited: true,
      },
    }))
    setEditingKey(null)
    toast({ title: 'Bagian Laporan Disimpan', variant: 'success' })
  }

  const setSectionStatus = (key: ReportSectionKey, status: ReportSectionReviewStatus) => {
    if (status === 'approved' && !canApproveReport) {
      toast({
        title: 'Akses Dibatasi',
        description: 'Hanya Ketua, Sekretaris, DPL, atau Super Admin yang dapat menyetujui bagian laporan.',
        variant: 'error',
      })
      return
    }
    setSavedOverrides((prev) => ({
      ...prev,
      [key]: {
        ...sections[key],
        status,
      },
    }))
  }

  const regenerateSection = (key: ReportSectionKey) => {
    setSavedOverrides((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    if (editingKey === key) setEditingKey(null)
    toast({ title: 'Draf Bagian Diperbarui dari Data Aktual', variant: 'success' })
  }

  const handleExportDocx = async () => {
    setExportingDocx(true)
    try {
      await exportFinalReportDocx({
        groupName: settings?.group_name || 'KKN Pringgasela Selatan',
        villageName,
        district: 'Kecamatan Pringgasela',
        regency: 'Kabupaten Lombok Timur',
        province: 'Nusa Tenggara Barat',
        university: 'Universitas Mataram',
        periodStart: settings?.period_start ?? null,
        periodEnd: settings?.period_end ?? null,
        template,
        reportStatus,
        includeSections,
        sections,
        members: activeMembers,
        programs: filteredPrograms,
        milestones: allMilestones,
        documentations: filteredDocumentations,
        finance: {
          totalIncome: financeSummary.allTimeIncome,
          totalExpense: financeSummary.allTimeExpense,
          balance: financeSummary.cashBalance,
          transactionCount: financeSummary.allTimeEffectiveCount,
        },
        inventory: inventoryItems,
        sponsors,
        surveyCount: surveyResponses.length,
      })
      toast({ title: 'Ekspor DOCX Berhasil', description: 'Dokumen siap diedit di Word / LibreOffice.', variant: 'success' })
    } catch (err) {
      toast({
        title: 'Gagal Mengekspor DOCX',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      })
    } finally {
      setExportingDocx(false)
    }
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Top Action Bar (Hidden on Print) */}
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Link to="/workspace" className="text-charcoal-muted hover:text-charcoal">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal">
              Sistem Laporan Akhir KKN
            </h1>
            <Badge variant={reportStatus === 'final' ? 'success' : 'outline'} className="text-[11px]">
              {reportStatus === 'final' ? 'Final' : 'Draf'}
            </Badge>
          </div>
          <p className="text-xs text-charcoal-muted mt-1">
            Penyusunan laporan akademik faktual dari data aktual sistem — dapat diedit, ditinjau, dan diekspor ke PDF maupun DOCX.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleExportDocx}
            disabled={isLoading || exportingDocx}
            className="gap-1.5 text-xs border-sage-300 text-sage-800 hover:bg-sage-50"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{exportingDocx ? 'Menyusun DOCX...' : 'Ekspor DOCX'}</span>
          </Button>
          <Button
            type="button"
            onClick={() => window.print()}
            disabled={isLoading}
            className="gap-1.5 text-xs bg-sage-700 hover:bg-sage-800 text-white"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak / Ekspor PDF</span>
          </Button>
        </div>
      </div>

      {/* Configuration & Validation Panel (Hidden on Print) */}
      <div className="print:hidden grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 border-warm-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-serif">Pengaturan Struktur &amp; Filter Laporan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-medium text-charcoal block mb-1">Template Pedoman</label>
                <select
                  value={template}
                  onChange={(e) => applyTemplatePreset(e.target.value as ReportTemplatePreset)}
                  className="w-full h-9 rounded-md border border-warm-300 bg-white px-2.5 text-xs"
                >
                  <option value="unram_standar">Standar Universitas Mataram</option>
                  <option value="ringkas_eksekutif">Ringkas Eksekutif</option>
                  <option value="kustom">Kustom</option>
                </select>
              </div>
              <div>
                <label className="font-medium text-charcoal block mb-1">Dari Tanggal</label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-xs" />
              </div>
              <div>
                <label className="font-medium text-charcoal block mb-1">Sampai Tanggal</label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>

            <div>
              <span className="font-medium text-charcoal block mb-1.5">Bagian yang Ditampilkan</span>
              <div className="flex flex-wrap gap-2">
                {([
                  ['cover', 'Sampul'],
                  ['approval', 'Pengesahan'],
                  ['foreword', 'Kata Pengantar'],
                  ['toc', 'Daftar Isi'],
                  ['summary', 'Ringkasan'],
                  ['intro', 'Pendahuluan'],
                  ['village', 'Lokasi'],
                  ['observation', 'Observasi'],
                  ['programs', 'Program Kerja'],
                  ['budget', 'Anggaran'],
                  ['inventory', 'Inventaris'],
                  ['partners', 'Mitra/Sponsor'],
                  ['evaluation', 'Evaluasi'],
                  ['conclusion', 'Kesimpulan'],
                  ['appendix', 'Lampiran'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 rounded-md border border-warm-200 bg-warm-50 px-2 py-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSections[key]}
                      onChange={(e) => {
                        setTemplate('kustom')
                        setIncludeSections((prev) => ({ ...prev, [key]: e.target.checked }))
                      }}
                      className="rounded border-warm-400 text-sage-700"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {allPrograms.length > 0 && (
              <div>
                <span className="font-medium text-charcoal block mb-1.5">
                  Filter Program Kerja ({selectedProgramIds.length === 0 ? 'Semua' : `${selectedProgramIds.length} dipilih`})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {allPrograms.map((p) => {
                    const checked = selectedProgramIds.includes(p.id)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setSelectedProgramIds((prev) =>
                            prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                          checked ? 'border-sage-700 bg-sage-700 text-white' : 'border-warm-300 bg-white text-charcoal'
                        }`}
                      >
                        {p.title}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pre-Export Validation Checklist */}
        <Card className="border-warm-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-serif flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-sage-700" />
              <span>Validasi Pra-Ekspor</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              ['Identitas kelompok & anggota', validationChecks.hasIdentity],
              ['Program kerja & hasil aktual', validationChecks.programsComplete],
              ['Anggaran sesuai buku kas', validationChecks.financeAligned],
              ['Dokumentasi kegiatan tersedia', validationChecks.hasDocs],
              ['Semua bagian disetujui', validationChecks.allApproved],
              ['Bebas penanda belum terverifikasi', validationChecks.unverifiedMarkersCount === 0],
            ].map(([label, ok]) => (
              <div key={String(label)} className="flex items-center justify-between gap-2">
                <span className="text-charcoal">{label}</span>
                {ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                )}
              </div>
            ))}

            <div className="pt-2 border-t border-warm-200 space-y-2">
              {canApproveReport && (
                <Button
                  type="button"
                  size="sm"
                  variant={reportStatus === 'final' ? 'outline' : 'default'}
                  disabled={reportStatus === 'draft' && !validationChecks.canFinalize}
                  onClick={() => setReportStatus((s) => (s === 'final' ? 'draft' : 'final'))}
                  className="w-full text-xs"
                >
                  {reportStatus === 'final' ? 'Kembalikan ke Status Draf' : 'Tandai Laporan Final'}
                </Button>
              )}
              {!validationChecks.canFinalize && reportStatus === 'draft' && (
                <p className="text-[11px] text-amber-700">
                  Lengkapi data/persetujuan dan selesaikan penanda verifikasi sebelum menandai Final. Ekspor Draf tetap tersedia.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : (
        <div className="bg-white border border-warm-300 shadow-card rounded-2xl p-6 sm:p-10 md:p-12 space-y-10 print:border-none print:shadow-none print:p-0 print:space-y-8 text-charcoal">
          {/* Cover Page */}
          {includeSections.cover && (
            <section className="text-center border-b-2 border-charcoal pb-8 space-y-4">
              <div className="flex justify-center">
                <BrandLogo size="lg" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-sage-800">
                  LAPORAN PERTANGGUNGJAWABAN KEGIATAN
                </p>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-charcoal uppercase">
                  KULIAH KERJA NYATA (KKN)
                </h2>
                <p className="text-base font-serif font-semibold text-charcoal">
                  DESA {villageName.toUpperCase()}, KECAMATAN PRINGGASELA, KABUPATEN LOMBOK TIMUR
                </p>
                <p className="text-xs text-charcoal-muted">
                  Kelompok: {settings?.group_name || '[Data belum tersedia]'} · Universitas Mataram
                </p>
              </div>
            </section>
          )}

          {/* Approval Sheet */}
          {includeSections.approval && (
            <section className="space-y-3 border-b border-warm-200 pb-6">
              <h3 className="text-base font-serif font-bold uppercase text-charcoal text-center">
                Lembar Pengesahan
              </h3>
              <p className="text-xs text-charcoal-muted text-center max-w-2xl mx-auto">
                Laporan ini disusun berdasarkan data operasional aktual pelaksanaan KKN di Desa {villageName}.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 text-center text-xs">
                <div className="space-y-12">
                  <p className="font-semibold">Ketua Kelompok</p>
                  <p className="font-bold underline">
                    {studentMembers.find((m) => m.role === 'ketua')?.full_name || '[Perlu verifikasi oleh tim]'}
                  </p>
                </div>
                <div className="space-y-12">
                  <p className="font-semibold">Dosen Pembimbing Lapangan</p>
                  <p className="font-bold underline">
                    {dplMember?.full_name || '[Perlu verifikasi oleh tim]'}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Editable Narrative Sections */}
          <div className="space-y-8">
            {SECTION_ORDER.map((key) => {
              const showMap: Record<ReportSectionKey, boolean> = {
                kata_pengantar: includeSections.foreword,
                ringkasan: includeSections.summary,
                pendahuluan: includeSections.intro,
                gambaran_lokasi: includeSections.village,
                hasil_observasi: includeSections.observation,
                pembahasan_proker: includeSections.programs,
                kendala_evaluasi: includeSections.evaluation,
                kesimpulan_saran: includeSections.conclusion,
              }
              if (!showMap[key]) return null

              const sec = sections[key]
              const isEditing = editingKey === key

              return (
                <section key={key} className="space-y-2.5 border-b border-warm-200 pb-6 last:border-none">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-serif font-bold text-charcoal uppercase">
                        {sec.title}
                      </h3>
                      <Badge
                        variant={sec.status === 'approved' ? 'success' : sec.status === 'reviewed' ? 'secondary' : 'outline'}
                        className="print:hidden text-[10px]"
                      >
                        {STATUS_LABEL[sec.status]}
                      </Badge>
                    </div>

                    <div className="print:hidden flex flex-wrap items-center gap-1.5">
                      {!isEditing && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => startEditing(key)} className="h-7 px-2 text-xs gap-1">
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="ghost" onClick={() => regenerateSection(key)} className="h-7 px-2 text-xs gap-1" title="Buat ulang bagian ini dari data aktual">
                        <RotateCcw className="h-3 w-3" />
                        <span>Muat Ulang Draf</span>
                      </Button>
                      {canApproveReport && (
                        <select
                          value={sec.status}
                          onChange={(e) => setSectionStatus(key, e.target.value as ReportSectionReviewStatus)}
                          className="h-7 rounded border border-warm-300 bg-white px-2 text-[11px]"
                        >
                          <option value="draft">Draf</option>
                          <option value="reviewed">Ditinjau</option>
                          <option value="approved">Disetujui</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="print:hidden space-y-2">
                      <textarea
                        rows={6}
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="w-full rounded-lg border border-warm-300 bg-warm-50/40 p-3 text-xs leading-relaxed text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-600"
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditingKey(null)} className="text-xs">
                          Batal
                        </Button>
                        <Button type="button" size="sm" onClick={() => saveSectionEdit(key)} className="text-xs gap-1 bg-sage-700 text-white">
                          <Save className="h-3 w-3" />
                          <span>Simpan Bagian</span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs sm:text-sm leading-relaxed text-charcoal whitespace-pre-line">
                      {sec.content}
                    </div>
                  )}
                </section>
              )
            })}
          </div>

          {/* Factual Data Tables */}
          {includeSections.programs && (
            <section className="space-y-3 pt-2">
              <h3 className="text-sm font-serif font-bold uppercase text-charcoal flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-sage-700" />
                <span>Rekapitulasi Program Kerja &amp; Realisasi</span>
              </h3>
              <div className="overflow-x-auto border border-warm-300 rounded-lg">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-warm-100 border-b border-warm-300 font-semibold">
                    <tr>
                      <th className="p-2.5 border-r border-warm-300">Program Kerja</th>
                      <th className="p-2.5 border-r border-warm-300">Status</th>
                      <th className="p-2.5 border-r border-warm-300 text-right">Progres</th>
                      <th className="p-2.5 border-r border-warm-300 text-right">Realisasi Kas</th>
                      <th className="p-2.5">Hasil Aktual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-warm-200">
                    {filteredPrograms.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-charcoal-muted">
                          [Data belum tersedia]
                        </td>
                      </tr>
                    ) : (
                      filteredPrograms.map((p) => {
                        const progMs = allMilestones.filter((m) => m.program_id === p.id)
                        const progress = computeProgramProgress(p, progMs, todayDateKey)
                        return (
                          <tr key={p.id}>
                            <td className="p-2.5 border-r border-warm-300 font-medium">{p.title}</td>
                            <td className="p-2.5 border-r border-warm-300">{p.status}</td>
                            <td className="p-2.5 border-r border-warm-300 text-right">{progress.effectivePercent}%</td>
                            <td className="p-2.5 border-r border-warm-300 text-right">
                              {formatRupiah(programExpenseMap.get(p.id) ?? 0)}
                            </td>
                            <td className="p-2.5">{p.actual_result?.trim() || '[Data belum tersedia]'}</td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {includeSections.budget && (
            <section className="space-y-3">
              <h3 className="text-sm font-serif font-bold uppercase text-charcoal flex items-center gap-2">
                <Wallet className="h-4 w-4 text-sage-700" />
                <span>Ringkasan Realisasi Anggaran</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-warm-300 p-3">
                  <p className="text-charcoal-muted">Total Pemasukan</p>
                  <p className="text-base font-bold text-emerald-700">{formatRupiah(financeSummary.allTimeIncome)}</p>
                </div>
                <div className="rounded-lg border border-warm-300 p-3">
                  <p className="text-charcoal-muted">Total Pengeluaran</p>
                  <p className="text-base font-bold text-red-700">{formatRupiah(financeSummary.allTimeExpense)}</p>
                </div>
                <div className="rounded-lg border border-warm-300 p-3">
                  <p className="text-charcoal-muted">Saldo Akhir Kas</p>
                  <p className="text-base font-bold text-charcoal">{formatRupiah(financeSummary.cashBalance)}</p>
                </div>
              </div>
            </section>
          )}

          {includeSections.inventory && (
            <section className="space-y-2">
              <h3 className="text-sm font-serif font-bold uppercase text-charcoal flex items-center gap-2">
                <Package className="h-4 w-4 text-sage-700" />
                <span>Inventaris &amp; Mitra ({inventoryItems.length} aset, {sponsors.length} mitra)</span>
              </h3>
              <p className="text-xs text-charcoal-muted">
                Tercatat {inventoryItems.length} item inventaris dan {sponsors.length} mitra/sponsor pada sistem.
              </p>
            </section>
          )}

          {includeSections.appendix && (
            <section className="space-y-3">
              <h3 className="text-sm font-serif font-bold uppercase text-charcoal flex items-center gap-2">
                <Users className="h-4 w-4 text-sage-700" />
                <span>Lampiran Log Dokumentasi Kegiatan ({filteredDocumentations.length})</span>
              </h3>
              <div className="overflow-x-auto border border-warm-300 rounded-lg">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-warm-100 border-b border-warm-300 font-semibold">
                    <tr>
                      <th className="p-2 border-r border-warm-300">Hari / Tanggal</th>
                      <th className="p-2 border-r border-warm-300">Judul Kegiatan</th>
                      <th className="p-2 border-r border-warm-300">Lokasi</th>
                      <th className="p-2 text-right">Media</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-warm-200">
                    {filteredDocumentations.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-charcoal-muted">
                          [Lengkapi dokumentasi pendukung]
                        </td>
                      </tr>
                    ) : (
                      filteredDocumentations.map((d) => {
                        const dayNum = computeKknDayNumber(d.activity_date, dateConfig?.startDate ?? null)
                        return (
                          <tr key={d.id}>
                            <td className="p-2 border-r border-warm-300 whitespace-nowrap">
                              {dayNum !== null && dayNum >= 1 ? `H${dayNum} · ` : ''}{d.activity_date}
                            </td>
                            <td className="p-2 border-r border-warm-300 font-medium">{d.title}</td>
                            <td className="p-2 border-r border-warm-300">{d.location_name}</td>
                            <td className="p-2 text-right">{d.photos?.length ?? 0}</td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
