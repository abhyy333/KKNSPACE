import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { uploadPrivateFile } from '@/services/storageApi'
import type {
  ActivityDocCategory,
  ActivityDocumentation,
  ActivityDocumentationPhoto,
  FileObject,
  PublicationStatus,
} from '@/types/database'

export interface KknDateRangeConfig {
  startDate: string | null
  endDate: string | null
  timezone: string
  source: 'group_settings' | 'kkn_timeline_settings' | 'none'
}

const MS_PER_DAY = 86_400_000

/** Returns today's YYYY-MM-DD in Asia/Makassar (or given IANA timezone). */
export function getLocalDateKey(timezone = 'Asia/Makassar'): string {
  return isoToLocalDateKey(new Date(), timezone)
}

/** Converts an ISO timestamp or Date to YYYY-MM-DD in the given IANA timezone without UTC shift. */
export function isoToLocalDateKey(input: string | Date, timezone = 'Asia/Makassar'): string {
  const dt = typeof input === 'string' ? new Date(input) : input
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt)

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

/** Parse YYYY-MM-DD as UTC midnight to compute exact calendar-day differences without DST drift. */
function parseDateKeyUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n))
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const dt = new Date(parseDateKeyUtcMs(dateKey) + days * MS_PER_DAY)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function diffCalendarDays(targetDateKey: string, startDateKey: string): number {
  return Math.round((parseDateKeyUtcMs(targetDateKey) - parseDateKeyUtcMs(startDateKey)) / MS_PER_DAY)
}

export function computeKknDayNumber(
  activityDateKey: string,
  kknStartDateKey: string | null
): number | null {
  if (!kknStartDateKey || !activityDateKey) return null
  return diffCalendarDays(activityDateKey, kknStartDateKey) + 1
}

export function formatIndonesianDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n))
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1))
  return dt.toLocaleDateString('id-ID', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function buildKknDateRange(
  startDateKey: string | null,
  endDateKey: string | null
): string[] {
  if (!startDateKey || !endDateKey || endDateKey < startDateKey) return []
  const total = diffCalendarDays(endDateKey, startDateKey) + 1
  const cappedTotal = Math.min(Math.max(total, 0), 365)
  const dates: string[] = []
  for (let i = 0; i < cappedTotal; i++) {
    dates.push(addDaysToDateKey(startDateKey, i))
  }
  return dates
}

export async function fetchOfficialKknDateRange(): Promise<KknDateRangeConfig> {
  const [groupRes, timelineRes] = await Promise.all([
    supabase
      .from('group_settings')
      .select('period_start, period_end')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('kkn_timeline_settings')
      .select('start_date, end_date, timezone')
      .limit(1)
      .maybeSingle(),
  ])

  const timezone = timelineRes.data?.timezone || 'Asia/Makassar'
  const gStart = groupRes.data?.period_start || null
  const gEnd = groupRes.data?.period_end || null
  if (gStart || gEnd) {
    return {
      startDate: gStart ?? timelineRes.data?.start_date ?? null,
      endDate: gEnd ?? timelineRes.data?.end_date ?? null,
      timezone,
      source: 'group_settings',
    }
  }

  if (timelineRes.data?.start_date || timelineRes.data?.end_date) {
    return {
      startDate: timelineRes.data.start_date ?? null,
      endDate: timelineRes.data.end_date ?? null,
      timezone,
      source: 'kkn_timeline_settings',
    }
  }

  return {
    startDate: null,
    endDate: null,
    timezone,
    source: 'none',
  }
}

export const dailyActivitySchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Judul kegiatan minimal 3 karakter')
    .max(150, 'Judul kegiatan maksimal 150 karakter'),
  activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal kegiatan wajib diisi'),
  start_time: z.string().trim().max(10).optional(),
  end_time: z.string().trim().max(10).optional(),
  location_name: z
    .string()
    .trim()
    .min(2, 'Lokasi kegiatan minimal 2 karakter')
    .max(150, 'Lokasi maksimal 150 karakter'),
  dusun_name: z.string().trim().max(100).optional(),
  category: z.enum(['program_kerja', 'observasi_survei', 'kegiatan_desa', 'sosialisasi', 'lainnya']),
  work_program_id: z.string().optional(),
  pic_user_id: z.string().optional(),
  involved_member_ids: z.array(z.string()).default([]),
  description: z
    .string()
    .trim()
    .min(5, 'Deskripsi kegiatan minimal 5 karakter')
    .max(5000, 'Deskripsi maksimal 5000 karakter'),
  results: z.string().trim().max(3000, 'Hasil kegiatan maksimal 3000 karakter').optional(),
  publication_status: z.enum(['draft', 'published', 'archived']),
})

