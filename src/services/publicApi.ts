import { ROLE_SORT_ORDER } from '@/lib/directory'
import { env } from '@/lib/env'
import { supabase } from '@/lib/supabase'
import type { AcademicStatus, KknRole, WorkProgramStatus } from '@/types/database'

export interface PublicWorkProgram {
  id: string
  title: string
  description: string | null
  status: WorkProgramStatus
  start_date: string | null
  end_date: string | null
  publication_status: 'published'
  created_at: string
  updated_at: string
}

export interface PublicAnnouncement {
  id: string
  title: string
  content: string
  status: 'published'
  published_at: string | null
  created_at: string
}

export interface PublicMediaAsset {
  id: string
  title: string | null
  caption: string | null
  category?: string | null
  event_date?: string | null
  location?: string | null
  slug?: string | null
  cover_file_id?: string | null
  cover_url?: string | null
  photo_count?: number
  publication_status: 'published'
  published_at: string | null
  created_at: string
}

// Rich public documentation for gallery
export interface PublicDocumentation {
  id: string
  title: string | null
  caption: string | null
  category: string | null
  event_date: string | null
  location: string | null
  photographer: string | null
  description_long: string | null
  slug: string | null
  cover_file_id: string | null
  primary_file_id: string | null
  photo_count: number
  published_at: string | null
  created_at: string
}

export interface PublicDocumentationDetail extends PublicDocumentation {
  photo_file_ids: string[]
}

export interface PublicDocumentationCategory {
  category: string
  item_count: number
}

export interface PublicTeamMember {
  id: string
  full_name: string
  university: string | null
  study_program: string
  academic_status: AcademicStatus
  position_label: string
  role: KknRole
  division: string | null
  has_photo: boolean
}

export interface HomePublicOverview {
  programs: PublicWorkProgram[]
  programsCount: number
  announcements: PublicAnnouncement[]
  announcementsCount: number
  media: PublicDocumentation[]
  mediaCount: number
}

export async function fetchPublishedPrograms(limit = 50): Promise<PublicWorkProgram[]> {
  const { data, error } = await supabase
    .from('work_programs')
    .select(
      'id, title, description, status, start_date, end_date, publication_status, created_at, updated_at'
    )
    .eq('publication_status', 'published')
    .order('start_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    throw new Error(`Gagal memuat program kerja publik: ${error.message}`)
  }

  return (data ?? []) as PublicWorkProgram[]
}

export async function fetchPublishedAnnouncements(limit = 10): Promise<PublicAnnouncement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, content, status, published_at, created_at')
    .eq('status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    throw new Error(`Gagal memuat pengumuman publik: ${error.message}`)
  }

  return (data ?? []) as PublicAnnouncement[]
}

export async function fetchPublishedMediaAssets(limit = 40): Promise<PublicMediaAsset[]> {
  const { data, error } = await supabase
    .from('media_assets')
    .select('id, title, caption, category, event_date, location, slug, cover_file_id, file_id, publication_status, published_at, created_at')
    .eq('publication_status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    throw new Error(`Gagal memuat dokumentasi publik: ${error.message}`)
  }

  return ((data ?? []) as Record<string, unknown>[]).map((d) => ({
    id: d.id as string,
    title: d.title as string | null,
    caption: d.caption as string | null,
    category: d.category as string | null,
    event_date: d.event_date as string | null,
    location: d.location as string | null,
    slug: d.slug as string | null,
    cover_file_id: (d.cover_file_id ?? d.file_id) as string | null,
    cover_url: null,
    publication_status: 'published' as const,
    published_at: d.published_at as string | null,
    created_at: d.created_at as string,
  }))
}

// ─────────────────────────────────────────────
// Rich documentation gallery — via RPC
// ─────────────────────────────────────────────

