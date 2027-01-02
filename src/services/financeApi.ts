import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { uploadPrivateFile } from '@/services/storageApi'
import {
  isValidIsoDate,
  parsePositiveRupiahInput,
  validateReceiptFile,
} from '@/lib/finance'
import type {
  FileObject,
  FinanceAttachment,
  FinanceCategory,
  FinanceTransaction,
  FinanceBook,
  FinanceResetRequest,
  FinanceResetPrecheck,
  WorkspaceMemberSummary,
} from '@/types/database'

export const financeCategoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Nama kategori minimal 2 karakter')
    .max(80, 'Nama kategori maksimal 80 karakter'),
  type: z.enum(['income', 'expense']),
})

export type FinanceCategoryFormInput = z.infer<typeof financeCategoryFormSchema>

export const financeTransactionFormSchema = z.object({
  type: z.enum(['income', 'expense']),
  amountRaw: z
    .string()
    .trim()
    .min(1, 'Nominal wajib diisi')
    .refine(
      (val) => Number.isFinite(parsePositiveRupiahInput(val)) && parsePositiveRupiahInput(val) > 0,
      'Nominal harus berupa angka positif lebih dari Rp 0'
    )
    .refine(
      (val) => parsePositiveRupiahInput(val) <= 999_999_999_999,
      'Nominal melebihi batas maksimum pencatatan'
    ),
  categoryId: z.string().uuid('Pilih kategori transaksi yang sah'),
  transactionDate: z
    .string()
    .trim()
    .refine((val) => isValidIsoDate(val), 'Tanggal transaksi tidak valid'),
  description: z
    .string()
    .trim()
    .min(3, 'Deskripsi transaksi minimal 3 karakter')
    .max(300, 'Deskripsi transaksi maksimal 300 karakter'),
  spendingPurpose: z
    .string()
    .trim()
    .max(300, 'Keperluan dana maksimal 300 karakter')
    .optional(),
  recipientOrVendor: z
    .string()
    .trim()
    .max(150, 'Penerima / Vendor maksimal 150 karakter')
    .optional(),
  programId: z
    .union([z.string().uuid('Program kerja tidak valid'), z.literal('')])
    .nullable()
    .optional(),
})

export type FinanceTransactionFormInput = z.infer<typeof financeTransactionFormSchema>

export const financeReversalFormSchema = z.object({
  correctionReason: z
    .string()
    .trim()
    .min(5, 'Alasan koreksi/pembalikan minimal 5 karakter')
    .max(300, 'Alasan koreksi maksimal 300 karakter'),
  transactionDate: z
    .string()
    .trim()
    .refine((val) => isValidIsoDate(val), 'Tanggal transaksi pembalik tidak valid'),
})

export type FinanceReversalFormInput = z.infer<typeof financeReversalFormSchema>

export interface FinanceAttachmentWithFile extends FinanceAttachment {
  file: FileObject | null
}

export interface FinanceLedgerData {
  categories: FinanceCategory[]
  transactions: FinanceTransaction[]
  activeBook: FinanceBook | null
  resetRequests: FinanceResetRequest[]
  attachmentsByTransaction: Record<string, FinanceAttachmentWithFile[]>
  membersById: Record<string, WorkspaceMemberSummary>
}

async function getCurrentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }
  return data.user.id
}

