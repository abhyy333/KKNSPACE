import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { formatRupiah } from '@/lib/finance'
import { fetchFinanceResetPrecheck } from '@/services/financeApi'
import { AlertTriangle, Loader2, ShieldAlert } from 'lucide-react'

interface FinanceResetModalProps {
  open: boolean
  onClose: () => void
  currentTransactionCount: number
  currentTotalIncome: number
  currentTotalExpense: number
  currentCashBalance: number
  onSubmitRequest: (reason: string, idempotencyKey: string) => Promise<void>
}

export const FinanceResetModal: React.FC<FinanceResetModalProps> = ({
  open,
  onClose,
  currentTransactionCount,
  currentTotalIncome,
  currentTotalExpense,
  currentCashBalance,
  onSubmitRequest,
}) => {
  const [reason, setReason] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const { data: precheck, isLoading: isPrecheckLoading } = useQuery({
    queryKey: ['workspace', 'finance-reset-precheck'],
    queryFn: fetchFinanceResetPrecheck,
    enabled: open,
    staleTime: 0,
  })

  useEffect(() => {
    if (open) {
      setReason('')
      setIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `reset-${Date.now()}`
      )
      setIsSubmitting(false)
      setErrorMessage(null)
    }
  }, [open])

  const openLoanCount = precheck?.open_loan_count ?? 0
  const displayBalance = precheck?.balance ?? currentCashBalance
  const displayIncome = precheck?.total_income ?? currentTotalIncome
  const displayExpense = precheck?.total_expense ?? currentTotalExpense
  const displayTxCount = precheck?.tx_count ?? currentTransactionCount
  const hasBlockingObligations = openLoanCount > 0
  const isReasonValid = reason.trim().length >= 5

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting || hasBlockingObligations) return

    if (!isReasonValid) {
      setErrorMessage('Alasan reset keuangan wajib diisi (minimal 5 karakter).')
      return
    }

    setIsSubmitting(true)
    setErrorMessage(null)
    try {
      await onSubmitRequest(reason.trim(), idempotencyKey)
      onClose()
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mengajukan reset keuangan.'
      )
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? () => {} : onClose}
      title="Ajukan Reset Keuangan"
      description="Pengajuan reset memerlukan persetujuan berjenjang (Ketua serta Admin/Bendahara selain pengaju) sebelum saldo menjadi Rp 0."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Warning banner */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-1">
            <p className="font-semibold">Dampak Setelah Disetujui Penuh:</p>
            <p className="text-amber-900">
              Reset akan <strong>menghapus seluruh transaksi pemasukan dan pengeluaran periode berjalan</strong> dan mengembalikan saldo kas menjadi <strong>Rp 0</strong> tanpa membuat arsip periode lama.
            </p>
          </div>
        </div>

        {/* Unresolved obligations blocker */}
        {hasBlockingObligations && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 flex items-start gap-2.5 text-xs text-rose-900">
            <ShieldAlert className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Reset Diblokir Sementara</p>
              <p className="mt-0.5">
                Terdapat <strong>{openLoanCount}</strong> peminjaman inventaris yang masih aktif/pending. Selesaikan atau rekonsiliasi seluruh kewajiban sebelum mengajukan reset.
              </p>
            </div>
          </div>
        )}

        {/* Current financial snapshot */}
        <div className="rounded-xl border border-warm-200 bg-warm-50/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted">
            <span>Ringkasan Kas Periode Aktif</span>
            {isPrecheckLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-white border border-warm-200 p-2.5">
              <span className="text-[11px] text-charcoal-muted block">Saldo Kas Saat Ini</span>
              <span className="font-semibold text-charcoal tabular-nums">
                {formatRupiah(displayBalance)}
              </span>
            </div>
            <div className="rounded-lg bg-white border border-warm-200 p-2.5">
              <span className="text-[11px] text-charcoal-muted block">Jumlah Transaksi</span>
              <span className="font-semibold text-charcoal tabular-nums">
                {displayTxCount} transaksi
              </span>
            </div>
            <div className="rounded-lg bg-white border border-warm-200 p-2.5">
              <span className="text-[11px] text-charcoal-muted block">Total Pemasukan</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatRupiah(displayIncome)}
              </span>
            </div>
            <div className="rounded-lg bg-white border border-warm-200 p-2.5">
              <span className="text-[11px] text-charcoal-muted block">Total Pengeluaran</span>
              <span className="font-semibold text-rose-700 tabular-nums">
                {formatRupiah(displayExpense)}
              </span>
            </div>
          </div>
        </div>

        {/* Reason */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-charcoal block">
            Alasan Reset Keuangan <span className="text-rose-600">*</span>
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Pergantian periode kepengurusan / penutupan kas tahap awal..."
            className="w-full rounded-lg border border-warm-300 bg-white px-3 py-2 text-xs text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-500"
            disabled={isSubmitting}
          />
          <p className="text-[11px] text-charcoal-muted">
            Minimal 5 karakter. Alasan akan dicatat permanen dalam log audit reset.
          </p>
        </div>

        {errorMessage && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMessage}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-warm-200">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isSubmitting || isPrecheckLoading || hasBlockingObligations || !isReasonValid}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Mengajukan...
              </>
            ) : (
              'Ajukan Reset Keuangan'
            )}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
