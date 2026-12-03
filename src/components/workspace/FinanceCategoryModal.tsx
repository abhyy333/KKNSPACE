import React, { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Plus, Trash2 } from 'lucide-react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toast'
import {
  createFinanceCategory,
  deleteFinanceCategory,
  financeCategoryFormSchema,
  type FinanceCategoryFormInput,
} from '@/services/financeApi'
import type { FinanceCategory, FinanceTransaction } from '@/types/database'

interface FinanceCategoryModalProps {
  open: boolean
  onClose: () => void
  categories: FinanceCategory[]
  transactions?: FinanceTransaction[]
}

export const FinanceCategoryModal: React.FC<FinanceCategoryModalProps> = ({
  open,
  onClose,
  categories,
  transactions = [],
}) => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [deleteTarget, setDeleteTarget] = useState<FinanceCategory | null>(null)
  const [replacementCategoryId, setReplacementCategoryId] = useState<string>('')

  const txCountByCategory = useMemo(() => {
    const counts = new Map<string, number>()
    for (const tx of transactions) {
      if (tx.category_id) {
        counts.set(tx.category_id, (counts.get(tx.category_id) ?? 0) + 1)
      }
    }
    return counts
  }, [transactions])

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FinanceCategoryFormInput>({
    resolver: zodResolver(financeCategoryFormSchema),
    defaultValues: {
      name: '',
      type: 'expense',
    },
  })

  const createMutation = useMutation({
    mutationFn: createFinanceCategory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] })
      toast({
        title: 'Kategori ditambahkan',
        description: 'Kategori baru siap dipilih pada formulir transaksi.',
        variant: 'success',
      })
      reset({ name: '', type: 'expense' })
    },
    onError: (err: Error) => {
      toast({
        title: 'Gagal menambah kategori',
        description: err.message,
        variant: 'error',
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: ({ id, replacementId }: { id: string; replacementId?: string | null }) =>
      deleteFinanceCategory(id, replacementId),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', 'finance'] })
      toast({
        title: 'Kategori dihapus',
        description:
          res.affected_transactions > 0
            ? `Kategori "${res.deleted_name}" dihapus. ${res.affected_transactions} transaksi tetap terjaga.`
            : `Kategori "${res.deleted_name}" berhasil dihapus.`,
        variant: 'success',
      })
      setDeleteTarget(null)
      setReplacementCategoryId('')
    },
    onError: (err: Error) => {
      toast({
        title: 'Gagal menghapus kategori',
        description: err.message,
        variant: 'error',
      })
    },
  })

  const onSubmit = (data: FinanceCategoryFormInput) => {
    if (createMutation.isPending || isSubmitting) return
    createMutation.mutate(data)
  }

  const targetUsedCount = deleteTarget ? txCountByCategory.get(deleteTarget.id) ?? 0 : 0
  const replacementOptions = deleteTarget
    ? categories.filter((c) => c.id !== deleteTarget.id && c.type === deleteTarget.type)
    : []

  return (
    <>
      <Modal
        open={open}
        onClose={createMutation.isPending || deleteMutation.isPending ? () => {} : onClose}
        title="Kelola Kategori Keuangan"
        description="Tambah atau hapus kategori pemasukan dan pengeluaran. Histori transaksi lama tetap terjaga apabila kategori dihapus."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-5">
          {/* Form Tambah Kategori */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 rounded-lg border border-warm-200 bg-warm-50/70 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="cat-name" className="text-xs font-medium text-charcoal block">
                  Nama Kategori Baru
                </label>
                <Input
                  id="cat-name"
                  type="text"
                  placeholder="Contoh: Konsumsi Program"
                  disabled={createMutation.isPending}
                  {...register('name')}
                />
                {errors.name && (
                  <p className="text-[11px] text-rose-600">{errors.name.message}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="cat-type" className="text-xs font-medium text-charcoal block">
                  Jenis
                </label>
                <select
                  id="cat-type"
                  disabled={createMutation.isPending}
                  className="flex h-10 w-full rounded-md border border-warm-300 bg-white px-3 py-2 text-xs text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                  {...register('type')}
                >
                  <option value="expense">Pengeluaran</option>
                  <option value="income">Pemasukan</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending}
                className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
              >
                {createMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Tambah Kategori</span>
              </Button>
            </div>
          </form>

          {/* Daftar Kategori */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-charcoal uppercase tracking-wider">
              Daftar Kategori ({categories.length})
            </h4>
            {categories.length === 0 ? (
              <p className="text-xs text-charcoal-muted py-4 text-center border border-dashed border-warm-300 rounded-lg">
                Belum ada kategori keuangan. Tambahkan kategori pemasukan dan pengeluaran di atas.
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-warm-200 rounded-lg border border-warm-200 bg-white">
                {categories.map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-charcoal truncate">{cat.name}</div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <Badge variant={cat.type === 'income' ? 'success' : 'secondary'}>
                          {cat.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </Badge>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => {
                        setDeleteTarget(cat)
                        setReplacementCategoryId('')
                      }}
                      className="text-[11px] h-7 px-2.5 gap-1 shrink-0 border-rose-200 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Dialog Konfirmasi Hapus Kategori */}
      {deleteTarget && (
        <Modal
          open={Boolean(deleteTarget)}
          onClose={deleteMutation.isPending ? () => {} : () => setDeleteTarget(null)}
          title="Hapus Kategori?"
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4 text-xs">
            <p className="text-charcoal leading-relaxed">
              Apakah Anda yakin ingin menghapus kategori{' '}
              <strong>{deleteTarget.name}</strong>? Tindakan ini akan menghapus kategori dari
              daftar pilihan transaksi.
            </p>

            {targetUsedCount > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 space-y-2.5 text-amber-950">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <p>
                    Kategori ini sudah digunakan oleh <strong>{targetUsedCount}</strong> transaksi.
                    Riwayat transaksi lama tetap mempertahankan nama kategori secara otomatis.
                  </p>
                </div>

                {replacementOptions.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium block text-amber-900">
                      Pindahkan transaksi terkait ke kategori lain (opsional):
                    </label>
                    <select
                      value={replacementCategoryId}
                      onChange={(e) => setReplacementCategoryId(e.target.value)}
                      disabled={deleteMutation.isPending}
                      className="flex h-8 w-full rounded-md border border-amber-300 bg-white px-2.5 text-xs text-charcoal"
                    >
                      <option value="">Pertahankan nama historis ({deleteTarget.name})</option>
                      {replacementOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          Pindahkan ke: {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-warm-200">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={deleteMutation.isPending}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={deleteMutation.isPending}
                onClick={() =>
                  deleteMutation.mutate({
                    id: deleteTarget.id,
                    replacementId: replacementCategoryId || null,
                  })
                }
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {deleteMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Menghapus...
                  </>
                ) : (
                  'Hapus Kategori'
                )}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