export async function fetchPublicDocumentationList(options: {
  category?: string | null
  search?: string | null
  limit?: number
  offset?: number
} = {}): Promise<PublicDocumentation[]> {
  const { category = null, search = null, limit = 24, offset = 0 } = options

  const { data, error } = await supabase.rpc('get_public_documentation_list', {
    p_category: category || null,
    p_search: search || null,
    p_limit: limit,
    p_offset: offset,
  })

  if (error) {
    // Fallback to basic query if RPC not yet deployed
    if (error.code === 'PGRST202' || error.message.includes('function') || error.message.includes('does not exist')) {
      return fetchPublicDocumentationListFallback(options)
    }
    throw new Error(`Gagal memuat galeri dokumentasi: ${error.message}`)
  }

  return ((data ?? []) as PublicDocumentation[]).map((d) => ({
    ...d,
    photo_count: Number(d.photo_count) || 1,
  }))
}

// Fallback: basic query when RPC not available yet
async function fetchPublicDocumentationListFallback(options: {
  category?: string | null
  search?: string | null
  limit?: number
  offset?: number
} = {}): Promise<PublicDocumentation[]> {
  const { limit = 24, offset = 0 } = options

  let query = supabase
    .from('media_assets')
    .select('id, title, caption, category, event_date, location, photographer, description_long, slug, cover_file_id, file_id, published_at, created_at')
    .eq('publication_status', 'published')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (options.category) query = query.eq('category', options.category)
  if (options.search) query = query.ilike('title', `%${options.search}%`)

  const { data, error } = await query
  if (error) throw new Error(`Gagal memuat dokumentasi: ${error.message}`)

  return ((data ?? []) as Record<string, unknown>[]).map((d) => ({
    id: d.id as string,
    title: d.title as string | null,
    caption: d.caption as string | null,
    category: d.category as string | null,
    event_date: d.event_date as string | null,
    location: d.location as string | null,
    photographer: d.photographer as string | null,
    description_long: d.description_long as string | null,
    slug: d.slug as string | null,
    cover_file_id: (d.cover_file_id ?? d.file_id) as string | null,
    primary_file_id: d.file_id as string | null,
    photo_count: 1,
    published_at: d.published_at as string | null,
    created_at: d.created_at as string,
  }))
}

export async function fetchPublicDocumentationDetail(
  idOrSlug: string
): Promise<PublicDocumentationDetail | null> {
  // Determine if idOrSlug is a UUID
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idOrSlug)

  const { data, error } = await supabase.rpc('get_public_documentation_detail', {
    p_asset_id: isUuid ? idOrSlug : null,
    p_slug: !isUuid ? idOrSlug : null,
  })

  if (error) {
    if (error.code === 'PGRST202' || error.message.includes('function') || error.message.includes('does not exist')) {
      return fetchPublicDocumentationDetailFallback(idOrSlug, isUuid)
    }
    throw new Error(`Gagal memuat detail dokumentasi: ${error.message}`)
  }

  const rows = (data ?? []) as PublicDocumentationDetail[]
  if (rows.length === 0) return null

  const row = rows[0]
  return {
    ...row,
    photo_count: Number(row.photo_count) || 1,
    photo_file_ids: Array.isArray(row.photo_file_ids) ? row.photo_file_ids : [row.primary_file_id].filter(Boolean) as string[],
  }
}

async function fetchPublicDocumentationDetailFallback(
  idOrSlug: string,
  isUuid: boolean
): Promise<PublicDocumentationDetail | null> {
  let query = supabase
    .from('media_assets')
    .select('id, title, caption, category, event_date, location, photographer, description_long, slug, cover_file_id, file_id, published_at, created_at')
    .eq('publication_status', 'published')

  if (isUuid) query = query.eq('id', idOrSlug)
  else query = query.eq('slug', idOrSlug)

  const { data, error } = await query.maybeSingle()
  if (error || !data) return null

  const d = data as Record<string, unknown>
  const primaryFileId = d.file_id as string | null
  return {
    id: d.id as string,
    title: d.title as string | null,
    caption: d.caption as string | null,
    category: d.category as string | null,
    event_date: d.event_date as string | null,
    location: d.location as string | null,
    photographer: d.photographer as string | null,
    description_long: d.description_long as string | null,
    slug: d.slug as string | null,
    cover_file_id: (d.cover_file_id ?? d.file_id) as string | null,
    primary_file_id: primaryFileId,
    photo_file_ids: primaryFileId ? [primaryFileId] : [],
    photo_count: 1,
    published_at: d.published_at as string | null,
    created_at: d.created_at as string,
  }
}

