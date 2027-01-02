import * as XLSX from 'xlsx'
import {
  computeFinanceSummaryAndRecap,
  formatMonthYearId,
  isValidIsoDate,
  KKN_TIMEZONE,
} from '@/lib/finance'
import type {
  FinanceCategory,
  FinanceTransaction,
  FinanceTransactionType,
  WorkspaceMemberSummary,
} from '@/types/database'

export const MAX_FINANCE_IMPORT_FILE_BYTES = 5 * 1024 * 1024 // 5 MB
export const MAX_FINANCE_IMPORT_ROWS = 500
export const MAX_FINANCE_AMOUNT = 999_999_999_999

export interface FinanceWorkProgramOption {
  id: string
  title: string
}

export interface FinanceExportContext {
  transactions: FinanceTransaction[]
  categories: FinanceCategory[]
  workPrograms: FinanceWorkProgramOption[]
  membersById: Record<string, WorkspaceMemberSummary>
  periodLabel: string
  periodFileSlug: string
  scopeLabel: string
  bookName?: string
}

export interface FinanceExportRowData {
  transactionNumber: string
  transactionDate: string
  typeLabel: 'Pemasukan' | 'Pengeluaran'
  amount: number
  categoryName: string
  description: string
  recipientOrVendor: string
  spendingPurpose: string
  workProgramTitle: string
  recordedByName: string
  recordedAtLabel: string
}

export interface FinanceImportContext {
  categories: FinanceCategory[]
  workPrograms: FinanceWorkProgramOption[]
  existingTransactions: FinanceTransaction[]
}

export interface FinanceImportParsedRow {
  rowNumber: number
  transactionDate: string
  type: FinanceTransactionType | ''
  typeRaw: string
  amount: number | null
  amountRaw: string
  categoryNameRaw: string
  categoryId: string | null
  description: string
  recipientOrVendor: string
  spendingPurpose: string
  programNameRaw: string
  programId: string | null
  hasFormulaCell: boolean
  formulaColumns: string[]
  errors: string[]
  needsCategoryMapping: boolean
  isDuplicate: boolean
  duplicateSource: 'database' | 'file' | null
  duplicateReason: string | null
  status: 'valid' | 'duplicate' | 'invalid'
}

export interface FinanceImportParseResult {
  fileName: string
  fileFormat: 'csv' | 'xlsx'
  rows: FinanceImportParsedRow[]
  totalRows: number
  validCount: number
  duplicateCount: number
  invalidCount: number
  unmappedCategories: Array<{ rawName: string; type: FinanceTransactionType | '' }>
}

export interface FinanceImportCommitRow {
  transaction_date: string
  type: FinanceTransactionType
  amount: number
  category_id: string
  category_name_snapshot: string
  description: string
  recipient_or_vendor: string | null
  spending_purpose: string | null
  program_id: string | null
}

const REQUIRED_TEMPLATE_HEADERS = [
  'tanggal_transaksi',
  'jenis_transaksi',
  'nominal',
  'kategori',
  'deskripsi',
] as const

