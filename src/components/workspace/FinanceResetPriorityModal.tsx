import React, { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatRupiah } from '@/lib/finance'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import type { FinanceResetRequest } from '@/types/database'

interface FinanceResetPriorityModalProps {
  requests: FinanceResetRequest[]
  onDismissForSession: (requestId: string) => void
  onViewDetails: (requestId: string) => void
  onReview: (requestId: string, decision: 'approved' | 'rejected', notes?: string) => Promise<void>
}

function formatDateTimeId(value: string | null): string {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Makassar',
  }).format(d)
}

function formatReqNumber(num: number): string {
  return `#${String(num).padStart(3, '0')}`
}

const DECISION_LABEL: Record<'pending' | 'approved' | 'rejected', string> = {
  pending: 'Menunggu',
  approved: 'Disetujui',
  rejected: 'Ditolak',
}

export const FinanceResetPriorityModal: React.FC<FinanceResetPriorityModalProps> = ({
  requests,
  onDismissForSession,
  onViewDetails,
  onReview,
}) => {
  const [index, setIndex] = useState(0)
  const [mode, setMode] = useState<'summary' | 'confirm_approve' | 'confirm_reject'>('summary')
  const [notes, setNotes] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const safeIndex = index >= requests.length ? 0 : index
  const activeReq = requests[safeIndex] ?? null

  useEffect(() => {
    setMode('summary')
    setNotes('')
    setErrorMsg(null)
  }, [activeReq?.id])

  if (!activeReq) return null

  const secondRoleLabel = activeReq.required_second_role === 'admin' ? 'Admin' : 'Bendahara'
  const isFinalApproval =
    (activeReq.ketua_decision === 'approved' && activeReq.second_decision === 'pending') ||
    (activeReq.second_decision === 'approved' && activeReq.ketua_decision === 'pending')

  const handleSubmitDecision = async (decision: 'approved' | 'rejected') => {
    if (isSubmitting) return
    if (decision === 'rejected' && notes.trim().length < 3) {
      setErrorMsg('Alasan penolakan wajib diisi (minimal 3 karakter).')
      return
    }
    setIsSubmitting(true)
    setErrorMsg(null)
    try {
      await onReview(activeReq.id, decision, notes.trim() || undefined)
      setMode('summary')
      setNotes('')
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses keputusan.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      open={Boolean(activeReq)}
      onClose={isSubmitting ? () => {} : () => onDismissForSession(activeReq.id)}
      title="Persetujuan Reset Keuangan"
      description={`Pengajuan ${formatReqNumber(activeReq.request_number)} memerlukan keputusan persetujuan Anda.`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        {/* Queue switcher if >1 pending request */}
        {requests.length > 1 && (
          <div className="flex items-center justify-between rounded-lg border border-warm-200 bg-warm-50 px-3 py-1.5">
            <span className="font-medium text-charcoal">
              Antrean Persetujuan: {safeIndex + 1} dari {requests.length}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 w-7 p-0"
                disabled={safeIndex === 0 || isSubmitting}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 w-7 p-0"
                disabled={safeIndex >= requests.length - 1 || isSubmitting}
                onClick={() => setIndex((i) => Math.min(requests.length - 1, i + 1))}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* Priority header & requester */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-mono font-bold text-charcoal">
              RESET KEUANGAN {formatReqNumber(activeReq.request_number)}
            </span>
            <Badge className="bg-amber-600 text-white text-[10px]">
              Menunggu Keputusan Anda
            </Badge>
          </div>
          <p className="text-charcoal">
            Pengaju: <strong>{activeReq.requester_name}</strong> (
            {activeReq.requester_role === 'admin' ? 'Admin' : 'Bendahara'})
          </p>
          <p className="text-[11px] text-charcoal-muted">
            Waktu Pengajuan: {formatDateTimeId(activeReq.created_at)}
          </p>
          <p className="text-charcoal pt-1 border-t border-amber-200/80">
            <span className="text-charcoal-muted">Alasan: </span>
            {activeReq.reason}
          </p>
        </div>

        {/* Financial snapshot */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-warm-200 bg-warm-50 p-2.5">
            <span className="text-[11px] text-charcoal-muted block">Saldo Sebelum Reset</span>
            <span className="font-semibold text-charcoal tabular-nums">
              {formatRupiah(Number(activeReq.snapshot_balance))}
            </span>
          </div>
          <div className="rounded-lg border border-warm-200 bg-warm-50 p-2.5">
            <span className="text-[11px] text-charcoal-muted block">Transaksi Akan Dihapus</span>
            <span className="font-semibold text-charcoal tabular-nums">
              {activeReq.snapshot_tx_count} transaksi
            </span>
          </div>
          <div className="rounded-lg border border-warm-200 bg-warm-50 p-2.5">
            <span className="text-[11px] text-charcoal-muted block">Total Pemasukan</span>
            <span className="font-semibold text-emerald-700 tabular-nums">
              {formatRupiah(Number(activeReq.snapshot_total_income))}
            </span>
          </div>
          <div className="rounded-lg border border-warm-200 bg-warm-50 p-2.5">
            <span className="text-[11px] text-charcoal-muted block">Total Pengeluaran</span>
            <span className="font-semibold text-rose-700 tabular-nums">
              {formatRupiah(Number(activeReq.snapshot_total_expense))}
            </span>
          </div>
        </div>

        {/* Approval progress */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-warm-200 p-2.5 flex items-center justify-between">
            <span className="font-medium text-charcoal">Ketua</span>
            <span className="flex items-center gap-1 font-semibold text-charcoal">
              {activeReq.ketua_decision === 'approved' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              ) : activeReq.ketua_decision === 'rejected' ? (
                <XCircle className="h-3.5 w-3.5 text-rose-700" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-amber-700" />
              )}
              {DECISION_LABEL[activeReq.ketua_decision]}
            </span>
          </div>
          <div className="rounded-lg border border-warm-200 p-2.5 flex items-center justify-between">
            <span className="font-medium text-charcoal">{secondRoleLabel}</span>
            <span className="flex items-center gap-1 font-semibold text-charcoal">
              {activeReq.second_decision === 'approved' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              ) : activeReq.second_decision === 'rejected' ? (
                <XCircle className="h-3.5 w-3.5 text-rose-700" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-amber-700" />
              )}
              {DECISION_LABEL[activeReq.second_decision]}
            </span>
          </div>
        </div>

        {/* Confirm approve / reject sub-panels */}
        {mode === 'confirm_approve' && (
          <div className="rounded-xl border border-sage-300 bg-sage-50/70 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-charcoal">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                {isFinalApproval
                  ? 'Ini adalah persetujuan terakhir. Menyetujui akan langsung menghapus seluruh transaksi periode aktif dan mereset saldo ke Rp 0.'
                  : 'Persetujuan Anda akan disimpan dan menunggu persetujuan pihak kedua sebelum reset dieksekusi.'}
              </p>
            </div>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan persetujuan (opsional)..."
              className="text-xs h-8 bg-white"
              disabled={isSubmitting}
            />
          </div>
        )}

        {mode === 'confirm_reject' && (
          <div className="rounded-xl border border-rose-300 bg-rose-50/70 p-3.5 space-y-2">
            <label className="font-semibold text-rose-900 block">
              Alasan Penolakan <span className="text-rose-600">*</span>
            </label>
            <Input
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value)
                if (errorMsg) setErrorMsg(null)
              }}
              placeholder="Tuliskan alasan penolakan (minimal 3 karakter)..."
              className="text-xs h-8 bg-white"
              disabled={isSubmitting}
            />
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-warm-200">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => onViewDetails(activeReq.id)}
              className="text-xs h-8"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              Lihat Detail
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isSubmitting}
              onClick={() => onDismissForSession(activeReq.id)}
              className="text-xs h-8 text-charcoal-muted"
            >
              Tutup
            </Button>
          </div>

          {mode === 'summary' && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  setMode('confirm_reject')
                  setNotes('')
                  setErrorMsg(null)
                }}
                className="text-xs h-8 border-rose-300 text-rose-700 hover:bg-rose-50"
              >
                Tolak
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSubmitting}
                onClick={() => {
                  setMode('confirm_approve')
                  setNotes('')
                  setErrorMsg(null)
                }}
                className="text-xs h-8 bg-sage-700 hover:bg-sage-800 text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                Setujui
              </Button>
            </div>
          )}

          {mode === 'confirm_approve' && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setMode('summary')}
                className="text-xs h-8"
              >
                Kembali
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSubmitting}
                onClick={() => void handleSubmitDecision('approved')}
                className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    Memproses...
                  </>
                ) : isFinalApproval ? (
                  'Ya, Setujui & Reset'
                ) : (
                  'Ya, Setujui'
                )}
              </Button>
            </div>
          )}

          {mode === 'confirm_reject' && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setMode('summary')}
                className="text-xs h-8"
              >
                Kembali
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSubmitting}
                onClick={() => void handleSubmitDecision('rejected')}
                className="text-xs h-8 bg-rose-600 hover:bg-rose-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    Menolak...
                  </>
                ) : (
                  'Konfirmasi Tolak'
                )}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