export async function fetchPublicDocumentationCategories(): Promise<PublicDocumentationCategory[]> {
  const { data, error } = await supabase.rpc('get_public_documentation_categories')

  if (error) {
    // Fallback: derive from direct query
    const { data: fallbackData } = await supabase
      .from('media_assets')
      .select('category')
      .eq('publication_status', 'published')
      .not('category', 'is', null)
    if (fallbackData) {
      const counts: Record<string, number> = {}
      for (const row of fallbackData as { category: string | null }[]) {
        if (row.category) counts[row.category] = (counts[row.category] || 0) + 1
      }
      return Object.entries(counts)
        .map(([category, item_count]) => ({ category, item_count }))
        .sort((a, b) => b.item_count - a.item_count)
    }
    return []
  }

  return ((data ?? []) as PublicDocumentationCategory[]).map((d) => ({
    ...d,
    item_count: Number(d.item_count),
  }))
}

export type PublicMediaErrorCode =
  | 'MISSING_URL'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'SIGNED_URL_FAILED'
  | 'NETWORK_ERROR'

export class PublicMediaError extends Error {
  code: PublicMediaErrorCode
  status?: number
  retryable: boolean

  constructor(code: PublicMediaErrorCode, message: string, options?: { status?: number; retryable?: boolean }) {
    super(message)
    this.name = 'PublicMediaError'
    this.code = code
    this.status = options?.status
    this.retryable = options?.retryable ?? (code === 'NETWORK_ERROR' || code === 'SIGNED_URL_FAILED')
  }
}

export interface PublicDocumentationMedia {
  signedUrl: string
  expiresIn: number
  expiresAt: number
  mimeType: string | null
}

/**
 * Get a public signed URL + metadata (mimeType, expiry) for a documentation photo/video via Edge Function.
 * Only works for files belonging to published media_assets or activity_documentations.
 */
export async function fetchPublicDocumentationMedia(
  fileId: string,
  assetId?: string
): Promise<PublicDocumentationMedia> {
  if (!fileId) {
    throw new PublicMediaError('MISSING_URL', 'Referensi berkas media belum tersedia.', {
      retryable: false,
    })
  }

  const params = new URLSearchParams({ fileId })
  if (assetId) params.set('assetId', assetId)

  const url = `${env.VITE_SUPABASE_URL}/functions/v1/public-documentation-photo?${params.toString()}`

  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
    })
  } catch {
    throw new PublicMediaError(
      'NETWORK_ERROR',
      'Koneksi jaringan gagal saat memuat media. Periksa koneksi Anda lalu coba lagi.',
      { retryable: true }
    )
  }

  const payload = (await response.json().catch(() => null)) as {
    signedUrl?: string
    expiresIn?: number
    mimeType?: string
    error?: string
  } | null

  if (!response.ok) {
    if (response.status === 403) {
      throw new PublicMediaError(
        'FORBIDDEN',
        payload?.error || 'Akses ke media ini ditolak.',
        { status: 403, retryable: false }
      )
    }
    if (response.status === 404) {
      throw new PublicMediaError(
        'NOT_FOUND',
        payload?.error || 'Objek media tidak ditemukan atau belum dipublikasikan.',
        { status: 404, retryable: false }
      )
    }
    throw new PublicMediaError(
      'SIGNED_URL_FAILED',
      payload?.error || 'Gagal membuat tautan sementara untuk media.',
      { status: response.status, retryable: true }
    )
  }

  if (typeof payload?.signedUrl !== 'string' || !payload.signedUrl.trim()) {
    throw new PublicMediaError(
      'MISSING_URL',
      'Tautan media tidak tersedia dari server.',
      { status: response.status, retryable: true }
    )
  }

  const expiresIn = typeof payload.expiresIn === 'number' && payload.expiresIn > 0 ? payload.expiresIn : 300
  return {
    signedUrl: payload.signedUrl,
    expiresIn,
    expiresAt: Date.now() + expiresIn * 1000,
    mimeType: typeof payload.mimeType === 'string' ? payload.mimeType : null,
  }
}