export async function fetchFinanceLedgerData(): Promise<FinanceLedgerData> {
  const [categoriesRes, transactionsRes, attachmentsRes, membersRes, activeBookRes, resetRequestsRes] =
    await Promise.all([
      supabase
        .from('finance_categories')
        .select('id, name, type, is_active, created_at')
        .order('type', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('finance_transactions')
        .select(
          'id, category_id, category_name_snapshot, type, amount, description, transaction_date, recorded_by, reversal_of_transaction_id, correction_reason, book_id, is_archived, spending_purpose, recipient_or_vendor, program_id, created_at'
        )
        .eq('is_archived', false)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('finance_attachments')
        .select('id, transaction_id, file_id, created_at')
        .order('created_at', { ascending: true }),
      supabase.rpc('get_workspace_members'),
      supabase
        .from('finance_books')
        .select('*')
        .eq('status', 'active')
        .order('book_number', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('finance_reset_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20),
    ])

  const firstError =
    categoriesRes.error ||
    transactionsRes.error ||
    attachmentsRes.error ||
    membersRes.error ||
    activeBookRes.error ||
    resetRequestsRes.error

  if (firstError) {
    throw new Error(`Gagal memuat data keuangan: ${firstError.message}`)
  }

  const activeBook = (activeBookRes.data as FinanceBook | null) ?? null
  const resetRequests = (resetRequestsRes.data as FinanceResetRequest[]) ?? []

  const attachments = (attachmentsRes.data as FinanceAttachment[]) ?? []
  const fileMap = new Map<string, FileObject>()

  if (attachments.length > 0) {
    const fileIds = Array.from(new Set(attachments.map((item) => item.file_id)))
    const { data: filesData, error: filesErr } = await supabase
      .from('file_objects')
      .select(
        'id, bucket_id, object_path, original_name, mime_type, file_size, uploaded_by, created_at'
      )
      .in('id', fileIds)

    if (filesErr) {
      throw new Error(`Gagal memuat metadata bukti transaksi: ${filesErr.message}`)
    }

    for (const file of (filesData as FileObject[]) ?? []) {
      fileMap.set(file.id, file)
    }
  }

  const attachmentsByTransaction: Record<string, FinanceAttachmentWithFile[]> = {}
  for (const att of attachments) {
    const entry: FinanceAttachmentWithFile = {
      ...att,
      file: fileMap.get(att.file_id) ?? null,
    }
    if (!attachmentsByTransaction[att.transaction_id]) {
      attachmentsByTransaction[att.transaction_id] = []
    }
    attachmentsByTransaction[att.transaction_id].push(entry)
  }

  const membersById: Record<string, WorkspaceMemberSummary> = {}
  for (const member of (membersRes.data as WorkspaceMemberSummary[]) ?? []) {
    membersById[member.user_id] = member
  }

  return {
    categories: (categoriesRes.data as FinanceCategory[]) ?? [],
    transactions: (transactionsRes.data as FinanceTransaction[]) ?? [],
    activeBook,
    resetRequests,
    attachmentsByTransaction,
    membersById,
  }
}

export async function createFinanceCategory(
  input: FinanceCategoryFormInput
): Promise<FinanceCategory> {
  const parsed = financeCategoryFormSchema.parse(input)

  const { data, error } = await supabase
    .from('finance_categories')
    .insert({
      name: parsed.name,
      type: parsed.type,
      is_active: true,
    })
    .select('id, name, type, is_active, created_at')
    .single()

  if (error || !data) {
    throw new Error(`Gagal membuat kategori keuangan: ${error?.message || 'Unknown error'}`)
  }

  return data as FinanceCategory
}

export async function deleteFinanceCategory(
  categoryId: string,
  replacementCategoryId?: string | null
): Promise<{
  deleted_id: string
  deleted_name: string
  affected_transactions: number
}> {
  const { data, error } = await supabase.rpc('delete_finance_category', {
    p_category_id: categoryId,
    p_replacement_category_id: replacementCategoryId || null,
  })

  if (error || !data) {
    throw new Error(`Gagal menghapus kategori: ${error?.message || 'Unknown error'}`)
  }

  return data as {
    deleted_id: string
    deleted_name: string
    affected_transactions: number
  }
}

export async function createFinanceTransaction(params: {
  input: FinanceTransactionFormInput
  receiptFile?: File | null
  categories: FinanceCategory[]
  activeBookId?: string | null
}): Promise<FinanceTransaction> {
  const parsed = financeTransactionFormSchema.parse(params.input)
  const amount = parsePositiveRupiahInput(parsed.amountRaw)

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Nominal transaksi harus berupa angka positif.')
  }

  const selectedCategory = params.categories.find((c) => c.id === parsed.categoryId)
  if (!selectedCategory || !selectedCategory.is_active || selectedCategory.type !== parsed.type) {
    throw new Error('Kategori tidak valid atau tidak sesuai dengan jenis transaksi.')
  }

  if (params.receiptFile) {
    const fileValidationErr = validateReceiptFile(params.receiptFile)
    if (fileValidationErr) {
      throw new Error(fileValidationErr)
    }
  }

  const userId = await getCurrentUserId()
  let uploadedFile: FileObject | null = null

  if (params.receiptFile) {
    uploadedFile = await uploadPrivateFile(params.receiptFile, 'finance')
  }

  // Get active book id if not provided
  let targetBookId = params.activeBookId
  if (!targetBookId) {
    const { data: activeBookData } = await supabase
      .from('finance_books')
      .select('id')
      .eq('status', 'active')
      .order('book_number', { ascending: false })
      .limit(1)
      .maybeSingle()
    targetBookId = activeBookData?.id || null
  }

  const { data: txData, error: txErr } = await supabase
    .from('finance_transactions')
    .insert({
      category_id: selectedCategory.id,
      category_name_snapshot: selectedCategory.name,
      type: parsed.type,
      amount,
      description: parsed.description,
      spending_purpose: parsed.spendingPurpose?.trim() || null,
      recipient_or_vendor: parsed.recipientOrVendor?.trim() || null,
      program_id: parsed.programId && parsed.programId.trim() !== '' ? parsed.programId : null,
      book_id: targetBookId,
      transaction_date: parsed.transactionDate,
      recorded_by: userId,
      is_archived: false,
    })
    .select(
      'id, category_id, category_name_snapshot, type, amount, description, transaction_date, recorded_by, reversal_of_transaction_id, correction_reason, book_id, is_archived, spending_purpose, recipient_or_vendor, program_id, created_at'
    )
    .single()

  if (txErr || !txData) {
    throw new Error(`Gagal mencatat transaksi keuangan: ${txErr?.message || 'Unknown error'}`)
  }

  const createdTx = txData as FinanceTransaction

  if (uploadedFile) {
    const { error: attErr } = await supabase.from('finance_attachments').insert({
      transaction_id: createdTx.id,
      file_id: uploadedFile.id,
    })

    if (attErr) {
      throw new Error(
        `Transaksi tersimpan, namun gagal menautkan bukti file: ${attErr.message}`
      )
    }
  }

  return createdTx
}

export async function createFinanceReversal(params: {
  originalTransaction: FinanceTransaction
  input: FinanceReversalFormInput
}): Promise<FinanceTransaction> {
  const { originalTransaction, input } = params
  if (originalTransaction.reversal_of_transaction_id) {
    throw new Error('Transaksi pembalik tidak dapat dibalik kembali.')
  }

  // Double check if original transaction has already been reversed
  const { data: existingReversal, error: checkErr } = await supabase
    .from('finance_transactions')
    .select('id')
    .eq('reversal_of_transaction_id', originalTransaction.id)
    .maybeSingle()

  if (checkErr) {
    throw new Error(`Gagal memverifikasi status transaksi: ${checkErr.message}`)
  }

  if (existingReversal) {
    throw new Error('Transaksi ini sudah pernah dibatalkan/dibalik sebelumnya.')
  }

  const parsed = financeReversalFormSchema.parse(input)
  const userId = await getCurrentUserId()
  const oppositeType = originalTransaction.type === 'income' ? 'expense' : 'income'

  const { data, error } = await supabase
    .from('finance_transactions')
    .insert({
      category_id: originalTransaction.category_id,
      type: oppositeType,
      amount: Number(originalTransaction.amount),
      description: `[Pembalik] ${originalTransaction.description}`,
      transaction_date: parsed.transactionDate,
      recorded_by: userId,
      reversal_of_transaction_id: originalTransaction.id,
      correction_reason: parsed.correctionReason,
    })
    .select(
      'id, category_id, type, amount, description, transaction_date, recorded_by, reversal_of_transaction_id, correction_reason, created_at'
    )
    .single()

  if (error || !data) {
    throw new Error(`Gagal membuat transaksi pembalik: ${error?.message || 'Unknown error'}`)
  }

  return data as FinanceTransaction
}

export async function fetchFinanceResetPrecheck(): Promise<FinanceResetPrecheck> {
  const { data, error } = await supabase.rpc('get_finance_reset_precheck')
  if (error || !data) {
    throw new Error(`Gagal memeriksa kesiapan reset keuangan: ${error?.message || 'Unknown error'}`)
  }
  return data as FinanceResetPrecheck
}

export async function requestFinanceReset(params: {
  reason: string
  idempotencyKey: string
}): Promise<FinanceResetRequest> {
  const cleanReason = params.reason.trim()
  if (cleanReason.length < 5) {
    throw new Error('Alasan reset keuangan wajib diisi (minimal 5 karakter).')
  }

  const { data, error } = await supabase.rpc('request_finance_reset', {
    p_reason: cleanReason,
    p_idempotency_key: params.idempotencyKey,
  })

  if (error || !data) {
    throw new Error(`Gagal mengajukan reset keuangan: ${error?.message || 'Unknown error'}`)
  }

  return data as FinanceResetRequest
}

export async function fetchMyPendingFinanceResets(): Promise<FinanceResetRequest[]> {
  const { data, error } = await supabase.rpc('get_my_pending_finance_resets')
  if (error) {
    throw new Error(`Gagal memeriksa antrean persetujuan reset: ${error.message}`)
  }
  return (data as FinanceResetRequest[]) ?? []
}

export async function reviewFinanceResetRequest(params: {
  requestId: string
  decision: 'approved' | 'rejected'
  notes?: string
}): Promise<FinanceResetRequest> {
  const cleanNotes = params.notes?.trim() || null
  if (params.decision === 'rejected' && (!cleanNotes || cleanNotes.length < 3)) {
    throw new Error('Alasan penolakan wajib diisi (minimal 3 karakter).')
  }
  const { data, error } = await supabase.rpc('review_finance_reset_request', {
    p_request_id: params.requestId,
    p_decision: params.decision,
    p_notes: cleanNotes,
  })

  if (error || !data) {
    throw new Error(`Gagal memproses keputusan reset: ${error?.message || 'Unknown error'}`)
  }

  return data as FinanceResetRequest
}

export async function cancelFinanceResetRequest(requestId: string): Promise<FinanceResetRequest> {
  const { data, error } = await supabase.rpc('cancel_finance_reset_request', {
    p_request_id: requestId,
  })

  if (error || !data) {
    throw new Error(`Gagal membatalkan pengajuan reset: ${error?.message || 'Unknown error'}`)
  }

  return data as FinanceResetRequest
}

export async function updateFinanceTransactionClassification(params: {
  transactionId: string
  categoryId?: string
  spendingPurpose?: string
  recipientOrVendor?: string
  programId?: string | null
}): Promise<void> {
  const { error } = await supabase.rpc('update_finance_transaction_classification', {
    p_transaction_id: params.transactionId,
    p_category_id: params.categoryId || null,
    p_spending_purpose: params.spendingPurpose?.trim() || null,
    p_recipient_or_vendor: params.recipientOrVendor?.trim() || null,
    p_program_id: params.programId || null,
  })

  if (error) {
    throw new Error(`Gagal memperbarui rincian transaksi: ${error.message}`)
  }
}

export interface FinanceBatchImportItem {
  transaction_date: string
  type: 'income' | 'expense'
  amount: number
  category_id: string
  category_name_snapshot: string
  description: string
  recipient_or_vendor: string | null
  spending_purpose: string | null
  program_id: string | null
}

export interface FinanceBatchImportResult {
  imported_count: number
  total_income: number
  total_expense: number
  transaction_ids: string[]
}

export async function importFinanceTransactionsBatch(params: {
  rows: FinanceBatchImportItem[]
  activeBookId?: string | null
}): Promise<FinanceBatchImportResult> {
  if (params.rows.length === 0) {
    throw new Error('Tidak ada transaksi valid untuk diimpor.')
  }

  let targetBookId = params.activeBookId ?? null
  if (!targetBookId) {
    const { data: activeBookData } = await supabase
      .from('finance_books')
      .select('id')
      .eq('status', 'active')
      .order('book_number', { ascending: false })
      .limit(1)
      .maybeSingle()
    targetBookId = activeBookData?.id || null
  }

  // Primary path: atomic PostgreSQL RPC (single transaction, fires validation + audit triggers)
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'import_finance_transactions_batch',
    {
      p_rows: params.rows,
      p_book_id: targetBookId,
    }
  )

  if (!rpcError && rpcData) {
    return rpcData as FinanceBatchImportResult
  }

  // If the RPC is not yet deployed in remote PostgREST schema cache, fall back to a
  // single multi-row INSERT statement (PostgreSQL executes a single INSERT statement
  // atomically, firing validation & audit triggers and rolling back all rows on error).
  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    rpcError?.message?.toLowerCase().includes('could not find the function') ||
    rpcError?.message?.toLowerCase().includes('import_finance_transactions_batch')

  if (!isMissingRpc) {
    throw new Error(`Gagal mengimpor transaksi keuangan: ${rpcError?.message || 'Unknown error'}`)
  }

  const userId = await getCurrentUserId()
  const insertPayload = params.rows.map((row) => ({
    category_id: row.category_id,
    category_name_snapshot: row.category_name_snapshot,
    type: row.type,
    amount: row.amount,
    description: row.description,
    spending_purpose: row.spending_purpose,
    recipient_or_vendor: row.recipient_or_vendor,
    program_id: row.program_id,
    book_id: targetBookId,
    transaction_date: row.transaction_date,
    recorded_by: userId,
    is_archived: false,
  }))

  const { data: inserted, error: insertError } = await supabase
    .from('finance_transactions')
    .insert(insertPayload)
    .select('id, type, amount')

  if (insertError || !inserted) {
    throw new Error(
      `Gagal mengimpor transaksi keuangan: ${insertError?.message || 'Unknown error'}`
    )
  }

  let totalIncome = 0
  let totalExpense = 0
  const ids: string[] = []
  for (const row of inserted as Array<{ id: string; type: 'income' | 'expense'; amount: number }>) {
    ids.push(row.id)
    if (row.type === 'income') totalIncome += Number(row.amount) || 0
    else totalExpense += Number(row.amount) || 0
  }

  return {
    imported_count: ids.length,
    total_income: totalIncome,
    total_expense: totalExpense,
    transaction_ids: ids,
  }
}
