import { supabase } from '@/lib/supabase'
import { resolveProfilesByIds } from '@/lib/profileLookup'
import { uploadPrivateFile, getPrivateFileSignedUrl } from '@/services/storageApi'
import { optimizeImageFile } from '@/lib/imageOptimization'
import type {
  InventoryItem,
  InventoryLoan,
  InventoryMovement,
  InventoryMovementType,
  InventoryCondition,
  InventoryItemType,
  InventoryTrackingModel,
  InventoryOwnershipType,
  InventoryItemStatus,
  InventoryHandover,
  InventoryReconciliationStatus,
  InventoryFinalAction,
  InventoryPhoto,
  InventoryPhotoType,
  InventoryDocumentationCategory,
  InventoryConditionSnapshot,
} from '@/types/database'

export interface InventoryItemDetail extends InventoryItem {
  active_loans?: (InventoryLoan & {
    borrower?: {
      full_name: string
      email?: string
    }
  })[]
  handovers?: InventoryHandover[]
  movements?: (InventoryMovement & {
    user?: { full_name: string }
  })[]
  photos?: InventoryPhoto[]
}

export const INVENTORY_OWNERSHIP_PERMISSION = 'inventory.manage_item_ownership'

export interface InventoryOwnershipAuditLog {
  id: string
  item_id: string
  item_code: string | null
  item_name: string
  previous_ownership_type: string | null
  new_ownership_type: string
  previous_owner_member_id: string | null
  previous_owner_name: string | null
  new_owner_member_id: string | null
  new_owner_name: string | null
  changed_by: string
  changed_by_name: string | null
  reason: string | null
  changed_at: string
}

/**
 * Fetches granular permissions explicitly granted to the currently logged-in KKN member.
 * Returns an empty array if the RPC is not yet deployed or the user has no special permissions.
 */
export async function fetchMyMemberPermissions(): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_my_member_permissions')
  if (error) {
    if (error.code === 'PGRST202' || error.message.includes('does not exist')) {
      return []
    }
    console.warn('Gagal memuat permission khusus anggota:', error.message)
    return []
  }
  return Array.isArray(data) ? (data as string[]) : []
}

export async function fetchInventoryOwnershipAuditLogs(
  itemId: string
): Promise<InventoryOwnershipAuditLog[]> {
  const { data, error } = await supabase
    .from('inventory_ownership_audit_logs')
    .select('*')
    .eq('item_id', itemId)
    .order('changed_at', { ascending: false })

  if (error) {
    return []
  }
  return (data as InventoryOwnershipAuditLog[]) || []
}

export interface CreateInventoryItemInput {
  item_code?: string
  name: string
  description?: string
  category: string
  item_type: InventoryItemType
  tracking_model: InventoryTrackingModel
  ownership_type: InventoryOwnershipType
  owner_name?: string
  owner_member_id?: string
  is_owner_confirmed?: boolean
  post_kkn_plan?: string
  lender_name?: string
  lender_contact?: string
  borrow_start_date?: string
  borrow_due_date?: string
  lender_notes?: string
  funding_source?: string
  purchase_cost?: number
  receipt_proof_url?: string
  item_status?: InventoryItemStatus
  current_location?: string
  current_holder_name?: string
  current_holder_id?: string
  quantity: number
  unit?: string
  condition?: InventoryCondition
  location?: string
  acquisition_date?: string
  source?: string
  price?: number
  photo_file_id?: string | null
  photo_file?: File | null
  notes?: string
  responsible_person?: string
  ownership_change_reason?: string
}

export interface UpdateInventoryItemInput extends Partial<CreateInventoryItemInput> {
  reconciliation_status?: InventoryReconciliationStatus
  reconciliation_final_action?: InventoryFinalAction
  reconciliation_notes?: string
  is_qr_printed?: boolean
}

export interface RequestLoanInput {
  item_id: string
  quantity: number
  purpose: string
  expected_return_date: string
  condition_before?: InventoryCondition
  notes?: string
}

export interface CreateHandoverInput {
  item_id: string
  to_holder_id?: string
  to_holder_name: string
  origin_location: string
  destination_location: string
  purpose?: string
  notes?: string
  proof_url?: string
}

export interface ResolveReconciliationInput {
  item_id: string
  final_action: InventoryFinalAction
  final_condition: InventoryCondition
  receiver_name: string
  notes: string
  proof_url?: string
  proof_file?: File | null
}

