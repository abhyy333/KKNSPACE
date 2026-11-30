import React, { useState, useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Upload,
  Image as ImageIcon,
  RotateCcw,
  Check,
  AlertCircle,
  Link2,
  FileCheck,
  X,
} from 'lucide-react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import {
  updateOrganizationStructure,
} from '@/services/publicApi'

interface EditOrganizationStructureModalProps {
  open: boolean
  onClose: () => void
  currentImageUrl: string
  isCustom: boolean
}

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB

export const EditOrganizationStructureModal: React.FC<EditOrganizationStructureModalProps> = ({
  open,
  onClose,
  currentImageUrl,
  isCustom,
}) => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [customUrlInput, setCustomUrlInput] = useState<string>('')
  const [dragActive, setDragActive] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const updateMutation = useMutation({
    mutationFn: updateOrganizationStructure,
    onSuccess: (data) => {
      toast({
        title: 'Struktur Organisasi Berhasil Diperbarui',
        description: 'Bagan struktur terbaru telah tersimpan dan langsung aktif di halaman Tim KKN.',
        variant: 'success',
      })
      queryClient.setQueryData(['public', 'organization-structure'], data)
      queryClient.invalidateQueries({ queryKey: ['public', 'organization-structure'] })
      queryClient.invalidateQueries({ queryKey: ['admin-group-settings'] })
      queryClient.invalidateQueries({ queryKey: ['workspace', 'group-settings'] })
      handleClose()
    },
    onError: (err: any) => {
      toast({
        title: 'Gagal Menyimpan Perubahan',
        description: err?.message || 'Terjadi kendala saat menyimpan foto struktur organisasi.',
        variant: 'error',
      })
    },
  })

  const handleClose = () => {
    setSelectedFile(null)
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl)
    }
    setPreviewUrl(null)
    setCustomUrlInput('')
    setValidationError(null)
    onClose()
  }

  const handleFileChange = (file: File) => {
    setValidationError(null)

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setValidationError('Format berkas tidak didukung. Harap unggah berkas PNG, JPEG, atau WEBP.')
      return
    }

    if (file.size > MAX_FILE_BYTES) {
      setValidationError('Ukuran berkas melebihi batas maksimal 15 MB.')
      return
    }

    setSelectedFile(file)
    const blobUrl = URL.createObjectURL(file)
    setPreviewUrl(blobUrl)
    setCustomUrlInput('')
  }

  const handleUrlChange = (url: string) => {
    setCustomUrlInput(url)
    setValidationError(null)

    if (url.trim()) {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl)
      }
      setSelectedFile(null)
      setPreviewUrl(url.trim())
    } else {
      setPreviewUrl(null)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0])
    }
  }

  const handleResetToDefault = async () => {
    if (confirm('Kembalikan bagan struktur ke gambar default resmi KKN Desa Pringgasela Selatan?')) {
      await updateMutation.mutateAsync({ resetToDefault: true })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!selectedFile && !customUrlInput.trim()) {
      setValidationError('Pilih berkas foto baru atau masukkan tautan URL gambar.')
      return
    }

    await updateMutation.mutateAsync({
      file: selectedFile,
      imageUrl: customUrlInput.trim() || undefined,
    })
  }

  const activeDisplayUrl = previewUrl || currentImageUrl

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Edit Struktur Organisasi KKN"
      description="Unggah foto bagan struktur organisasi kepengurusan KKN Desa Pringgasela Selatan yang baru."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-xs">
        {validationError && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <p className="text-xs">{validationError}</p>
          </div>
        )}

        {/* Live Preview Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-charcoal flex items-center gap-1.5">
              <ImageIcon className="h-4 w-4 text-sage-600" />
              <span>Preview Tampilan Gambar</span>
            </label>
            {previewUrl && (
              <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                <FileCheck className="h-3 w-3" />
                <span>Pratinjau Gambar Baru</span>
              </span>
            )}
          </div>

          <div className="relative rounded-xl border border-warm-300 bg-warm-50/60 p-3 flex flex-col items-center justify-center min-h-[220px] max-h-[360px] overflow-hidden">
            <img
              src={activeDisplayUrl}
              alt="Preview Bagan Struktur Organisasi"
              className="max-h-[300px] w-auto max-w-full object-contain rounded-lg border border-warm-200 shadow-sm bg-white"
            />
            {previewUrl && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null)
                  setPreviewUrl(null)
                  setCustomUrlInput('')
                }}
                className="absolute top-4 right-4 p-1.5 rounded-full bg-charcoal/70 text-white hover:bg-charcoal transition-colors"
                title="Batalkan gambar baru"
                aria-label="Batalkan pratinjau"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {selectedFile && (
            <p className="text-[11px] text-charcoal-muted flex items-center gap-1.5">
              <span className="font-semibold text-charcoal">{selectedFile.name}</span>
              <span>·</span>
              <span>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</span>
              <span>·</span>
              <span className="uppercase">{selectedFile.type.replace('image/', '')}</span>
            </p>
          )}
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-all ${
            dragActive
              ? 'border-sage-500 bg-sage-50/80 scale-[0.99]'
              : 'border-warm-300 hover:border-sage-400 bg-warm-50/40 hover:bg-warm-50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileChange(e.target.files[0])
              }
            }}
          />
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-sage-100 text-sage-700 border border-sage-200 mb-2">
            <Upload className="h-5 w-5" />
          </div>
          <p className="font-semibold text-charcoal text-xs">
            Klik untuk memilih berkas gambar baru, atau tarik &amp; lepas ke sini
          </p>
          <p className="text-[11px] text-charcoal-muted mt-0.5">
            Format yang didukung: PNG, JPG, JPEG, WEBP (Maksimal 15 MB)
          </p>
        </div>

        {/* Alternative: Image URL Input */}
        <div className="space-y-1.5">
          <label className="font-medium text-charcoal flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5 text-charcoal-muted" />
            <span>Atau gunakan Tautan URL Gambar Publik</span>
          </label>
          <Input
            type="url"
            value={customUrlInput}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder="https://.../struktur-organisasi.png"
            className="text-xs font-mono"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-warm-200">
          <div>
            {isCustom && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetToDefault}
                disabled={updateMutation.isPending}
                className="text-xs text-amber-800 hover:bg-amber-50 hover:text-amber-900 gap-1.5 w-full sm:w-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Kembalikan ke Bagan Asli</span>
              </Button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClose}
              disabled={updateMutation.isPending}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={updateMutation.isPending || (!selectedFile && !customUrlInput.trim())}
              className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5 shadow-subtle min-w-[120px]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{updateMutation.isPending ? 'Menyimpan...' : 'Simpan Foto'}</span>
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
