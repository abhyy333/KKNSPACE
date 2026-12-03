import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatBytes, getPrivateFileSignedUrl } from '@/services/storageApi'
import { lockPageScroll, unlockPageScroll } from '@/lib/scrollLock'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

export interface PreviewableDocument {
  fileId: string
  title: string
  fileName?: string | null
  mimeType?: string | null
  fileSize?: number | null
}

type PreviewKind = 'pdf' | 'image' | 'docx' | 'spreadsheet' | 'video' | 'unsupported'

function detectPreviewKind(mimeType?: string | null, fileName?: string | null): PreviewKind {
  const mime = (mimeType || '').toLowerCase()
  const name = (fileName || '').toLowerCase()

  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(name)) return 'image'
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    return 'docx'
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel' ||
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    name.endsWith('.csv')
  ) {
    return 'spreadsheet'
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(name)) return 'video'
  return 'unsupported'
}

function getKindLabel(kind: PreviewKind, fileName?: string | null): string {
  switch (kind) {
    case 'pdf':
      return 'PDF'
    case 'image':
      return 'Gambar'
    case 'docx':
      return 'DOCX'
    case 'spreadsheet':
      return fileName?.toLowerCase().endsWith('.csv') ? 'CSV' : 'Spreadsheet'
    case 'video':
      return 'Video'
    default: {
      const ext = fileName?.split('.').pop()?.toUpperCase()
      return ext && ext.length <= 6 ? ext : 'Berkas'
    }
  }
}

function sanitizeHtml(rawHtml: string): string {
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
  doc.querySelectorAll('script, iframe, object, embed, link, style').forEach((el) => el.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || (name === 'href' && attr.value.trim().toLowerCase().startsWith('javascript:'))) {
        el.removeAttribute(attr.name)
      }
    }
  })
  return doc.body.innerHTML
}

interface SheetPreview {
  name: string
  rows: string[][]
  truncatedRows: boolean
  truncatedCols: boolean
}

const MAX_SHEET_ROWS = 200
const MAX_SHEET_COLS = 30

interface DocumentPreviewModalProps {
  open: boolean
  onClose: () => void
  items: PreviewableDocument[]
  initialIndex?: number
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  open,
  onClose,
  items,
  initialIndex = 0,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [signedUrl, setSignedUrl] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [isDownloading, setIsDownloading] = useState(false)