export interface InventorySummaryStats {
  totalItems: number
  groupOwnedCount: number
  personalOwnedCount: number
  borrowedExternalCount: number
  donatedCount: number
  storedCount: number
  inUseCount: number
  inReturnProcessCount: number
  damagedOrLostCount: number
  totalReconciled: number
  totalPendingReconciliation: number
}

// -------------------------------------------------------------
// 1. Fetch Items with Comprehensive Multi-Dimension Filters
// -------------------------------------------------------------
export async function fetchInventoryItems(options?: {
  category?: string
  item_type?: InventoryItemType | 'all'
  ownership_type?: InventoryOwnershipType | 'all'
  tracking_model?: InventoryTrackingModel | 'all'
  item_status?: InventoryItemStatus | 'all'
  current_location?: string | 'all'
  condition?: InventoryCondition | 'all'
  reconciliation_status?: InventoryReconciliationStatus | 'all'
  owner_member_id?: string
  search?: string
  is_archived?: boolean | 'all'
}): Promise<InventoryItem[]> {
  let query = supabase
    .from('inventory_items')
    .select('*')
    .order('created_at', { ascending: false })

  if (options?.is_archived === 'all') {
    // don't filter
  } else if (typeof options?.is_archived === 'boolean') {
    query = query.eq('is_archived', options.is_archived)
  } else {
    // Default: only fetch active, non-archived items
    query = query.eq('is_archived', false)
  }

  if (options?.category && options.category !== 'all') {
    query = query.eq('category', options.category)
  }

  if (options?.item_type && options.item_type !== 'all') {
    query = query.eq('item_type', options.item_type)
  }

  if (options?.ownership_type && options.ownership_type !== 'all') {
    query = query.eq('ownership_type', options.ownership_type)
  }

  if (options?.tracking_model && options.tracking_model !== 'all') {
    query = query.eq('tracking_model', options.tracking_model)
  }

  if (options?.item_status && options.item_status !== 'all') {
    query = query.eq('item_status', options.item_status)
  }

  if (options?.current_location && options.current_location !== 'all') {
    query = query.eq('current_location', options.current_location)
  }

  if (options?.condition && options.condition !== 'all') {
    query = query.eq('condition', options.condition)
  }

  if (options?.reconciliation_status && options.reconciliation_status !== 'all') {
    query = query.eq('reconciliation_status', options.reconciliation_status)
  }

  if (options?.owner_member_id) {
    query = query.eq('owner_member_id', options.owner_member_id)
  }

  if (options?.search && options.search.trim()) {
    const term = options.search.trim()
    query = query.or(
      `name.ilike.%${term}%,item_code.ilike.%${term}%,owner_name.ilike.%${term}%,lender_name.ilike.%${term}%,current_location.ilike.%${term}%`
    )
  }

  const { data, error } = await query

  if (error) {
    throw new Error(`Gagal memuat daftar inventaris: ${error.message}`)
  }

  return (data as InventoryItem[]) || []
}

