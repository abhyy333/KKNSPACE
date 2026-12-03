import React, { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/dialog'
import { formatRupiah } from '@/lib/finance'
import {
  CheckCircle2,
  Clock,
  XCircle,
  Ban,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  History,
} from 'lucide-react'
import type { FinanceResetRequest } from '@/types/database'

interface FinanceResetApprovalSectionProps {
  requests: FinanceResetRequest[]
  currentUserId: string | null
  isAdmin: boolean
  isKetua: boolean
  isBendahara: boolean
  onReview: (requestId: string, decision: 'approved' | 'rejected', notes?: string) => Promise<void>
  onCancel: (requestId: string) => Promise<void>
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

const STATUS_META: Record<
  FinanceResetRequest['status'],
  { label: string; className: string }
> = {
  pending: {
    label: 'Menunggu Persetujuan',
    className: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  approved: {
    label: 'Reset Sedang Diproses',
    className: 'bg-sage-50 text-sage-800 border-sage-300',
  },
  rejected: {
    label: 'Ditolak',
    className: 'bg-rose-50 text-rose-800 border-rose-300',
  },
  cancelled: {
    label: 'Dibatalkan',
    className: 'bg-warm-100 text-charcoal-muted border-warm-300',
  },
  completed: {
    label: 'Selesai',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
}

const DECISION_BADGE: Record<'pending' | 'approved' | 'rejected', { label: string; color: string }> = {
  pending: { label: 'Menunggu', color: 'text-amber-700' },
  approved: { label: 'Disetujui', color: 'text-emerald-700' },
  rejected: { label: 'Ditolak', color: 'text-rose-700' },
}

export const FinanceResetApprovalSection: React.FC<FinanceResetApprovalSectionProps> = ({
  requests,
  currentUserId,
  isAdmin,
  isKetua,
  isBendahara,
  onReview,
  onCancel,
}) => {
  const [notes, setNotes] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showAuditLog, setShowAuditLog] = useState(false)

  const activeRequest =
    requests.find((r) => r.status === 'pending' || r.status === 'approved') ?? null
  const auditHistory = requests.filter(
    (r) => r.status === 'completed' || r.status === 'rejected' || r.status === 'cancelled'
  )

  if (!activeRequest && auditHistory.length === 0) {
    return null
  }

  const isRequester = Boolean(activeRequest && currentUserId === activeRequest.requester_id)
  const canApproveKetua = Boolean(
    activeRequest &&
      activeRequest.status === 'pending' &&
      !isRequester &&
      isKetua &&
      activeRequest.ketua_decision === 'pending' &&
      activeRequest.second_approver_id !== currentUserId
  )
  const canApproveSecond = Boolean(
    activeRequest &&
      activeRequest.status === 'pending' &&
      !isRequester &&
      activeRequest.second_decision === 'pending' &&
      activeRequest.ketua_id !== currentUserId &&
      ((activeRequest.required_second_role === 'admin' && isAdmin) ||
        (activeRequest.required_second_role === 'bendahara' && isBendahara))
  )
  const canReviewActive = canApproveKetua || canApproveSecond
  const secondRoleLabel =
    activeRequest?.required_second_role === 'admin' ? 'Admin' : 'Bendahara'
  const isFinalApprovalStep = Boolean(
    activeRequest &&
      ((canApproveKetua && activeRequest.second_decision === 'approved') ||
        (canApproveSecond && activeRequest.ketua_decision === 'approved'))
  )

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!activeRequest || isProcessing) return
    if (decision === 'rejected' && notes.trim().length < 3) {
      setNoteError('Alasan penolakan wajib diisi (minimal 3 karakter).')
      return
    }
    setNoteError(null)
    setIsProcessing(true)
    try {
      await onReview(activeRequest.id, decision, notes.trim() || undefined)
      setNotes('')
      setConfirmApproveOpen(false)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleCancel = async () => {
    if (!activeRequest || isProcessing) return
    setIsProcessing(true)
    try {
      await onCancel(activeRequest.id)
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="space-y-3">
      {activeRequest && (
        <Card className="border-amber-300 bg-white shadow-xs">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold text-charcoal">
                    RESET KEUANGAN {formatReqNumber(activeRequest.request_number)}
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-[11px] ${STATUS_META[activeRequest.status].className}`}
                  >
                    {STATUS_META[activeRequest.status].label}
                  </Badge>
                  {canReviewActive && (
                    <Badge className="bg-amber-600 text-white text-[10px]">
                      Perlu Tinjauan Anda
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-charcoal-muted mt-1">
                  Pengaju:{' '}
                  <span className="font-semibold text-charcoal">
                    {activeRequest.requester_name}
                  </span>{' '}
                  ({activeRequest.requester_role === 'admin' ? 'Admin' : 'Bendahara'}) ·{' '}
                  {formatDateTimeId(activeRequest.created_at)}
                </p>
              </div>

              {isRequester && activeRequest.status === 'pending' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCancel}
                  disabled={isProcessing}
                  className="text-xs h-8 text-charcoal-muted hover:text-rose-700"
                >
                  <Ban className="h-3.5 w-3.5 mr-1" />
                  Batalkan Pengajuan
                </Button>
              )}
            </div>

            <div className="rounded-lg border border-warm-200 bg-warm-50/70 p-3 text-xs space-y-2">
              <div>
                <span className="text-charcoal-muted">Alasan: </span>
                <span className="font-medium text-charcoal">{activeRequest.reason}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-warm-200/80 text-[11px]">
                <div>
                  <span className="text-charcoal-muted block">Saldo Saat Pengajuan</span>
                  <span className="font-semibold text-charcoal tabular-nums">
                    {formatRupiah(Number(activeRequest.snapshot_balance))}
                  </span>
                </div>
                <div>
                  <span className="text-charcoal-muted block">Total Pemasukan</span>
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {formatRupiah(Number(activeRequest.snapshot_total_income))}
                  </span>
                </div>
                <div>
                  <span className="text-charcoal-muted block">Total Pengeluaran</span>
                  <span className="font-semibold text-rose-700 tabular-nums">
                    {formatRupiah(Number(activeRequest.snapshot_total_expense))}
                  </span>
                </div>
                <div>
                  <span className="text-charcoal-muted block">Jumlah Transaksi</span>
                  <span className="font-semibold text-charcoal tabular-nums">
                    {activeRequest.snapshot_tx_count} transaksi
                  </span>
                </div>
              </div>
            </div>

            {/* Visual 2-step approval progress */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-warm-200 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-charcoal">Persetujuan Ketua</span>
                  <span className={`font-semibold flex items-center gap-1 ${DECISION_BADGE[activeRequest.ketua_decision].color}`}>
                    {activeRequest.ketua_decision === 'approved' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : activeRequest.ketua_decision === 'rejected' ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    {DECISION_BADGE[activeRequest.ketua_decision].label}
                  </span>
                </div>
                {activeRequest.ketua_name && (
                  <p className="text-[11px] text-charcoal-muted">
                    {activeRequest.ketua_name} · {formatDateTimeId(activeRequest.ketua_decided_at)}
                  </p>
                )}
                {activeRequest.ketua_notes && (
                  <p className="text-[11px] text-charcoal italic">"{activeRequest.ketua_notes}"</p>
                )}
              </div>

              <div className="rounded-lg border border-warm-200 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-charcoal">
                    Persetujuan {secondRoleLabel}
                  </span>
                  <span className={`font-semibold flex items-center gap-1 ${DECISION_BADGE[activeRequest.second_decision].color}`}>
                    {activeRequest.second_decision === 'approved' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : activeRequest.second_decision === 'rejected' ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    {DECISION_BADGE[activeRequest.second_decision].label}
                  </span>
                </div>
                {activeRequest.second_approver_name && (
                  <p className="text-[11px] text-charcoal-muted">
                    {activeRequest.second_approver_name} ·{' '}
                    {formatDateTimeId(activeRequest.second_decided_at)}
                  </p>
                )}
                {activeRequest.second_approver_notes && (
                  <p className="text-[11px] text-charcoal italic">
                    "{activeRequest.second_approver_notes}"
                  </p>
                )}
              </div>
            </div>

            {canReviewActive && (
              <div className="pt-2 border-t border-warm-200 space-y-1.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Input
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value)
                      if (noteError) setNoteError(null)
                    }}
                    placeholder="Catatan persetujuan (opsional) atau alasan penolakan (wajib jika menolak)..."
                    className="text-xs h-8 flex-1"
                    disabled={isProcessing}
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isProcessing}
                      onClick={() => void handleDecision('rejected')}
                      className="text-xs h-8 border-rose-300 text-rose-700 hover:bg-rose-50"
                    >
                      Tolak
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isProcessing}
                      onClick={() => setConfirmApproveOpen(true)}
                      className="text-xs h-8 bg-sage-700 hover:bg-sage-800 text-white"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                      Setujui Reset
                    </Button>
                  </div>
                </div>
                {noteError && <p className="text-[11px] text-rose-700">{noteError}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Minimal read-only audit log */}
      {auditHistory.length > 0 && (
        <div className="rounded-xl border border-warm-200 bg-white">
          <button
            type="button"
            onClick={() => setShowAuditLog((prev) => !prev)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-charcoal hover:bg-warm-50/70 transition-colors rounded-xl"
          >
            <span className="flex items-center gap-2">
              <History className="h-3.5 w-3.5 text-sage-700" />
              Log Audit Reset Keuangan ({auditHistory.length})
            </span>
            <span className="text-[11px] text-charcoal-muted">
              {showAuditLog ? 'Sembunyikan' : 'Tampilkan'}
            </span>
          </button>

          {showAuditLog && (
            <div className="px-4 pb-3 pt-1 divide-y divide-warm-200 text-xs">
              {auditHistory.map((item) => (
                <div key={item.id} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-charcoal">
                      {formatReqNumber(item.request_number)} · {item.requester_name}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${STATUS_META[item.status].className}`}
                    >
                      {STATUS_META[item.status].label}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-charcoal-muted">
                    Alasan: {item.reason} · Saldo sebelum reset:{' '}
                    <span className="font-semibold text-charcoal">
                      {formatRupiah(Number(item.snapshot_balance))}
                    </span>{' '}
                    ({item.snapshot_tx_count} transaksi)
                  </p>
                  <p className="text-[11px] text-charcoal-muted">
                    Ketua: {item.ketua_name || '-'} ({DECISION_BADGE[item.ketua_decision].label}
                    {item.ketua_decided_at ? `, ${formatDateTimeId(item.ketua_decided_at)}` : ''})
                    {' · '}
                    {item.required_second_role === 'admin' ? 'Admin' : 'Bendahara'}:{' '}
                    {item.second_approver_name || '-'} (
                    {DECISION_BADGE[item.second_decision].label}
                    {item.second_decided_at
                      ? `, ${formatDateTimeId(item.second_decided_at)}`
                      : ''}
                    )
                    {item.executed_at ? ` · Dieksekusi: ${formatDateTimeId(item.executed_at)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Final confirmation dialog before approval / execution */}
      {activeRequest && (
        <Modal
          open={confirmApproveOpen}
          onClose={isProcessing ? () => {} : () => setConfirmApproveOpen(false)}
          title={
            isFinalApprovalStep
              ? 'Konfirmasi Terakhir Eksekusi Reset'
              : 'Konfirmasi Persetujuan Reset Keuangan'
          }
          description={
            isFinalApprovalStep
              ? 'Persetujuan Anda akan langsung mengeksekusi reset saldo kas menjadi Rp 0.'
              : 'Persetujuan Anda akan dicatat dan menunggu persetujuan pihak kedua.'
          }
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 flex items-start gap-2.5 text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                {isFinalApprovalStep
                  ? 'Tindakan ini tidak dapat dibatalkan. Seluruh transaksi periode berjalan akan dihapus dan saldo menjadi Rp 0.'
                  : 'Pastikan data pengajuan sudah sesuai sebelum memberikan persetujuan.'}
              </p>
            </div>

            <div className="rounded-lg border border-warm-200 bg-warm-50 p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-charcoal-muted">Saldo yang akan direset:</span>
                <span className="font-semibold text-charcoal">
                  {formatRupiah(Number(activeRequest.snapshot_balance))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-muted">Transaksi yang akan dihapus:</span>
                <span className="font-semibold text-charcoal">
                  {activeRequest.snapshot_tx_count} transaksi
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-muted">Persetujuan Ketua:</span>
                <span className="font-medium text-charcoal">
                  {canApproveKetua ? 'Akan Disetujui Anda' : DECISION_BADGE[activeRequest.ketua_decision].label}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-muted">Persetujuan {secondRoleLabel}:</span>
                <span className="font-medium text-charcoal">
                  {canApproveSecond ? 'Akan Disetujui Anda' : DECISION_BADGE[activeRequest.second_decision].label}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isProcessing}
                onClick={() => setConfirmApproveOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isProcessing}
                onClick={() => void handleDecision('approved')}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Memproses...
                  </>
                ) : isFinalApprovalStep ? (
                  'Setujui & Eksekusi Reset'
                ) : (
                  'Ya, Setujui Pengajuan'
                )}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
