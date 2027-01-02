import React, { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  ReceiptText,
  Plus,
  Tags,
  Search,
  RotateCcw,
  FileText,
  ExternalLink,
  Loader2,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  Download,
  PieChart,
  BookOpen,
  Sparkles,
  Calendar,
  Upload,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ExportMenuButton } from '@/components/common/ExportMenuButton'
import {
  buildExportFileName,
  exportToDocx,
  exportToPdf,
  type ExportColumn,
  type ExportFormat,
} from '@/services/globalExportService'
import {
  buildFinancePeriodSlug,
  exportFinanceToCsv,
  exportFinanceToExcel,
} from '@/services/financeSpreadsheet'
import { useToast } from '@/components/ui/toast'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { getLocalDateKey } from '@/services/dashboardApi'
import {
  cancelFinanceResetRequest,
  fetchFinanceLedgerData,
  requestFinanceReset,
  reviewFinanceResetRequest,
} from '@/services/financeApi'
import { getPrivateFileSignedUrl } from '@/services/storageApi'
import {
  computeFinanceSummaryAndRecap,
  computeMonthlyLedgerSummaries,
  FINANCE_BOOKKEEPING_START_MONTH,
  formatFinanceDate,
  formatMonthYearId,
  formatRupiah,
  generateMonthlyFinanceCSV,
  getMakassarCurrentMonthKey,
  getRecapDateRange,
  getFinanceTransactionAuditStatus,
  type FinanceRecapPeriodMode,
} from '@/lib/finance'
import { FinanceTransactionModal } from '@/components/workspace/FinanceTransactionModal'
import { FinanceCategoryModal } from '@/components/workspace/FinanceCategoryModal'
import { FinanceReversalModal } from '@/components/workspace/FinanceReversalModal'
import { FinanceResetModal } from '@/components/workspace/FinanceResetModal'
import { FinanceResetApprovalSection } from '@/components/workspace/FinanceResetApprovalSection'
import { FinanceReclassifyModal } from '@/components/workspace/FinanceReclassifyModal'
import { FinanceExpenditureAnalytics } from '@/components/workspace/FinanceExpenditureAnalytics'
import { FinanceImportModal } from '@/components/workspace/FinanceImportModal'
import type { FinanceCategory, FinanceTransaction, WorkspaceMemberSummary } from '@/types/database'

type TypeFilter = 'all' | 'income' | 'expense'

const EMPTY_CATEGORIES: FinanceCategory[] = []
const EMPTY_TRANSACTIONS: FinanceTransaction[] = []
const EMPTY_MEMBERS: Record<string, WorkspaceMemberSummary> = {}

const PERIOD_MODES: { value: FinanceRecapPeriodMode; label: string }[] = [
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
  { value: 'custom', label: 'Rentang Pilihan' },
]