export type DailyActivityFormInput = z.infer<typeof dailyActivitySchema>

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  const suffix = crypto.randomUUID().slice(0, 8)
  return `${base || 'kegiatan'}-${suffix}`
}

async function getCurrentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }
  return data.user.id
}

export interface FetchDailyActivitiesOptions {
  workProgramId?: string
  startDate?: string
  endDate?: string
}

function mapLegacyCategory(raw: string | null): ActivityDocCategory {
  const norm = (raw ?? '').toLowerCase()
  if (norm.includes('program')) return 'program_kerja'
  if (norm.includes('observasi') || norm.includes('survei')) return 'observasi_survei'
  if (norm.includes('sosialisasi')) return 'sosialisasi'
  if (norm.includes('desa')) return 'kegiatan_desa'
  return 'lainnya'
}

export async function fetchDailyActivities(
  workProgramIdOrOptions?: string | FetchDailyActivitiesOptions
): Promise<ActivityDocumentation[]> {
  const options: FetchDailyActivitiesOptions =
    typeof workProgramIdOrOptions === 'string'
      ? { workProgramId: workProgramIdOrOptions }
      : workProgramIdOrOptions ?? {}

  let query = supabase
    .from('activity_documentations')
    .select('*')
    .order('activity_date', { ascending: true })
    .order('start_time', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })

  if (options.workProgramId) {
    query = query.eq('work_program_id', options.workProgramId)
  }
  if (options.startDate) {
    query = query.gte('activity_date', options.startDate)
  }
  if (options.endDate) {
    query = query.lte('activity_date', options.endDate)
  }

  const mediaPromise = options.workProgramId
    ? Promise.resolve({ data: [], error: null })
    : supabase
        .from('media_assets')
        .select('id, title, caption, category, event_date, location, photographer, description_long, slug, file_id, cover_file_id, publication_status, published_at, created_at')
        .order('created_at', { ascending: true })

  const [actRes, mediaRes] = await Promise.all([query, mediaPromise])
  if (actRes.error) {
    throw new Error(`Gagal memuat dokumentasi kegiatan: ${actRes.error.message}`)
  }
  if (mediaRes.error) {
    throw new Error(`Gagal memuat arsip galeri dokumentasi: ${mediaRes.error.message}`)
  }

  const rows = ((actRes.data ?? []) as ActivityDocumentation[]).map((r) => ({
    ...r,
    source_table: 'activity_documentations' as const,
  }))

  interface LegacyMediaRow {
    id: string
    title: string | null
    caption: string | null
    category: string | null
    event_date: string | null
    location: string | null
    photographer: string | null
    description_long: string | null
    slug: string | null
    file_id: string | null
    cover_file_id: string | null
    publication_status: PublicationStatus
    published_at: string | null
    created_at: string
  }

  const rawMedia = ((mediaRes.data ?? []) as LegacyMediaRow[])
    .map((m) => {
      const resolvedDate =
        m.event_date ||
        (m.published_at ? isoToLocalDateKey(m.published_at) : isoToLocalDateKey(m.created_at))
      return { row: m, resolvedDate }
    })
    .filter(({ resolvedDate }) => {
      if (options.startDate && resolvedDate < options.startDate) return false
      if (options.endDate && resolvedDate > options.endDate) return false
      return true
    })

  if (rows.length === 0 && rawMedia.length === 0) return []

  const activityIds = rows.map((r) => r.id)
  const mediaIds = rawMedia.map(({ row }) => row.id)

  const [actPhotosRes, docPhotosRes] = await Promise.all([
    activityIds.length > 0
      ? supabase
          .from('activity_documentation_photos')
          .select('*')
          .in('activity_id', activityIds)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    mediaIds.length > 0
      ? supabase
          .from('documentation_photos')
          .select('id, asset_id, file_id, caption, sort_order, created_at')
          .in('asset_id', mediaIds)
          .order('sort_order', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ])

  if (actPhotosRes.error) {
    throw new Error(`Gagal memuat lampiran media kegiatan: ${actPhotosRes.error.message}`)
  }

  const photos = (actPhotosRes.data ?? []) as ActivityDocumentationPhoto[]
  const legacyPhotos = (docPhotosRes.data ?? []) as {
    id: string
    asset_id: string
    file_id: string
    caption: string | null
    sort_order: number
    created_at: string
  }[]

  const fileIds = Array.from(
    new Set([
      ...photos.map((p) => p.file_id).filter((id): id is string => Boolean(id)),
      ...legacyPhotos.map((p) => p.file_id).filter((id): id is string => Boolean(id)),
      ...rawMedia.map(({ row }) => row.cover_file_id).filter((id): id is string => Boolean(id)),
      ...rawMedia.map(({ row }) => row.file_id).filter((id): id is string => Boolean(id)),
    ])
  )

  const fileMap = new Map<string, FileObject>()
  if (fileIds.length > 0) {
    const { data: filesData } = await supabase
      .from('file_objects')
      .select('id, bucket_id, object_path, original_name, mime_type, file_size, uploaded_by, created_at')
      .in('id', fileIds)
    for (const f of (filesData ?? []) as FileObject[]) {
      fileMap.set(f.id, f)
    }
  }

  const photosByActivity = new Map<string, ActivityDocumentationPhoto[]>()
  for (const p of photos) {
    const list = photosByActivity.get(p.activity_id) ?? []
    list.push({
      ...p,
      file: p.file_id ? (fileMap.get(p.file_id) ?? null) : null,
    })
    photosByActivity.set(p.activity_id, list)
  }

  const legacyPhotosByAsset = new Map<string, typeof legacyPhotos>()
  for (const lp of legacyPhotos) {
    const list = legacyPhotosByAsset.get(lp.asset_id) ?? []
    list.push(lp)
    legacyPhotosByAsset.set(lp.asset_id, list)
  }

  const mappedActivities = rows.map((row) => {
    const actPhotos = photosByActivity.get(row.id) ?? []
    return {
      ...row,
      photos: actPhotos,
      photo_count: actPhotos.length,
    }
  })

  const mappedMedia: ActivityDocumentation[] = rawMedia.map(({ row: m, resolvedDate }) => {
    const seenFileIds = new Set<string>()
    const mediaPhotos: ActivityDocumentationPhoto[] = []

    const pushPhoto = (id: string, fileId: string | null, sortOrder: number, isCover: boolean, createdAt: string) => {
      if (!fileId || seenFileIds.has(fileId)) return
      seenFileIds.add(fileId)
      const fileObj = fileMap.get(fileId) ?? null
      mediaPhotos.push({
        id,
        activity_id: m.id,
        file_id: fileId,
        storage_path: fileObj?.object_path ?? '',
        caption: null,
        photographer: m.photographer,
        sort_order: sortOrder,
        is_cover: isCover,
        media_type: fileObj?.mime_type?.startsWith('video/') ? 'video' : 'image',
        created_at: createdAt,
        file: fileObj,
      })
    }

    if (m.cover_file_id) {
      pushPhoto(`${m.id}-cover`, m.cover_file_id, 0, true, m.created_at)
    }
    for (const lp of legacyPhotosByAsset.get(m.id) ?? []) {
      pushPhoto(lp.id, lp.file_id, lp.sort_order, lp.file_id === m.cover_file_id, lp.created_at)
    }
    if (m.file_id) {
      pushPhoto(`${m.id}-primary`, m.file_id, 999, m.file_id === m.cover_file_id, m.created_at)
    }

    const coverId = m.cover_file_id || m.file_id || mediaPhotos[0]?.file_id || null
    const coverFile = coverId ? (fileMap.get(coverId) ?? null) : null

    return {
      id: m.id,
      title: m.title || 'Dokumentasi Kegiatan',
      slug: m.slug || m.id,
      category: mapLegacyCategory(m.category),
      source_category_label: m.category,
      short_description: m.caption || '',
      description: m.description_long || m.caption || m.title || '',
      activity_date: resolvedDate,
      start_time: null,
      end_time: null,
      location_name: m.location || 'Desa Pringgasela Selatan',
      dusun_name: null,
      objectives: null,
      execution_steps: null,
      results: null,
      photographer_name: m.photographer,
      cover_photo_id: coverId,
      cover_photo_path: coverFile?.object_path ?? null,
      publication_status: m.publication_status,
      published_at: m.published_at,
      sort_order: 0,
      work_program_id: null,
      pic_user_id: null,
      involved_member_ids: [],
      activity_type: m.category,
      created_by: null,
      created_at: m.created_at,
      updated_at: m.created_at,
      photos: mediaPhotos,
      photo_count: mediaPhotos.length,
      source_table: 'media_assets',
    }
  })

  const combined = [...mappedActivities, ...mappedMedia]
  combined.sort((a, b) => {
    const dateCmp = a.activity_date.localeCompare(b.activity_date)
    if (dateCmp !== 0) return dateCmp
    return a.created_at.localeCompare(b.created_at)
  })
  return combined
}

