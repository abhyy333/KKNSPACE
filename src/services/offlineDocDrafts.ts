import { createDailyActivityWithMedia, type DailyActivityFormInput } from '@/services/dailyDocumentationApi'

export interface OfflineDocDraft {
  clientDraftId: string
  payload: DailyActivityFormInput
  allowDirectPublish: boolean
  savedAt: string
  status: 'pending' | 'failed'
  lastError?: string
}

const OFFLINE_DRAFTS_KEY = 'kknspace_offline_doc_drafts_v1'

export function loadOfflineDocDrafts(): OfflineDocDraft[] {
  try {
    const raw = localStorage.getItem(OFFLINE_DRAFTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OfflineDocDraft[]) : []
  } catch {
    return []
  }
}

function saveOfflineDocDrafts(drafts: OfflineDocDraft[]): void {
  try {
    localStorage.setItem(OFFLINE_DRAFTS_KEY, JSON.stringify(drafts))
  } catch {
    // Ignore quota errors cleanly
  }
}

export function queueOfflineDocDraft(
  payload: DailyActivityFormInput,
  allowDirectPublish: boolean,
  clientDraftId?: string
): OfflineDocDraft {
  const drafts = loadOfflineDocDrafts()
  const id = clientDraftId || crypto.randomUUID()
  const entry: OfflineDocDraft = {
    clientDraftId: id,
    payload,
    allowDirectPublish,
    savedAt: new Date().toISOString(),
    status: 'pending',
  }
  const idx = drafts.findIndex((d) => d.clientDraftId === id)
  if (idx >= 0) {
    drafts[idx] = entry
  } else {
    drafts.unshift(entry)
  }
  saveOfflineDocDrafts(drafts)
  return entry
}

export function removeOfflineDocDraft(clientDraftId: string): void {
  const drafts = loadOfflineDocDrafts().filter((d) => d.clientDraftId !== clientDraftId)
  saveOfflineDocDrafts(drafts)
}

export async function syncPendingOfflineDocDrafts(): Promise<{
  syncedCount: number
  failedCount: number
  remaining: OfflineDocDraft[]
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const remaining = loadOfflineDocDrafts()
    return { syncedCount: 0, failedCount: 0, remaining }
  }

  const drafts = loadOfflineDocDrafts()
  if (drafts.length === 0) {
    return { syncedCount: 0, failedCount: 0, remaining: [] }
  }

  let syncedCount = 0
  let failedCount = 0
  const remaining: OfflineDocDraft[] = []

  for (const draft of drafts) {
    try {
      await createDailyActivityWithMedia(draft.payload, [], draft.allowDirectPublish)
      syncedCount += 1
    } catch (err) {
      failedCount += 1
      remaining.push({
        ...draft,
        status: 'failed',
        lastError: err instanceof Error ? err.message : 'Gagal sinkronisasi draf',
      })
    }
  }

  saveOfflineDocDrafts(remaining)
  return { syncedCount, failedCount, remaining }
}
