import React, { useEffect, useMemo, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { WorkspaceSidebar } from './WorkspaceSidebar'
import { WorkspaceTopbar } from './WorkspaceTopbar'
import { FinanceResetPriorityModal } from '@/components/workspace/FinanceResetPriorityModal'
import { useToast } from '@/components/ui/toast'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import {
  fetchGroupSettings,
  fetchPublishedAnnouncementsPreview,
} from '@/services/dashboardApi'
import {
  fetchMyPendingFinanceResets,
  reviewFinanceResetRequest,
} from '@/services/financeApi'
import { fetchOwnDirectoryProfile } from '@/services/membersApi'
import { getPrivateFileSignedUrl } from '@/services/storageApi'
import { SeoHead } from '@/components/seo/SeoHead'

const ROLE_LABELS: Record<string, string> = {
  ketua: 'Ketua KKN',
  sekretaris: 'Sekretaris KKN',
  bendahara: 'Bendahara KKN',
  anggota: 'Anggota KKN',
  dpl: 'DPL (Dosen Pembimbing)',
}

export const WorkspaceLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [dismissedResetIds, setDismissedResetIds] = useState<string[]>([])
  const { user, profile, membership, isSuperAdmin } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    setDismissedResetIds([])
  }, [user?.id])

  const { data: pendingResetApprovals = [] } = useQuery({
    queryKey: ['workspace', 'finance-reset-pending-approvals', user?.id ?? null],
    queryFn: fetchMyPendingFinanceResets,
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (!user?.id) return
    const channel = supabase
      .channel(`finance-reset-approvals-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'finance_reset_requests',
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ['workspace', 'finance-reset-pending-approvals'],
          })
          void queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user?.id, queryClient])

  const visiblePendingResets = useMemo(
    () => pendingResetApprovals.filter((req) => !dismissedResetIds.includes(req.id)),
    [pendingResetApprovals, dismissedResetIds]
  )

  const { data: groupSettings } = useQuery({
    queryKey: ['workspace', 'group-settings'],
    queryFn: fetchGroupSettings,
    staleTime: 60_000,
  })

  const { data: publishedAnnouncements = [], isLoading: isLoadingNotifications } = useQuery({
    queryKey: ['workspace', 'announcements-preview'],
    queryFn: fetchPublishedAnnouncementsPreview,
    staleTime: 30_000,
  })

  const { data: ownProfile } = useQuery({
    queryKey: ['workspace', 'own-profile', user?.id ?? null],
    queryFn: fetchOwnDirectoryProfile,
    enabled: Boolean(user?.id),
    staleTime: 30_000,
  })

  const effectivePhotoFileId = ownProfile?.photo_file_id || profile?.avatar_file_id || null

  const { data: signedPhoto } = useQuery({
    queryKey: ['workspace', 'own-profile-photo', effectivePhotoFileId],
    queryFn: () => getPrivateFileSignedUrl(effectivePhotoFileId!, false),
    enabled: Boolean(effectivePhotoFileId),
    staleTime: 240_000,
    retry: 1,
  })

  const effectiveAvatarUrl =
    signedPhoto?.signedUrl ||
    (profile as unknown as { avatar_url?: string | null })?.avatar_url ||
    user?.user_metadata?.avatar_url ||
    null

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Anggota Posko'
  const baseRole = membership?.role
    ? ROLE_LABELS[membership.role] || membership.role
    : isSuperAdmin
      ? 'Super Admin'
      : 'Anggota KKN'
  const roleWithDivision = membership?.division ? `${baseRole} · Div. ${membership.division}` : baseRole
  const displayRole =
    isSuperAdmin && membership?.role ? `Super Admin · ${roleWithDivision}` : roleWithDivision
  const displayEmail = user?.email || ''
  const groupName = groupSettings?.group_name?.trim() || 'KKN SPACE'
  const villageName = groupSettings?.village_name?.trim() || 'Desa belum diatur'

  return (
    <div className="flex h-screen w-full max-w-full overflow-hidden bg-warm-100 text-charcoal">
      <SeoHead noindex title="Workspace KKN" />
      {/* Sidebar Navigation */}
      <WorkspaceSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userRole={displayRole}
        rawRole={membership?.role}
        isSuperAdmin={isSuperAdmin}
        groupName={groupName}
        villageName={villageName}
      />

      {/* Main Content Area — takes remaining width, scrolls independently */}
      <div className="flex flex-1 flex-col min-w-0 max-w-full overflow-hidden">
        <WorkspaceTopbar
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          userName={displayName}
          userRole={displayRole}
          userEmail={displayEmail}
          isSuperAdmin={isSuperAdmin}
          villageName={villageName}
          notifications={publishedAnnouncements}
          isLoadingNotifications={isLoadingNotifications}
          avatarUrl={effectiveAvatarUrl}
        />

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 max-w-full">
          <div className="mx-auto max-w-7xl min-w-0">
            <Outlet />
          </div>
        </main>
      </div>

      <FinanceResetPriorityModal
        requests={visiblePendingResets}
        onDismissForSession={(requestId) =>
          setDismissedResetIds((prev) => (prev.includes(requestId) ? prev : [...prev, requestId]))
        }
        onViewDetails={(requestId) => {
          setDismissedResetIds((prev) => (prev.includes(requestId) ? prev : [...prev, requestId]))
          navigate('/workspace/finance')
        }}
        onReview={async (requestId, decision, notes) => {
          const updated = await reviewFinanceResetRequest({ requestId, decision, notes })
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: ['workspace', 'finance-reset-pending-approvals'],
            }),
            queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] }),
            queryClient.invalidateQueries({ queryKey: ['workspace', 'finance-reset-precheck'] }),
            queryClient.invalidateQueries({ queryKey: ['workspace', 'overview-metrics'] }),
          ])
          toast({
            title:
              updated.status === 'completed'
                ? 'Reset Keuangan Selesai'
                : decision === 'rejected'
                  ? 'Pengajuan Reset Ditolak'
                  : 'Persetujuan Tercatat',
            description:
              updated.status === 'completed'
                ? 'Seluruh transaksi periode berjalan telah dihapus dan saldo kas kembali ke Rp 0.'
                : decision === 'rejected'
                  ? 'Pengajuan reset ditolak dan tidak dieksekusi.'
                  : 'Menunggu persetujuan pihak kedua sebelum reset dieksekusi.',
            variant: decision === 'rejected' ? 'info' : 'success',
          })
        }}
      />
    </div>
  )
}
