import { supabase } from '@/lib/supabase'

export interface ResolvedProfileSummary {
  id: string
  full_name: string
  phone: string | null
  avatar_file_id: string | null
  email?: string | null
}

/**
 * Resolves profile summaries for an array of user UUIDs without relying on PostgREST FK joins.
 * Falls back to `historical_account_snapshots` so historical records authored by deleted auth
 * accounts still display their original member name cleanly.
 */
export async function resolveProfilesByIds(
  rawIds: Array<string | null | undefined>
): Promise<Record<string, ResolvedProfileSummary>> {
  const uniqueIds = Array.from(
    new Set(
      rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    )
  )

  if (uniqueIds.length === 0) return {}

  const map: Record<string, ResolvedProfileSummary> = {}

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, phone, avatar_file_id')
    .in('id', uniqueIds)

  for (const p of (profiles as Array<{
    id: string
    full_name: string | null
    phone: string | null
    avatar_file_id: string | null
  }> | null) ?? []) {
    map[p.id] = {
      id: p.id,
      full_name: p.full_name || 'Anggota Tim',
      phone: p.phone ?? null,
      avatar_file_id: p.avatar_file_id ?? null,
    }
  }

  const missingIds = uniqueIds.filter((id) => !map[id])
  if (missingIds.length > 0) {
    const { data: snapshots } = await supabase
      .from('historical_account_snapshots')
      .select('user_id, full_name, phone, avatar_file_id, email')
      .in('user_id', missingIds)

    for (const s of (snapshots as Array<{
      user_id: string
      full_name: string
      phone: string | null
      avatar_file_id: string | null
      email: string | null
    }> | null) ?? []) {
      map[s.user_id] = {
        id: s.user_id,
        full_name: s.full_name || 'Mantan Anggota Tim',
        phone: s.phone ?? null,
        avatar_file_id: s.avatar_file_id ?? null,
        email: s.email ?? null,
      }
    }
  }

  return map
}
