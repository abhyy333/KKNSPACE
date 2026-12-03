import React, { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { WorkspaceSidebar } from './WorkspaceSidebar'
import { WorkspaceTopbar } from './WorkspaceTopbar'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import {
  fetchGroupSettings,
  fetchPublishedAnnouncementsPreview,
} from '@/services/dashboardApi'
import {
  dispatchPendingPushNotifications,
  fetchMyNotifications,
  markNotificationRead,
  syncMyTaskDeadlineNotifications,
} from '@/services/notificationsApi'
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
  const { user, profile, membership, isSuperAdmin } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { data: groupSettings } = useQuery({
    queryKey: ['workspace', 'group-settings'],
    queryFn: fetchGroupSettings,
    staleTime: 60_000,
  })

  const { data: publishedAnnouncements = [], isLoading: isLoadingAnnouncements } = useQuery({
    queryKey: ['workspace', 'announcements-preview'],
    queryFn: fetchPublishedAnnouncementsPreview,
    staleTime: 30_000,
  })

  const { data: notifications = [], isLoading: isLoadingNotifications } = useQuery({
    queryKey: ['workspace', 'notifications', user?.id ?? null],
    queryFn: () => fetchMyNotifications(50),
    enabled: Boolean(user?.id),
    staleTime: 20_000,
  })

  // Sync due/overdue task reminders once when entering workspace
  useEffect(() => {
    if (!user?.id) return
    let active = true
    void syncMyTaskDeadlineNotifications().then((inserted) => {
      if (!active || inserted <= 0) return
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
      void dispatchPendingPushNotifications()
    })
    return () => {
      active = false
    }
  }, [user?.id, queryClient])

  // Subscribe to realtime notifications for the authenticated user
  useEffect(() => {
    if (!user?.id) return
    const channel = supabase
      .channel(`workspace-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user?.id, queryClient])

  // Listen to Service Worker push & notification click messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data
      if (!data || typeof data !== 'object') return

      if (data.type === 'KKN_PUSH_RECEIVED') {
        void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
      } else if (data.type === 'KKN_NAVIGATE') {
        if (typeof data.notificationId === 'string' && data.notificationId) {
          void markNotificationRead(data.notificationId).then(() => {
            void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
          }).catch(() => undefined)
        }
        if (typeof data.url === 'string' && data.url.startsWith('/')) {
          navigate(data.url)
        }
      }
    }

    navigator.serviceWorker.addEventListener('message', handleSwMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage)
    }
  }, [queryClient, navigate])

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
          notifications={notifications}
          announcementsFallback={publishedAnnouncements}
          isLoadingNotifications={isLoadingNotifications || isLoadingAnnouncements}
          avatarUrl={effectiveAvatarUrl}
        />

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 max-w-full">
          <div className="mx-auto max-w-7xl min-w-0">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
