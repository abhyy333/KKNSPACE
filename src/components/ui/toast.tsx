import React, { createContext, useContext, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'

export interface ToastItem {
  id: string
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastContextType {
  toast: (opts: Omit<ToastItem, 'id'>) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextType | undefined>(undefined)

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback((opts: Omit<ToastItem, 'id'>) => {
    const id = Math.random().toString(36).slice(2, 10)
    setToasts((prev) => [...prev, { ...opts, id }])
    setTimeout(() => {
      dismiss(id)
    }, 5000)
  }, [dismiss])

  const toastViewport = (
    <div
      aria-live="polite"
      className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] sm:inset-x-auto sm:right-5 sm:top-[max(4.75rem,calc(env(safe-area-inset-top)+4rem))] z-[1400] flex flex-col gap-2 w-auto max-w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-sm pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role="alert"
          className={cn(
            "pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3.5 sm:p-4 shadow-xl transition-all duration-200 max-w-full overflow-hidden",
            item.variant === 'success' && "border-emerald-200 bg-emerald-50/95 text-emerald-900",
            item.variant === 'error' && "border-red-200 bg-red-50/95 text-red-900",
            item.variant === 'warning' && "border-amber-200 bg-amber-50/95 text-amber-900",
            item.variant === 'info' && "border-warm-300 bg-white text-charcoal"
          )}
        >
          <div className="shrink-0 mt-0.5">
            {item.variant === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            {item.variant === 'error' && <AlertCircle className="h-4 w-4 text-red-600" />}
            {item.variant === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-600" />}
            {item.variant === 'info' && <Info className="h-4 w-4 text-sage-600" />}
          </div>
          <div className="flex-1 min-w-0 space-y-0.5 text-xs break-words">
            <div className="font-semibold break-words">{item.title}</div>
            {item.description && (
              <div className="text-[11px] opacity-90 leading-relaxed break-words">
                {item.description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      {typeof document !== 'undefined' ? createPortal(toastViewport, document.body) : toastViewport}
    </ToastContext.Provider>
  )
}

export const useToast = () => {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return ctx
}
