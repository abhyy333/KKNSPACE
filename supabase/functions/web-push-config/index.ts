import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { getSupabaseAdmin, requireAuthenticatedUser } from '../_shared/supabaseAdmin.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED')
  }

  try {
    const supabaseAdmin = getSupabaseAdmin()
    const caller = await requireAuthenticatedUser(req, supabaseAdmin)

    const [profileRes, adminRes, membershipRes] = await Promise.all([
      supabaseAdmin.from('profiles').select('is_active').eq('id', caller.id).maybeSingle(),
      supabaseAdmin.from('system_admins').select('user_id').eq('user_id', caller.id).maybeSingle(),
      supabaseAdmin
        .from('memberships')
        .select('role, status')
        .eq('user_id', caller.id)
        .eq('status', 'active')
        .maybeSingle(),
    ])

    if (profileRes.data && profileRes.data.is_active === false) {
      return errorResponse('Forbidden: Akun Anda sedang dinonaktifkan.', 403, 'ACCOUNT_INACTIVE')
    }

    const isSuperAdmin = Boolean(adminRes.data)
    const isActiveMember = Boolean(membershipRes.data)

    if (!isSuperAdmin && !isActiveMember) {
      return errorResponse(
        'Forbidden: Akses workspace aktif diperlukan untuk mengaktifkan notifikasi.',
        403,
        'FORBIDDEN'
      )
    }

    const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim()
    const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim()

    if (!vapidPublicKey || !vapidPrivateKey) {
      return errorResponse(
        'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY belum dikonfigurasi pada Supabase Edge Function Secrets.',
        503,
        'VAPID_NOT_CONFIGURED'
      )
    }

    return jsonResponse({
      configured: true,
      publicKey: vapidPublicKey,
    })
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500
    const message =
      typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: string }).message)
        : 'Internal server error'
    const code = status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'INTERNAL_ERROR'
    return errorResponse(message, status, code)
  }
})