/**
 * Get a public signed URL for a documentation photo via Edge Function.
 * Only works for files belonging to published media_assets or activity_documentations.
 */
export async function fetchPublicDocumentationPhotoUrl(
  fileId: string,
  assetId?: string
): Promise<string | null> {
  if (!fileId) return null
  try {
    const media = await fetchPublicDocumentationMedia(fileId, assetId)
    return media.signedUrl
  } catch {
    return null
  }
}

export async function fetchHomePublicOverview(): Promise<HomePublicOverview> {
  const [
    programsRes,
    programsCountRes,
    announcementsRes,
    announcementsCountRes,
    docsResult,
    mediaCountRes,
  ] = await Promise.all([
    supabase
      .from('work_programs')
      .select(
        'id, title, description, status, start_date, end_date, publication_status, created_at, updated_at'
      )
      .eq('publication_status', 'published')
      .order('start_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(3),
    supabase
      .from('work_programs')
      .select('id', { count: 'exact', head: true })
      .eq('publication_status', 'published'),
    supabase
      .from('announcements')
      .select('id, title, content, status, published_at, created_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(3),
    supabase
      .from('announcements')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'published'),
    fetchPublicDocumentationList({ limit: 3 }).catch((err) => {
      console.warn('Gagal memuat galeri beranda via RPC, mencoba fallback:', err)
      return fetchPublicDocumentationListFallback({ limit: 3 }).catch(() => [])
    }),
    supabase.rpc('get_public_documentation_count').then(async (res) => {
      if (!res.error && typeof res.data === 'number') {
        return { count: res.data, error: null }
      }
      const fallback = await supabase
        .from('media_assets')
        .select('id', { count: 'exact', head: true })
        .eq('publication_status', 'published')
      return { count: fallback.count ?? 0, error: fallback.error }
    }),
  ])

  const firstError =
    programsRes.error ||
    programsCountRes.error ||
    announcementsRes.error ||
    announcementsCountRes.error ||
    mediaCountRes.error

  if (firstError) {
    throw new Error(`Gagal memuat ringkasan portal publik: ${firstError.message}`)
  }

  return {
    programs: (programsRes.data ?? []) as PublicWorkProgram[],
    programsCount: programsCountRes.count ?? 0,
    announcements: (announcementsRes.data ?? []) as PublicAnnouncement[],
    announcementsCount: announcementsCountRes.count ?? 0,
    media: (docsResult ?? []) as PublicDocumentation[],
    mediaCount: mediaCountRes.count ?? 0,
  }
}

/**
 * Fetches non-sensitive active team directory entries for the public /tim page.
 * Reads from the Single Source of Truth `public.kkn_team_directory` via RPC
 * so PII (NIM, phone numbers, linked auth IDs, storage paths) is never exposed.
 */
export async function fetchPublicTeamDirectory(): Promise<PublicTeamMember[]> {
  const { data, error } = await supabase.rpc('get_public_team_profiles')

  if (error) {
    throw new Error(`Gagal memuat direktori tim KKN: ${error.message}`)
  }

  const rows = (data ?? []) as PublicTeamMember[]
  return [...rows].sort((a, b) => {
    const rankDiff = (ROLE_SORT_ORDER[a.role] ?? 99) - (ROLE_SORT_ORDER[b.role] ?? 99)
    if (rankDiff !== 0) return rankDiff
    return a.full_name.localeCompare(b.full_name, 'id')
  })
}

export async function fetchPublicTeamPhotoUrl(memberId: string): Promise<string | null> {
  const url = `${env.VITE_SUPABASE_URL}/functions/v1/public-team-photo?memberId=${encodeURIComponent(memberId)}`
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
  })

  if (!response.ok) {
    return null
  }

  const payload = (await response.json().catch(() => null)) as { signedUrl?: string } | null
  return typeof payload?.signedUrl === 'string' ? payload.signedUrl : null
}