export async function createDailyActivityWithMedia(
  input: DailyActivityFormInput,
  mediaFiles: File[],
  allowDirectPublish: boolean
): Promise<ActivityDocumentation> {
  const parsed = dailyActivitySchema.parse(input)
  const userId = await getCurrentUserId()
  const targetStatus: PublicationStatus = allowDirectPublish ? parsed.publication_status : 'draft'
  const nowIso = new Date().toISOString()

  const basePayload: Record<string, unknown> = {
    title: parsed.title,
    slug: slugifyTitle(parsed.title),
    category: parsed.category as ActivityDocCategory,
    activity_type: parsed.category,
    short_description: parsed.description.slice(0, 220),
    description: parsed.description,
    activity_date: parsed.activity_date,
    start_time: parsed.start_time?.trim() || null,
    end_time: parsed.end_time?.trim() || null,
    location_name: parsed.location_name,
    dusun_name: parsed.dusun_name?.trim() || null,
    results: parsed.results?.trim() || null,
    work_program_id: parsed.work_program_id?.trim() || null,
    pic_user_id: parsed.pic_user_id?.trim() || userId,
    involved_member_ids: parsed.involved_member_ids,
    publication_status: targetStatus,
    published_at: targetStatus === 'published' ? nowIso : null,
    created_by: userId,
  }

  const { data: created, error } = await supabase
    .from('activity_documentations')
    .insert(basePayload)
    .select('*')
    .single()

  if (error || !created) {
    throw new Error(`Gagal menyimpan dokumentasi kegiatan: ${error?.message || 'Unknown error'}`)
  }

  const activityId = (created as ActivityDocumentation).id
  let coverFileId: string | null = null
  let coverPath: string | null = null
  const uploadedFiles: FileObject[] = []

  try {
    for (let idx = 0; idx < mediaFiles.length; idx++) {
      const file = mediaFiles[idx]
      const fileObj = await uploadPrivateFile(file, 'documentation')
      uploadedFiles.push(fileObj)
      const isVideo = file.type.startsWith('video/')
      if (!coverFileId && !isVideo) {
        coverFileId = fileObj.id
        coverPath = fileObj.object_path
      }
      const { error: photoErr } = await supabase.from('activity_documentation_photos').insert({
        activity_id: activityId,
        file_id: fileObj.id,
        storage_path: fileObj.object_path,
        sort_order: idx,
        is_cover: !isVideo && coverFileId === fileObj.id,
        media_type: isVideo ? 'video' : 'image',
      })
      if (photoErr) {
        throw new Error(`Gagal menyimpan lampiran media: ${photoErr.message}`)
      }
    }

    if (coverFileId) {
      await supabase
        .from('activity_documentations')
        .update({ cover_photo_id: coverFileId, cover_photo_path: coverPath })
        .eq('id', activityId)
    }
  } catch (err) {
    await supabase.from('activity_documentation_photos').delete().eq('activity_id', activityId)
    await supabase.from('activity_documentations').delete().eq('id', activityId)
    if (uploadedFiles.length > 0) {
      const paths = uploadedFiles.map((f) => f.object_path).filter(Boolean)
      const fileIds = uploadedFiles.map((f) => f.id)
      if (paths.length > 0) {
        await supabase.storage.from('kkn-private').remove(paths).catch(() => undefined)
      }
      await supabase.from('file_objects').delete().in('id', fileIds)
    }
    throw err
  }

  return created as ActivityDocumentation
}

