import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Menu, Bell, Shield, LogOut, Megaphone, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import type { Announcement } from '@/types/database'
import { WorkspaceGlobalSearchModal } from '@/components/workspace/WorkspaceGlobalSearchModal'
import { useTranslation, useLocale } from '@/i18n'
import { formatShortDate } from '@/i18n/formatters'

interface WorkspaceTopbarProps {
  onToggleSidebar: () => void
  userEmail: string
  userName: string
  userRole: string
  isSuperAdmin: boolean
  villageName?: string
  notifications?: Announcement[]
  isLoadingNotifications?: boolean
  avatarUrl?: string | null
}

export const WorkspaceTopbar: React.FC<WorkspaceTopbarProps> = ({
  onToggleSidebar,
  userEmail,
  userName,
  userRole,
  isSuperAdmin,
  villageName = 'Desa belum diatur',
  notifications = [],
  isLoadingNotifications = false,
  avatarUrl = null,
}) => {
  const navigate = useNavigate()
  const { signOut } = useAuth()
  const { t } = useTranslation()
  const { locale } = useLocale()
  const [notifOpen, setNotifOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [avatarError, setAvatarError] = useState(false)
  const [panelLayout, setPanelLayout] = useState<{
    top: number
    right: number
    left?: number
    isMobile: boolean
  }>({ top: 64, right: 16, isMobile: false })
  const bellButtonRef = useRef<HTMLButtonElement>(null)
  const notifPanelRef = useRef<HTMLDivElement>(null)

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

  const updatePanelPosition = useCallback(() => {
    const trigger = bellButtonRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const isMobile = viewportWidth < 640
    const edgePadding = 12
    const top = Math.max(edgePadding, Math.min(Math.round(rect.bottom + 8), viewportHeight - 120))

    if (isMobile) {
      setPanelLayout({
        top,
        left: edgePadding,
        right: edgePadding,
        isMobile: true,
      })
      return
    }

    const panelWidth = Math.min(380, viewportWidth - edgePadding * 2)
    const maxRight = Math.max(edgePadding, viewportWidth - panelWidth - edgePadding)
    const right = Math.min(Math.max(edgePadding, Math.round(viewportWidth - rect.right)), maxRight)

    setPanelLayout({
      top,
      right,
      isMobile: false,
    })
  }, [])

  // Close notification on outside click or Escape key, and keep portal position synced
  useEffect(() => {
    if (!notifOpen) return
    updatePanelPosition()

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      const clickedBell = bellButtonRef.current?.contains(target)
      const clickedPanel = notifPanelRef.current?.contains(target)
      if (!clickedBell && !clickedPanel) {
        setNotifOpen(false)
      }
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

  const poskoLabel =
    villageName && villageName !== 'Desa belum diatur'
      ? `Posko ${villageName}`
      : 'Posko Desa (Belum Diatur)'

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full max-w-full items-center justify-between border-b border-warm-300 bg-white/95 px-3 backdrop-blur-xs sm:px-6 overflow-hidden">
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
            <Button variant="outline" size="sm" className="gap-1.5 text-xs text-sage-800 border-sage-300 bg-sage-50 hover:bg-sage-100">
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
              if (!notifOpen) updatePanelPosition()
              setNotifOpen((prev) => !prev)
            }}
            className="rounded-full p-1.5 sm:p-2 text-charcoal-muted hover:bg-warm-200/60 hover:text-charcoal transition-colors relative"
            aria-label="Notifikasi pengumuman"
            aria-expanded={notifOpen}
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-sage-600 ring-2 ring-white" />
            )}
          </button>

          {notifOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <>
                {/* Mobile Backdrop for clean focus & outside tap */}
                <div
                  className="fixed inset-0 z-[1090] bg-charcoal/25 backdrop-blur-2xs sm:hidden transition-opacity"
                  onClick={() => setNotifOpen(false)}
                  aria-hidden="true"
                />

                {/* Notification Panel rendered outside header stacking context */}
                <div
                  ref={notifPanelRef}
                  role="region"
                  aria-label="Panel Pengumuman"
                  style={{
                    top: `${panelLayout.top}px`,
                    right: `${panelLayout.right}px`,
                    ...(panelLayout.isMobile && panelLayout.left !== undefined
                      ? { left: `${panelLayout.left}px` }
                      : {}),
                  }}
                  className={
                    panelLayout.isMobile
                      ? "fixed z-[1100] w-auto max-w-[calc(100vw-24px)] max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom))] flex flex-col rounded-xl border border-warm-300 bg-white shadow-2xl overflow-hidden animate-in fade-in-50 zoom-in-95 duration-150"
                      : "fixed z-[1100] w-[380px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-5.5rem)] flex flex-col rounded-xl border border-warm-300 bg-white shadow-2xl overflow-hidden animate-in fade-in-50 zoom-in-95 duration-150"
                  }
                >
                <div className="flex items-center justify-between border-b border-warm-200 px-3.5 py-2.5 bg-warm-50/95">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-charcoal">
                      Pengumuman Terbaru
                    </span>
                    <span className="rounded-full bg-sage-100 text-sage-800 text-[10px] font-mono px-1.5 py-0.2">
                      {notifications.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-charcoal-muted hidden sm:inline">
                      {notifications.length} aktif
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="p-1 rounded-md text-charcoal-muted hover:text-charcoal hover:bg-warm-200 transition-colors sm:hidden"
                      aria-label="Tutup panel notifikasi"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="max-h-[min(20rem,60dvh)] overflow-y-auto divide-y divide-warm-200 overscroll-contain">
                  {isLoadingNotifications ? (
                    <div className="p-4 text-xs text-charcoal-muted text-center">
                      Memuat pengumuman...
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="p-5 text-center space-y-1.5">
                      <Megaphone className="h-5 w-5 text-warm-400 mx-auto" />
                      <p className="text-xs font-medium text-charcoal">
                        Belum ada pengumuman
                      </p>
                      <p className="text-[11px] text-charcoal-muted leading-relaxed">
                        Pengumuman terpublikasi dari Ketua, Sekretaris, atau DPL akan muncul di sini.
                      </p>
                    </div>
                  ) : (
                    notifications.map((item) => (
                      <div key={item.id} className="p-3.5 hover:bg-warm-50/70 transition-colors">
                        <p className="text-xs font-semibold text-charcoal line-clamp-1 break-words">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-charcoal-muted mt-1 line-clamp-2 break-words leading-relaxed">
                          {item.content}
                        </p>
                        {item.published_at && (
                          <p className="text-[10px] text-sage-700 mt-1.5">
                            {formatShortDate(item.published_at, locale)}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <div className="border-t border-warm-200 bg-warm-50/80 px-3.5 py-2.5 text-right">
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
            )}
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

      {/* Global Search Dialog Modal */}
      <WorkspaceGlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </header>
  )
}
