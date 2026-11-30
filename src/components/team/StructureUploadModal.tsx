import React, { useState, useRef, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  UploadCloud,
  ImageIcon,
  Eye,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { uploadPrivateFile } from '@/services/storageApi'
import { updateGroupSettings } from '@/services/dashboardApi'
import { DEFAULT_TEAM_STRUCTURE_IMAGE } from '@/services/publicApi'

interface StructureUploadModalProps {
  open: boolean
  onClose: () => void
  currentPhotoUrl?: string | null
  onSuccess?: (newUrl: string) => void
}

const MAX_STRUCTURE_FILE_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']

export const StructureUploadModal: React.FC<StructureUploadModalProps> = ({
  open,
  onClose,
  currentPhotoUrl,
  onSuccess,
}) => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isResetToDefault, setIsResetToDefault] = useState(false)

  useEffect(() => {
    if (open) {
      setSelectedFile(null)
      setErrorMsg(null)
      setIsResetToDefault(false)
      setPreviewUrl(currentPhotoUrl || DEFAULT_TEAM_STRUCTURE_IMAGE)
    }
  }, [open, currentPhotoUrl])

  // Cleanup object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null)
    const file = e.target.files?.[0]
    if (!file) return

    if (!ALLOWED_MIME_TYPES.includes(file.type) && !file.name.endsWith('.svg')) {
      setErrorMsg('Format berkas harus JPG, PNG, WEBP, atau SVG.')
      return
    }

    if (file.size > MAX_STRUCTURE_FILE_BYTES) {
      setErrorMsg('Ukuran gambar maksimal 10 MB.')
      return
    }

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl)
    }

    setSelectedFile(file)
    setIsResetToDefault(false)
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
  }

  const handleResetToDefault = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl)
    }
    setSelectedFile(null)
    setIsResetToDefault(true)
    setPreviewUrl(DEFAULT_TEAM_STRUCTURE_IMAGE)
    setErrorMsg(null)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isResetToDefault) {
        // Reset to default standard image
        await updateGroupSettings({
          structure_photo_file_id: null,
          structure_photo_url: DEFAULT_TEAM_STRUCTURE_IMAGE,
        })
        return DEFAULT_TEAM_STRUCTURE_IMAGE
      }

      if (selectedFile) {
        // Upload to storage bucket kkn-private under directory folder
        const uploaded = await uploadPrivateFile(selectedFile, 'directory')
        // Update group_settings
        await updateGroupSettings({
          structure_photo_file_id: uploaded.id,
          structure_photo_url: null, // clear static url so file_id is used
        })
        return previewUrl || DEFAULT_TEAM_STRUCTURE_IMAGE
      }

      throw new Error('Tidak ada perubahan gambar yang dipilih.')
    },
    onSuccess: (finalUrl) => {
      toast({
        title: 'Struktur Organisasi Berhasil Diperbarui',
        description: 'Foto struktur organisasi KKN terbaru telah disimpan dan tampil di portal publik.',
        variant: 'success',
      })
      queryClient.invalidateQueries({ queryKey: ['public', 'team-structure-photo'] })
      queryClient.invalidateQueries({ queryKey: ['admin-group-settings'] })
      queryClient.invalidateQueries({ queryKey: ['workspace', 'group-settings'] })
      if (onSuccess) onSuccess(finalUrl)
      onClose()
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Gagal menyimpan perubahan gambar struktur organisasi.')
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kelola Gambar Struktur Organisasi KKN"
      description="Unggah bagan struktur pengurus baru atau kembalikan ke bagan resmi default Desa Pringgasela Selatan."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5 text-xs text-charcoal">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="leading-relaxed">{errorMsg}</div>
          </div>
        )}

        {/* Upload Zone */}
        <div className="space-y-2">
          <label className="font-semibold block text-charcoal">
            Pilih Berkas Bagan / Foto Baru
          </label>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".png,.jpg,.jpeg,.webp,.svg,image/*"
            className="hidden"
          />

          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-warm-300 hover:border-sage-500 bg-warm-50/60 hover:bg-warm-100/60 transition-colors rounded-xl p-5 text-center cursor-pointer flex flex-col items-center justify-center gap-2 group"
          >
            <div className="w-10 h-10 rounded-full bg-white shadow-xs border border-warm-200 flex items-center justify-center text-sage-800 group-hover:scale-105 transition-transform">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-charcoal text-xs">
                Klik untuk memilih gambar atau seret berkas ke sini
              </p>
              <p className="text-[11px] text-charcoal-muted mt-0.5">
                Mendukung PNG, JPG, WEBP, atau SVG (Maks. 10 MB)
              </p>
            </div>
          </div>
        </div>

        {/* Image Preview Card */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-charcoal flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-sage-700" />
              Preview Gambar yang Akan Tampil
            </span>
            {selectedFile && (
              <span className="text-[11px] font-mono text-sage-700 bg-sage-50 px-2 py-0.5 rounded border border-sage-200">
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(0)} KB)
              </span>
            )}
            {isResetToDefault && (
              <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                Akan direset ke Bagan Resmi Default
              </span>
            )}
          </div>

          <div className="relative border border-warm-300 rounded-xl bg-warm-100/60 p-3 overflow-hidden flex items-center justify-center min-h-[220px] max-h-[360px]">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Preview Bagan Struktur Pengurus KKN"
                className="max-h-[340px] w-full object-contain rounded-lg"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 text-charcoal-muted p-8">
                <ImageIcon className="h-8 w-8" />
                <p>Belum ada pratinjau gambar.</p>
              </div>
            )}
          </div>
          <p className="text-[11px] text-charcoal-muted italic">
            * Gambar akan ditampilkan utuh menggunakan rasio aslinya (<code>object-fit: contain</code>) di halaman publik Tim KKN.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-warm-200">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetToDefault}
            disabled={saveMutation.isPending}
            className="text-xs text-charcoal hover:bg-warm-100 border-warm-300"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1 text-charcoal-muted" />
            <span>Gunakan Bagan Default Resmi</span>
          </Button>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saveMutation.isPending}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || (!selectedFile && !isResetToDefault)}
              className="text-xs bg-sage-700 hover:bg-sage-800 text-white gap-1.5 shadow-subtle disabled:opacity-50"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Simpan Perubahan</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