// -------------------------------------------------------------
// 2. Fetch Single Item by ID or Code with Relational Context
// -------------------------------------------------------------
export async function fetchInventoryItemById(id: string): Promise<InventoryItemDetail> {
  const { data: item, error } = await supabase
    .from('inventory_items')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !item) {
    throw new Error(`Barang tidak ditemukan: ${error?.message || ''}`)
  }

  const [loansRes, handoversRes, movementsRes, photosRes] = await Promise.all([
    supabase
      .from('inventory_loans')
      .select('*')
      .eq('item_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('inventory_handovers')
      .select('*')
      .eq('item_id', id)
      .order('requested_at', { ascending: false }),
    supabase
      .from('inventory_movements')
      .select('*')
      .eq('item_id', id)
      .order('movement_date', { ascending: false }),
    supabase
      .from('inventory_photos')
      .select('*')
      .eq('item_id', id)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  const rawLoans = (loansRes.data as InventoryLoan[]) || []
  const rawMovements = (movementsRes.data as InventoryMovement[]) || []
  const profileMap = await resolveProfilesByIds([
    ...rawLoans.map((l) => l.borrower_id),
    ...rawMovements.map((m) => m.user_id),
  ])

  return {
    ...(item as InventoryItem),
    active_loans: rawLoans.map((l) => ({
      ...l,
      borrower: l.borrower_id && profileMap[l.borrower_id]
        ? {
            full_name: profileMap[l.borrower_id].full_name,
            email: profileMap[l.borrower_id].email ?? undefined,
          }
        : undefined,
    })),
    handovers: handoversRes.data || [],
    movements: rawMovements.map((m) => ({
      ...m,
      user: m.user_id && profileMap[m.user_id]
        ? { full_name: profileMap[m.user_id].full_name }
        : undefined,
    })),
    photos: (photosRes.data as InventoryPhoto[]) || [],
  }
}

export async function fetchInventoryItemByCode(code: string): Promise<InventoryItemDetail | null> {
  const { data: item, error } = await supabase
    .from('inventory_items')
    .select('*')
    .ilike('item_code', code.trim())
    .maybeSingle()

  if (error || !item) {
    return null
  }

  return fetchInventoryItemById(item.id)
}

// -------------------------------------------------------------
// 3. Create, Update, Delete Item
// -------------------------------------------------------------
export async function createInventoryItem(input: CreateInventoryItemInput): Promise<InventoryItem> {
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData?.session?.user?.id

  if (!userId) {
    throw new Error('Pengguna tidak terautentikasi.')
  }

  // Generate unique code if not provided
  let generatedCode = input.item_code?.trim()
  if (!generatedCode) {
    const randomHex = Math.floor(100000 + Math.random() * 900000)
    const prefix = input.ownership_type === 'PERSONAL_OWNED' ? 'INV-PRB' : input.ownership_type === 'BORROWED_EXTERNAL' ? 'INV-EXT' : 'INV-KKN'
    generatedCode = `${prefix}-${randomHex}`
  }

  const availableQuantity = input.quantity

  const payload: any = {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    category: input.category,
    item_type: input.item_type,
    tracking_model: input.tracking_model,
    ownership_type: input.ownership_type,
    owner_name: input.owner_name?.trim() || (input.ownership_type === 'GROUP_OWNED' ? 'Kelompok KKN' : null),
    owner_member_id: input.owner_member_id || (input.ownership_type === 'PERSONAL_OWNED' ? userId : null),
    is_owner_confirmed: input.is_owner_confirmed ?? (input.ownership_type === 'PERSONAL_OWNED'),
    post_kkn_plan: input.post_kkn_plan || 'take_home',
    lender_name: input.lender_name?.trim() || null,
    lender_contact: input.lender_contact?.trim() || null,
    borrow_start_date: input.borrow_start_date || null,
    borrow_due_date: input.borrow_due_date || null,
    lender_notes: input.lender_notes?.trim() || null,
    funding_source: input.funding_source?.trim() || (input.ownership_type === 'GROUP_OWNED' ? 'Kas Kelompok KKN' : null),
    purchase_cost: input.purchase_cost ?? (input.price ?? null),
    receipt_proof_url: input.receipt_proof_url || null,
    item_status: input.item_status || 'stored',
    current_location: input.current_location || input.location || 'Posko',
    current_holder_name: input.current_holder_name?.trim() || input.responsible_person?.trim() || input.owner_name?.trim() || 'Posko KKN',
    current_holder_id: input.current_holder_id || null,
    quantity: input.quantity,
    available_quantity: availableQuantity,
    unit: input.unit || 'unit',
    condition: input.condition || 'good',
    location: input.current_location || input.location || 'Posko',
    acquisition_date: input.acquisition_date || new Date().toISOString().split('T')[0],
    source: input.source || input.ownership_type,
    price: input.price ?? (input.purchase_cost ?? null),
    photo_file_id: input.photo_file_id || null,
    notes: input.notes?.trim() || null,
    responsible_person: input.responsible_person?.trim() || input.current_holder_name?.trim() || null,
    item_code: generatedCode,
    reconciliation_status: 'pending',
    created_by: userId,
    ...(input.ownership_change_reason?.trim()
      ? { last_ownership_change_reason: input.ownership_change_reason.trim() }
      : {}),
  }

  let uploadedPhotoFileObj: { id: string; object_path: string } | null = null
  if (input.photo_file) {
    const optimized = await optimizeImageFile(input.photo_file)
    uploadedPhotoFileObj = await uploadPrivateFile(optimized, 'inventory')
    payload.photo_file_id = uploadedPhotoFileObj.id
  }

  const { data, error } = await supabase
    .from('inventory_items')
    .insert([payload])
    .select()
    .single()

  if (error) {
    throw new Error(`Gagal menambahkan inventaris: ${error.message}`)
  }

  if (uploadedPhotoFileObj) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle()

    await supabase.from('inventory_photos').insert([
      {
        item_id: data.id,
        file_id: uploadedPhotoFileObj.id,
        storage_path: uploadedPhotoFileObj.object_path,
        photo_type: 'primary',
        documentation_category: 'kondisi_awal',
        condition_snapshot: data.condition,
        caption: 'Foto Fisik Registrasi Awal',
        documentation_date: data.acquisition_date || new Date().toISOString().split('T')[0],
        is_primary: true,
        uploaded_by: userId,
        uploader_name: profile?.full_name || input.owner_name || 'Anggota Tim Posko',
      },
    ])
  }

  // Record initial movement log
  await supabase.from('inventory_movements').insert([
    {
      item_id: data.id,
      movement_type: 'in',
      quantity: input.quantity,
      user_id: userId,
      from_location: 'Registrasi Awal',
      to_location: data.current_location,
      from_holder: input.owner_name || 'Registrasi',
      to_holder: data.current_holder_name,
      notes: `Pencatatan awal barang: ${input.ownership_type} (${input.tracking_model})`,
    },
  ])

  return data as InventoryItem
}

export async function updateInventoryItem(
  id: string,
  input: UpdateInventoryItemInput
): Promise<InventoryItem> {
  const { photo_file, ownership_change_reason, ...rest } = input
  const payload: any = {
    ...rest,
    updated_at: new Date().toISOString(),
  }
  if (ownership_change_reason !== undefined) {
    payload.last_ownership_change_reason = ownership_change_reason.trim() || null
  }

  if (photo_file) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    const userId = user?.id

    const optimized = await optimizeImageFile(photo_file)
    const uploadedPhotoFileObj = await uploadPrivateFile(optimized, 'inventory')
    payload.photo_file_id = uploadedPhotoFileObj.id

    if (userId) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', userId)
        .maybeSingle()

      // Reset previous primary flags for this item
      await supabase
        .from('inventory_photos')
        .update({ is_primary: false })
        .eq('item_id', id)

      await supabase.from('inventory_photos').insert([
        {
          item_id: id,
          file_id: uploadedPhotoFileObj.id,
          storage_path: uploadedPhotoFileObj.object_path,
          photo_type: 'primary',
          documentation_category: 'kondisi_awal',
          condition_snapshot: payload.condition || 'good',
          caption: 'Foto Fisik Diperbarui',
          documentation_date: new Date().toISOString().split('T')[0],
          is_primary: true,
          uploaded_by: userId,
          uploader_name: profile?.full_name || 'Anggota Tim Posko',
        },
      ])
    }
  }

  if (input.current_location) {
    payload.location = input.current_location
  }
  if (input.current_holder_name) {
    payload.responsible_person = input.current_holder_name
  }

  const { data, error } = await supabase
    .from('inventory_items')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw new Error(`Gagal memperbarui inventaris: ${error.message}`)
  }

  // Record activity log for updates
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.id) {
      let movementType: InventoryMovementType = 'updated'
      let logNotes = 'Pembaruan data informasi barang'

      if (input.current_location && input.current_location !== (data as InventoryItem).location) {
        movementType = 'location_changed'
        logNotes = `Lokasi barang dipindahkan ke ${input.current_location}`
      } else if (input.condition && input.condition !== (data as InventoryItem).condition) {
        movementType = 'condition_changed'
        logNotes = `Kondisi barang diperbarui menjadi ${input.condition}`
      }

      await supabase.from('inventory_movements').insert([
        {
          item_id: id,
          movement_type: movementType,
          quantity: (data as InventoryItem).quantity || 1,
          user_id: user.id,
          notes: logNotes,
          from_location: (data as InventoryItem).current_location || 'Posko',
          to_location: input.current_location || (data as InventoryItem).current_location || 'Posko',
          from_holder: (data as InventoryItem).responsible_person || (data as InventoryItem).owner_name || 'Posko',
          to_holder: (data as InventoryItem).responsible_person || (data as InventoryItem).owner_name || 'Posko',
        },
      ])
    }
  } catch (logErr) {
    console.warn('Gagal mencatat riwayat pembaruan:', logErr)
  }

  return data as InventoryItem
}