export const FINANCE_TEMPLATE_COLUMNS = [
  'tanggal_transaksi',
  'jenis_transaksi',
  'nominal',
  'kategori',
  'deskripsi',
  'penerima_vendor',
  'tujuan_penggunaan',
  'program_kerja',
] as const

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function sanitizeSpreadsheetText(value: string): string {
  const trimmed = value ?? ''
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`
  }
  return trimmed
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }
  const safe = sanitizeSpreadsheetText(String(value))
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

function formatRecordedAtWita(isoString: string): string {
  if (!isoString) return '-'
  const dt = new Date(isoString)
  if (Number.isNaN(dt.getTime())) return isoString
  const datePart = new Intl.DateTimeFormat('en-CA', { timeZone: KKN_TIMEZONE }).format(dt)
  const timePart = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: KKN_TIMEZONE,
  }).format(dt)
  return `${datePart} ${timePart} WITA`
}

export function buildFinanceReportFileName(
  ext: 'csv' | 'xlsx',
  periodFileSlug: string
): string {
  const cleanSlug = periodFileSlug
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const suffix = cleanSlug || 'Semua_Periode'
  return `Laporan_Keuangan_KKN_${suffix}.${ext}`
}

export function buildFinancePeriodSlug(params: {
  monthFilter: string
  startDateFilter: string
  endDateFilter: string
  scope: 'filtered' | 'all'
}): string {
  if (params.scope === 'all') {
    return 'Semua_Periode'
  }
  if (params.monthFilter !== 'all') {
    return formatMonthYearId(params.monthFilter).replace(/\s+/g, '_')
  }
  if (params.startDateFilter && params.endDateFilter) {
    return `${params.startDateFilter}_sd_${params.endDateFilter}`
  }
  if (params.startDateFilter) {
    return `Mulai_${params.startDateFilter}`
  }
  if (params.endDateFilter) {
    return `Sampai_${params.endDateFilter}`
  }
  return 'Terfilter'
}

export function buildFinanceExportRows(ctx: FinanceExportContext): FinanceExportRowData[] {
  const categoryMap = new Map(ctx.categories.map((c) => [c.id, c.name]))
  const programMap = new Map(ctx.workPrograms.map((p) => [p.id, p.title]))

  return ctx.transactions.map((tx) => {
    const txCode = `TRX-${tx.id.slice(0, 8).toUpperCase()}`
    const categoryName =
      (tx.category_id ? categoryMap.get(tx.category_id) : null) ||
      tx.category_name_snapshot ||
      'Tanpa Kategori'
    const programTitle = tx.program_id ? programMap.get(tx.program_id) || '-' : '-'
    const recordedByName = ctx.membersById[tx.recorded_by]?.full_name || '-'
    const numericAmount = Number(tx.amount)

    return {
      transactionNumber: txCode,
      transactionDate: tx.transaction_date,
      typeLabel: tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      amount: Number.isFinite(numericAmount) ? numericAmount : 0,
      categoryName,
      description: tx.description || '-',
      recipientOrVendor: tx.recipient_or_vendor?.trim() || '-',
      spendingPurpose: tx.spending_purpose?.trim() || '-',
      workProgramTitle: programTitle,
      recordedByName,
      recordedAtLabel: formatRecordedAtWita(tx.created_at),
    }
  })
}

export function buildFinanceCsvString(ctx: FinanceExportContext): string {
  const rows = buildFinanceExportRows(ctx)
  const headers = [
    'Nomor Transaksi',
    'Tanggal Transaksi',
    'Jenis Transaksi',
    'Nominal (Rupiah)',
    'Kategori',
    'Deskripsi',
    'Penerima / Toko / Vendor',
    'Tujuan Penggunaan Dana',
    'Program Kerja Terkait',
    'Dicatat Oleh',
    'Waktu Pencatatan',
  ]

  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((r) =>
      [
        escapeCsvCell(r.transactionNumber),
        escapeCsvCell(r.transactionDate),
        escapeCsvCell(r.typeLabel),
        escapeCsvCell(r.amount),
        escapeCsvCell(r.categoryName),
        escapeCsvCell(r.description),
        escapeCsvCell(r.recipientOrVendor),
        escapeCsvCell(r.spendingPurpose),
        escapeCsvCell(r.workProgramTitle),
        escapeCsvCell(r.recordedByName),
        escapeCsvCell(r.recordedAtLabel),
      ].join(',')
    ),
  ]

  return `\uFEFF${lines.join('\r\n')}`
}

export function exportFinanceToCsv(ctx: FinanceExportContext): string {
  const csv = buildFinanceCsvString(ctx)
  const fileName = buildFinanceReportFileName('csv', ctx.periodFileSlug)
  triggerBrowserDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), fileName)
  return fileName
}

export function buildFinanceExcelWorkbook(ctx: FinanceExportContext): XLSX.WorkBook {
  const rows = buildFinanceExportRows(ctx)
  const summary = computeFinanceSummaryAndRecap(ctx.transactions, ctx.categories, {
    startDate: '1970-01-01',
    endDate: '2999-12-31',
  })

  const wb = XLSX.utils.book_new()

  // Sheet 1: Ringkasan Keuangan
  const generatedAt = formatRecordedAtWita(new Date().toISOString())
  const summaryRows: Array<Array<string | number>> = [
    ['LAPORAN KEUANGAN KKN DESA PRINGGASELA SELATAN'],
    ['Universitas Mataram · Periode 2026–2027'],
    [],
    ['Informasi Laporan', 'Keterangan'],
    ['Buku Kas', ctx.bookName || 'Buku Kas Utama KKN'],
    ['Periode', ctx.periodLabel],
    ['Cakupan Data', ctx.scopeLabel],
    ['Waktu Ekspor', generatedAt],
    ['Jumlah Transaksi Efektif', summary.allTimeEffectiveCount],
    ['Total Entri (Termasuk Pembalik)', summary.allTimeTotalCount],
    [],
    ['Ringkasan Saldo', 'Nominal (Rupiah)'],
    ['Total Pemasukan', summary.allTimeIncome],
    ['Total Pengeluaran', summary.allTimeExpense],
    ['Saldo Akhir', summary.cashBalance],
  ]

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows)
  wsSummary['!cols'] = [{ wch: 34 }, { wch: 36 }]
  for (const cellRef of ['B13', 'B14', 'B15']) {
    const cell = wsSummary[cellRef]
    if (cell && typeof cell.v === 'number') {
      cell.z = '#,##0'
    }
  }
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Keuangan')

  // Sheet 2: Daftar Transaksi
  const txHeaders = [
    'Nomor Transaksi',
    'Tanggal Transaksi',
    'Jenis Transaksi',
    'Nominal (Rupiah)',
    'Kategori',
    'Deskripsi',
    'Penerima / Toko / Vendor',
    'Tujuan Penggunaan Dana',
    'Program Kerja Terkait',
    'Dicatat Oleh',
    'Waktu Pencatatan',
  ]
  const txAoA: Array<Array<string | number>> = [
    txHeaders,
    ...rows.map((r) => [
      sanitizeSpreadsheetText(r.transactionNumber),
      r.transactionDate,
      r.typeLabel,
      r.amount,
      sanitizeSpreadsheetText(r.categoryName),
      sanitizeSpreadsheetText(r.description),
      sanitizeSpreadsheetText(r.recipientOrVendor),
      sanitizeSpreadsheetText(r.spendingPurpose),
      sanitizeSpreadsheetText(r.workProgramTitle),
      sanitizeSpreadsheetText(r.recordedByName),
      r.recordedAtLabel,
    ]),
  ]

  const wsTx = XLSX.utils.aoa_to_sheet(txAoA)
  wsTx['!cols'] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
    { wch: 24 },
    { wch: 38 },
    { wch: 24 },
    { wch: 28 },
    { wch: 26 },
    { wch: 22 },
    { wch: 22 },
  ]
  for (let rowIdx = 2; rowIdx <= rows.length + 1; rowIdx++) {
    const amountCell = wsTx[`D${rowIdx}`]
    if (amountCell && typeof amountCell.v === 'number') {
      amountCell.z = '#,##0'
    }
  }
  XLSX.utils.book_append_sheet(wb, wsTx, 'Daftar Transaksi')

  // Sheet 3: Rekap Kategori
  const categoryHeaders = [
    'Kategori',
    'Jenis Transaksi',
    'Jumlah Transaksi',
    'Total Nominal (Rupiah)',
    'Persentase (%)',
  ]
  const categoryRows: Array<Array<string | number>> = [
    categoryHeaders,
    ...summary.categoryBreakdown.map((item) => {
      const denom = item.type === 'income' ? summary.allTimeIncome : summary.allTimeExpense
      const pct = denom > 0 ? Number(((item.totalAmount / denom) * 100).toFixed(2)) : 0
      return [
        sanitizeSpreadsheetText(item.categoryName),
        item.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        item.transactionCount,
        item.totalAmount,
        pct,
      ]
    }),
  ]

  const wsCat = XLSX.utils.aoa_to_sheet(categoryRows)
  wsCat['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 22 }, { wch: 16 }]
  for (let rowIdx = 2; rowIdx <= summary.categoryBreakdown.length + 1; rowIdx++) {
    const totalCell = wsCat[`D${rowIdx}`]
    if (totalCell && typeof totalCell.v === 'number') {
      totalCell.z = '#,##0'
    }
  }
  XLSX.utils.book_append_sheet(wb, wsCat, 'Rekap Kategori')

  return wb
}

export function exportFinanceToExcel(ctx: FinanceExportContext): string {
  const wb = buildFinanceExcelWorkbook(ctx)
  const fileName = buildFinanceReportFileName('xlsx', ctx.periodFileSlug)
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  triggerBrowserDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName
  )
  return fileName
}

export function buildFinanceTemplateRows(
  categories: FinanceCategory[]
): Array<Array<string | number>> {
  const activeIncome = categories.find((c) => c.is_active && c.type === 'income')?.name || 'Iuran Wajib'
  const activeExpense =
    categories.find((c) => c.is_active && c.type === 'expense')?.name || 'Barang Kebutuhan posko'

  return [
    [...FINANCE_TEMPLATE_COLUMNS],
    [
      '2027-01-02',
      'pemasukan',
      500000,
      activeIncome,
      'Iuran anggota',
      'Bendahara KKN',
      'Kas operasional kelompok',
      '',
    ],
    [
      '2027-01-03',
      'pengeluaran',
      150000,
      activeExpense,
      'Pembelian kebutuhan posko',
      'Toko Sumber Jaya',
      'Kebutuhan logistik posko',
      '',
    ],
  ]
}

export function buildFinanceTemplateWorkbook(
  categories: FinanceCategory[],
  workPrograms: FinanceWorkProgramOption[]
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new()
  const templateRows = buildFinanceTemplateRows(categories)
  const wsTemplate = XLSX.utils.aoa_to_sheet(templateRows)
  wsTemplate['!cols'] = [
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 24 },
    { wch: 32 },
    { wch: 22 },
    { wch: 26 },
    { wch: 26 },
  ]
  XLSX.utils.book_append_sheet(wb, wsTemplate, 'Template Transaksi')

  const activeCategories = categories.filter((c) => c.is_active)
  const guideRows: Array<Array<string>> = [
    ['PANDUAN IMPOR KEUANGAN KKN SPACE', ''],
    ['Format tanggal_transaksi', 'YYYY-MM-DD (contoh: 2027-01-02)'],
    ['Format jenis_transaksi', 'pemasukan atau pengeluaran'],
    ['Format nominal', 'Angka positif tanpa formula (contoh: 500000)'],
    ['Format program_kerja', 'Opsional — boleh dikosongkan'],
    ['Catatan keamanan', 'Jangan gunakan formula Excel (=SUM, dll) pada sel data'],
    [],
    ['Kategori Aktif di Database', 'Jenis'],
    ...activeCategories.map((c) => [
      c.name,
      c.type === 'income' ? 'pemasukan' : 'pengeluaran',
    ]),
    [],
    ['Program Kerja Tersedia (Opsional)', 'ID'],
    ...workPrograms.map((wp) => [wp.title, wp.id]),
  ]

  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows)
  wsGuide['!cols'] = [{ wch: 36 }, { wch: 42 }]
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Referensi Kategori')

  return wb
}

export function downloadFinanceImportTemplate(
  format: 'xlsx' | 'csv',
  categories: FinanceCategory[],
  workPrograms: FinanceWorkProgramOption[]
): void {
  if (format === 'csv') {
    const rows = buildFinanceTemplateRows(categories)
    const csv = `\uFEFF${rows.map((r) => r.map((v) => escapeCsvCell(v)).join(',')).join('\r\n')}`
    triggerBrowserDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      'Template_Impor_Keuangan_KKN.csv'
    )
    return
  }

  const wb = buildFinanceTemplateWorkbook(categories, workPrograms)
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  triggerBrowserDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'Template_Impor_Keuangan_KKN.xlsx'
  )
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function normalizeDateInput(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return ''

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw)
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = String(parsed.y).padStart(4, '0')
      const m = String(parsed.m).padStart(2, '0')
      const d = String(parsed.d).padStart(2, '0')
      return `${y}-${m}-${d}`
    }
    return String(raw)
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = String(raw.getUTCFullYear()).padStart(4, '0')
    const m = String(raw.getUTCMonth() + 1).padStart(2, '0')
    const d = String(raw.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const text = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text
  }

  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0')
    const month = dmyMatch[2].padStart(2, '0')
    const year = dmyMatch[3]
    return `${year}-${month}-${day}`
  }

  return text
}

function parseTransactionType(raw: string): FinanceTransactionType | '' {
  const clean = raw.trim().toLowerCase()
  if (clean === 'pemasukan' || clean === 'income' || clean === 'masuk') return 'income'
  if (clean === 'pengeluaran' || clean === 'expense' || clean === 'keluar') return 'expense'
  return ''
}

function parseStrictPositiveAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0 || raw > MAX_FINANCE_AMOUNT) return null
    return Math.round(raw)
  }

  const text = String(raw ?? '').trim()
  if (!text) return null
  if (/^[=+\-@]/.test(text)) return null

  const stripped = text.replace(/^rp\.?\s*/i, '').replace(/\s+/g, '')
  // Reject anything containing letters or formula operators
  if (/[^0-9.,]/.test(stripped)) return null

  // Handle Indonesian thousand separator (500.000) or international (500,000)
  let normalized = stripped
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(stripped)) {
    normalized = stripped.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(stripped)) {
    normalized = stripped.replace(/,/g, '')
  } else if (/^\d+(,\d{1,2})$/.test(stripped)) {
    normalized = stripped.replace(',', '.')
  }

  const num = Number(normalized)
  if (!Number.isFinite(num) || num <= 0 || num > MAX_FINANCE_AMOUNT) return null
  return Math.round(num)
}

function buildDuplicateSignature(params: {
  transactionDate: string
  type: FinanceTransactionType
  amount: number
  description: string
}): string {
  return `${params.transactionDate}|${params.type}|${Math.round(params.amount)}|${normalizeKey(
    params.description
  )}`
}

export function revalidateFinanceImportRows(
  rows: FinanceImportParsedRow[],
  context: FinanceImportContext
): FinanceImportParseResult['rows'] {
  const activeCategories = context.categories.filter((c) => c.is_active)
  const categoryById = new Map(activeCategories.map((c) => [c.id, c]))
  const categoryByKey = new Map<string, FinanceCategory>()
  for (const cat of activeCategories) {
    categoryByKey.set(`${cat.type}|${normalizeKey(cat.name)}`, cat)
  }

  const programById = new Map(context.workPrograms.map((wp) => [wp.id, wp]))
  const programByTitle = new Map(
    context.workPrograms.map((wp) => [normalizeKey(wp.title), wp])
  )

  const existingSignatures = new Set<string>()
  for (const tx of context.existingTransactions) {
    if (tx.is_archived || tx.reversal_of_transaction_id) continue
    existingSignatures.add(
      buildDuplicateSignature({
        transactionDate: tx.transaction_date,
        type: tx.type,
        amount: Number(tx.amount),
        description: tx.description,
      })
    )
  }

  const seenInFile = new Map<string, number>()

  return rows.map((row) => {
    const errors: string[] = []
    let needsCategoryMapping = false

    if (row.hasFormulaCell) {
      errors.push(
        `Formula Excel tidak diizinkan (${row.formulaColumns.join(', ')}). Gunakan nilai statis.`
      )
    }

    const normalizedDate = normalizeDateInput(row.transactionDate)
    if (!normalizedDate || !isValidIsoDate(normalizedDate)) {
      errors.push('Tanggal transaksi tidak valid (gunakan format YYYY-MM-DD).')
    }

    const parsedType = row.type || parseTransactionType(row.typeRaw)
    if (!parsedType) {
      errors.push('Jenis transaksi harus pemasukan atau pengeluaran.')
    }

    const parsedAmount =
      row.amount !== null && Number.isFinite(row.amount) && row.amount > 0
        ? Math.round(row.amount)
        : parseStrictPositiveAmount(row.amountRaw)
    if (parsedAmount === null || parsedAmount <= 0 || parsedAmount > MAX_FINANCE_AMOUNT) {
      errors.push('Nominal harus berupa angka positif yang valid.')
    }

    const trimmedDesc = row.description.trim()
    if (trimmedDesc.length < 3) {
      errors.push('Deskripsi transaksi wajib diisi (minimal 3 karakter).')
    } else if (trimmedDesc.length > 300) {
      errors.push('Deskripsi maksimal 300 karakter.')
    }

    if (row.recipientOrVendor.trim().length > 150) {
      errors.push('Penerima / vendor maksimal 150 karakter.')
    }

    if (row.spendingPurpose.trim().length > 300) {
      errors.push('Tujuan penggunaan maksimal 300 karakter.')
    }

    let resolvedCategoryId: string | null = row.categoryId
    if (resolvedCategoryId) {
      const cat = categoryById.get(resolvedCategoryId)
      if (!cat || (parsedType && cat.type !== parsedType)) {
        resolvedCategoryId = null
      }
    }

    if (!resolvedCategoryId && parsedType && row.categoryNameRaw.trim()) {
      const matched = categoryByKey.get(`${parsedType}|${normalizeKey(row.categoryNameRaw)}`)
      if (matched) {
        resolvedCategoryId = matched.id
      }
    }

    if (!resolvedCategoryId) {
      if (!row.categoryNameRaw.trim()) {
        errors.push('Kategori wajib diisi.')
      } else {
        needsCategoryMapping = true
        errors.push(
          `Kategori "${row.categoryNameRaw.trim()}" tidak ditemukan di database. Petakan kategori sebelum impor.`
        )
      }
    }

    let resolvedProgramId: string | null = row.programId
    if (resolvedProgramId && !programById.has(resolvedProgramId)) {
      resolvedProgramId = null
    }
    if (!resolvedProgramId && row.programNameRaw.trim()) {
      const byId = programById.get(row.programNameRaw.trim())
      const byTitle = programByTitle.get(normalizeKey(row.programNameRaw))
      if (byId) resolvedProgramId = byId.id
      else if (byTitle) resolvedProgramId = byTitle.id
      else {
        errors.push(
          `Program kerja "${row.programNameRaw.trim()}" tidak ditemukan. Kosongkan atau pilih program yang tersedia.`
        )
      }
    }

    let isDuplicate = false
    let duplicateSource: 'database' | 'file' | null = null
    let duplicateReason: string | null = null

    if (errors.length === 0 && parsedType && parsedAmount !== null) {
      const sig = buildDuplicateSignature({
        transactionDate: normalizedDate,
        type: parsedType,
        amount: parsedAmount,
        description: trimmedDesc,
      })

      if (existingSignatures.has(sig)) {
        isDuplicate = true
        duplicateSource = 'database'
        duplicateReason = 'Transaksi identik (tanggal, jenis, nominal, deskripsi) sudah ada di buku kas.'
      } else if (seenInFile.has(sig)) {
        isDuplicate = true
        duplicateSource = 'file'
        duplicateReason = `Duplikat dengan baris ${seenInFile.get(sig)} pada file yang sama.`
      } else {
        seenInFile.set(sig, row.rowNumber)
      }
    }

    const status: FinanceImportParsedRow['status'] =
      errors.length > 0 ? 'invalid' : isDuplicate ? 'duplicate' : 'valid'

    return {
      ...row,
      transactionDate: normalizedDate,
      type: parsedType,
      amount: parsedAmount,
      categoryId: resolvedCategoryId,
      programId: resolvedProgramId,
      errors,
      needsCategoryMapping,
      isDuplicate,
      duplicateSource,
      duplicateReason,
      status,
    }
  })
}

export function summarizeFinanceImportRows(
  fileName: string,
  fileFormat: 'csv' | 'xlsx',
  rows: FinanceImportParsedRow[]
): FinanceImportParseResult {
  let validCount = 0
  let duplicateCount = 0
  let invalidCount = 0
  const unmappedMap = new Map<string, { rawName: string; type: FinanceTransactionType | '' }>()

  for (const row of rows) {
    if (row.status === 'valid') validCount++
    else if (row.status === 'duplicate') duplicateCount++
    else invalidCount++

    if (row.needsCategoryMapping && row.categoryNameRaw.trim()) {
      const key = `${row.type}|${normalizeKey(row.categoryNameRaw)}`
      if (!unmappedMap.has(key)) {
        unmappedMap.set(key, { rawName: row.categoryNameRaw.trim(), type: row.type })
      }
    }
  }

  return {
    fileName,
    fileFormat,
    rows,
    totalRows: rows.length,
    validCount,
    duplicateCount,
    invalidCount,
    unmappedCategories: Array.from(unmappedMap.values()),
  }
}

export function parseFinanceSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  fileSize: number,
  context: FinanceImportContext
): FinanceImportParseResult {
  const lowerName = fileName.toLowerCase().trim()
  const isCsv = lowerName.endsWith('.csv')
  const isXlsx = lowerName.endsWith('.xlsx')

  if (!isCsv && !isXlsx) {
    throw new Error('Format file tidak didukung. Gunakan file .csv atau .xlsx.')
  }
  if (fileSize <= 0) {
    throw new Error('File kosong. Pastikan file berisi data transaksi.')
  }
  if (fileSize > MAX_FINANCE_IMPORT_FILE_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimum 5 MB.')
  }

  let workbook: XLSX.WorkBook
  try {
    workbook = isCsv
      ? XLSX.read(new TextDecoder('utf-8').decode(new Uint8Array(buffer)), {
          type: 'string',
          raw: true,
          cellFormula: true,
        })
      : XLSX.read(buffer, {
          type: 'array',
          raw: true,
          cellFormula: true,
        })
  } catch {
    throw new Error('File tidak dapat dibaca. Pastikan format CSV atau Excel (.xlsx) valid.')
  }

  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    throw new Error('File tidak memiliki lembar kerja (sheet) data.')
  }

  const sheet = workbook.Sheets[firstSheetName]
  const ref = sheet['!ref']
  if (!ref) {
    throw new Error('Lembar kerja kosong.')
  }

  const range = XLSX.utils.decode_range(ref)
  const headerMap = new Map<string, number>()

  for (let col = range.s.c; col <= range.e.c; col++) {
    const addr = XLSX.utils.encode_cell({ r: range.s.r, c: col })
    const cell = sheet[addr]
    if (!cell || cell.v === undefined || cell.v === null) continue
    const normalized = normalizeHeader(String(cell.v))
    if (normalized) {
      headerMap.set(normalized, col)
    }
  }

  const missingHeaders = REQUIRED_TEMPLATE_HEADERS.filter((h) => !headerMap.has(h))
  if (missingHeaders.length > 0) {
    throw new Error(
      `Kolom wajib tidak ditemukan: ${missingHeaders.join(', ')}. Unduh template resmi agar struktur kolom sesuai.`
    )
  }

  const rawRows: FinanceImportParsedRow[] = []
  const colIndex = (name: string): number | undefined => headerMap.get(name)

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const formulaColumns: string[] = []

    const readCell = (colName: string): { value: unknown; isFormula: boolean } => {
      const c = colIndex(colName)
      if (c === undefined) return { value: '', isFormula: false }
      const addr = XLSX.utils.encode_cell({ r, c })
      const cell = sheet[addr]
      if (!cell) return { value: '', isFormula: false }
      const hasExcelFormula = typeof cell.f === 'string' && cell.f.trim().length > 0
      const textVal = cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : ''
      const hasCsvFormula = isCsv && /^=/.test(textVal)
      if (hasExcelFormula || hasCsvFormula) {
        formulaColumns.push(colName)
        return { value: hasExcelFormula ? `=${cell.f}` : textVal, isFormula: true }
      }
      return { value: cell.v ?? '', isFormula: false }
    }

    const dateCell = readCell('tanggal_transaksi')
    const typeCell = readCell('jenis_transaksi')
    const amountCell = readCell('nominal')
    const categoryCell = readCell('kategori')
    const descCell = readCell('deskripsi')
    const vendorCell = readCell('penerima_vendor')
    const purposeCell = readCell('tujuan_penggunaan')
    const programCell = readCell('program_kerja')

    // Skip completely blank rows
    const allBlank = [
      dateCell.value,
      typeCell.value,
      amountCell.value,
      categoryCell.value,
      descCell.value,
      vendorCell.value,
      purposeCell.value,
      programCell.value,
    ].every((v) => String(v ?? '').trim() === '')

    if (allBlank) continue

    if (rawRows.length >= MAX_FINANCE_IMPORT_ROWS) {
      throw new Error(
        `Jumlah baris melebihi batas maksimum ${MAX_FINANCE_IMPORT_ROWS} transaksi per impor. Pecah file menjadi beberapa bagian.`
      )
    }

    const typeRaw = String(typeCell.value ?? '').trim()
    const amountRaw = String(amountCell.value ?? '').trim()

    rawRows.push({
      rowNumber: r + 1,
      transactionDate: normalizeDateInput(dateCell.value),
      type: parseTransactionType(typeRaw),
      typeRaw,
      amount: amountCell.isFormula ? null : parseStrictPositiveAmount(amountCell.value),
      amountRaw,
      categoryNameRaw: String(categoryCell.value ?? '').trim(),
      categoryId: null,
      description: String(descCell.value ?? '').trim(),
      recipientOrVendor: String(vendorCell.value ?? '').trim(),
      spendingPurpose: String(purposeCell.value ?? '').trim(),
      programNameRaw: String(programCell.value ?? '').trim(),
      programId: null,
      hasFormulaCell: formulaColumns.length > 0,
      formulaColumns,
      errors: [],
      needsCategoryMapping: false,
      isDuplicate: false,
      duplicateSource: null,
      duplicateReason: null,
      status: 'invalid',
    })
  }

  if (rawRows.length === 0) {
    throw new Error('Tidak ada baris data transaksi yang ditemukan di bawah baris header.')
  }

  const validatedRows = revalidateFinanceImportRows(rawRows, context)
  return summarizeFinanceImportRows(fileName, isCsv ? 'csv' : 'xlsx', validatedRows)
}

export async function parseAndValidateFinanceFile(
  file: File,
  context: FinanceImportContext
): Promise<FinanceImportParseResult> {
  const buffer = await file.arrayBuffer()
  return parseFinanceSpreadsheetBuffer(buffer, file.name, file.size, context)
}

export function buildCommitRowsFromPreview(
  rows: FinanceImportParsedRow[],
  categories: FinanceCategory[],
  includeDuplicates: boolean
): FinanceImportCommitRow[] {
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const commitRows: FinanceImportCommitRow[] = []

  for (const row of rows) {
    if (row.status === 'invalid') continue
    if (row.status === 'duplicate' && !includeDuplicates) continue
    if (!row.type || !row.amount || !row.categoryId) continue

    const cat = catMap.get(row.categoryId)
    if (!cat) continue

    commitRows.push({
      transaction_date: row.transactionDate,
      type: row.type,
      amount: Math.round(row.amount),
      category_id: cat.id,
      category_name_snapshot: cat.name,
      description: row.description.trim(),
      recipient_or_vendor: row.recipientOrVendor.trim() || null,
      spending_purpose: row.spendingPurpose.trim() || null,
      program_id: row.programId || null,
    })
  }

  return commitRows
}
