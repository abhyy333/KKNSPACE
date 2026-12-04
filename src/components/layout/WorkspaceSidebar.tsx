import React from 'react'
import { Link, NavLink } from 'react-router-dom'
import { WORKSPACE_NAV } from '@/config/navigation'
import { cn } from '@/lib/utils'
import { ArrowLeft, Shield, X } from 'lucide-react'
import { useTranslation } from '@/i18n'
import { BrandLogo } from '@/components/brand/BrandLogo'

interface WorkspaceSidebarProps {
  isOpen: boolean
  onClose?: () => void
  userRole?: string
  rawRole?: string
  isSuperAdmin?: boolean
  groupName?: string
  villageName?: string
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  isOpen,
  onClose,
  userRole = "Anggota",
  rawRole,
  isSuperAdmin = false,
  groupName = "KKN SPACE",
  villageName = "Desa belum diatur",
}) => {
  const { t } = useTranslation()

  const getSectionTitle = (title: string) => {
    switch (title) {
      case 'Ruang Kerja': return t('workspace.nav.workSpace')
      case 'Operasional Lapangan': return t('workspace.nav.fieldOps')
      case 'Arsip & Administrasi': return t('workspace.nav.archiveAdmin')
      default: return title
    }
  }

  const getItemTitle = (href: string, fallback: string) => {
    switch (href) {
      case '/workspace': return t('workspace.nav.overview')
      case '/workspace/agenda': return t('workspace.nav.agenda')
      case '/workspace/programs': return t('workspace.nav.programs')
      case '/workspace/tasks': return t('workspace.nav.tasks')
      case '/workspace/meetings': return t('workspace.nav.meetings')
      case '/workspace/finance': return t('workspace.nav.finance')
      case '/workspace/inventory': return t('workspace.nav.inventory')
      case '/workspace/surveys': return t('workspace.nav.surveys')
      case '/workspace/duty': return t('workspace.nav.duty')
      case '/workspace/sponsors': return t('workspace.nav.sponsors')
      case '/workspace/documentation': return t('workspace.nav.documentation')
      case '/workspace/documents': return t('workspace.nav.documents')
      case '/workspace/members': return t('workspace.nav.members')
      case '/workspace/profile': return t('workspace.nav.myProfile')
      case '/workspace/settings': return t('workspace.nav.settings')
      default: return fallback
    }
  }

  // Close drawer on Escape
  React.useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-charcoal/20 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 flex w-64 flex-col border-r border-warm-300 bg-warm-50 transition-transform duration-200 ease-in-out lg:sticky lg:top-0 lg:h-screen lg:max-h-[100dvh] lg:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Workspace Brand / Group Info */}
        <div className="flex h-16 items-center justify-between border-b border-warm-300 px-4">
          <Link
            to="/"
            className="flex items-center gap-3 min-w-0 group"
            title="Buka Portal Publik KKN SPACE"
          >
            <BrandLogo
              size="sm"
              className="h-9 w-9 shrink-0 object-contain drop-shadow-xs group-hover:scale-105 transition-transform"
            />
            <div className="flex flex-col overflow-hidden">
              <span className="truncate text-xs font-semibold text-charcoal group-hover:text-sage-800 transition-colors">
                {groupName}
              </span>
              <span className="truncate text-[11px] text-charcoal-muted">
                {villageName}
              </span>
            </div>
          </Link>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden p-1.5 rounded-md text-charcoal-muted hover:text-charcoal hover:bg-warm-200/60 transition-colors shrink-0"
              title="Tutup Menu"
              aria-label="Tutup Menu"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* User Role Tag */}
        <div className="px-4 py-3 bg-warm-100/60 border-b border-warm-300 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-charcoal-muted min-w-0">
            <span className="shrink-0">{t('common.role')}:</span>
            <span
              className="font-medium text-sage-800 bg-sage-100 px-2 py-0.5 rounded text-[11px] truncate"
              title={userRole}
            >
              {userRole}
            </span>
          </div>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {WORKSPACE_NAV.map((section) => {
            const isDplOnly = !isSuperAdmin && rawRole === 'dpl'
            const canViewSponsors =
              isSuperAdmin || rawRole === 'ketua' || rawRole === 'sekretaris' || rawRole === 'dpl'
            const dplHiddenPaths = new Set([
              '/workspace/finance',
              '/workspace/meetings',
              '/workspace/settings',
              '/workspace/final-report',
            ])
            const visibleItems = section.items.filter((item) => {
              if (item.href === '/workspace/sponsors') {
                return canViewSponsors
              }
              if (isDplOnly && dplHiddenPaths.has(item.href)) {
                return false
              }
              return true
            })

            if (visibleItems.length === 0) return null

            return (
              <div key={section.title} className="space-y-1">
                <div className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-charcoal-muted uppercase">
                  {getSectionTitle(section.title)}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.href}
                        to={item.href}
                        end={item.href === "/workspace"}
                        onClick={onClose}
                        className={({ isActive }) =>
                          cn(
                            "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                            isActive
                              ? "bg-sage-600 text-white shadow-subtle"
                              : "text-charcoal hover:bg-warm-200/70"
                          )
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0 transition-opacity" />
                        <span className="truncate">{getItemTitle(item.href, item.title)}</span>
                        {item.badge && (
                          <span className="ml-auto rounded-full bg-sage-200 px-1.5 py-0.2 text-[10px] text-sage-800 font-mono">
                            {item.badge}
                          </span>
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer info & Public site link */}
        <div className="border-t border-warm-300 p-3 bg-warm-50 space-y-2">
          {isSuperAdmin && (
            <NavLink
              to="/admin"
              onClick={onClose}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-sage-800 bg-sage-100/70 hover:bg-sage-100 transition-colors"
            >
              <Shield className="h-3.5 w-3.5 text-sage-700" />
              <span>Admin Console</span>
            </NavLink>
          )}
          <NavLink
            to="/"
            onClick={onClose}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-charcoal-muted hover:text-charcoal hover:bg-warm-200/60 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('nav.home')}</span>
          </NavLink>
          <div className="px-2 text-[10px] text-charcoal-light">
            <span>KKN Kolaborasi 2026</span>
          </div>
        </div>
      </aside>
    </>
  )
}