export async function archiveInventoryItem(id: string, reason?: string): Promise<void> {
  const { error } = await supabase.rpc('archive_inventory_item', {
    p_item_id: id,
    p_reason: reason || null,
  })

  if (error) {
    throw new Error(`Gagal mengarsipkan barang: ${error.message}`)
  }
}

export async function restoreInventoryItem(id: string): Promise<void> {
  const { error } = await supabase.rpc('restore_inventory_item', {
    p_item_id: id,
  })

  if (error) {
    throw new Error(`Gagal memulihkan barang: ${error.message}`)
  }
}

export async function deletePersonalInventoryItem(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_personal_inventory_item', {
    p_item_id: id,
  })

  if (error) {
    if (error.message.includes('Akses ditolak')) {
      throw new Error(error.message)
    }
    throw new Error(`Gagal menghapus barang pribadi: ${error.message}`)
  }
}

export async function deleteInventoryItem(id: string, _reason?: string): Promise<void> {
  return deletePersonalInventoryItem(id)
}

// -------------------------------------------------------------
// 4. Handover System (Serah Terima Antaranggota)
// -------------------------------------------------------------
export async function fetchInventoryHandovers(itemId?: string): Promise<InventoryHandover[]> {
  let query = supabase
    .from('inventory_handovers')
    .select('*, item:inventory_items(*)')
    .order('requested_at', { ascending: false })

  if (itemId) {
    query = query.eq('item_id', itemId)
  }

  const { data, error } = await query

  if (error) {
    throw new Error(`Gagal memuat riwayat serah terima: ${error.message}`)
  }

  return (data as InventoryHandover[]) || []
}

