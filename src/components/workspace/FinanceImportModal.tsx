import React, { useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toast'
import { formatRupiah } from '@/lib/finance'
import {
  importFinanceTransactionsBatch,
  type FinanceBatchImportResult,
} from '@/services/financeApi'
import {
  buildCommitRowsFromPreview,
  downloadFinanceImportTemplate,
  parseAndValidateFinanceFile,
  revalidateFinanceImportRows,
  summarizeFinanceImportRows,
  type FinanceImportParsedRow,
  type FinanceImportParseResult,
  type FinanceWorkProgramOption,
} from '@/services/financeSpreadsheet'
import type {
  FinanceCategory,
  FinanceTransaction,
  FinanceTransactionType,
} from '@/types/database'

interface FinanceImportModalProps {
  open: boolean
  onClose: () => void
  categories: FinanceCategory[]
  workPrograms: FinanceWorkProgramOption[]
  existingTransactions: FinanceTransaction[]
  activeBookId: string | null
}

type ModalStep = 'upload' | 'preview' | 'result'

export const FinanceImportModal: React.FC<FinanceImportModalProps> = ({
  open,
  onClose,
  categories,
  workPrograms,
  existingTransactions,
  activeBookId,
}) => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState<ModalStep>('upload')
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [parseResult, setParseResult] = useState<FinanceImportParseResult | null>(null)
  const [allowDuplicates, setAllowDuplicates] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'all' | 'valid' | 'duplicate' | 'invalid'>('all')
  const [importResult, setImportResult] = useState<{
    batch: FinanceBatchImportResult
    skippedCount: number
  } | null>(null)

  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_active),
    [categories]
  )

  const importContext = useMemo(
    () => ({
      categories,
      workPrograms,
      existingTransactions,
    }),
    [categories, workPrograms, existingTransactions]
  )

  if (!open) return null

  const resetState = () => {
    setStep('upload')
    setParsing(false)
    setImporting(false)
    setParseError(null)
    setParseResult(null)
    setAllowDuplicates(false)
    setStatusFilter('all')
    setImportResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleClose = () => {
    if (importing) return
    resetState()
    onClose()
  }

  const handleFileChange = async (file: File | null) => {
    if (!file) return
    setParseError(null)
    setParsing(true)
    try {
      const result = await parseAndValidateFinanceFile(file, importContext)
      setParseResult(result)
      setAllowDuplicates(false)
      setStatusFilter('all')
      setStep('preview')
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membaca file.')
    } finally {
      setParsing(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const updateRowAndRevalidate = (
    rowNumber: number,
    updater: (row: FinanceImportParsedRow) => FinanceImportParsedRow
  ) => {
    if (!parseResult) return
    const nextRows = parseResult.rows.map((r) => (r.rowNumber === rowNumber ? updater(r) : r))
    const revalidated = revalidateFinanceImportRows(nextRows, importContext)
    setParseResult(
      summarizeFinanceImportRows(parseResult.fileName, parseResult.fileFormat, revalidated)
    )
  }

  const handleBulkCategoryMap = (
    rawName: string,
    txType: FinanceTransactionType | '',
    targetCategoryId: string
  ) => {
    if (!parseResult || !targetCategoryId) return
    const targetCat = activeCategories.find((c) => c.id === targetCategoryId)
    if (!targetCat) return

    const normRaw = rawName.trim().toLowerCase()
    const nextRows = parseResult.rows.map((r) => {
      if (
        r.categoryNameRaw.trim().toLowerCase() === normRaw &&
        (txType === '' || r.type === txType)
      ) {
        return {
          ...r,
          categoryId: targetCat.id,
          categoryNameRaw: targetCat.name,
        }
      }
      return r
    })
    const revalidated = revalidateFinanceImportRows(nextRows, importContext)
    setParseResult(
      summarizeFinanceImportRows(parseResult.fileName, parseResult.fileFormat, revalidated)
    )
  }

  const readyRows = parseResult
    ? buildCommitRowsFromPreview(parseResult.rows, categories, allowDuplicates)
    : []

  const filteredPreviewRows = parseResult
    ? parseResult.rows.filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
    : []

  const handleConfirmImport = async () => {
    if (!parseResult || readyRows.length === 0 || importing) return
    setImporting(true)
    try {
      const batch = await importFinanceTransactionsBatch({
        rows: readyRows,
        activeBookId,
      })

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'dashboard'] }),
      ])

      const skippedCount = parseResult.totalRows - batch.imported_count
      setImportResult({ batch, skippedCount })
      setStep('result')
      toast({
        title: 'Impor Transaksi Berhasil',
        description: `${batch.imported_count} transaksi berhasil disimpan ke buku kas.`,
        variant: 'success',
      })
    } catch (err) {
      toast({
        title: 'Impor Transaksi Gagal',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan data.',
        variant: 'error',
      })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/50 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="finance-import-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-warm-300 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-warm-200 px-5 py-4 bg-warm-50/70 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-sage-700" />
              <h2
                id="finance-import-title"
                className="text-base sm:text-lg font-serif font-semibold text-charcoal"
              >
                Impor Transaksi Keuangan (CSV / Excel)
              </h2>
            </div>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Unggah file, periksa hasil validasi, dan konfirmasi sebelum transaksi disimpan ke buku kas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            aria-label="Tutup modal impor"
            className="rounded-lg p-1.5 text-charcoal-muted hover:bg-warm-200/70 hover:text-charcoal transition-colors disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {step === 'upload' && (
            <>
              {/* Template Download Banner */}
              <div className="rounded-xl border border-sage-200 bg-sage-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-semibold text-charcoal">
                    1. Unduh Template Resmi
                  </h3>
                  <p className="text-xs text-charcoal-muted leading-relaxed">
                    Gunakan template agar nama kolom, format tanggal (<code className="font-mono text-[11px]">YYYY-MM-DD</code>), dan kategori sesuai dengan database KKN SPACE.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => downloadFinanceImportTemplate('xlsx', categories, workPrograms)}
                    className="text-xs gap-1.5 border-sage-300 bg-white text-sage-800 hover:bg-sage-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Template (.xlsx)</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => downloadFinanceImportTemplate('csv', categories, workPrograms)}
                    className="text-xs gap-1.5 bg-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Template (.csv)</span>
                  </Button>
                </div>
              </div>

              {/* File Picker */}
              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-semibold text-charcoal">
                  2. Pilih File CSV atau Excel (.xlsx)
                </h3>
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const dropped = e.dataTransfer.files?.[0] ?? null
                    void handleFileChange(dropped)
                  }}
                  className="rounded-xl border-2 border-dashed border-warm-300 bg-warm-50/50 hover:border-sage-400 hover:bg-sage-50/30 transition-colors p-8 text-center space-y-3"
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-sage-700">
                    {parsing ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Upload className="h-5 w-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-charcoal">
                      {parsing ? 'Membaca dan memvalidasi file...' : 'Seret file ke sini atau klik tombol di bawah'}
                    </p>
                    <p className="text-xs text-charcoal-muted">
                      Mendukung <span className="font-medium">.csv</span> dan <span className="font-medium">.xlsx</span> · Maksimal 5 MB · Maksimal 500 baris per impor
                    </p>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                      className="hidden"
                      aria-label="Pilih file impor keuangan"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={parsing}
                      onClick={() => fileInputRef.current?.click()}
                      className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Pilih File</span>
                    </Button>
                  </div>
                </div>

                {parseError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{parseError}</span>
                  </div>
                )}
              </div>

              {/* Column Reference */}
              <div className="rounded-xl border border-warm-200 bg-white p-4 space-y-2">
                <p className="text-xs font-semibold text-charcoal">Kolom yang Didukung</p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { name: 'tanggal_transaksi', req: true },
                    { name: 'jenis_transaksi', req: true },
                    { name: 'nominal', req: true },
                    { name: 'kategori', req: true },
                    { name: 'deskripsi', req: true },
                    { name: 'penerima_vendor', req: false },
                    { name: 'tujuan_penggunaan', req: false },
                    { name: 'program_kerja', req: false },
                  ].map((col) => (
                    <span
                      key={col.name}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono ${
                        col.req
                          ? 'border-sage-200 bg-sage-50 text-sage-900'
                          : 'border-warm-200 bg-warm-50 text-charcoal-muted'
                      }`}
                    >
                      {col.name}
                      {col.req && <span className="text-rose-600">*</span>}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-charcoal-muted">
                  Keamanan ledger: sel berisi formula Excel (<code className="font-mono">=SUM(...)</code>) ditolak otomatis. Transaksi duplikat dideteksi sebelum disimpan.
                </p>
              </div>
            </>
          )}

          {step === 'preview' && parseResult && (
            <>
              {/* Summary Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-warm-200 bg-warm-50/70 p-3">
                  <div className="text-[11px] text-charcoal-muted">Total Baris</div>
                  <div className="text-lg font-semibold text-charcoal">{parseResult.totalRows}</div>
                  <div className="text-[10px] text-charcoal-muted truncate">{parseResult.fileName}</div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="text-[11px] text-emerald-800">Valid Siap Impor</div>
                  <div className="text-lg font-semibold text-emerald-900">{parseResult.validCount}</div>
                  <div className="text-[10px] text-emerald-700">Lolos semua validasi</div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                  <div className="text-[11px] text-amber-800">Terdeteksi Duplikat</div>
                  <div className="text-lg font-semibold text-amber-900">{parseResult.duplicateCount}</div>
                  <div className="text-[10px] text-amber-700">Butuh konfirmasi eksplisit</div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                  <div className="text-[11px] text-rose-800">Perlu Perbaikan</div>
                  <div className="text-lg font-semibold text-rose-900">{parseResult.invalidCount}</div>
                  <div className="text-[10px] text-rose-700">Akan dilewati jika tidak diperbaiki</div>
                </div>
              </div>

              {/* Bulk Category Mapping Helper */}
              {parseResult.unmappedCategories.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-xs font-semibold text-amber-950">
                        Kategori Tidak Ditemukan di Database
                      </h3>
                      <p className="text-[11px] text-amber-900">
                        Petakan nama kategori berikut ke kategori aktif agar seluruh baris terkait langsung valid.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {parseResult.unmappedCategories.map((item) => {
                      const matchingCats = activeCategories.filter((c) =>
                        item.type ? c.type === item.type : true
                      )
                      return (
                        <div
                          key={`${item.type}-${item.rawName}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-medium text-charcoal block truncate">
                              &ldquo;{item.rawName}&rdquo;
                            </span>
                            <span className="text-[10px] text-charcoal-muted">
                              {item.type === 'income'
                                ? 'Pemasukan'
                                : item.type === 'expense'
                                  ? 'Pengeluaran'
                                  : 'Jenis belum valid'}
                            </span>
                          </div>
                          <select
                            aria-label={`Petakan kategori ${item.rawName}`}
                            defaultValue=""
                            onChange={(e) =>
                              handleBulkCategoryMap(item.rawName, item.type, e.target.value)
                            }
                            className="h-8 rounded-md border border-warm-300 bg-white px-2 text-xs text-charcoal max-w-[180px]"
                          >
                            <option value="">Pilih kategori...</option>
                            {matchingCats.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Duplicate Confirmation */}
              {parseResult.duplicateCount > 0 && (
                <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/40 px-3.5 py-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDuplicates}
                    onChange={(e) => setAllowDuplicates(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-sage-700 focus:ring-sage-500"
                  />
                  <span className="text-xs text-charcoal leading-relaxed">
                    <span className="font-semibold">Izinkan impor {parseResult.duplicateCount} baris duplikat.</span>{' '}
                    Secara default baris yang identik dengan buku kas atau baris lain di file akan dilewati agar tidak terjadi pencatatan ganda.
                  </span>
                </label>
              )}

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all', label: `Semua (${parseResult.totalRows})` },
                      { key: 'valid', label: `Valid (${parseResult.validCount})` },
                      { key: 'duplicate', label: `Duplikat (${parseResult.duplicateCount})` },
                      { key: 'invalid', label: `Perlu Perbaikan (${parseResult.invalidCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        statusFilter === tab.key
                          ? 'bg-sage-700 text-white'
                          : 'bg-warm-100 text-charcoal hover:bg-warm-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-charcoal-muted">
                  Anda dapat mengedit langsung sel yang salah pada tabel di bawah.
                </span>
              </div>

              {/* Editable Preview Table */}
              <div className="rounded-xl border border-warm-200 overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-warm-50 border-b border-warm-200 text-[11px] font-semibold text-charcoal-muted uppercase tracking-wider">
                      <th className="px-2.5 py-2 w-12">Baris</th>
                      <th className="px-2.5 py-2 w-28">Status</th>
                      <th className="px-2.5 py-2 w-32">Tanggal</th>
                      <th className="px-2.5 py-2 w-28">Jenis</th>
                      <th className="px-2.5 py-2 w-32">Nominal (Rp)</th>
                      <th className="px-2.5 py-2 w-44">Kategori</th>
                      <th className="px-2.5 py-2">Deskripsi & Catatan</th>
                      <th className="px-2.5 py-2 w-40">Program Kerja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-warm-200 text-xs">
                    {filteredPreviewRows.map((row) => {
                      const typeCategories = activeCategories.filter((c) =>
                        row.type ? c.type === row.type : true
                      )
                      return (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.status === 'invalid'
                              ? 'bg-rose-50/40'
                              : row.status === 'duplicate'
                                ? 'bg-amber-50/40'
                                : 'bg-white'
                          }
                        >
                          <td className="px-2.5 py-2 font-mono text-[11px] text-charcoal-muted align-top">
                            #{row.rowNumber}
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            {row.status === 'valid' ? (
                              <Badge variant="success" className="text-[10px]">
                                Valid
                              </Badge>
                            ) : row.status === 'duplicate' ? (
                              <Badge variant="warning" className="text-[10px]">
                                Duplikat
                              </Badge>
                            ) : (
                              <Badge variant="destructive" className="text-[10px]">
                                Error
                              </Badge>
                            )}
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            <input
                              type="date"
                              value={/^\d{4}-\d{2}-\d{2}$/.test(row.transactionDate) ? row.transactionDate : ''}
                              onChange={(e) =>
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  transactionDate: e.target.value,
                                  hasFormulaCell: false,
                                  formulaColumns: [],
                                }))
                              }
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs"
                            />
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            <select
                              value={row.type}
                              onChange={(e) =>
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  type: e.target.value as FinanceTransactionType | '',
                                  typeRaw: e.target.value,
                                  categoryId: null,
                                  hasFormulaCell: false,
                                  formulaColumns: [],
                                }))
                              }
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs"
                            >
                              <option value="">-- Pilih --</option>
                              <option value="income">Pemasukan</option>
                              <option value="expense">Pengeluaran</option>
                            </select>
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={row.amount ?? ''}
                              onChange={(e) => {
                                const val = e.target.value
                                const num = val ? Number(val) : null
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  amount: num !== null && Number.isFinite(num) ? num : null,
                                  amountRaw: val,
                                  hasFormulaCell: false,
                                  formulaColumns: [],
                                }))
                              }}
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            <select
                              value={row.categoryId ?? ''}
                              onChange={(e) => {
                                const nextId = e.target.value || null
                                const matched = activeCategories.find((c) => c.id === nextId)
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  categoryId: nextId,
                                  categoryNameRaw: matched ? matched.name : r.categoryNameRaw,
                                }))
                              }}
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs"
                            >
                              <option value="">
                                {row.categoryNameRaw ? `Tidak cocok: ${row.categoryNameRaw}` : '-- Pilih --'}
                              </option>
                              {typeCategories.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2.5 py-2 align-top space-y-1">
                            <input
                              type="text"
                              value={row.description}
                              onChange={(e) =>
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  description: e.target.value,
                                  hasFormulaCell: false,
                                  formulaColumns: [],
                                }))
                              }
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs"
                            />
                            {(row.recipientOrVendor || row.spendingPurpose) && (
                              <div className="text-[10px] text-charcoal-muted truncate">
                                {[row.recipientOrVendor, row.spendingPurpose]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                            {row.errors.length > 0 && (
                              <ul className="space-y-0.5 text-[11px] text-rose-700">
                                {row.errors.map((err, i) => (
                                  <li key={i}>• {err}</li>
                                ))}
                              </ul>
                            )}
                            {row.duplicateReason && (
                              <p className="text-[11px] text-amber-800">• {row.duplicateReason}</p>
                            )}
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            <select
                              value={row.programId ?? ''}
                              onChange={(e) => {
                                const nextId = e.target.value || null
                                const matched = workPrograms.find((wp) => wp.id === nextId)
                                updateRowAndRevalidate(row.rowNumber, (r) => ({
                                  ...r,
                                  programId: nextId,
                                  programNameRaw: matched ? matched.title : '',
                                }))
                              }}
                              className="w-full rounded border border-warm-300 bg-white px-1.5 py-1 text-xs"
                            >
                              <option value="">— Opsional —</option>
                              {workPrograms.map((wp) => (
                                <option key={wp.id} value={wp.id}>
                                  {wp.title}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {step === 'result' && importResult && (
            <div className="py-6 max-w-lg mx-auto text-center space-y-5">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-serif font-semibold text-charcoal">
                  Impor Transaksi Selesai
                </h3>
                <p className="text-xs text-charcoal-muted">
                  Seluruh transaksi valid telah dicatat ke buku kas utama dan direkam dalam audit log.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <div className="text-[11px] text-emerald-800">Berhasil Diimpor</div>
                  <div className="text-xl font-semibold text-emerald-900">
                    {importResult.batch.imported_count} transaksi
                  </div>
                </div>
                <div className="rounded-xl border border-warm-200 bg-warm-50 p-3.5">
                  <div className="text-[11px] text-charcoal-muted">Dilewati</div>
                  <div className="text-xl font-semibold text-charcoal">
                    {importResult.skippedCount} baris
                  </div>
                </div>
                <div className="rounded-xl border border-warm-200 bg-white p-3.5">
                  <div className="text-[11px] text-charcoal-muted">Total Pemasukan Diimpor</div>
                  <div className="text-sm font-semibold text-emerald-700 tabular-nums">
                    {formatRupiah(importResult.batch.total_income)}
                  </div>
                </div>
                <div className="rounded-xl border border-warm-200 bg-white p-3.5">
                  <div className="text-[11px] text-charcoal-muted">Total Pengeluaran Diimpor</div>
                  <div className="text-sm font-semibold text-charcoal tabular-nums">
                    {formatRupiah(importResult.batch.total_expense)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-warm-200 px-5 py-3.5 bg-warm-50/70 shrink-0">
          {step === 'upload' && (
            <>
              <span className="text-[11px] text-charcoal-muted">
                Transaksi tidak langsung disimpan sebelum Anda mengonfirmasi preview.
              </span>
              <Button type="button" variant="outline" size="sm" onClick={handleClose} className="text-xs">
                Batal
              </Button>
            </>
          )}

          {step === 'preview' && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={importing}
                onClick={resetState}
                className="text-xs"
              >
                Ganti File
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={importing}
                  onClick={handleClose}
                  className="text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={importing || readyRows.length === 0}
                  onClick={handleConfirmImport}
                  className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
                >
                  {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {importing
                      ? 'Menyimpan Transaksi...'
                      : `Konfirmasi & Impor (${readyRows.length} Transaksi)`}
                  </span>
                </Button>
              </div>
            </>
          )}

          {step === 'result' && (
            <div className="w-full flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleClose}
                className="bg-sage-700 hover:bg-sage-800 text-white text-xs"
              >
                Selesai & Tutup
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
