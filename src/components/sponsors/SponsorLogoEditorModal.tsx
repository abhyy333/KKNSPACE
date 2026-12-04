import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertCircle,
  Check,
  Eraser,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
const MAX_TRANSPARENT_DIM = 1600

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#f5f5f4',
  backgroundImage:
    'linear-gradient(45deg, #e7e5e4 25%, transparent 25%), linear-gradient(-45deg, #e7e5e4 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e7e5e4 75%), linear-gradient(-45deg, transparent 75%, #e7e5e4 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
}

async function optimizeTransparentPng(blob: Blob, originalName: string): Promise<File> {
  const baseName = originalName.replace(/\.[^.]+$/, '') || 'sponsor-logo'
  const fileName = `${baseName}-nobg.png`

  const imgUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Gagal membaca gambar hasil PNG.'))
      el.src = imgUrl
    })

    const maxSide = Math.max(img.width, img.height)
    if (maxSide <= MAX_TRANSPARENT_DIM) {
      return new File([blob], fileName, { type: 'image/png' })
    }

    const scale = MAX_TRANSPARENT_DIM / maxSide
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return new File([blob], fileName, { type: 'image/png' })
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const resizedBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Gagal mengompresi PNG transparan.'))),
        'image/png'
      )
    })

    return new File([resizedBlob], fileName, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(imgUrl)
  }
}

export interface SponsorLogoEditorModalProps {
  open: boolean
  onClose: () => void
  initialFile?: File | null
  onConfirmFile: (file: File) => void
}