export async function createInventoryHandover(input: CreateHandoverInput): Promise<InventoryHandover> {
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData?.session?.user?.id

  if (!userId) {
    throw new Error('Pengguna tidak terautentikasi.')
  }

  // Fetch item to get current holder
  const { data: item, error: itemError } = await supabase
    .from('inventory_items')
    .select('*')
    .eq('id', input.item_id)
    .single()

  if (itemError || !item) {
    throw new Error('Barang tidak ditemukan.')
  }

  const payload = {
    item_id: input.item_id,
    from_holder_id: item.current_holder_id || userId,
    from_holder_name: item.current_holder_name || 'Pemegang Saat Ini',
    to_holder_id: input.to_holder_id || null,
    to_holder_name: input.to_holder_name.trim(),
    origin_location: input.origin_location || item.current_location || 'Posko',
    destination_location: input.destination_location || 'Posko',
    status: 'pending',
    purpose: input.purpose?.trim() || null,
    notes: input.notes?.trim() || null,
    proof_url: input.proof_url || null,
    created_by: userId,
  }

  const { data, error } = await supabase
    .from('inventory_handovers')
    .insert([payload])
    .select()
    .single()

  if (error) {
    throw new Error(`Gagal mengajukan serah terima: ${error.message}`)
  }

  return data as InventoryHandover
}

export async function acceptInventoryHandover(handoverId: string, notes?: string): Promise<void> {
  const { error } = await supabase.rpc('accept_inventory_handover', {
    p_handover_id: handoverId,
    p_notes: notes?.trim() || null,
  })

  if (error) {
    throw new Error(`Gagal mengonfirmasi serah terima: ${error.message}`)
  }
}

export async function rejectInventoryHandover(handoverId: string, reason?: string): Promise<void> {
  const { error } = await supabase
    .from('inventory_handovers')
    .update({
      status: 'rejected',
      notes: reason ? `Ditolak: ${reason.trim()}` : 'Ditolak oleh penerima.',
      updated_at: new Date().toISOString(),
    })
    .eq('id', handoverId)

  if (error) {
    throw new Error(`Gagal menolak serah terima: ${error.message}`)
  }
}

export async function cancelInventoryHandover(handoverId: string): Promise<void> {
  const { error } = await supabase
    .from('inventory_handovers')
    .update({
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    })
    .eq('id', handoverId)

  if (error) {
    throw new Error(`Gagal membatalkan serah terima: ${error.message}`)
  }
}

// -------------------------------------------------------------
// 5. End-of-KKN Reconciliation (Rekonsiliasi & Penutupan)
// -------------------------------------------------------------
export async function resolveItemReconciliation(input: ResolveReconciliationInput): Promise<void> {
  let proofUrl = input.proof_url || null

  if (input.proof_file) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    const userId = user?.id

    const optimized = await optimizeImageFile(input.proof_file)
    const uploadedPhotoFileObj = await uploadPrivateFile(optimized, 'inventory')
    proofUrl = uploadedPhotoFileObj.object_path

    if (userId) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', userId)
        .maybeSingle()

      await supabase.from('inventory_photos').insert([
        {
          item_id: input.item_id,
          file_id: uploadedPhotoFileObj.id,
          storage_path: uploadedPhotoFileObj.object_path,
          photo_type: 'condition',
          documentation_category: 'pengembalian',
          condition_snapshot: input.final_condition,
          caption: `Bukti Pengembalian / Kondisi Akhir (${input.final_action}) - Diterima oleh: ${input.receiver_name}`,
          documentation_date: new Date().toISOString().split('T')[0],
          is_primary: false,
          uploaded_by: userId,
          uploader_name: profile?.full_name || 'Anggota Tim Posko',
        },
      ])
    }
  }

  const { error } = await supabase.rpc('resolve_item_reconciliation', {
    p_item_id: input.item_id,
    p_final_action: input.final_action,
    p_final_condition: input.final_condition,
    p_receiver_name: input.receiver_name.trim(),
    p_notes: input.notes.trim(),
    p_proof_url: proofUrl,
  })

  if (error) {
    throw new Error(`Gagal merekonsiliasi barang: ${error.message}`)
  }
}

