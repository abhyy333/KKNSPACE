import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Menu,
  Bell,
  Shield,
  LogOut,
  Megaphone,
  Search,
  X,
  Calendar,
  CheckSquare,
  ShieldCheck,
  Briefcase,
  CheckCheck,
  Settings,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import type {
  Announcement,
  NotificationCategory,
  WorkspaceNotification,
} from '@/types/database'
import { WorkspaceGlobalSearchModal } from '@/components/workspace/WorkspaceGlobalSearchModal'
import { useTranslation, useLocale } from '@/i18n'
import { formatShortDate } from '@/i18n/formatters'
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/notificationsApi'

interface WorkspaceTopbarProps {
  onToggleSidebar: () => void
  userEmail: string
  userName: string
  userRole: string
  isSuperAdmin: boolean
  villageName?: string
  notifications?: WorkspaceNotification[]
  announcementsFallback?: Announcement[]
  isLoadingNotifications?: boolean
  avatarUrl?: string | null
}

type FilterMode = 'all' | 'unread' | NotificationCategory

const CATEGORY_BADGE: Record<
  NotificationCategory,
  { label: string; icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  agenda: {
    label: 'Agenda',
    icon: Calendar,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  announcement: {
    label: 'Pengumuman',
    icon: Megaphone,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  task: {
    label: 'Tugas',
    icon: CheckSquare,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  approval: {
    label: 'Persetujuan',
    icon: ShieldCheck,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  workspace: {
    label: 'Workspace',
    icon: Briefcase,
    badgeClass: 'bg-sage-50 text-sage-800 border-sage-200',
  },
}

const FILTER_TABS: Array<{ id: FilterMode; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'unread', label: 'Belum Dibaca' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'task', label: 'Tugas' },
  { id: 'approval', label: 'Persetujuan' },
  { id: 'announcement', label: 'Pengumuman' },
  { id: 'workspace', label: 'Workspace' },
]

export const WorkspaceTopbar: React.FC<WorkspaceTopbarProps> = ({
  onToggleSidebar,
  userEmail,
  userName,
  userRole,
  isSuperAdmin,
  villageName = 'Desa belum diatur',
  notifications = [],
  announcementsFallback = [],
  isLoadingNotifications = false,
  avatarUrl = null,
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { signOut, user } = useAuth()
  const { t } = useTranslation()
  const { locale } = useLocale()

  const [notifOpen, setNotifOpen] = useState(false)
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [searchOpen, setSearchOpen] = useState(false)
  const [avatarError, setAvatarError] = useState(false)
  const [desktopAnchor, setDesktopAnchor] = useState<{
    top: number
    right: number
    isDesktop: boolean
  }>({
    top: 72,
    right: 24,
    isDesktop: true,
  })

  const bellButtonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
    },
  })

  const markAllReadMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
    },
  })

  // Normalize notification list (use unified notifications table if populated, else fallback announcements)
  const effectiveNotifications: WorkspaceNotification[] = useMemo(() => {
    if (notifications.length > 0) return notifications
    return announcementsFallback.map((a) => ({
      id: `fallback-${a.id}`,
      user_id: user?.id ?? '',
      actor_id: a.published_by ?? a.created_by,
      category: 'announcement',
      event_key: `announcement_fallback:${a.id}`,
      title: a.title,
      body: a.content,
      action_url: '/workspace',
      entity_type: 'announcement',
      entity_id: a.id,
      metadata: {},
      is_read: false,
      read_at: null,
      push_status: 'skipped',
      push_sent_at: null,
      created_at: a.published_at || a.created_at,
    }))
  }, [notifications, announcementsFallback, user?.id])

  const unreadCount = useMemo(() => {
    if (notifications.length > 0) {
      return notifications.filter((n) => !n.is_read).length
    }
    return announcementsFallback.length
  }, [notifications, announcementsFallback])

  const filteredNotifications = useMemo(() => {
    if (filterMode === 'all') return effectiveNotifications
    if (filterMode === 'unread') return effectiveNotifications.filter((n) => !n.is_read)
    return effectiveNotifications.filter((n) => n.category === filterMode)
  }, [effectiveNotifications, filterMode])

  const updatePanelPosition = useCallback(() => {
    if (!bellButtonRef.current || typeof window === 'undefined') return
    const rect = bellButtonRef.current.getBoundingClientRect()
    setDesktopAnchor({
      top: Math.round(rect.bottom + 10),
      right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      isDesktop: window.innerWidth >= 640,
    })
  }, [])

  // Reset avatar error when avatarUrl changes
  useEffect(() => {
    setAvatarError(false)
  }, [avatarUrl])

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Track position, outside click, and Escape key when notification panel is open
  useEffect(() => {
    if (!notifOpen) return
    updatePanelPosition()

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        bellButtonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return
      }
      setNotifOpen(false)
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false)
      }
    }

    window.addEventListener('resize', updatePanelPosition)
    window.addEventListener('scroll', updatePanelPosition, true)
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('resize', updatePanelPosition)
      window.removeEventListener('scroll', updatePanelPosition, true)
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [notifOpen, updatePanelPosition])

  const handleLogout = async () => {
    await signOut()
    navigate('/auth/login')
  }

  const handleNotificationClick = (item: WorkspaceNotification) => {
    if (!item.id.startsWith('fallback-') && !item.is_read) {
      markReadMutation.mutate(item.id)
    }
    setNotifOpen(false)
    const targetUrl =
      item.action_url && item.action_url.startsWith('/') ? item.action_url : '/workspace'
    navigate(targetUrl)
  }

  const poskoLabel =
    villageName && villageName !== 'Desa belum diatur'
      ? `Posko ${villageName}`
      : 'Posko Desa (Belum Diatur)'

  const notificationPortal =
    notifOpen && typeof document !== 'undefined'
      ? createPortal(
          <>
            {/* Backdrop — dark scrim on mobile, subtle click-catcher on desktop */}
            <div
              className="fixed inset-0 z-[70] bg-charcoal/35 backdrop-blur-2xs sm:bg-transparent sm:backdrop-blur-none transition-opacity"
              onClick={() => setNotifOpen(false)}
              aria-hidden="true"
            />

            {/* Notification Panel: Bottom sheet on mobile, anchored popover on desktop */}
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="false"
              aria-label="Pusat Notifikasi KKN SPACE"
              style={
                desktopAnchor.isDesktop
                  ? {
                      top: `${desktopAnchor.top}px`,
                      right: `${desktopAnchor.right}px`,
                    }
                  : undefined
              }
              className="fixed inset-x-0 bottom-0 z-[75] flex flex-col max-h-[82dvh] rounded-t-2xl border-t border-warm-300 bg-white shadow-2xl pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:bottom-auto sm:w-[25rem] sm:max-w-[calc(100vw-24px)] sm:max-h-[min(34rem,calc(100dvh-96px))] sm:rounded-xl sm:border sm:pb-0 overflow-hidden animate-in fade-in-50 duration-150"
            >
              {/* Mobile Bottom-Sheet Grab Handle */}
              <div className="flex justify-center pt-2 pb-1 sm:hidden shrink-0">
                <span className="h-1 w-10 rounded-full bg-warm-300" />
              </div>

              {/* Header */}
              <div className="flex items-center justify-between border-b border-warm-200 px-4 py-2.5 bg-warm-50/95 shrink-0">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-sage-700" />
                  <span className="text-xs font-semibold text-charcoal">
                    Pusat Notifikasi
                  </span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-sage-700 text-white text-[10px] font-mono px-1.5 py-0.2">
                      {unreadCount} baru
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {notifications.length > 0 && unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={markAllReadMutation.isPending}
                      onClick={() => markAllReadMutation.mutate()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-sage-800 hover:bg-sage-100 transition-colors"
                      title="Tandai semua notifikasi sudah dibaca"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Tandai dibaca</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="p-1 rounded-md text-charcoal-muted hover:text-charcoal hover:bg-warm-200 transition-colors"
                    aria-label="Tutup panel notifikasi"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Filter Chips */}
              <div className="flex items-center gap-1.5 px-3 py-2 border-b border-warm-200 bg-white overflow-x-auto shrink-0">
                {FILTER_TABS.map((tab) => {
                  const active = filterMode === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterMode(tab.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-sage-700 text-white'
                          : 'bg-warm-100 text-charcoal-muted hover:bg-warm-200 hover:text-charcoal'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>

              {/* Notification Items List */}
              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-warm-200 overscroll-contain">
                {isLoadingNotifications && effectiveNotifications.length === 0 ? (
                  <div className="p-6 text-xs text-charcoal-muted text-center">
                    Memuat notifikasi...
                  </div>
                ) : filteredNotifications.length === 0 ? (
                  <div className="p-7 text-center space-y-2">
                    <Bell className="h-6 w-6 text-warm-400 mx-auto" />
                    <p className="text-xs font-medium text-charcoal">
                      {filterMode === 'unread'
                        ? 'Semua notifikasi sudah dibaca'
                        : 'Belum ada notifikasi'}
                    </p>
                    <p className="text-[11px] text-charcoal-muted leading-relaxed max-w-xs mx-auto">
                      Pemberitahuan agenda, tugas, persetujuan, dan pengumuman akan muncul di sini.
                    </p>
                  </div>
                ) : (
                  filteredNotifications.map((item) => {
                    const meta = CATEGORY_BADGE[item.category] || CATEGORY_BADGE.workspace
                    const Icon = meta.icon
                    const isUnread = !item.is_read && !item.id.startsWith('fallback-')

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNotificationClick(item)}
                        className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                          isUnread
                            ? 'bg-sage-50/45 hover:bg-sage-50/80'
                            : 'bg-white hover:bg-warm-50/80'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${meta.badgeClass}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-xs leading-snug line-clamp-2 break-words ${
                                isUnread
                                  ? 'font-semibold text-charcoal'
                                  : 'font-medium text-charcoal/90'
                              }`}
                            >
                              {item.title}
                            </p>
                            {isUnread && (
                              <span
                                className="mt-1 h-2 w-2 rounded-full bg-sage-600 shrink-0"
                                aria-label="Belum dibaca"
                              />
                            )}
                          </div>

                          <p className="text-[11px] text-charcoal-muted line-clamp-2 break-words leading-relaxed">
                            {item.body}
                          </p>

                          <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
                            <span className="text-sage-800 font-medium">{meta.label}</span>
                            <span className="text-charcoal-muted">
                              {formatShortDate(item.created_at, locale)}
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-warm-200 bg-warm-50/90 px-4 py-2.5 shrink-0">
                <Link
                  to="/workspace/profile#notifications"
                  onClick={() => setNotifOpen(false)}
                  className="text-[11px] font-medium text-charcoal-muted hover:text-charcoal inline-flex items-center gap-1.5"
                >
                  <Settings className="h-3.5 w-3.5 text-sage-700" />
                  <span>Atur Notifikasi Perangkat</span>
                </Link>

                <Link
                  to="/workspace"
                  onClick={() => setNotifOpen(false)}
                  className="text-[11px] font-medium text-sage-700 hover:text-sage-800 inline-flex items-center gap-1"
                >
                  <span>{t('workspace.overview.title')}</span>
                  <span>&rarr;</span>
                </Link>
              </div>
            </div>
          </>,
          document.body
        )
      : null

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full max-w-full items-center justify-between border-b border-warm-300 bg-white/95 px-3 backdrop-blur-xs sm:px-6">
      {/* Left side: Hamburger button + Context Title */}
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 max-w-[50%] sm:max-w-none">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="rounded-md p-1.5 text-charcoal hover:bg-warm-200/80 lg:hidden focus:outline-none shrink-0"
          aria-label="Toggle navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-1 sm:gap-2 min-w-0 overflow-hidden">
          <span className="text-xs font-semibold text-charcoal tracking-wide uppercase shrink-0 hidden sm:inline">
            {t('workspace.nav.workSpace')}
          </span>
          <span className="text-warm-400 shrink-0 hidden sm:inline">/</span>
          <span className="text-xs text-charcoal-muted truncate min-w-0">{poskoLabel}</span>
        </div>
      </div>

      {/* Right side: Global search, super admin shortcut, notifications, and profile */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0 max-w-[50%] justify-end">
        {/* Global Search Button */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex items-center gap-1 rounded-lg border border-warm-200 bg-warm-50/80 p-1.5 sm:px-2.5 sm:py-1.5 text-xs text-charcoal-muted hover:border-sage-400 hover:bg-white hover:text-charcoal transition-colors shrink-0"
          title={`${t('common.search')} (Ctrl+K)`}
        >
          <Search className="h-3.5 w-3.5 text-sage-700 shrink-0" />
          <span className="hidden md:inline">{t('common.search')}...</span>
          <kbd className="hidden md:inline-flex items-center gap-0.5 rounded border border-warm-300 bg-warm-100 px-1 py-0.2 font-mono text-[9px] text-charcoal-muted">
            Ctrl+K
          </kbd>
        </button>

        {isSuperAdmin && (
          <Link to="/admin" className="hidden sm:inline-flex shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs text-sage-800 border-sage-300 bg-sage-50 hover:bg-sage-100"
            >
              <Shield className="h-3.5 w-3.5 text-sage-600" />
              <span>Admin Console</span>
            </Button>
          </Link>
        )}

        <div className="relative shrink-0">
          <button
            ref={bellButtonRef}
            type="button"
            onClick={() => {
              updatePanelPosition()
              setNotifOpen((prev) => !prev)
            }}
            className="rounded-full p-1.5 sm:p-2 text-charcoal-muted hover:bg-warm-200/60 hover:text-charcoal transition-colors relative"
            aria-label="Pusat notifikasi"
            aria-expanded={notifOpen}
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-sage-700 text-white text-[9px] font-mono font-semibold flex items-center justify-center ring-2 ring-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="h-5 w-[1px] bg-warm-300 mx-0.5 sm:mx-1 shrink-0 hidden sm:block" />

        {/* User profile shortcut & sign out */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <Link
            to="/workspace/profile"
            className="flex items-center gap-2 rounded-md p-1 hover:bg-warm-100 transition-colors shrink-0"
            title="Buka Profil Saya"
          >
            {avatarUrl && !avatarError ? (
              <img
                src={avatarUrl}
                alt={userName || 'Foto Profil'}
                onError={() => setAvatarError(true)}
                className="h-7 w-7 sm:h-8 sm:w-8 rounded-full object-cover border border-sage-200 shrink-0 bg-sage-50"
              />
            ) : (
              <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-sage-100 text-sage-800 font-semibold text-xs border border-sage-200 shrink-0">
                {userName ? userName.charAt(0).toUpperCase() : 'U'}
              </div>
            )}
            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-medium text-charcoal truncate max-w-[160px]">
                {userName}
              </span>
              <span className="text-[10px] text-charcoal-muted truncate max-w-[200px]" title={userRole}>
                {userRole}
              </span>
            </div>
          </Link>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            title={`${t('auth.signOut')} (${userEmail})`}
            className="text-charcoal-muted hover:text-red-600 h-7 w-7 sm:h-8 sm:w-8 p-1 shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Portaled Notification Center Panel */}
      {notificationPortal}

      {/* Global Search Dialog Modal (Portaled inside component) */}
      <WorkspaceGlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </header>
  )
}
