import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import {
  isValidEmail,
  normalizeEmailKey,
  validateIndonesianPhone,
  type CsvContactPreviewRow,
} from '@/lib/contactPhone'
import type {
  StakeholderCategory,
  StakeholderContact,
  StakeholderContactNote,
  StakeholderContactPic,
  StakeholderContactProgram,
  StakeholderEntityType,
} from '@/types/database'

export const stakeholderContactSchema = z
  .object({
    entity_type: z.enum(['individual', 'organization']),
    full_name: z.string().trim().max(150).optional(),
    job_title: z.string().trim().max(120).optional(),
    organization: z.string().trim().max(150).optional(),
    category_id: z.string().optional(),
    category: z.string().trim().min(1, 'Kategori wajib dipilih').max(80),
    phone: z.string().trim().max(40).optional(),
    whatsapp_number: z.string().trim().max(40).optional(),
    email: z.string().trim().max(150).optional(),
    address: z.string().trim().max(500).optional(),
    maps_url: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(3000).optional(),
    is_important: z.boolean().default(false),
    sponsor_id: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.entity_type === 'individual' && (!val.full_name || val.full_name.length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Nama lengkap minimal 2 karakter untuk kontak individu.',
        path: ['full_name'],
      })
    }
    if (
      val.entity_type === 'organization' &&
      (!val.organization || val.organization.length < 2) &&
      (!val.full_name || val.full_name.length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Nama instansi/organisasi minimal 2 karakter.',
        path: ['organization'],
      })
    }
    if (val.phone) {
      const res = validateIndonesianPhone(val.phone)
      if (!res.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: res.reason || 'Format nomor telepon tidak valid.',
          path: ['phone'],
        })
      }
    }
    if (val.whatsapp_number) {
      const res = validateIndonesianPhone(val.whatsapp_number)
      if (!res.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: res.reason || 'Format nomor WhatsApp tidak valid.',
          path: ['whatsapp_number'],
        })
      }
    }
    if (val.email && !isValidEmail(val.email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Format alamat email tidak valid.',
        path: ['email'],
      })
    }
  })

export type StakeholderContactFormInput = z.infer<typeof stakeholderContactSchema>

export interface StakeholderDirectoryBundle {
  contacts: StakeholderContact[]
  categories: StakeholderCategory[]
  pics: StakeholderContactPic[]
  notes: StakeholderContactNote[]
  programLinks: StakeholderContactProgram[]
  eventLinks: Array<{ contact_id: string; event_id: string }>
  meetingLinks: Array<{ contact_id: string; meeting_id: string }>
  activityLinks: Array<{ contact_id: string; activity_id: string }>
}

export interface StakeholderAuditEntry {
  id: string
  actor_id: string | null
  action: string
  description: string | null
  created_at: string
}

async function getCurrentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }
  return data.user.id
}