export const SponsorLogoEditorModal: React.FC<SponsorLogoEditorModalProps> = ({
  open,
  onClose,
  initialFile = null,
  onConfirmFile,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [processedFile, setProcessedFile] = useState<File | null>(null)
  const [processedUrl, setProcessedUrl] = useState<string | null>(null)

  const [isProcessing, setIsProcessing] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [progressStage, setProgressStage] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  const revokeUrls = useCallback((sUrl: string | null, pUrl: string | null) => {
    if (sUrl) URL.revokeObjectURL(sUrl)
    if (pUrl) URL.revokeObjectURL(pUrl)
  }, [])

  useEffect(() => {
    if (!open) {
      setSourceUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
      setProcessedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
      setSourceFile(null)
      setProcessedFile(null)
      setIsProcessing(false)
      setProgressPct(0)
      setProgressStage('')
      setErrorMsg(null)
      setZoomed(false)
      return
    }

    if (initialFile) {
      const nextUrl = URL.createObjectURL(initialFile)
      setSourceFile(initialFile)
      setSourceUrl(nextUrl)
      setProcessedFile(null)
      setProcessedUrl(null)
      setErrorMsg(null)
    }
  }, [open, initialFile])

  const loadNewFile = (file: File) => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg('Format file tidak didukung. Gunakan PNG, JPG, JPEG, atau WebP.')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setErrorMsg('Ukuran gambar maksimal 10 MB.')
      return
    }

    revokeUrls(sourceUrl, processedUrl)
    setSourceFile(file)
    setSourceUrl(URL.createObjectURL(file))
    setProcessedFile(null)
    setProcessedUrl(null)
    setErrorMsg(null)
    setProgressPct(0)
    setProgressStage('')
  }

  const handleRemoveBackground = async () => {
    if (!sourceFile || isProcessing) return
    setIsProcessing(true)
    setErrorMsg(null)
    setProgressPct(5)
    setProgressStage('Memuat model AI lokal di browser...')

    try {
      const { removeBackground } = await import('@imgly/background-removal')

      const resultBlob = await removeBackground(sourceFile, {
        model: 'isnet_quint8',
        output: {
          format: 'image/png',
          quality: 0.92,
        },
        progress: (key: string, current: number, total: number) => {
          if (total > 0) {
            const ratio = Math.min(1, Math.max(0, current / total))
            if (key.includes('fetch')) {
              setProgressStage('Mengunduh model segmentasi lokal (hanya pertama kali)...')
              setProgressPct(Math.round(10 + ratio * 55))
            } else {
              setProgressStage('Menghapus background & mempertahankan transparansi...')
              setProgressPct(Math.round(65 + ratio * 30))
            }
          }
        },
      })

      setProgressStage('Menyiapkan PNG transparan...')
      setProgressPct(96)
      const finalPngFile = await optimizeTransparentPng(resultBlob, sourceFile.name)

      if (processedUrl) URL.revokeObjectURL(processedUrl)
      setProcessedFile(finalPngFile)
      setProcessedUrl(URL.createObjectURL(finalPngFile))
      setProgressPct(100)
      setProgressStage('Selesai')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses gambar di browser.'
      setErrorMsg(
        `Penghapusan background gagal (${msg}). Anda tetap dapat menggunakan foto asli atau mencoba ulang.`
      )
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !isProcessing && onClose()}
      title="Editor Foto & Hapus Background Sponsor"
      description="Pemrosesan dilakukan 100% lokal di browser tanpa mengirim gambar ke pihak ketiga."
      maxWidthClass="max-w-3xl"
      zIndexClass="z-[1300]"
    >
      <div className="space-y-4 text-xs">
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Upload / Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragging(false)
            const file = e.dataTransfer.files?.[0]
            if (file) loadNewFile(file)
          }}
          onClick={() => !isProcessing && inputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-forest bg-sage-50'
              : 'border-warm-300 bg-warm-50/70 hover:border-forest'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept={ALLOWED_MIME_TYPES.join(',')}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) loadNewFile(file)
            }}
            className="hidden"
          />
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
            <UploadCloud className="h-5 w-5 text-forest" />
            <span className="font-medium text-charcoal">
              {sourceFile
                ? `File aktif: ${sourceFile.name} (${(sourceFile.size / 1024).toFixed(0)} KB) — Klik untuk ganti foto`
                : 'Klik atau seret foto/logo sponsor ke sini (PNG, JPG, WebP, maks. 10 MB)'}
            </span>
          </div>
        </div>

        {/* Editor Preview Area */}
        {sourceUrl && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleRemoveBackground}
                  disabled={isProcessing}
                  className="bg-forest hover:bg-forest/90 text-white text-xs gap-1.5"
                >
                  {isProcessing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : processedUrl ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <Eraser className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isProcessing
                      ? 'Memproses...'
                      : processedUrl
                        ? 'Proses Ulang'
                        : 'Hapus Background'}
                  </span>
                </Button>

                {processedUrl && (
                  <Badge variant="success" className="text-[10px] gap-1">
                    <Sparkles className="h-3 w-3" />
                    PNG Transparan Siap
                  </Badge>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setZoomed((z) => !z)}
                className="h-8 text-xs gap-1"
              >
                {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                <span>{zoomed ? 'Normal' : 'Perbesar'}</span>
              </Button>
            </div>

            {isProcessing && (
              <div className="rounded-xl border border-warm-200 bg-warm-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-charcoal">{progressStage}</span>
                  <span className="font-mono text-forest">{progressPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-warm-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-forest transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Original */}
              <div className="rounded-xl border border-warm-300 bg-white overflow-hidden">
                <div className="border-b border-warm-200 bg-warm-50 px-3 py-1.5 flex items-center justify-between">
                  <span className="font-semibold text-charcoal">Foto Asli</span>
                  <span className="text-[10px] text-charcoal-muted font-mono">
                    {sourceFile ? `${(sourceFile.size / 1024).toFixed(0)} KB` : ''}
                  </span>
                </div>
                <div className="h-52 sm:h-60 p-3 flex items-center justify-center bg-warm-100/50 overflow-auto">
                  <img
                    src={sourceUrl}
                    alt="Foto asli sponsor"
                    className={`object-contain transition-transform duration-200 ${
                      zoomed ? 'scale-125' : 'max-h-full max-w-full'
                    }`}
                  />
                </div>
              </div>

              {/* Processed on Checkerboard */}
              <div className="rounded-xl border border-warm-300 bg-white overflow-hidden">
                <div className="border-b border-warm-200 bg-warm-50 px-3 py-1.5 flex items-center justify-between">
                  <span className="font-semibold text-charcoal">Hasil Tanpa Background</span>
                  <span className="text-[10px] text-charcoal-muted font-mono">
                    {processedFile ? `${(processedFile.size / 1024).toFixed(0)} KB · PNG` : 'Menunggu proses'}
                  </span>
                </div>
                <div
                  style={CHECKERBOARD_STYLE}
                  className="h-52 sm:h-60 p-3 flex items-center justify-center overflow-auto"
                >
                  {processedUrl ? (
                    <img
                      src={processedUrl}
                      alt="Hasil tanpa background"
                      className={`object-contain transition-transform duration-200 ${
                        zoomed ? 'scale-125' : 'max-h-full max-w-full'
                      }`}
                    />
                  ) : (
                    <div className="rounded-lg bg-white/90 border border-warm-200 px-3.5 py-2.5 text-center space-y-1">
                      <ImageIcon className="h-5 w-5 text-warm-400 mx-auto" />
                      <p className="text-[11px] text-charcoal-muted">
                        Klik <strong>Hapus Background</strong> untuk melihat pratinjau transparan.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-warm-200">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isProcessing}>
            Batal
          </Button>
          {sourceFile && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onConfirmFile(sourceFile)
                onClose()
              }}
              disabled={isProcessing}
            >
              Gunakan Foto Asli
            </Button>
          )}
          {processedFile && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onConfirmFile(processedFile)
                onClose()
              }}
              disabled={isProcessing}
              className="bg-forest hover:bg-forest/90 text-white gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Gunakan Foto Hasil</span>
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