  // PDF state
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null)
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null)
  const [pdfNumPages, setPdfNumPages] = useState(0)
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfRendering, setPdfRendering] = useState(false)

  // DOCX state
  const [docxHtml, setDocxHtml] = useState<string | null>(null)

  // Spreadsheet state
  const [sheets, setSheets] = useState<SheetPreview[]>([])
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)

  const activeItem = items[currentIndex] ?? null
  const previewKind = useMemo(
    () => (activeItem ? detectPreviewKind(activeItem.mimeType, activeItem.fileName) : 'unsupported'),
    [activeItem]
  )

  useEffect(() => {
    if (open) {
      setCurrentIndex(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)))
      setZoom(1)
      setIsFullscreen(false)
    }
  }, [open, initialIndex, items.length])

  useEffect(() => {
    if (!open) return
    lockPageScroll()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false)
        } else {
          onClose()
        }
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + items.length) % items.length)
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % items.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      unlockPageScroll()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose, isFullscreen, items.length])

  const loadDocument = useCallback(async (item: PreviewableDocument, kind: PreviewKind, signal: AbortSignal) => {
    setLoading(true)
    setErrorMsg(null)
    setSignedUrl(null)
    setDocxHtml(null)
    setSheets([])
    setActiveSheetIdx(0)
    setPdfNumPages(0)
    setPdfPage(1)
    setZoom(1)
    if (pdfDocRef.current) {
      pdfDocRef.current.cleanup().catch(() => undefined)
      pdfDocRef.current = null
    }

    try {
      const signed = await getPrivateFileSignedUrl(item.fileId, false)
      if (signal.aborted) return
      setSignedUrl(signed.signedUrl)

      if (kind === 'image' || kind === 'video' || kind === 'unsupported') {
        setLoading(false)
        return
      }

      const res = await fetch(signed.signedUrl, { signal })
      if (!res.ok) {
        throw new Error(`Gagal mengunduh pratinjau berkas (${res.status})`)
      }
      const buffer = await res.arrayBuffer()
      if (signal.aborted) return

      if (kind === 'pdf') {
        const pdfjsLib = await import('pdfjs-dist')
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString()
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
        const pdf = await loadingTask.promise
        if (signal.aborted) {
          pdf.cleanup().catch(() => undefined)
          return
        }
        pdfDocRef.current = pdf
        setPdfNumPages(pdf.numPages)
        setPdfPage(1)
      } else if (kind === 'docx') {
        const mammoth = await import('mammoth')
        const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
        if (signal.aborted) return
        setDocxHtml(sanitizeHtml(result.value))
      } else if (kind === 'spreadsheet') {
        const XLSX = await import('xlsx')
        const wb = XLSX.read(buffer, { type: 'array' })
        if (signal.aborted) return
        const parsedSheets: SheetPreview[] = wb.SheetNames.map((name) => {
          const sheet = wb.Sheets[name]
          const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
            header: 1,
            defval: '',
            blankrows: false,
          })
          const truncatedRows = rawRows.length > MAX_SHEET_ROWS
          let truncatedCols = false
          const rows = rawRows.slice(0, MAX_SHEET_ROWS).map((row) => {
            const arr = Array.isArray(row) ? row : []
            if (arr.length > MAX_SHEET_COLS) truncatedCols = true
            return arr.slice(0, MAX_SHEET_COLS).map((cell) => String(cell ?? ''))
          })
          return { name, rows, truncatedRows, truncatedCols }
        })
        setSheets(parsedSheets)
      }
    } catch (err) {
      if (signal.aborted) return
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pratinjau dokumen.')
    } finally {
      if (!signal.aborted) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!open || !activeItem) return
    const controller = new AbortController()
    loadDocument(activeItem, previewKind, controller.signal)
    return () => {
      controller.abort()
      if (pdfDocRef.current) {
        pdfDocRef.current.cleanup().catch(() => undefined)
        pdfDocRef.current = null
      }
    }
  }, [open, activeItem, previewKind, reloadNonce, loadDocument])

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!open || previewKind !== 'pdf' || !pdfDocRef.current || !pdfCanvasRef.current) return
    let cancelled = false

    const renderPage = async () => {
      const pdf = pdfDocRef.current
      const canvas = pdfCanvasRef.current
      if (!pdf || !canvas) return
      setPdfRendering(true)
      try {
        const page = await pdf.getPage(pdfPage)
        if (cancelled) return
        const baseScale = window.innerWidth < 640 ? 1.05 : 1.35
        const viewport = page.getViewport({ scale: baseScale * zoom })
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        await page.render({ canvasContext: ctx, viewport, canvas }).promise
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal merender halaman PDF.')
        }
      } finally {
        if (!cancelled) setPdfRendering(false)
      }
    }

    renderPage()
    return () => {
      cancelled = true
    }
  }, [open, previewKind, pdfNumPages, pdfPage, zoom])

  const handleManualDownload = async () => {
    if (!activeItem) return
    setIsDownloading(true)
    try {
      const dl = await getPrivateFileSignedUrl(activeItem.fileId, true)
      const anchor = document.createElement('a')
      anchor.href = dl.signedUrl
      anchor.download = activeItem.fileName || activeItem.title || 'dokumen'
      anchor.rel = 'noopener noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh berkas.')
    } finally {
      setIsDownloading(false)
    }
  }

  if (!open || !activeItem) return null

  const activeSheet = sheets[activeSheetIdx]

  const modalNode = (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[1200] flex flex-col bg-charcoal/90 backdrop-blur-xs'
          : 'fixed inset-0 z-[1200] flex items-center justify-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4'
      }
    >
      {!isFullscreen && (
        <div
          className="fixed inset-0 bg-charcoal/60 backdrop-blur-xs"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pratinjau ${activeItem.title}`}
        onClick={(e) => e.stopPropagation()}
        className={
          isFullscreen
            ? 'relative z-10 flex h-[100dvh] w-screen flex-col bg-white overflow-hidden'
            : 'relative z-10 flex w-full max-w-[calc(100vw-1rem)] sm:max-w-5xl h-[88dvh] max-h-[900px] flex-col rounded-2xl sm:rounded-xl border border-warm-300 bg-white shadow-2xl overflow-hidden'
        }
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warm-200 bg-warm-50 px-3.5 py-2.5 sm:px-5 sm:py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-800">
              {previewKind === 'spreadsheet' ? (
                <FileSpreadsheet className="h-4 w-4" />
              ) : previewKind === 'image' ? (
                <ImageIcon className="h-4 w-4" />
              ) : previewKind === 'video' ? (
                <Film className="h-4 w-4" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs sm:text-sm font-semibold text-charcoal truncate max-w-[220px] sm:max-w-md">
                  {activeItem.title}
                </h3>
                <Badge variant="outline" className="text-[10px] shrink-0">
                  {getKindLabel(previewKind, activeItem.fileName)}
                </Badge>
                {typeof activeItem.fileSize === 'number' && activeItem.fileSize > 0 && (
                  <span className="text-[11px] text-charcoal-muted font-mono shrink-0">
                    {formatBytes(activeItem.fileSize)}
                  </span>
                )}
              </div>
              {activeItem.fileName && (
                <p className="text-[11px] text-charcoal-muted truncate">{activeItem.fileName}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(previewKind === 'pdf' || previewKind === 'image') && !loading && !errorMsg && (
              <div className="hidden sm:flex items-center gap-1 rounded-lg border border-warm-300 bg-white px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="rounded p-1 text-charcoal-muted hover:bg-warm-100 hover:text-charcoal"
                  title="Perkecil"
                  aria-label="Perkecil zoom"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[42px] text-center text-[11px] font-mono text-charcoal">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="rounded p-1 text-charcoal-muted hover:bg-warm-100 hover:text-charcoal"
                  title="Perbesar"
                  aria-label="Perbesar zoom"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="rounded p-1 text-charcoal-muted hover:bg-warm-100 hover:text-charcoal"
                  title="Reset zoom"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleManualDownload}
              disabled={isDownloading}
              className="h-8 px-2.5 text-xs gap-1"
            >
              {isDownloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Unduh</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsFullscreen((f) => !f)}
              className="h-8 w-8 p-0"
              title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onClose}
              className="h-8 w-8 p-0"
              aria-label="Tutup pratinjau"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Sub-toolbar for PDF pages, Spreadsheet tabs, or Multi-item navigation */}
        {((previewKind === 'pdf' && pdfNumPages > 0) ||
          (previewKind === 'spreadsheet' && sheets.length > 0) ||
          items.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warm-200 bg-white px-3.5 py-2 text-xs shrink-0">
            {previewKind === 'pdf' && pdfNumPages > 0 && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pdfPage <= 1 || pdfRendering}
                  onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[11px] font-medium text-charcoal px-1">
                  Halaman {pdfPage} / {pdfNumPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pdfPage >= pdfNumPages || pdfRendering}
                  onClick={() => setPdfPage((p) => Math.min(pdfNumPages, p + 1))}
                  className="h-7 px-2 text-xs"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            {previewKind === 'spreadsheet' && sheets.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                {sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      idx === activeSheetIdx
                        ? 'bg-sage-600 text-white'
                        : 'bg-warm-100 text-charcoal hover:bg-warm-200'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            {items.length > 1 && (
              <div className="flex items-center gap-1.5 ml-auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCurrentIndex((i) => (i - 1 + items.length) % items.length)}
                  className="h-7 px-2 text-xs gap-1"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sebelumnya</span>
                </Button>
                <span className="text-[11px] font-mono text-charcoal-muted">
                  {currentIndex + 1} / {items.length}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCurrentIndex((i) => (i + 1) % items.length)}
                  className="h-7 px-2 text-xs gap-1"
                >
                  <span className="hidden sm:inline">Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Main Preview Area */}
        <div className="flex-1 min-h-0 overflow-auto bg-warm-100/70 p-3 sm:p-5 flex items-center justify-center">
          {loading ? (
            <div className="flex flex-col items-center gap-2.5 text-charcoal-muted">
              <Loader2 className="h-7 w-7 animate-spin text-sage-700" />
              <p className="text-xs font-medium">Memuat pratinjau dokumen aman...</p>
            </div>
          ) : errorMsg ? (
            <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center space-y-3 shadow-sm">
              <AlertCircle className="h-8 w-8 text-red-600 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-charcoal">Pratinjau Gagal Dimuat</p>
                <p className="text-xs text-charcoal-muted leading-relaxed">{errorMsg}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="text-xs gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Coba Lagi</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleManualDownload}
                  className="text-xs gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Berkas</span>
                </Button>
              </div>
            </div>
          ) : previewKind === 'pdf' ? (
            <div className="m-auto flex flex-col items-center gap-2">
              <div className="relative rounded-lg border border-warm-300 bg-white shadow-md overflow-hidden">
                <canvas ref={pdfCanvasRef} className="block" />
                {pdfRendering && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/60">
                    <Loader2 className="h-5 w-5 animate-spin text-sage-700" />
                  </div>
                )}
              </div>
            </div>
          ) : previewKind === 'image' && signedUrl ? (
            <div className="m-auto flex items-center justify-center">
              <img
                src={signedUrl}
                alt={activeItem.title}
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-[72dvh] max-w-full rounded-lg object-contain shadow-md transition-transform duration-150"
              />
            </div>
          ) : previewKind === 'video' && signedUrl ? (
            <div className="m-auto w-full max-w-3xl">
              <video
                src={signedUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-[72dvh] rounded-xl bg-black shadow-lg"
              />
            </div>
          ) : previewKind === 'docx' && docxHtml !== null ? (
            <div className="m-auto w-full max-w-3xl rounded-xl border border-warm-300 bg-white p-5 sm:p-8 shadow-sm self-start">
              <div
                className="prose prose-sm max-w-none text-charcoal leading-relaxed [&_h1]:text-lg [&_h1]:font-serif [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-warm-300 [&_td]:p-2 [&_th]:border [&_th]:border-warm-300 [&_th]:bg-warm-50 [&_th]:p-2"
                dangerouslySetInnerHTML={{ __html: docxHtml }}
              />
            </div>
          ) : previewKind === 'spreadsheet' && activeSheet ? (
            <div className="w-full h-full flex flex-col gap-2 self-start">
              {(activeSheet.truncatedRows || activeSheet.truncatedCols) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  Menampilkan maksimal {MAX_SHEET_ROWS} baris dan {MAX_SHEET_COLS} kolom pertama untuk menjaga performa. Unduh berkas untuk melihat seluruh isi sheet.
                </div>
              )}
              <div className="flex-1 overflow-auto rounded-xl border border-warm-300 bg-white shadow-sm">
                {activeSheet.rows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-charcoal-muted">
                    Sheet ini tidak memiliki data.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-xs">
                    <tbody>
                      {activeSheet.rows.map((row, rIdx) => (
                        <tr key={rIdx} className={rIdx === 0 ? 'bg-warm-50 font-semibold' : 'hover:bg-warm-50/50'}>
                          <td className="border border-warm-200 bg-warm-100/60 px-2 py-1.5 text-[10px] font-mono text-charcoal-muted select-none w-10 text-center">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="border border-warm-200 px-2.5 py-1.5 text-charcoal whitespace-pre-wrap min-w-[90px] max-w-[260px]">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-md rounded-xl border border-warm-300 bg-white p-6 text-center space-y-3 shadow-sm">
              <FileText className="h-9 w-9 text-warm-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-charcoal">
                  Pratinjau Langsung Belum Didukung untuk Format Ini
                </p>
                <p className="text-xs text-charcoal-muted leading-relaxed">
                  Format berkas <span className="font-mono font-medium">{activeItem.fileName || 'ini'}</span> tidak dapat dirender langsung di browser. Silakan unduh berkas secara manual untuk membukanya.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleManualDownload}
                disabled={isDownloading}
                className="text-xs gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Berkas</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return modalNode
  return createPortal(modalNode, document.body)
}
