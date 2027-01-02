import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import type { ExportFormat } from '@/services/globalExportService'
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2, Printer } from 'lucide-react'

export interface ExportFormatAvailability {
  disabled?: boolean
  reason?: string
}

interface ExportMenuButtonProps {
  onExport: (format: ExportFormat, scope: 'filtered' | 'all') => Promise<void> | void
  onExportExcel?: (scope: 'filtered' | 'all') => Promise<void> | void
  hasActiveFilter?: boolean
  filteredCount?: number
  totalCount?: number
  disabled?: boolean
  formatAvailability?: Partial<Record<ExportFormat, ExportFormatAvailability>>
  label?: string
}

export const ExportMenuButton: React.FC<ExportMenuButtonProps> = ({
  onExport,
  onExportExcel,
  hasActiveFilter = false,
  filteredCount,
  totalCount,
  disabled = false,
  formatAvailability,
  label = 'Ekspor',
}) => {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered')
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | 'xlsx' | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  const effectiveScope = hasActiveFilter ? scope : 'all'

  const handleSelect = async (format: ExportFormat) => {
    const avail = formatAvailability?.[format]
    if (avail?.disabled) return
    setExportingFormat(format)
    try {
      await onExport(format, effectiveScope)
      setOpen(false)
      toast({
        title: `Ekspor ${format.toUpperCase()} Berhasil`,
        description:
          format === 'pdf'
            ? 'Jendela cetak / simpan PDF siap digunakan.'
            : `Berkas ${format.toUpperCase()} berhasil diunduh.`,
        variant: 'success',
      })
    } catch (err) {
      toast({
        title: `Gagal Ekspor ${format.toUpperCase()}`,
        description: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengekspor data.',
        variant: 'error',
      })
    } finally {
      setExportingFormat(null)
    }
  }

  const handleSelectExcel = async () => {
    if (!onExportExcel || exportingFormat !== null) return
    setExportingFormat('xlsx')
    try {
      await onExportExcel(effectiveScope)
      setOpen(false)
      toast({
        title: 'Ekspor Excel Berhasil',
        description: 'Berkas Excel (.xlsx) berhasil diunduh.',
        variant: 'success',
      })
    } catch (err) {
      toast({
        title: 'Gagal Ekspor Excel',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengekspor Excel.',
        variant: 'error',
      })
    } finally {
      setExportingFormat(null)
    }
  }

  const formatItems: Array<{
    format: ExportFormat
    label: string
    icon: React.ReactNode
  }> = [
    {
      format: 'csv',
      label: 'CSV (.csv)',
      icon: <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />,
    },
    {
      format: 'pdf',
      label: 'PDF (.pdf)',
      icon: <Printer className="h-3.5 w-3.5 text-red-700" />,
    },
    {
      format: 'docx',
      label: 'Word (.docx)',
      icon: <FileText className="h-3.5 w-3.5 text-sage-700" />,
    },
  ]

  return (
    <div ref={containerRef} className="relative inline-block">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled || exportingFormat !== null}
        onClick={() => setOpen((v) => !v)}
        className="text-xs gap-1.5 border-sage-300 text-sage-800 hover:bg-sage-50"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {exportingFormat ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="h-3.5 w-3.5 text-sage-700" />
        )}
        <span>{label}</span>
        <ChevronDown className="h-3 w-3 opacity-70" />
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-60 rounded-xl border border-warm-300 bg-white p-1.5 shadow-lg z-50 space-y-1"
        >
          {hasActiveFilter && (
            <div className="px-2 py-1.5 border-b border-warm-200 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-charcoal-muted">
                Cakupan Data
              </p>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setScope('filtered')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    scope === 'filtered'
                      ? 'bg-sage-700 text-white'
                      : 'bg-warm-100 text-charcoal hover:bg-warm-200'
                  }`}
                >
                  Terfilter{typeof filteredCount === 'number' ? ` (${filteredCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    scope === 'all'
                      ? 'bg-sage-700 text-white'
                      : 'bg-warm-100 text-charcoal hover:bg-warm-200'
                  }`}
                >
                  Semua{typeof totalCount === 'number' ? ` (${totalCount})` : ''}
                </button>
              </div>
            </div>
          )}

          {onExportExcel && (
            <button
              type="button"
              role="menuitem"
              disabled={exportingFormat !== null}
              onClick={handleSelectExcel}
              className="w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-warm-100 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="mt-0.5 shrink-0">
                <FileSpreadsheet className="h-3.5 w-3.5 text-sage-800" />
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-charcoal">Excel (.xlsx)</span>
                <span className="block text-[10px] text-charcoal-muted leading-tight mt-0.5">
                  Ringkasan, Daftar Transaksi & Rekap Kategori
                </span>
              </span>
            </button>
          )}

          {formatItems.map((item) => {
            const avail = formatAvailability?.[item.format]
            const isDisabled = Boolean(avail?.disabled) || exportingFormat !== null
            return (
              <button
                key={item.format}
                type="button"
                role="menuitem"
                disabled={isDisabled}
                onClick={() => handleSelect(item.format)}
                className="w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-warm-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="mt-0.5 shrink-0">{item.icon}</span>
                <span className="min-w-0">
                  <span className="block font-medium text-charcoal">{item.label}</span>
                  {avail?.disabled && avail.reason && (
                    <span className="block text-[10px] text-charcoal-muted leading-tight mt-0.5">
                      {avail.reason}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