// ─────────────────────────────────────────────
// Struktur Pengurus KKN Organization Structure
// ─────────────────────────────────────────────

export const DEFAULT_ORGANIZATION_STRUCTURE_URL =
  '/assets/team/struktur-pengurus-kkn-desa-pringgasela-selatan.png'

export const DEFAULT_TEAM_STRUCTURE_IMAGE = DEFAULT_ORGANIZATION_STRUCTURE_URL

export interface OrganizationStructureData {
  imageUrl: string
  fileId: string | null
  updatedAt: string | null
  title: string
  isCustom: boolean
}

export async function fetchPublicOrganizationStructure(): Promise<OrganizationStructureData> {
  const fallbackResult: OrganizationStructureData = {
    imageUrl: DEFAULT_ORGANIZATION_STRUCTURE_URL,
    fileId: null,
    updatedAt: null,
    title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
    isCustom: false,
  }

  // 1. Try reading from group_settings
  try {
    const { data: settings } = await supabase
      .from('group_settings')
      .select('organization_structure_url, organization_structure_file_id, structure_photo_url, structure_photo_file_id, important_notes, updated_at')
      .eq('id', 1)
      .maybeSingle()

    if (settings) {
      const explicitUrl =
        ((settings as any).organization_structure_url as string | undefined) ||
        ((settings as any).structure_photo_url as string | undefined)
      const explicitFileId =
        ((settings as any).organization_structure_file_id as string | undefined) ||
        ((settings as any).structure_photo_file_id as string | undefined)

      if (explicitUrl && explicitUrl.trim() !== '') {
        return {
          imageUrl: explicitUrl,
          fileId: explicitFileId ?? null,
          updatedAt: settings.updated_at,
          title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
          isCustom: explicitUrl !== DEFAULT_ORGANIZATION_STRUCTURE_URL,
        }
      }

      // Check fallback marker in important_notes
      if (settings.important_notes && settings.important_notes.includes('__KKN_ORG_STRUCTURE__:')) {
        const match = settings.important_notes.match(/__KKN_ORG_STRUCTURE__:([^\s\n\r]+)/)
        if (match && match[1]) {
          const storedUrl = match[1].trim()
          return {
            imageUrl: storedUrl,
            fileId: explicitFileId ?? null,
            updatedAt: settings.updated_at,
            title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
            isCustom: storedUrl !== DEFAULT_ORGANIZATION_STRUCTURE_URL,
          }
        }
      }
    }
  } catch (err) {
    console.warn('Gagal membaca struktur organisasi dari group_settings:', err)
  }

  // 2. Try published media_assets with category 'struktur_organisasi'
  try {
    const { data: media } = await supabase
      .from('media_assets')
      .select('id, file_id, cover_file_id, created_at, title')
      .eq('category', 'struktur_organisasi')
      .eq('publication_status', 'published')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (media) {
      const targetFileId = media.cover_file_id || media.file_id
      if (targetFileId) {
        const photoUrl = await fetchPublicDocumentationPhotoUrl(targetFileId, media.id)
        if (photoUrl) {
          return {
            imageUrl: photoUrl,
            fileId: targetFileId,
            updatedAt: media.created_at,
            title: media.title || 'Struktur Pengurus KKN Desa Pringgasela Selatan',
            isCustom: true,
          }
        }
      }
    }
  } catch (err) {
    console.warn('Gagal membaca struktur organisasi dari media_assets:', err)
  }

  return fallbackResult
}