export async function updateDailyActivityWithMedia(
  id: string,
  input: DailyActivityFormInput,
  newMediaFiles: File[],
  allowPublicationChange: boolean
): Promise<ActivityDocumentation> {
  const parsed = dailyActivitySchema.parse(input)
  const nowIso = new Date().toISOString()

  const payload: Record<string, unknown> = {
    title: parsed.title,
    category: parsed.category as ActivityDocCategory,
    activity_type: parsed.category,
    short_description: parsed.description.slice(0, 220),
    description: parsed.description,
    activity_date: parsed.activity_date,
    start_time: parsed.start_time?.trim() || null,
    end_time: parsed.end_time?.trim() || null,
    location_name: parsed.location_name,
    dusun_name: parsed.dusun_name?.trim() || null,
    results: parsed.results?.trim() || null,
    work_program_id: parsed.work_program_id?.trim() || null,
    pic_user_id: parsed.pic_user_id?.trim() || null,
    involved_member_ids: parsed.involved_member_ids,
    updated_at: nowIso,
  }

  if (allowPublicationChange) {
    payload.publication_status = parsed.publication_status
    payload.published_at = parsed.publication_status === 'published' ? nowIso : null
  }

  const { data: updated, error } = await supabase
    .from('activity_documentations')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single()

  if (error || !updated) {
    throw new Error(`Gagal memperbarui dokumentasi: ${error?.message || 'Unknown error'}`)
  }

  if (newMediaFiles.length > 0) {
    const existing = await supabase
      .from('activity_documentation_photos')
      .select('id, sort_order')
      .eq('activity_id', id)
    const maxSort = Math.max(-1, ...((existing.data ?? []).map((r) => r.sort_order ?? 0)))

    for (let idx = 0; idx < newMediaFiles.length; idx++) {
      const file = newMediaFiles[idx]
      const fileObj = await uploadPrivateFile(file, 'documentation')
      const isVideo = file.type.startsWith('video/')
      const { error: photoErr } = await supabase.from('activity_documentation_photos').insert({
        activity_id: id,
        file_id: fileObj.id,
        storage_path: fileObj.object_path,
        sort_order: maxSort + 1 + idx,
        is_cover: false,
        media_type: isVideo ? 'video' : 'image',
      })
      if (photoErr) {
        throw new Error(`Gagal mengunggah media tambahan: ${photoErr.message}`)
      }
    }
  }

  return updated as ActivityDocumentation
}