export async function fetchStakeholderDirectoryBundle(): Promise<StakeholderDirectoryBundle> {
  const [
    contactsRes,
    catsRes,
    picsRes,
    notesRes,
    progRes,
    evRes,
    meetRes,
    actRes,
  ] = await Promise.all([
    supabase
      .from('stakeholder_contacts')
      .select('*')
      .order('is_important', { ascending: false })
      .order('full_name', { ascending: true }),
    supabase
      .from('stakeholder_categories')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase.from('stakeholder_contact_pics').select('*'),
    supabase
      .from('stakeholder_contact_notes')
      .select('*')
      .order('note_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('stakeholder_contact_programs').select('*'),
    supabase.from('stakeholder_contact_events').select('contact_id, event_id'),
    supabase.from('stakeholder_contact_meetings').select('contact_id, meeting_id'),
    supabase.from('stakeholder_contact_activities').select('contact_id, activity_id'),
  ])

  const firstErr =
    contactsRes.error ||
    catsRes.error ||
    picsRes.error ||
    notesRes.error ||
    progRes.error ||
    evRes.error ||
    meetRes.error ||
    actRes.error

  if (firstErr) {
    if (
      firstErr.code === '42P01' ||
      firstErr.code === 'PGRST205' ||
      firstErr.message.includes('does not exist') ||
      firstErr.message.includes('schema cache')
    ) {
      return {
        contacts: [],
        categories: [],
        pics: [],
        notes: [],
        programLinks: [],
        eventLinks: [],
        meetingLinks: [],
        activityLinks: [],
      }
    }
    throw new Error(`Gagal memuat direktori kontak: ${firstErr.message}`)
  }

  return {
    contacts: (contactsRes.data ?? []) as StakeholderContact[],
    categories: (catsRes.data ?? []) as StakeholderCategory[],
    pics: (picsRes.data ?? []) as StakeholderContactPic[],
    notes: (notesRes.data ?? []) as StakeholderContactNote[],
    programLinks: (progRes.data ?? []) as StakeholderContactProgram[],
    eventLinks: (evRes.data ?? []) as Array<{ contact_id: string; event_id: string }>,
    meetingLinks: (meetRes.data ?? []) as Array<{ contact_id: string; meeting_id: string }>,
    activityLinks: (actRes.data ?? []) as Array<{ contact_id: string; activity_id: string }>,
  }
}

export function detectDuplicatesInMemory(
  contacts: StakeholderContact[],
  phone: string | undefined,
  whatsapp: string | undefined,
  email: string | undefined,
  excludeId?: string
): StakeholderContact[] {
  const pNorm = phone ? validateIndonesianPhone(phone).normalized : null
  const wNorm = whatsapp ? validateIndonesianPhone(whatsapp).normalized : null
  const eNorm = normalizeEmailKey(email)

  if (!pNorm && !wNorm && !eNorm) return []

  return contacts.filter((c) => {
    if (excludeId && c.id === excludeId) return false
    const phoneMatch =
      Boolean(pNorm) && (c.phone_normalized === pNorm || c.whatsapp_normalized === pNorm)
    const waMatch =
      Boolean(wNorm) && (c.phone_normalized === wNorm || c.whatsapp_normalized === wNorm)
    const emailMatch = Boolean(eNorm) && c.email_normalized === eNorm
    return phoneMatch || waMatch || emailMatch
  })
}

export async function createStakeholderContact(
  input: StakeholderContactFormInput,
  source: 'manual' | 'csv_import' | 'sponsor_sync' = 'manual'
): Promise<StakeholderContact> {
  const parsed = stakeholderContactSchema.parse(input)
  const userId = await getCurrentUserId()

  const displayName =
    parsed.entity_type === 'organization'
      ? parsed.full_name?.trim() || parsed.organization?.trim() || 'Organisasi'
      : parsed.full_name?.trim() || 'Kontak'

  const phoneNorm = parsed.phone ? validateIndonesianPhone(parsed.phone).normalized : null
  const waNorm = parsed.whatsapp_number
    ? validateIndonesianPhone(parsed.whatsapp_number).normalized
    : null
  const emailNorm = normalizeEmailKey(parsed.email)

  const { data, error } = await supabase
    .from('stakeholder_contacts')
    .insert({
      entity_type: parsed.entity_type as StakeholderEntityType,
      full_name: displayName,
      job_title: parsed.job_title?.trim() || null,
      organization: parsed.organization?.trim() || null,
      category_id: parsed.category_id?.trim() || null,
      category: parsed.category.trim(),
      phone: parsed.phone?.trim() || null,
      phone_normalized: phoneNorm,
      whatsapp_number: parsed.whatsapp_number?.trim() || null,
      whatsapp_normalized: waNorm,
      email: parsed.email?.trim() || null,
      email_normalized: emailNorm,
      address: parsed.address?.trim() || null,
      maps_url: parsed.maps_url?.trim() || null,
      notes: parsed.notes?.trim() || null,
      is_important: parsed.is_important,
      contact_source: source,
      sponsor_id: parsed.sponsor_id?.trim() || null,
      created_by: userId,
      updated_by: userId,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal menyimpan kontak: ${error?.message || 'Unknown error'}`)
  }

  return data as StakeholderContact
}

export async function updateStakeholderContact(
  id: string,
  input: StakeholderContactFormInput
): Promise<StakeholderContact> {
  const parsed = stakeholderContactSchema.parse(input)
  const userId = await getCurrentUserId()

  const displayName =
    parsed.entity_type === 'organization'
      ? parsed.full_name?.trim() || parsed.organization?.trim() || 'Organisasi'
      : parsed.full_name?.trim() || 'Kontak'

  const phoneNorm = parsed.phone ? validateIndonesianPhone(parsed.phone).normalized : null
  const waNorm = parsed.whatsapp_number
    ? validateIndonesianPhone(parsed.whatsapp_number).normalized
    : null
  const emailNorm = normalizeEmailKey(parsed.email)

  const { data, error } = await supabase
    .from('stakeholder_contacts')
    .update({
      entity_type: parsed.entity_type as StakeholderEntityType,
      full_name: displayName,
      job_title: parsed.job_title?.trim() || null,
      organization: parsed.organization?.trim() || null,
      category_id: parsed.category_id?.trim() || null,
      category: parsed.category.trim(),
      phone: parsed.phone?.trim() || null,
      phone_normalized: phoneNorm,
      whatsapp_number: parsed.whatsapp_number?.trim() || null,
      whatsapp_normalized: waNorm,
      email: parsed.email?.trim() || null,
      email_normalized: emailNorm,
      address: parsed.address?.trim() || null,
      maps_url: parsed.maps_url?.trim() || null,
      notes: parsed.notes?.trim() || null,
      is_important: parsed.is_important,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal memperbarui kontak: ${error?.message || 'Unknown error'}`)
  }

  return data as StakeholderContact
}

export interface DeleteStakeholderResult {
  deleted_contact_id: string
  full_name: string
  deleted_pics: number
  deleted_notes: number
  cleared_program_links: number
  cleared_event_links: number
  cleared_meeting_links: number
  cleared_activity_links: number
  unlinked_sponsors: number
}

export async function deleteStakeholderContact(id: string): Promise<DeleteStakeholderResult> {
  const { data, error } = await supabase.rpc('delete_stakeholder_contact_cascade', {
    p_contact_id: id,
  })
  if (error) {
    throw new Error(`Gagal menghapus kontak: ${error.message}`)
  }
  return data as DeleteStakeholderResult
}

export async function saveStakeholderPics(
  contactId: string,
  pics: Array<{ userId: string; roleLabel: string; responsibilityNotes?: string }>
): Promise<void> {
  const actorId = await getCurrentUserId()

  const { error: delErr } = await supabase
    .from('stakeholder_contact_pics')
    .delete()
    .eq('contact_id', contactId)
  if (delErr) {
    throw new Error(`Gagal memperbarui PIC internal: ${delErr.message}`)
  }

  if (pics.length === 0) return

  const { error: insErr } = await supabase.from('stakeholder_contact_pics').insert(
    pics.map((p) => ({
      contact_id: contactId,
      user_id: p.userId,
      role_label: p.roleLabel.trim() || 'Penghubung Utama',
      responsibility_notes: p.responsibilityNotes?.trim() || null,
      assigned_by: actorId,
    }))
  )
  if (insErr) {
    throw new Error(`Gagal menyimpan PIC internal: ${insErr.message}`)
  }
}

export async function saveStakeholderRelations(
  contactId: string,
  relations: {
    programIds: string[]
    eventIds: string[]
    meetingIds: string[]
    activityIds: string[]
  }
): Promise<void> {
  const actorId = await getCurrentUserId()

  await Promise.all([
    supabase.from('stakeholder_contact_programs').delete().eq('contact_id', contactId),
    supabase.from('stakeholder_contact_events').delete().eq('contact_id', contactId),
    supabase.from('stakeholder_contact_meetings').delete().eq('contact_id', contactId),
    supabase.from('stakeholder_contact_activities').delete().eq('contact_id', contactId),
  ])

  const inserts: PromiseLike<unknown>[] = []
  if (relations.programIds.length > 0) {
    inserts.push(
      supabase.from('stakeholder_contact_programs').insert(
        relations.programIds.map((programId) => ({
          contact_id: contactId,
          program_id: programId,
          created_by: actorId,
        }))
      )
    )
  }
  if (relations.eventIds.length > 0) {
    inserts.push(
      supabase.from('stakeholder_contact_events').insert(
        relations.eventIds.map((eventId) => ({
          contact_id: contactId,
          event_id: eventId,
        }))
      )
    )
  }
  if (relations.meetingIds.length > 0) {
    inserts.push(
      supabase.from('stakeholder_contact_meetings').insert(
        relations.meetingIds.map((meetingId) => ({
          contact_id: contactId,
          meeting_id: meetingId,
        }))
      )
    )
  }
  if (relations.activityIds.length > 0) {
    inserts.push(
      supabase.from('stakeholder_contact_activities').insert(
        relations.activityIds.map((activityId) => ({
          contact_id: contactId,
          activity_id: activityId,
        }))
      )
    )
  }

  await Promise.all(inserts)
}

export async function addStakeholderNote(
  contactId: string,
  noteDate: string,
  content: string
): Promise<StakeholderContactNote> {
  const actorId = await getCurrentUserId()
  const trimmed = content.trim()
  if (trimmed.length < 3) {
    throw new Error('Catatan komunikasi minimal 3 karakter.')
  }

  const { data, error } = await supabase
    .from('stakeholder_contact_notes')
    .insert({
      contact_id: contactId,
      note_date: noteDate,
      content: trimmed,
      created_by: actorId,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal menambah catatan komunikasi: ${error?.message || 'Unknown error'}`)
  }

  return data as StakeholderContactNote
}

export async function deleteStakeholderNote(noteId: string): Promise<void> {
  const { error } = await supabase.from('stakeholder_contact_notes').delete().eq('id', noteId)
  if (error) {
    throw new Error(`Gagal menghapus catatan: ${error.message}`)
  }
}

export async function createStakeholderCategory(name: string, description?: string): Promise<StakeholderCategory> {
  const actorId = await getCurrentUserId()
  const trimmed = name.trim()
  if (trimmed.length < 2) {
    throw new Error('Nama kategori minimal 2 karakter.')
  }
  const slug = trimmed
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')

  const { data, error } = await supabase
    .from('stakeholder_categories')
    .insert({
      slug,
      name: trimmed,
      description: description?.trim() || null,
      is_system: false,
      created_by: actorId,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Gagal menambah kategori: ${error?.message || 'Unknown error'}`)
  }
  return data as StakeholderCategory
}

export async function deleteStakeholderCategory(categoryId: string): Promise<void> {
  const { error } = await supabase.from('stakeholder_categories').delete().eq('id', categoryId)
  if (error) {
    throw new Error(`Gagal menghapus kategori: ${error.message}`)
  }
}

export async function fetchStakeholderAuditHistory(
  contactId: string
): Promise<StakeholderAuditEntry[]> {
  const { data, error } = await supabase
    .from('audit_events')
    .select('id, actor_id, action, description, created_at')
    .eq('table_name', 'stakeholder_contacts')
    .eq('record_id', contactId)
    .order('created_at', { ascending: false })
    .limit(25)

  if (error) return []
  return (data ?? []) as StakeholderAuditEntry[]
}

export async function importStakeholderCsvRows(
  rows: CsvContactPreviewRow[],
  categories: StakeholderCategory[],
  skipDuplicates = true
): Promise<{ succeeded: number; failed: number; skipped: number; errors: string[] }> {
  let succeeded = 0
  let failed = 0
  let skipped = 0
  const errors: string[] = []

  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]))

  for (const row of rows) {
    if (row.errors.length > 0) {
      failed += 1
      errors.push(`Baris ${row.rowIndex} (${row.full_name}): ${row.errors.join('; ')}`)
      continue
    }
    if (row.isDuplicate && skipDuplicates) {
      skipped += 1
      continue
    }
    try {
      const matchedCat = catByName.get(row.category.toLowerCase())
      await createStakeholderContact(
        {
          entity_type: row.entity_type,
          full_name: row.full_name,
          job_title: row.job_title || undefined,
          organization: row.organization || undefined,
          category_id: matchedCat?.id,
          category: matchedCat?.name ?? row.category,
          phone: row.phone || undefined,
          whatsapp_number: row.whatsapp_number || undefined,
          email: row.email || undefined,
          address: row.address || undefined,
          notes: row.notes || undefined,
          is_important: false,
        },
        'csv_import'
      )
      succeeded += 1
    } catch (err) {
      failed += 1
      errors.push(
        `Baris ${row.rowIndex} (${row.full_name}): ${err instanceof Error ? err.message : 'Gagal simpan'}`
      )
    }
  }

  return { succeeded, failed, skipped, errors }
}
