import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  isValidEmail,
  normalizeWhatsAppNumber,
} from '@/lib/sponsorContact'

export { buildMailtoUrl, buildWhatsAppUrl, isValidEmail, normalizeWhatsAppNumber }

export interface PhoneValidationResult {
  valid: boolean
  normalized: string | null
  reason?: string
}

/**
 * Validates Indonesian & international phone numbers with tolerance for spaces,
 * dashes, parentheses, leading 0, +62, or 62. Never mutates the original display format.
 */
export function validateIndonesianPhone(raw: string): PhoneValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) return { valid: true, normalized: null }

  if (/[a-zA-Z]/.test(trimmed)) {
    return { valid: false, normalized: null, reason: 'Nomor telepon tidak boleh mengandung huruf.' }
  }

  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 16) {
    return {
      valid: false,
      normalized: null,
      reason: 'Panjang nomor telepon harus antara 7 sampai 16 digit.',
    }
  }

  const normalized = normalizeWhatsAppNumber(trimmed, '62')
  return {
    valid: Boolean(normalized && normalized.length >= 7),
    normalized: normalized || null,
  }
}

export function normalizeEmailKey(raw?: string | null): string | null {
  const trimmed = raw?.trim().toLowerCase() ?? ''
  return trimmed || null
}

export function buildTelUrl(rawPhone?: string | null): string | null {
  const trimmed = rawPhone?.trim() ?? ''
  if (!trimmed) return null
  const hasPlus = trimmed.startsWith('+')
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7) return null
  return `tel:${hasPlus ? '+' : ''}${digits}`
}

export interface CsvContactPreviewRow {
  rowIndex: number
  entity_type: 'individual' | 'organization'
  full_name: string
  job_title: string
  organization: string
  category: string
  phone: string
  whatsapp_number: string
  email: string
  address: string
  notes: string
  phoneNormalized: string | null
  whatsappNormalized: string | null
  emailNormalized: string | null
  errors: string[]
  isDuplicate: boolean
  duplicateReason?: string
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

export function parseStakeholderCsv(
  csvText: string,
  existingKeys: { phones: Set<string>; emails: Set<string> }
): CsvContactPreviewRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)

  if (lines.length < 2) return []

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim())
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h))

  const iType = idx(['tipe', 'entity_type', 'jenis'])
  const iName = idx(['nama', 'full_name', 'nama_lengkap', 'name'])
  const iJob = idx(['jabatan', 'job_title', 'posisi'])
  const iOrg = idx(['instansi', 'organisasi', 'organization'])
  const iCat = idx(['kategori', 'category'])
  const iPhone = idx(['telepon', 'phone', 'no_hp', 'hp'])
  const iWa = idx(['whatsapp', 'whatsapp_number', 'wa'])
  const iEmail = idx(['email'])
  const iAddr = idx(['alamat', 'address'])
  const iNotes = idx(['catatan', 'notes'])

  const seenPhones = new Set<string>(existingKeys.phones)
  const seenEmails = new Set<string>(existingKeys.emails)

  const rows: CsvContactPreviewRow[] = []
  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r])
    const get = (colIdx: number) => (colIdx >= 0 ? (cols[colIdx] ?? '').trim() : '')

    const rawType = get(iType).toLowerCase()
    const entity_type: 'individual' | 'organization' =
      rawType === 'organization' || rawType === 'organisasi' || rawType === 'instansi'
        ? 'organization'
        : 'individual'
    const full_name = get(iName)
    const job_title = get(iJob)
    const organization = get(iOrg)
    const category = get(iCat) || 'Lainnya'
    const phone = get(iPhone)
    const whatsapp_number = get(iWa)
    const email = get(iEmail)
    const address = get(iAddr)
    const notes = get(iNotes)

    const errors: string[] = []
    if (!full_name && !organization) {
      errors.push('Nama atau instansi wajib diisi.')
    }

    const phoneRes = validateIndonesianPhone(phone)
    if (!phoneRes.valid && phoneRes.reason) errors.push(phoneRes.reason)

    const waRes = validateIndonesianPhone(whatsapp_number)
    if (!waRes.valid && waRes.reason) errors.push(`WhatsApp: ${waRes.reason}`)

    if (email && !isValidEmail(email)) {
      errors.push('Format email tidak valid.')
    }

    const emailNorm = normalizeEmailKey(email)
    let isDuplicate = false
    let duplicateReason: string | undefined

    if (phoneRes.normalized && seenPhones.has(phoneRes.normalized)) {
      isDuplicate = true
      duplicateReason = `Nomor telepon ${phone} sudah terdaftar`
    } else if (waRes.normalized && seenPhones.has(waRes.normalized)) {
      isDuplicate = true
      duplicateReason = `Nomor WhatsApp ${whatsapp_number} sudah terdaftar`
    } else if (emailNorm && seenEmails.has(emailNorm)) {
      isDuplicate = true
      duplicateReason = `Email ${email} sudah terdaftar`
    }

    if (phoneRes.normalized) seenPhones.add(phoneRes.normalized)
    if (waRes.normalized) seenPhones.add(waRes.normalized)
    if (emailNorm) seenEmails.add(emailNorm)

    rows.push({
      rowIndex: r + 1,
      entity_type,
      full_name: full_name || organization,
      job_title,
      organization,
      category,
      phone,
      whatsapp_number,
      email,
      address,
      notes,
      phoneNormalized: phoneRes.normalized,
      whatsappNormalized: waRes.normalized,
      emailNormalized: emailNorm,
      errors,
      isDuplicate,
      duplicateReason,
    })
  }

  return rows
}