async function isFileReferencedElsewhere(fileId: string): Promise<boolean> {
  const checks = await Promise.all([
    supabase.from('activity_documentation_photos').select('id').eq('file_id', fileId).limit(1),
    supabase.from('activity_documentations').select('id').eq('cover_photo_id', fileId).limit(1),
    supabase.from('documents').select('id').eq('file_id', fileId).limit(1),
    supabase.from('media_assets').select('id').eq('file_id', fileId).limit(1),
    supabase.from('documentation_photos').select('id').eq('file_id', fileId).limit(1),
    supabase.from('work_program_milestone_files').select('id').eq('file_id', fileId).limit(1),
  ])

  return checks.some((res) => Array.isArray(res.data) && res.data.length > 0)
}

export async function removeDailyActivityMedia(photo: ActivityDocumentationPhoto): Promise<void> {
  const { error } = await supabase
    .from('activity_documentation_photos')
    .delete()
    .eq('id', photo.id)

  if (error) {
    throw new Error(`Gagal menghapus lampiran media: ${error.message}`)
  }

  if (photo.file_id) {
    const stillReferenced = await isFileReferencedElsewhere(photo.file_id)
    if (!stillReferenced && photo.file?.object_path) {
      await supabase.storage.from('kkn-private').remove([photo.file.object_path]).catch(() => undefined)
      await supabase.from('file_objects').delete().eq('id', photo.file_id).then(() => undefined, () => undefined)
    }
  }
}

export async function deleteDailyActivity(activity: ActivityDocumentation): Promise<void> {
  const fileRefs = (activity.photos ?? [])
    .map((p) => ({ fileId: p.file_id, path: p.file?.object_path ?? p.storage_path }))
    .filter((x): x is { fileId: string; path: string } => Boolean(x.fileId))

  const { error } = await supabase
    .from('activity_documentations')
    .delete()
    .eq('id', activity.id)

  if (error) {
    throw new Error(`Gagal menghapus dokumentasi kegiatan: ${error.message}`)
  }

  for (const ref of fileRefs) {
    const stillReferenced = await isFileReferencedElsewhere(ref.fileId)
    if (!stillReferenced) {
      await supabase.storage.from('kkn-private').remove([ref.path]).catch(() => undefined)
      await supabase.from('file_objects').delete().eq('id', ref.fileId).then(() => undefined, () => undefined)
    }
  }
}