export async function confirmItemOwnership(itemId: string): Promise<void> {
  const { error } = await supabase
    .from('inventory_items')
    .update({
      is_owner_confirmed: true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', itemId)

  if (error) {
    throw new Error(`Gagal mengonfirmasi kepemilikan: ${error.message}`)
  }
}

// -------------------------------------------------------------
// 6. Loans Lifecycle (Peminjaman Posko)
// -------------------------------------------------------------
export async function fetchInventoryLoans(itemId?: string): Promise<
  (InventoryLoan & {
    item?: InventoryItem
    borrower?: {
      full_name: string
      email?: string
    }
  })[]
> {
  let query = supabase
    .from('inventory_loans')
    .select('*, item:inventory_items(*)')
    .order('created_at', { ascending: false })

  if (itemId) {
    query = query.eq('item_id', itemId)
  }

  const { data, error } = await query

  if (error) {
    throw new Error(`Gagal memuat data peminjaman: ${error.message}`)
  }

  const rows = ((data as any[]) || []) as (InventoryLoan & { item?: InventoryItem })[]
  const profileMap = await resolveProfilesByIds(rows.map((r) => r.borrower_id))
  return rows.map((r) => ({
    ...r,
    borrower: r.borrower_id && profileMap[r.borrower_id]
      ? {
          full_name: profileMap[r.borrower_id].full_name,
          email: profileMap[r.borrower_id].email ?? undefined,
        }
      : undefined,
  }))
}

export async function requestInventoryLoan(input: RequestLoanInput): Promise<InventoryLoan> {
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData?.session?.user?.id

  if (!userId) {
    throw new Error('Pengguna tidak terautentikasi.')
  }

  const payload = {
    item_id: input.item_id,
    borrower_id: userId,
    quantity: input.quantity,
    purpose: input.purpose.trim(),
    expected_return_date: input.expected_return_date,
    condition_before: input.condition_before || 'good',
    notes: input.notes?.trim() || null,
    status: 'pending',
  }

  const { data, error } = await supabase
    .from('inventory_loans')
    .insert([payload])
    .select()
    .single()

  if (error) {
    throw new Error(`Gagal mengajukan peminjaman barang: ${error.message}`)
  }

  return data as InventoryLoan
}

export async function approveAndHandoutLoan(loanId: string, notes?: string): Promise<void> {
  const { error } = await supabase.rpc('approve_and_handout_inventory_loan', {
    p_loan_id: loanId,
    p_notes: notes?.trim() || null,
  })

  if (error) {
    throw new Error(`Gagal menyetujui peminjaman: ${error.message}`)
  }
}

export async function returnInventoryLoan(
  loanId: string,
  conditionAfter: InventoryCondition,
  notes?: string
): Promise<void> {
  const { error } = await supabase.rpc('return_inventory_loan', {
    p_loan_id: loanId,
    p_condition_after: conditionAfter,
    p_notes: notes?.trim() || null,
  })

  if (error) {
    throw new Error(`Gagal memproses pengembalian barang: ${error.message}`)
  }
}

export async function rejectInventoryLoan(loanId: string, reason: string): Promise<void> {
  const { error } = await supabase
    .from('inventory_loans')
    .update({
      status: 'rejected',
      rejection_reason: reason.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', loanId)

  if (error) {
    throw new Error(`Gagal menolak peminjaman: ${error.message}`)
  }
}

export async function cancelInventoryLoan(loanId: string): Promise<void> {
  const { error } = await supabase
    .from('inventory_loans')
    .update({
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    })
    .eq('id', loanId)

  if (error) {
    throw new Error(`Gagal membatalkan peminjaman: ${error.message}`)
  }
}

export async function adjustInventoryStock(
  itemId: string,
  movementType: 'in' | 'out' | 'adjustment',
  quantity: number,
  notes: string
): Promise<void> {
  const { error } = await supabase.rpc('adjust_inventory_stock', {
    p_item_id: itemId,
    p_movement_type: movementType,
    p_quantity: quantity,
    p_notes: notes.trim(),
  })

  if (error) {
    throw new Error(`Gagal menyesuaikan stok barang: ${error.message}`)
  }
}

// -------------------------------------------------------------
// 7. Movements History
// -------------------------------------------------------------
export async function fetchInventoryMovements(itemId?: string): Promise<
  (InventoryMovement & {
    user?: { full_name: string }
    item?: { name: string; item_code: string | null }
  })[]
> {
  let query = supabase
    .from('inventory_movements')
    .select('*, item:inventory_items(name, item_code)')
    .order('movement_date', { ascending: false })
    .limit(100)

  if (itemId) {
    query = query.eq('item_id', itemId)
  }

  const { data: movementsData, error: movementsError } = await query

  if (movementsError) {
    throw new Error(`Gagal memuat riwayat aktivitas: ${movementsError.message}`)
  }

  if (!movementsData || movementsData.length === 0) return []

  // Resolve user profiles safely without relying strictly on schema cache
  const userIds = Array.from(
    new Set(movementsData.map((m: any) => m.user_id).filter(Boolean))
  )
  const profileMap: Record<string, string> = {}

  if (userIds.length > 0) {
    try {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', userIds)

      if (profiles) {
        profiles.forEach((p) => {
          if (p.id) profileMap[p.id] = p.full_name
        })
      }
    } catch (profErr) {
      console.warn('Gagal memuat profil untuk riwayat aktivitas:', profErr)
    }
  }

  return movementsData.map((m: any) => ({
    ...m,
    item: m.item || (m.item_name ? { name: m.item_name, item_code: m.item_code } : undefined),
    user: {
      full_name:
        (m.user_id && profileMap[m.user_id]) ||
        m.to_holder ||
        m.from_holder ||
        'Anggota Tim',
    },
  }))
}

// -------------------------------------------------------------
// 8. Photo Documentation & Visual Identification
// -------------------------------------------------------------
export async function fetchInventoryItemPhotos(itemId: string): Promise<InventoryPhoto[]> {
  const { data, error } = await supabase
    .from('inventory_photos')
    .select('*')
    .eq('item_id', itemId)
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(`Gagal memuat galeri foto barang: ${error.message}`)
  }

  return (data as InventoryPhoto[]) || []
}

export async function uploadInventoryItemPhoto(params: {
  itemId: string
  file: File
  photoType?: InventoryPhotoType
  documentationCategory?: InventoryDocumentationCategory
  conditionSnapshot?: InventoryConditionSnapshot
  caption?: string
  isPrimary?: boolean
}): Promise<InventoryPhoto> {
  const { data: userData, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userData.user) {
    throw new Error('Sesi login tidak valid. Silakan masuk ulang.')
  }

  const validMimes = ['image/jpeg', 'image/png', 'image/webp']
  if (!validMimes.includes(params.file.type)) {
    throw new Error('Format foto tidak valid. Gunakan file JPG, PNG, atau WebP.')
  }

  const optimized = await optimizeImageFile(params.file)
  if (optimized.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran foto melebihi batas maksimal 5 MB.')
  }

  const fileObj = await uploadPrivateFile(optimized, 'inventory')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', userData.user.id)
    .maybeSingle()

  const uploaderName = profile?.full_name || 'Anggota Tim Posko'
  const today = new Date().toISOString().split('T')[0]
  const isPrimary = Boolean(params.isPrimary)

  if (isPrimary) {
    await supabase
      .from('inventory_photos')
      .update({ is_primary: false, updated_at: new Date().toISOString() })
      .eq('item_id', params.itemId)
      .eq('is_primary', true)
  }

  const { data: photoData, error: photoErr } = await supabase
    .from('inventory_photos')
    .insert({
      item_id: params.itemId,
      file_id: fileObj.id,
      storage_path: fileObj.object_path,
      photo_type: params.photoType || (isPrimary ? 'primary' : 'general'),
      documentation_category: params.documentationCategory || 'kondisi_awal',
      condition_snapshot: params.conditionSnapshot || null,
      caption: params.caption?.trim() || null,
      documentation_date: today,
      is_primary: isPrimary,
      uploaded_by: userData.user.id,
      uploader_name: uploaderName,
    })
    .select('*')
    .single()

  if (photoErr || !photoData) {
    throw new Error(`Gagal mencatat foto di database: ${photoErr?.message || 'Unknown error'}`)
  }

  if (isPrimary) {
    await supabase
      .from('inventory_items')
      .update({
        photo_file_id: fileObj.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.itemId)
  }

  // Record activity log for photo upload
  try {
    await supabase.from('inventory_movements').insert([
      {
        item_id: params.itemId,
        movement_type: 'photo_added',
        quantity: 1,
        user_id: userData.user.id,
        notes: `Menambahkan foto dokumentasi barang (${params.caption?.trim() || 'Foto baru'})`,
        from_location: 'Dokumentasi',
        to_location: 'Dokumentasi',
        from_holder: uploaderName,
        to_holder: uploaderName,
      },
    ])
  } catch (logErr) {
    console.warn('Gagal mencatat mutasi penambahan foto:', logErr)
  }

  return photoData as InventoryPhoto
}

export async function setPrimaryInventoryPhoto(
  itemId: string,
  photoId: string,
  fileId: string
): Promise<void> {
  await supabase
    .from('inventory_photos')
    .update({ is_primary: false, updated_at: new Date().toISOString() })
    .eq('item_id', itemId)

  const { error: photoErr } = await supabase
    .from('inventory_photos')
    .update({ is_primary: true, photo_type: 'primary', updated_at: new Date().toISOString() })
    .eq('id', photoId)

  if (photoErr) {
    throw new Error(`Gagal mengubah foto utama: ${photoErr.message}`)
  }

  const { error: itemErr } = await supabase
    .from('inventory_items')
    .update({ photo_file_id: fileId, updated_at: new Date().toISOString() })
    .eq('id', itemId)

  if (itemErr) {
    throw new Error(`Gagal memperbarui referensi foto utama: ${itemErr.message}`)
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.id) {
      await supabase.from('inventory_movements').insert([
        {
          item_id: itemId,
          movement_type: 'photo_updated',
          quantity: 1,
          user_id: user.id,
          notes: 'Menetapkan foto utama baru untuk barang',
          from_location: 'Dokumentasi',
          to_location: 'Dokumentasi',
        },
      ])
    }
  } catch (logErr) {
    console.warn('Gagal mencatat mutasi foto utama:', logErr)
  }
}

export async function deleteInventoryPhoto(
  itemId: string,
  photoId: string,
  fileId: string
): Promise<void> {
  const { data: item } = await supabase
    .from('inventory_items')
    .select('photo_file_id')
    .eq('id', itemId)
    .maybeSingle()

  const { error } = await supabase
    .from('inventory_photos')
    .delete()
    .eq('id', photoId)

  if (error) {
    throw new Error(`Gagal menghapus foto dokumentasi: ${error.message}`)
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.id) {
      await supabase.from('inventory_movements').insert([
        {
          item_id: itemId,
          movement_type: 'photo_removed',
          quantity: 1,
          user_id: user.id,
          notes: 'Menghapus foto dokumentasi barang',
          from_location: 'Dokumentasi',
          to_location: 'Dokumentasi',
        },
      ])
    }
  } catch (logErr) {
    console.warn('Gagal mencatat mutasi hapus foto:', logErr)
  }

  if (item?.photo_file_id === fileId) {
    const { data: remaining } = await supabase
      .from('inventory_photos')
      .select('id, file_id')
      .eq('item_id', itemId)
      .order('created_at', { ascending: false })
      .limit(1)

    if (remaining && remaining.length > 0) {
      await setPrimaryInventoryPhoto(itemId, remaining[0].id, remaining[0].file_id)
    } else {
      await supabase
        .from('inventory_items')
        .update({ photo_file_id: null, updated_at: new Date().toISOString() })
        .eq('id', itemId)
    }
  }
}

export async function fetchInventorySignedPhotoUrls(
  fileIds: string[]
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(fileIds.filter(Boolean)))
  if (uniqueIds.length === 0) return {}

  const results = await Promise.all(
    uniqueIds.map(async (fileId) => {
      try {
        const res = await getPrivateFileSignedUrl(fileId)
        return [fileId, res.signedUrl] as const
      } catch {
        return [fileId, ''] as const
      }
    })
  )

  const map: Record<string, string> = {}
  for (const [id, url] of results) {
    if (url) map[id] = url
  }
  return map
}
