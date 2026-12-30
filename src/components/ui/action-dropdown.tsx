import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ActionDropdownItem {
  id: string
  label: string
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  disabledReason?: string
  destructive?: boolean
  dividerBefore?: boolean
  hidden?: boolean
}

interface ActionDropdownMenuProps {
  items: ActionDropdownItem[]
  ariaLabel?: string
  align?: 'left' | 'right'
  disabled?: boolean
  triggerClassName?: string
}

const VIEWPORT_PADDING = 8
const MENU_OFFSET = 6

export const ActionDropdownMenu: React.FC<ActionDropdownMenuProps> = ({
  items,
  ariaLabel = 'Buka menu aksi',
  align = 'right',
  disabled = false,
  triggerClassName,
}) => {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  })

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const visibleItems = items.filter((item) => !item.hidden)

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger || !menu) return

    const rect = trigger.getBoundingClientRect()
    const menuRect = menu.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight

    // Horizontal alignment clamped inside viewport
    let left = align === 'right' ? rect.right - menuRect.width : rect.left
    if (left + menuRect.width > vw - VIEWPORT_PADDING) {
      left = vw - menuRect.width - VIEWPORT_PADDING
    }
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING
    }

    // Vertical placement: prefer below trigger, flip above if insufficient space
    const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING
    const spaceAbove = rect.top - VIEWPORT_PADDING
    let top = rect.bottom + MENU_OFFSET
    if (spaceBelow < menuRect.height + MENU_OFFSET && spaceAbove > spaceBelow) {
      top = Math.max(VIEWPORT_PADDING, rect.top - menuRect.height - MENU_OFFSET)
    } else if (top + menuRect.height > vh - VIEWPORT_PADDING) {
      top = Math.max(VIEWPORT_PADDING, vh - menuRect.height - VIEWPORT_PADDING)
    }

    setCoords({ top, left, ready: true })
  }, [align])

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev))
      return
    }
    updatePosition()
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    const handleScrollOrResize = () => {
      updatePosition()
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [open, updatePosition])

  if (visibleItems.length === 0) return null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((prev) => !prev)
        }}
        className={cn(
          'inline-flex h-8 w-8 items-center justify-center rounded-md border border-warm-300 bg-white text-charcoal-muted hover:bg-warm-100 hover:text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:opacity-40 disabled:pointer-events-none transition-colors',
          open && 'bg-warm-100 text-charcoal border-warm-400',
          triggerClassName
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              visibility: coords.ready ? 'visible' : 'hidden',
            }}
            className="z-[120] min-w-[200px] max-w-[calc(100vw-16px)] rounded-lg border border-warm-300 bg-white py-1 shadow-lg ring-1 ring-black/5"
            onClick={(e) => e.stopPropagation()}
          >
            {visibleItems.map((item, index) => (
              <React.Fragment key={item.id}>
                {item.dividerBefore && index > 0 && (
                  <div className="my-1 border-t border-warm-200" role="separator" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  title={item.disabled ? item.disabledReason : undefined}
                  onClick={() => {
                    if (item.disabled) return
                    setOpen(false)
                    item.onClick()
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors min-h-[36px] sm:min-h-[32px]',
                    item.destructive
                      ? 'text-red-700 hover:bg-red-50 focus:bg-red-50'
                      : 'text-charcoal hover:bg-warm-100 focus:bg-warm-100',
                    item.disabled && 'opacity-40 cursor-not-allowed hover:bg-transparent'
                  )}
                >
                  {item.icon && (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            ))}
          </div>,
          document.body
        )}
    </>
  )
}