export async function updateOrganizationStructure(params: {
  file?: File | null
  imageUrl?: string | null
  resetToDefault?: boolean
}): Promise<OrganizationStructureData> {
  const { data: userData, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userData.user) {
    throw new Error('Sesi login admin tidak valid. Silakan masuk ulang.')
  }

  if (params.resetToDefault) {
    // Reset to default initial graphic
    try {
      await supabase
        .from('group_settings')
        .update({
          organization_structure_url: DEFAULT_ORGANIZATION_STRUCTURE_URL,
          structure_photo_url: DEFAULT_ORGANIZATION_STRUCTURE_URL,
          organization_structure_file_id: null,
          structure_photo_file_id: null,
          updated_by: userData.user.id,
          updated_at: new Date().toISOString(),
        } as any)
        .eq('id', 1)
    } catch {
      // Fallback notes cleanup
    }

    return {
      imageUrl: DEFAULT_ORGANIZATION_STRUCTURE_URL,
      fileId: null,
      updatedAt: new Date().toISOString(),
      title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
      isCustom: false,
    }
  }

  let finalUrl = params.imageUrl?.trim() || ''
  let finalFileId: string | null = null

  if (params.file) {
    const { uploadPrivateFile } = await import('@/services/storageApi')
    const fileObj = await uploadPrivateFile(params.file, 'documentation')
    finalFileId = fileObj.id

    // Insert into media_assets so public-documentation-photo can securely sign and serve it to visitors
    try {
      const { data: mediaAsset } = await supabase
        .from('media_assets')
        .insert({
          title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
          caption: 'Bagan Struktur Organisasi Resmi KKN Desa Pringgasela Selatan Periode 2026–2027',
          category: 'struktur_organisasi',
          file_id: fileObj.id,
          cover_file_id: fileObj.id,
          publication_status: 'published',
          uploaded_by: userData.user.id,
          published_by: userData.user.id,
          published_at: new Date().toISOString(),
        })
        .select('id')
        .single()

      if (mediaAsset) {
        const signed = await fetchPublicDocumentationPhotoUrl(fileObj.id, mediaAsset.id)
        if (signed) {
          finalUrl = signed
        }
      }
    } catch (mediaErr) {
      console.warn('Gagal mengaitkan ke media_assets:', mediaErr)
    }
  }

  if (!finalUrl && !finalFileId) {
    throw new Error('Berkas gambar atau URL struktur organisasi wajib disediakan.')
  }

  // Persist into group_settings
  try {
    const updatePayload: Record<string, any> = {
      updated_by: userData.user.id,
      updated_at: new Date().toISOString(),
    }
    if (finalUrl) {
      updatePayload.organization_structure_url = finalUrl
      updatePayload.structure_photo_url = finalUrl
    }
    if (finalFileId) {
      updatePayload.organization_structure_file_id = finalFileId
      updatePayload.structure_photo_file_id = finalFileId
    }

    const { error: updateErr } = await supabase
      .from('group_settings')
      .update(updatePayload)
      .eq('id', 1)

    if (updateErr) {
      // Fallback: store URL in important_notes with marker if column does not exist
      const { data: currentGs } = await supabase
        .from('group_settings')
        .select('important_notes')
        .eq('id', 1)
        .maybeSingle()

      let notes = currentGs?.important_notes || ''
      notes = notes.replace(/__KKN_ORG_STRUCTURE__:[^\s\n\r]+/g, '').trim()
      notes = `${notes} __KKN_ORG_STRUCTURE__:${finalUrl}`.trim()

      await supabase
        .from('group_settings')
        .update({
          important_notes: notes,
          updated_by: userData.user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)
    }
  } catch (err) {
    console.error('Penyimpanan ke group_settings mengalami kendala:', err)
  }

  return {
    imageUrl: finalUrl || DEFAULT_ORGANIZATION_STRUCTURE_URL,
    fileId: finalFileId,
    updatedAt: new Date().toISOString(),
    title: 'Struktur Pengurus KKN Desa Pringgasela Selatan',
    isCustom: true,
  }
}



// -------------------------------------------------------------
// Public Hero Settings (via secure RPC)
// -------------------------------------------------------------
export interface PublicHeroSettings {
  hero_eyebrow: string | null
  hero_title: string | null
  hero_description: string | null
  hero_primary_cta_label: string | null
  hero_secondary_cta_label: string | null
  hero_show_secondary_cta: boolean
  hero_show_logo: boolean
  hero_is_published: boolean
}

export async function fetchPublicHeroSettings(): Promise<PublicHeroSettings | null> {
  const { data, error } = await supabase.rpc('get_public_hero_settings')
  if (error || !data) return null
  const parsed = data as PublicHeroSettings
  if (!parsed.hero_is_published) return null
  return parsed
}