export const FinancePage: React.FC = () => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { user, membership, isSuperAdmin } = useAuth()
  const isActiveAdmin =
    isSuperAdmin || (membership?.status === 'active' && (membership.role as string) === 'admin')
  const isActiveBendahara =
    membership?.status === 'active' && membership.role === 'bendahara'
  const isActiveKetua =
    membership?.status === 'active' && membership.role === 'ketua'
  const canManageFinance = isSuperAdmin || isActiveBendahara
  const canRequestReset = isActiveAdmin || isActiveBendahara

  const todayStr = getLocalDateKey()

  // Tabs: 'transactions' | 'analytics' | 'recap'
  const [activeTab, setActiveTab] = useState<'transactions' | 'analytics' | 'recap'>('transactions')

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [resetModalOpen, setResetModalOpen] = useState(false)
  const [reversalTarget, setReversalTarget] = useState<FinanceTransaction | null>(null)
  const [reclassifyTarget, setReclassifyTarget] = useState<FinanceTransaction | null>(null)
  const [openingFileId, setOpeningFileId] = useState<string | null>(null)

  // Filters
  const [monthFilter, setMonthFilter] = useState<string>('all')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [programFilter, setProgramFilter] = useState<string>('all')
  const [startDateFilter, setStartDateFilter] = useState<string>('')
  const [endDateFilter, setEndDateFilter] = useState<string>('')
  const [searchQuery, setSearchQuery] = useState<string>('')

  // Recap period controls
  const [recapMode, setRecapMode] = useState<FinanceRecapPeriodMode>('monthly')
  const [recapAnchorDate, setRecapAnchorDate] = useState<string>(todayStr)
  const [recapCustomStart, setRecapCustomStart] = useState<string>(todayStr)
  const [recapCustomEnd, setRecapCustomEnd] = useState<string>(todayStr)

  const {
    data: ledger,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['workspace', 'finance'],
    queryFn: fetchFinanceLedgerData,
    staleTime: 30_000,
  })

  // Fetch Work Programs for Linkage
  const { data: workPrograms = [] } = useQuery({
    queryKey: ['workspace', 'work-programs-list'],
    queryFn: async () => {
      const { data, error: wpErr } = await supabase
        .from('work_programs')
        .select('id, title')
        .order('title', { ascending: true })
      if (wpErr) return []
      return data || []
    },
    staleTime: 60_000,
  })

  const categories = ledger?.categories ?? EMPTY_CATEGORIES
  const transactions = ledger?.transactions ?? EMPTY_TRANSACTIONS
  const activeBook = ledger?.activeBook ?? null
  const resetRequests = ledger?.resetRequests ?? []
  const hasPendingReset = resetRequests.some(
    (r) => r.status === 'pending' || r.status === 'approved'
  )
  const attachmentsByTransaction = ledger?.attachmentsByTransaction ?? {}
  const membersById = ledger?.membersById ?? EMPTY_MEMBERS

  // Single active cash book period: only active non-archived transactions
  const scopedTransactions = useMemo(
    () =>
      transactions.filter(
        (t) => !t.is_archived && (!activeBook || t.book_id === activeBook.id)
      ),
    [transactions, activeBook]
  )

  const categoryById = useMemo(() => {
    const map = new Map<string, (typeof categories)[number]>()
    for (const c of categories) {
      map.set(c.id, c)
    }
    return map
  }, [categories])

  const activeRecapRange = useMemo(
    () => getRecapDateRange(recapMode, recapAnchorDate, recapCustomStart, recapCustomEnd),
    [recapMode, recapAnchorDate, recapCustomStart, recapCustomEnd]
  )

  const summary = useMemo(
    () =>
      computeFinanceSummaryAndRecap(scopedTransactions, categories, {
        startDate: activeRecapRange.startDate,
        endDate: activeRecapRange.endDate,
      }),
    [scopedTransactions, categories, activeRecapRange.startDate, activeRecapRange.endDate]
  )

  const currentMonthKey = getMakassarCurrentMonthKey()
  const initialBookBalance = Number(activeBook?.initial_balance ?? 0) || 0

  const monthlySummaries = useMemo(
    () =>
      computeMonthlyLedgerSummaries(
        scopedTransactions,
        categories,
        initialBookBalance,
        FINANCE_BOOKKEEPING_START_MONTH,
        currentMonthKey
      ),
    [scopedTransactions, categories, initialBookBalance, currentMonthKey]
  )

  const currentMonthSummary =
    monthlySummaries.find((m) => m.monthKey === currentMonthKey) ??
    monthlySummaries[monthlySummaries.length - 1] ??
    null

  const filteredTransactions = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase()
    return scopedTransactions.filter((tx) => {
      if (monthFilter !== 'all' && tx.transaction_date.slice(0, 7) !== monthFilter) return false
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false
      if (categoryFilter === 'uncategorized' && tx.category_id !== null) return false
      if (categoryFilter !== 'all' && categoryFilter !== 'uncategorized' && tx.category_id !== categoryFilter) {
        return false
      }
      if (programFilter === 'none' && tx.program_id !== null) return false
      if (programFilter !== 'all' && programFilter !== 'none' && tx.program_id !== programFilter) {
        return false
      }
      if (startDateFilter && tx.transaction_date < startDateFilter) return false
      if (endDateFilter && tx.transaction_date > endDateFilter) return false

      if (normalizedSearch) {
        const categoryName = tx.category_id
          ? categoryById.get(tx.category_id)?.name ?? tx.category_name_snapshot ?? ''
          : tx.category_name_snapshot ?? ''
        const recorderName = membersById[tx.recorded_by]?.full_name ?? ''
        const vendorName = tx.recipient_or_vendor ?? ''
        const purposeText = tx.spending_purpose ?? ''
        const haystack = `${tx.description} ${tx.correction_reason ?? ''} ${categoryName} ${recorderName} ${vendorName} ${purposeText}`.toLowerCase()
        if (!haystack.includes(normalizedSearch)) return false
      }

      return true
    })
  }, [
    scopedTransactions,
    monthFilter,
    typeFilter,
    categoryFilter,
    programFilter,
    startDateFilter,
    endDateFilter,
    searchQuery,
    categoryById,
    membersById,
  ])

  const hasActiveFilters =
    monthFilter !== 'all' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    programFilter !== 'all' ||
    Boolean(startDateFilter) ||
    Boolean(endDateFilter) ||
    Boolean(searchQuery.trim())

  const resetFilters = () => {
    setMonthFilter('all')
    setTypeFilter('all')
    setCategoryFilter('all')
    setProgramFilter('all')
    setStartDateFilter('')
    setEndDateFilter('')
    setSearchQuery('')
  }

  const handleOpenAttachment = async (fileId: string) => {
    if (openingFileId) return
    setOpeningFileId(fileId)
    try {
      const result = await getPrivateFileSignedUrl(fileId, false)
      window.open(result.signedUrl, '_blank', 'noopener,noreferrer')
    } catch (err) {
      toast({
        title: 'Gagal membuka bukti transaksi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan sistem.',
        variant: 'error',
      })
    } finally {
      setOpeningFileId(null)
    }
  }

  const getTransactionStatusMeta = (tx: FinanceTransaction) => {
    return getFinanceTransactionAuditStatus(tx, summary.reversedTargetIds)
  }

  const buildSpreadsheetExportContext = (scope: 'filtered' | 'all') => {
    const targetRows = scope === 'filtered' ? filteredTransactions : scopedTransactions
    if (targetRows.length === 0) {
      throw new Error('Tidak ada transaksi keuangan pada cakupan yang dipilih.')
    }
    const periodFileSlug = buildFinancePeriodSlug({
      monthFilter,
      startDateFilter,
      endDateFilter,
      scope,
    })
    const periodLabel =
      scope === 'all'
        ? 'Semua Periode'
        : monthFilter !== 'all'
          ? formatMonthYearId(monthFilter)
          : startDateFilter || endDateFilter
            ? `${startDateFilter || 'Awal'} s.d. ${endDateFilter || 'Akhir'}`
            : 'Data Terfilter'

    return {
      transactions: targetRows,
      categories,
      workPrograms,
      membersById,
      periodLabel,
      periodFileSlug,
      scopeLabel: scope === 'filtered' ? 'Data Terfilter' : 'Semua Data Buku Kas',
      bookName: activeBook ? `Buku Kas Utama KKN (#${activeBook.book_number})` : 'Buku Kas Utama KKN',
    }
  }

  const handleExportExcel = async (scope: 'filtered' | 'all') => {
    const ctx = buildSpreadsheetExportContext(scope)
    exportFinanceToExcel(ctx)
  }

  const handleExportFinance = async (format: ExportFormat, scope: 'filtered' | 'all') => {
    if (format === 'csv') {
      const ctx = buildSpreadsheetExportContext(scope)
      exportFinanceToCsv(ctx)
      return
    }

    const targetRows = scope === 'filtered' ? filteredTransactions : scopedTransactions
    if (targetRows.length === 0) {
      throw new Error('Tidak ada transaksi keuangan pada cakupan yang dipilih.')
    }

    const periodSlug = monthFilter !== 'all' ? monthFilter : new Date().toISOString().slice(0, 10)
    const fileName = buildExportFileName('Keuangan', format, periodSlug)
    const scopeLabel = scope === 'filtered' ? 'Data Terfilter' : 'Semua Data Buku Kas'

    const columns: ExportColumn<FinanceTransaction>[] = [
      { header: 'Tanggal', accessor: (tx) => tx.transaction_date },
      {
        header: 'Jenis',
        accessor: (tx) => (tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'),
      },
      {
        header: 'Kategori',
        accessor: (tx) =>
          (tx.category_id ? categoryById.get(tx.category_id)?.name : null) ||
          tx.category_name_snapshot ||
          'Tanpa Kategori',
      },
      {
        header: 'Nominal',
        accessor: (tx) => formatRupiah(tx.amount),
        align: 'right',
      },
      { header: 'Deskripsi', accessor: (tx) => tx.description || '-' },
      {
        header: 'Pencatat',
        accessor: (tx) => membersById[tx.recorded_by]?.full_name || '-',
      },
      {
        header: 'Status Audit',
        accessor: (tx) =>
          summary.reversedTargetIds.has(tx.id)
            ? 'Dibatalkan'
            : tx.reversal_of_transaction_id
              ? 'Pembalik'
              : 'Tercatat',
      },
    ]

    const exportPayload = {
      fileName,
      title: 'Laporan Keuangan Buku Kas KKN',
      subtitle: 'Rekapitulasi pemasukan, pengeluaran, dan status audit transaksi',
      periodLabel: monthFilter !== 'all' ? monthFilter : 'Semua Periode',
      scopeLabel,
      columns,
      rows: targetRows,
      summaryPairs: [
        { label: 'Total Pemasukan', value: formatRupiah(summary.allTimeIncome) },
        { label: 'Total Pengeluaran', value: formatRupiah(summary.allTimeExpense) },
        { label: 'Saldo Kas Aktual', value: formatRupiah(summary.cashBalance) },
      ],
    }

    if (format === 'pdf') exportToPdf(exportPayload)
    else await exportToDocx(exportPayload)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-warm-300 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-sage-300 text-sage-800 bg-sage-50">
              Buku Kas KKN
            </Badge>
            <span className="text-xs text-charcoal-muted">Transparansi & Audit Ledger</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-serif font-semibold text-charcoal mt-2">
            Keuangan & Kas Kelompok KKN
          </h1>
          <p className="text-xs text-charcoal-muted mt-1 max-w-2xl">
            Pencatatan pemasukan, pengeluaran, bukti kuitansi privat, serta rekap kas berbasis histori transaksi aktual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Buku Kas Utama Indicator (One Single Cashbook for KKN) */}
          <div className="flex items-center gap-1.5 bg-sage-50 border border-sage-300 rounded-lg px-2.5 py-1">
            <BookOpen className="h-3.5 w-3.5 text-sage-700 shrink-0" />
            <span className="text-xs text-sage-900 font-semibold">
              Buku Kas Utama KKN
            </span>
            <Badge variant="outline" className="text-[10px] bg-white text-sage-800 border-sage-200 ml-1">
              Aktif
            </Badge>
          </div>

          <ExportMenuButton
            onExport={handleExportFinance}
            onExportExcel={handleExportExcel}
            hasActiveFilter={hasActiveFilters}
            filteredCount={filteredTransactions.length}
            totalCount={scopedTransactions.length}
          />

          {canManageFinance && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportModalOpen(true)}
              className="text-xs gap-1.5 border-sage-300 text-sage-800 hover:bg-sage-50"
            >
              <Upload className="h-3.5 w-3.5 text-sage-700" />
              <span>Impor CSV / Excel</span>
            </Button>
          )}

          {canRequestReset && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={hasPendingReset}
              onClick={() => setResetModalOpen(true)}
              className="text-xs gap-1.5 border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
              title={
                hasPendingReset
                  ? 'Sudah ada pengajuan reset yang sedang menunggu persetujuan'
                  : 'Ajukan reset saldo dan transaksi periode berjalan'
              }
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-700" />
              <span>Reset Keuangan</span>
            </Button>
          )}

          {canManageFinance ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCatModalOpen(true)}
                className="text-xs gap-1.5"
              >
                <Tags className="h-3.5 w-3.5" />
                <span>Kategori</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setTxModalOpen(true)}
                className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
                title="Catat transaksi baru"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Catat Transaksi</span>
              </Button>
            </>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-warm-300 bg-warm-50 px-3 py-1.5 text-xs text-charcoal-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-sage-700" />
              <span>Mode Baca (Pencatatan hanya oleh Bendahara)</span>
            </div>
          )}
        </div>
      </div>

      {/* Reset Approval Progress & Minimal Audit Log */}
      <FinanceResetApprovalSection
        requests={resetRequests}
        currentUserId={user?.id ?? null}
        isAdmin={isActiveAdmin}
        isKetua={isActiveKetua}
        isBendahara={isActiveBendahara}
        onReview={async (requestId, decision, notes) => {
          try {
            const updated = await reviewFinanceResetRequest({ requestId, decision, notes })
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] }),
              queryClient.invalidateQueries({ queryKey: ['workspace', 'finance-reset-precheck'] }),
              queryClient.invalidateQueries({ queryKey: ['workspace', 'overview-metrics'] }),
              queryClient.invalidateQueries({ queryKey: ['workspace', 'activity-events'] }),
            ])
            toast({
              title:
                updated.status === 'completed'
                  ? 'Reset Keuangan Selesai'
                  : decision === 'rejected'
                    ? 'Pengajuan Reset Ditolak'
                    : 'Persetujuan Tercatat',
              description:
                updated.status === 'completed'
                  ? 'Seluruh transaksi periode berjalan telah dihapus dan saldo kas kembali ke Rp 0.'
                  : decision === 'rejected'
                    ? 'Pengajuan reset ditolak dan tidak dieksekusi.'
                    : 'Menunggu persetujuan pihak kedua sebelum reset dieksekusi.',
              variant: decision === 'rejected' ? 'info' : 'success',
            })
          } catch (err: unknown) {
            toast({
              title: 'Gagal Memproses Persetujuan',
              description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
              variant: 'error',
            })
            throw err
          }
        }}
        onCancel={async (requestId) => {
          try {
            await cancelFinanceResetRequest(requestId)
            await queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] })
            toast({
              title: 'Pengajuan Dibatalkan',
              description: 'Pengajuan reset keuangan telah dibatalkan.',
              variant: 'info',
            })
          } catch (err: unknown) {
            toast({
              title: 'Gagal Membatalkan Pengajuan',
              description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
              variant: 'error',
            })
          }
        }}
      />

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-warm-300 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'transactions'
              ? 'bg-sage-700 text-white shadow-sm'
              : 'text-charcoal-muted hover:text-charcoal hover:bg-warm-100/60'
          }`}
        >
          <ReceiptText className="h-4 w-4" />
          <span>Buku Kas & Transaksi</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'analytics'
              ? 'bg-sage-700 text-white shadow-sm'
              : 'text-charcoal-muted hover:text-charcoal hover:bg-warm-100/60'
          }`}
        >
          <PieChart className="h-4 w-4" />
          <span>Analisis Pengeluaran</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('recap')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'recap'
              ? 'bg-sage-700 text-white shadow-sm'
              : 'text-charcoal-muted hover:text-charcoal hover:bg-warm-100/60'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>Rekap Bulanan & Kategori</span>
        </button>
      </div>

      {/* Error State */}
      {isError && (
        <Card className="border-rose-200 bg-white">
          <CardContent className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-charcoal">Gagal memuat buku kas</h3>
                <p className="text-xs text-charcoal-muted">
                  {error instanceof Error ? error.message : 'Terjadi kesalahan saat membaca data keuangan.'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="text-xs gap-1.5 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Coba Lagi</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Tab 1: Buku Kas & Transaksi */}
      {activeTab === 'transactions' && (
        <>
          {/* 4 Financial Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="border-warm-300 bg-white">
              <CardContent className="p-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-charcoal-muted">
                  <span>Saldo Kas Aktual</span>
                  <Wallet className="h-4 w-4 text-sage-700" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-8 w-36" />
                ) : (
                  <div
                    className={`text-2xl font-serif font-semibold ${
                      summary.cashBalance < 0 ? 'text-rose-700' : 'text-charcoal'
                    }`}
                  >
                    {formatRupiah(summary.cashBalance)}
                  </div>
                )}
                <p className="text-[11px] text-charcoal-muted">
                  Net histori transaksi tercatat ({summary.allTimeTotalCount} entri)
                </p>
              </CardContent>
            </Card>

            <Card className="border-warm-300 bg-white">
              <CardContent className="p-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-charcoal-muted">
                  <span>Total Pemasukan</span>
                  <TrendingUp className="h-4 w-4 text-emerald-700" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-8 w-32" />
                ) : (
                  <div className="text-2xl font-serif font-semibold text-emerald-800">
                    {formatRupiah(summary.allTimeIncome)}
                  </div>
                )}
                <p className="text-[11px] text-charcoal-muted">Pemasukan efektif aktif</p>
              </CardContent>
            </Card>

            <Card className="border-warm-300 bg-white">
              <CardContent className="p-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-charcoal-muted">
                  <span>Total Pengeluaran</span>
                  <TrendingDown className="h-4 w-4 text-amber-700" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-8 w-32" />
                ) : (
                  <div className="text-2xl font-serif font-semibold text-charcoal">
                    {formatRupiah(summary.allTimeExpense)}
                  </div>
                )}
                <p className="text-[11px] text-charcoal-muted">Pengeluaran efektif aktif</p>
              </CardContent>
            </Card>

            <Card className="border-warm-300 bg-white">
              <CardContent className="p-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-charcoal-muted">
                  <span>Jumlah Transaksi</span>
                  <ReceiptText className="h-4 w-4 text-sage-700" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-8 w-20" />
                ) : (
                  <div className="text-2xl font-serif font-semibold text-charcoal">
                    {summary.allTimeEffectiveCount}
                  </div>
                )}
                <p className="text-[11px] text-charcoal-muted">
                  {summary.allTimeReversedCount > 0
                    ? `${summary.allTimeReversedCount} transaksi dibalik (${summary.allTimeTotalCount} total entri)`
                    : 'Semua entri tercatat permanen'}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Current Month Continuous Summary (Asia/Makassar) */}
          {currentMonthSummary && (
            <Card className="border-sage-200 bg-sage-50/40">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-sage-700" />
                    <h3 className="text-xs sm:text-sm font-semibold text-charcoal">
                      Ringkasan Bulan Berjalan: {currentMonthSummary.monthLabel}
                    </h3>
                  </div>
                  <span className="text-[11px] text-charcoal-muted">
                    Pembukuan berkelanjutan sejak 1 Desember 2026 (WITA)
                  </span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-warm-200 bg-white p-3">
                    <span className="text-[11px] text-charcoal-muted block">Saldo Awal Bulan</span>
                    <span className="font-semibold text-charcoal tabular-nums">
                      {formatRupiah(currentMonthSummary.openingBalance)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-warm-200 bg-white p-3">
                    <span className="text-[11px] text-charcoal-muted block">Pemasukan Bulan Ini</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {formatRupiah(currentMonthSummary.income)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-warm-200 bg-white p-3">
                    <span className="text-[11px] text-charcoal-muted block">Pengeluaran Bulan Ini</span>
                    <span className="font-semibold text-rose-700 tabular-nums">
                      {formatRupiah(currentMonthSummary.expense)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-warm-200 bg-white p-3">
                    <span className="text-[11px] text-charcoal-muted block">Saldo Akhir Bulan</span>
                    <span className="font-semibold text-charcoal tabular-nums">
                      {formatRupiah(currentMonthSummary.closingBalance)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Filter & Riwayat Transaksi */}
          <Card className="border-warm-300 bg-white">
            <CardContent className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-serif font-semibold text-charcoal">
                    Riwayat Transaksi Keuangan
                  </h2>
                  <p className="text-xs text-charcoal-muted">
                    Seluruh mutasi tercatat permanen. Koreksi hanya melalui transaksi pembalik (reversal).
                  </p>
                </div>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={resetFilters}
                    className="text-xs self-start md:self-auto"
                  >
                    Reset Filter
                  </Button>
                )}
              </div>

              {/* Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="relative sm:col-span-2">
                  <Search className="h-3.5 w-3.5 text-charcoal-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari deskripsi, vendor, keperluan, pencatat..."
                    aria-label="Cari transaksi"
                    className="pl-9 text-xs h-9"
                  />
                </div>

                <select
                  aria-label="Filter bulan dan tahun"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1.5 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                >
                  <option value="all">Semua Bulan</option>
                  {monthlySummaries.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.monthLabel}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter jenis transaksi"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                  className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1.5 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                >
                  <option value="all">Semua Jenis</option>
                  <option value="income">Pemasukan</option>
                  <option value="expense">Pengeluaran</option>
                </select>

                <select
                  aria-label="Filter kategori"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1.5 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                >
                  <option value="all">Semua Kategori</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.type === 'income' ? 'Masuk' : 'Keluar'})
                    </option>
                  ))}
                  <option value="uncategorized">Tanpa Kategori</option>
                </select>

                <select
                  aria-label="Filter program kerja"
                  value={programFilter}
                  onChange={(e) => setProgramFilter(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-warm-300 bg-white px-3 py-1.5 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                >
                  <option value="all">Semua Program Kerja</option>
                  <option value="none">Tanpa Program Kerja</option>
                  {workPrograms.map((wp) => (
                    <option key={wp.id} value={wp.id}>
                      {wp.title}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <Input
                    type="date"
                    aria-label="Filter dari tanggal"
                    value={startDateFilter}
                    onChange={(e) => setStartDateFilter(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <span className="text-[11px] text-charcoal-muted shrink-0">s.d.</span>
                  <Input
                    type="date"
                    aria-label="Filter sampai tanggal"
                    value={endDateFilter}
                    onChange={(e) => setEndDateFilter(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Content */}
              {isLoading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <Skeleton key={idx} className="h-14 w-full" />
                  ))}
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-warm-300 bg-warm-50/50 p-10 text-center space-y-2">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-sage-100 text-sage-700">
                    <ReceiptText className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-charcoal">
                    {transactions.length === 0
                      ? 'Belum ada transaksi keuangan tercatat'
                      : 'Tidak ada transaksi yang cocok dengan filter'}
                  </h3>
                  <p className="text-xs text-charcoal-muted max-w-md mx-auto leading-relaxed">
                    {transactions.length === 0
                      ? canManageFinance
                        ? 'Mulai dengan membuat kategori transaksi lalu mencatat pemasukan atau pengeluaran pertama kelompok.'
                        : 'Bendahara kelompok belum mencatat transaksi pemasukan maupun pengeluaran kas.'
                      : 'Ubah kata kunci pencarian, kategori, jenis, atau rentang tanggal untuk melihat transaksi lain.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto rounded-lg border border-warm-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-warm-50 text-charcoal-muted uppercase text-[11px] border-b border-warm-200">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Tanggal</th>
                          <th className="px-4 py-3 font-semibold">Deskripsi & Rincian</th>
                          <th className="px-4 py-3 font-semibold">Kategori</th>
                          <th className="px-4 py-3 font-semibold">Jenis</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Nominal</th>
                          <th className="px-4 py-3 font-semibold text-right">Bukti & Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-warm-200 bg-white">
                        {filteredTransactions.map((tx) => {
                          const category = tx.category_id ? categoryById.get(tx.category_id) : undefined
                          const categoryLabel = category?.name ?? tx.category_name_snapshot ?? 'Tanpa Kategori'
                          const recorder = membersById[tx.recorded_by]
                          const attachments = attachmentsByTransaction[tx.id] ?? []
                          const statusMeta = getTransactionStatusMeta(tx)
                          const isReversal = Boolean(tx.reversal_of_transaction_id)
                          const isReversed = summary.reversedTargetIds.has(tx.id)

                          return (
                            <tr key={tx.id} className="hover:bg-warm-50/50 transition-colors">
                              <td className="px-4 py-3 whitespace-nowrap text-charcoal">
                                {formatFinanceDate(tx.transaction_date)}
                              </td>
                              <td className="px-4 py-3 max-w-xs">
                                <div className="font-medium text-charcoal">{tx.description}</div>
                                {tx.recipient_or_vendor && (
                                  <div className="text-[11px] text-sage-800 font-medium mt-0.5">
                                    Vendor/Toko: {tx.recipient_or_vendor}
                                  </div>
                                )}
                                {tx.spending_purpose && (
                                  <div className="text-[11px] text-charcoal-muted mt-0.5">
                                    Keperluan: {tx.spending_purpose}
                                  </div>
                                )}
                                {tx.correction_reason && (
                                  <div className="text-[11px] text-amber-800 mt-0.5">
                                    Alasan: {tx.correction_reason}
                                  </div>
                                )}
                                <div className="text-[11px] text-charcoal-muted mt-0.5">
                                  Pencatat: {recorder?.full_name || 'Pengurus KKN'}
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-charcoal-muted">
                                {categoryLabel}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <Badge variant={tx.type === 'income' ? 'success' : 'secondary'}>
                                  {tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                              </td>
                              <td
                                className={`px-4 py-3 whitespace-nowrap text-right font-semibold ${
                                  tx.type === 'income' ? 'text-emerald-800' : 'text-charcoal'
                                }`}
                              >
                                {tx.type === 'income' ? '+' : '-'} {formatRupiah(tx.amount)}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {attachments.map((att) => (
                                    <Button
                                      key={att.id}
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={openingFileId === att.file_id}
                                      onClick={() => void handleOpenAttachment(att.file_id)}
                                      className="h-7 px-2 text-[11px] gap-1"
                                      title={att.file?.original_name || 'Lihat bukti'}
                                    >
                                      {openingFileId === att.file_id ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <FileText className="h-3 w-3" />
                                      )}
                                      <span>Bukti</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </Button>
                                  ))}

                                  {canManageFinance && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setReclassifyTarget(tx)}
                                      className="h-7 px-2 text-[11px] gap-1 border-warm-300 text-charcoal hover:bg-warm-50"
                                      title="Klasifikasi rincian tujuan / vendor / program"
                                    >
                                      <Tags className="h-3 w-3 text-sage-600" />
                                      <span>Klasifikasi</span>
                                    </Button>
                                  )}

                                  {canManageFinance && !isReversal && !isReversed && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setReversalTarget(tx)}
                                      className="h-7 px-2 text-[11px] gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      <span>Balikkan</span>
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Cards */}
                  <div className="lg:hidden space-y-3">
                    {filteredTransactions.map((tx) => {
                      const category = tx.category_id ? categoryById.get(tx.category_id) : undefined
                      const categoryLabel = category?.name ?? tx.category_name_snapshot ?? 'Tanpa Kategori'
                      const recorder = membersById[tx.recorded_by]
                      const attachments = attachmentsByTransaction[tx.id] ?? []
                      const statusMeta = getTransactionStatusMeta(tx)
                      const isReversal = Boolean(tx.reversal_of_transaction_id)
                      const isReversed = summary.reversedTargetIds.has(tx.id)

                      return (
                        <div
                          key={tx.id}
                          className="rounded-lg border border-warm-200 bg-white p-4 space-y-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={tx.type === 'income' ? 'success' : 'secondary'}>
                                {tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                              </Badge>
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                            </div>
                            <span className="text-[11px] text-charcoal-muted">
                              {formatFinanceDate(tx.transaction_date)}
                            </span>
                          </div>

                          <div>
                            <div className="font-semibold text-charcoal">{tx.description}</div>
                            {tx.recipient_or_vendor && (
                              <div className="text-[11px] text-sage-800 font-medium mt-0.5">
                                Vendor/Toko: {tx.recipient_or_vendor}
                              </div>
                            )}
                            {tx.spending_purpose && (
                              <div className="text-[11px] text-charcoal-muted mt-0.5">
                                Keperluan: {tx.spending_purpose}
                              </div>
                            )}
                            {tx.correction_reason && (
                              <div className="text-[11px] text-amber-800 mt-0.5">
                                Alasan: {tx.correction_reason}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-warm-100">
                            <div className="text-[11px] text-charcoal-muted">
                              <div>{categoryLabel}</div>
                              <div>Pencatat: {recorder?.full_name || 'Pengurus KKN'}</div>
                            </div>
                            <div
                              className={`text-sm font-serif font-semibold ${
                                tx.type === 'income' ? 'text-emerald-800' : 'text-charcoal'
                              }`}
                            >
                              {tx.type === 'income' ? '+' : '-'} {formatRupiah(tx.amount)}
                            </div>
                          </div>

                          {(attachments.length > 0 || canManageFinance) && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-warm-100">
                              {attachments.map((att) => (
                                <Button
                                  key={att.id}
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={openingFileId === att.file_id}
                                  onClick={() => void handleOpenAttachment(att.file_id)}
                                  className="h-7 px-2.5 text-[11px] gap-1"
                                >
                                  {openingFileId === att.file_id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <FileText className="h-3 w-3" />
                                  )}
                                  <span>Bukti</span>
                                </Button>
                              ))}

                              {canManageFinance && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setReclassifyTarget(tx)}
                                  className="h-7 px-2 text-[11px] gap-1 border-warm-300 text-charcoal hover:bg-warm-50"
                                >
                                  <Tags className="h-3 w-3 text-sage-600" />
                                  <span>Klasifikasi</span>
                                </Button>
                              )}

                              {canManageFinance && !isReversal && !isReversed && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setReversalTarget(tx)}
                                  className="h-7 px-2.5 text-[11px] gap-1 border-amber-300 text-amber-800"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Balikkan</span>
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Tab 2: Analisis Penggunaan Dana */}
      {activeTab === 'analytics' && (
        <FinanceExpenditureAnalytics
          transactions={scopedTransactions}
          categories={categories}
          workPrograms={workPrograms}
          membersById={membersById}
          attachmentsByTransaction={attachmentsByTransaction}
          currentCashBalance={summary.cashBalance}
          canManageClassification={canManageFinance}
          onOpenReclassifyModal={(tx) => setReclassifyTarget(tx)}
          onPreviewReceipt={(file) => {
            void handleOpenAttachment(file.id)
          }}
        />
      )}

      {/* Tab 3: Rekap Bulanan & Kategori */}
      {activeTab === 'recap' && (
        <div className="space-y-5">
          {/* Automatic Continuous Monthly Summaries */}
          <Card className="border-warm-300 bg-white">
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warm-200 pb-3">
                <div>
                  <div className="text-xs font-semibold text-sage-700 uppercase tracking-wider">
                    Rekap Bulanan Otomatis
                  </div>
                  <h2 className="text-base font-serif font-semibold text-charcoal mt-0.5">
                    Riwayat Bulanan Buku Kas (Mulai {formatMonthYearId(FINANCE_BOOKKEEPING_START_MONTH)})
                  </h2>
                </div>
                <span className="text-[11px] text-charcoal-muted">
                  Saldo akhir tiap bulan otomatis menjadi saldo awal bulan berikutnya
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {monthlySummaries.map((m) => (
                  <div
                    key={m.monthKey}
                    className={`rounded-xl border p-4 space-y-3 ${
                      m.monthKey === currentMonthKey
                        ? 'border-sage-400 bg-sage-50/50'
                        : 'border-warm-200 bg-warm-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif font-semibold text-sm text-charcoal">
                        {m.monthLabel}
                      </span>
                      {m.monthKey === currentMonthKey && (
                        <Badge variant="outline" className="text-[10px] bg-white text-sage-800 border-sage-300">
                          Bulan Berjalan
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-charcoal-muted">Saldo Awal</span>
                        <span className="font-medium text-charcoal tabular-nums">
                          {formatRupiah(m.openingBalance)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-muted">Pemasukan</span>
                        <span className="font-medium text-emerald-700 tabular-nums">
                          {formatRupiah(m.income)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-muted">Pengeluaran</span>
                        <span className="font-medium text-rose-700 tabular-nums">
                          {formatRupiah(m.expense)}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-warm-200">
                        <span className="font-semibold text-charcoal">Saldo Akhir</span>
                        <span className="font-bold text-charcoal tabular-nums">
                          {formatRupiah(m.closingBalance)}
                        </span>
                      </div>
                      <div className="text-[11px] text-charcoal-muted">
                        {m.transactionCount} transaksi efektif
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 flex-1 bg-white"
                        onClick={() => {
                          setMonthFilter(m.monthKey)
                          setActiveTab('transactions')
                        }}
                      >
                        Buka Transaksi
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 bg-white"
                        title={`Ekspor laporan CSV ${m.monthLabel}`}
                        onClick={() => {
                          const csv = generateMonthlyFinanceCSV({
                            monthSummary: m,
                            categories,
                            membersById,
                          })
                          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
                          const url = URL.createObjectURL(blob)
                          const a = document.createElement('a')
                          a.href = url
                          a.download = `laporan-keuangan-${m.monthKey}.csv`
                          a.click()
                          URL.revokeObjectURL(url)
                        }}
                      >
                        <Download className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-warm-300 bg-white">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-warm-200 pb-4">
              <div>
                <div className="text-xs font-semibold text-sage-700 uppercase tracking-wider">
                  <span>Rekap Periode & Kategori</span>
                </div>
                <h2 className="text-base font-serif font-semibold text-charcoal mt-1">
                  {activeRecapRange.label}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {PERIOD_MODES.map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setRecapMode(mode.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      recapMode === mode.value
                        ? 'bg-sage-700 text-white border-sage-700'
                        : 'bg-white text-charcoal border-warm-300 hover:bg-warm-50'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}

                {recapMode === 'custom' ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="date"
                      aria-label="Rekap dari tanggal"
                      value={recapCustomStart}
                      onChange={(e) => setRecapCustomStart(e.target.value)}
                      className="h-8 text-xs w-36"
                    />
                    <span className="text-xs text-charcoal-muted">s.d.</span>
                    <Input
                      type="date"
                      aria-label="Rekap sampai tanggal"
                      value={recapCustomEnd}
                      onChange={(e) => setRecapCustomEnd(e.target.value)}
                      className="h-8 text-xs w-36"
                    />
                  </div>
                ) : (
                  <Input
                    type="date"
                    aria-label="Tanggal acuan rekap"
                    value={recapAnchorDate}
                    onChange={(e) => setRecapAnchorDate(e.target.value)}
                    className="h-8 text-xs w-36"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-warm-200 bg-warm-50/70 p-3.5">
                <div className="text-[11px] text-charcoal-muted">Pemasukan Periode</div>
                <div className="text-base font-semibold text-emerald-800 mt-1">
                  {formatRupiah(summary.periodIncome)}
                </div>
              </div>
              <div className="rounded-lg border border-warm-200 bg-warm-50/70 p-3.5">
                <div className="text-[11px] text-charcoal-muted">Pengeluaran Periode</div>
                <div className="text-base font-semibold text-charcoal mt-1">
                  {formatRupiah(summary.periodExpense)}
                </div>
              </div>
              <div className="rounded-lg border border-warm-200 bg-warm-50/70 p-3.5">
                <div className="text-[11px] text-charcoal-muted">Selisih Periode</div>
                <div
                  className={`text-base font-semibold mt-1 ${
                    summary.periodDifference < 0 ? 'text-rose-700' : 'text-sage-800'
                  }`}
                >
                  {formatRupiah(summary.periodDifference)}
                </div>
              </div>
              <div className="rounded-lg border border-warm-200 bg-warm-50/70 p-3.5">
                <div className="text-[11px] text-charcoal-muted">Saldo s.d. Akhir Periode</div>
                <div className="text-base font-semibold text-charcoal mt-1">
                  {formatRupiah(summary.cumulativeBalanceThroughEnd)}
                </div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-charcoal">Rincian Per Kategori (Periode Terpilih)</span>
                <span className="text-[11px] text-charcoal-muted">
                  Dihitung dari {summary.periodEffectiveCount} transaksi efektif (tanpa saldo awal eksternal)
                </span>
              </div>

              {summary.categoryBreakdown.length === 0 ? (
                <div className="rounded-lg border border-dashed border-warm-300 p-4 text-center text-xs text-charcoal-muted">
                  Belum ada transaksi efektif pada periode {activeRecapRange.label}.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {summary.categoryBreakdown.map((item) => (
                    <div
                      key={`${item.type}-${item.categoryId ?? 'none'}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-warm-200 bg-white px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-charcoal truncate">
                          {item.categoryName}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-charcoal-muted">
                          <Badge variant={item.type === 'income' ? 'success' : 'secondary'}>
                            {item.type === 'income' ? 'Masuk' : 'Keluar'}
                          </Badge>
                          <span>{item.transactionCount} transaksi</span>
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-charcoal shrink-0">
                        {formatRupiah(item.totalAmount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        </div>
      )}

      {/* Modals for Bendahara / Super Admin */}
      {canManageFinance && (
        <>
          <FinanceTransactionModal
            open={txModalOpen}
            onClose={() => setTxModalOpen(false)}
            categories={categories}
            onOpenCategoryManager={() => setCatModalOpen(true)}
            activeBookId={activeBook?.id || null}
          />
          <FinanceImportModal
            open={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            categories={categories}
            workPrograms={workPrograms}
            existingTransactions={scopedTransactions}
            activeBookId={activeBook?.id || null}
          />
          <FinanceCategoryModal
            open={catModalOpen}
            onClose={() => setCatModalOpen(false)}
            categories={categories}
            transactions={scopedTransactions}
          />
          <FinanceReversalModal
            transaction={reversalTarget}
            onClose={() => setReversalTarget(null)}
          />
          <FinanceReclassifyModal
            open={Boolean(reclassifyTarget)}
            onClose={() => setReclassifyTarget(null)}
            transaction={reclassifyTarget}
            categories={categories}
            workPrograms={workPrograms}
          />
        </>
      )}

      {canRequestReset && (
        <FinanceResetModal
          open={resetModalOpen}
          onClose={() => setResetModalOpen(false)}
          currentTransactionCount={summary.allTimeEffectiveCount}
          currentTotalIncome={summary.allTimeIncome}
          currentTotalExpense={summary.allTimeExpense}
          currentCashBalance={summary.cashBalance}
          onSubmitRequest={async (reason, idempotencyKey) => {
            await requestFinanceReset({ reason, idempotencyKey })
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] }),
              queryClient.invalidateQueries({ queryKey: ['workspace', 'finance-reset-precheck'] }),
            ])
            toast({
              title: 'Pengajuan Reset Keuangan Terkirim',
              description:
                'Menunggu persetujuan Ketua serta pihak Admin/Bendahara selain pengaju.',
              variant: 'success',
            })
          }}
        />
      )}
    </div>
  )
}
