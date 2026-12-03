import { useCallback, useEffect, useRef, useState } from 'react'
import { lockPageScroll, unlockPageScroll } from '@/lib/scrollLock'

interface UseImageViewerZoomOptions {
  open: boolean
  onClose: () => void
  onNext?: () => void
  onPrev?: () => void
  minScale?: number
  maxScale?: number
  resetKey?: string | number
}

export function useImageViewerZoom({
  open,
  onClose,
  onNext,
  onPrev,
  minScale = 1,
  maxScale = 4,
  resetKey,
}: UseImageViewerZoomOptions) {
  const [scale, setScale] = useState<number>(1)
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)

  const overlayRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const scaleRef = useRef<number>(1)
  const offsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const dragStartRef = useRef<{ x: number; y: number } | null>(null)
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null)
  const touchPanStartRef = useRef<{ x: number; y: number } | null>(null)

  const clampScale = useCallback(
    (next: number) => Math.min(maxScale, Math.max(minScale, Number(next.toFixed(2)))),
    [minScale, maxScale]
  )

  const applyScale = useCallback(
    (updater: number | ((prev: number) => number)) => {
      const prev = scaleRef.current
      const raw = typeof updater === 'function' ? updater(prev) : updater
      const clamped = clampScale(raw)
      scaleRef.current = clamped
      setScale(clamped)
      if (clamped <= 1) {
        const zero = { x: 0, y: 0 }
        offsetRef.current = zero
        setOffset(zero)
      }
    },
    [clampScale]
  )

  const resetZoom = useCallback(() => {
    scaleRef.current = 1
    offsetRef.current = { x: 0, y: 0 }
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setIsDragging(false)
    dragStartRef.current = null
  }, [])

  const zoomIn = useCallback(() => {
    applyScale((prev) => prev + 0.5)
  }, [applyScale])

  const zoomOut = useCallback(() => {
    applyScale((prev) => prev - 0.5)
  }, [applyScale])

  const toggleZoom = useCallback(() => {
    if (scaleRef.current > 1.05) {
      resetZoom()
    } else {
      applyScale(2)
    }
  }, [applyScale, resetZoom])

  const canFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined' || !overlayRef.current) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else if (overlayRef.current.requestFullscreen) {
        await overlayRef.current.requestFullscreen()
      }
    } catch {
      // Ignore if browser rejects fullscreen
    }
  }, [])

  // Reset zoom/pan on open or slide switch
  useEffect(() => {
    if (open) {
      resetZoom()
    }
  }, [open, resetKey, resetZoom])

  // Lock page scroll while viewer is open and restore scroll position on close
  useEffect(() => {
    if (!open) return
    lockPageScroll()
    return () => {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined)
      }
      unlockPageScroll()
    }
  }, [open])

  // Track browser fullscreen state
  useEffect(() => {
    if (!open) return
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [open])

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined)
        } else {
          onClose()
        }
      } else if (e.key === 'ArrowRight') {
        onNext?.()
      } else if (e.key === 'ArrowLeft') {
        onPrev?.()
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        zoomIn()
      } else if (e.key === '-') {
        e.preventDefault()
        zoomOut()
      } else if (e.key === '0') {
        e.preventDefault()
        resetZoom()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose, onNext, onPrev, zoomIn, zoomOut, resetZoom])

  // Non-passive wheel listener on overlay so background page NEVER scrolls during wheel zoom
  useEffect(() => {
    const overlay = overlayRef.current
    if (!open || !overlay) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()

      const stage = stageRef.current
      if (!stage) return

      // Zoom only if wheel occurs inside or over the image stage area (or anywhere on overlay still blocks page scroll)
      if (stage.contains(e.target as Node)) {
        const direction = e.deltaY < 0 ? 1 : -1
        const step = Math.abs(e.deltaY) < 40 ? 0.12 : 0.25
        applyScale((prev) => prev + direction * step)
      }
    }

    overlay.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      overlay.removeEventListener('wheel', handleWheel)
    }
  }, [open, applyScale])

  // Non-passive touch listeners for mobile pinch-to-zoom and single-finger pan
  useEffect(() => {
    const stage = stageRef.current
    if (!open || !stage) return

    const getTouchDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault()
        pinchStartRef.current = {
          dist: getTouchDistance(e.touches[0], e.touches[1]),
          scale: scaleRef.current,
        }
        touchPanStartRef.current = null
      } else if (e.touches.length === 1 && scaleRef.current > 1) {
        touchPanStartRef.current = {
          x: e.touches[0].clientX - offsetRef.current.x,
          y: e.touches[0].clientY - offsetRef.current.y,
        }
      }
    }

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartRef.current) {
        e.preventDefault()
        e.stopPropagation()
        const dist = getTouchDistance(e.touches[0], e.touches[1])
        const ratio = dist / (pinchStartRef.current.dist || 1)
        applyScale(pinchStartRef.current.scale * ratio)
      } else if (e.touches.length === 1 && scaleRef.current > 1 && touchPanStartRef.current) {
        e.preventDefault()
        e.stopPropagation()
        const nextOffset = {
          x: e.touches[0].clientX - touchPanStartRef.current.x,
          y: e.touches[0].clientY - touchPanStartRef.current.y,
        }
        offsetRef.current = nextOffset
        setOffset(nextOffset)
      }
    }

    const handleTouchEnd = () => {
      pinchStartRef.current = null
      touchPanStartRef.current = null
    }

    stage.addEventListener('touchstart', handleTouchStart, { passive: false })
    stage.addEventListener('touchmove', handleTouchMove, { passive: false })
    stage.addEventListener('touchend', handleTouchEnd)
    stage.addEventListener('touchcancel', handleTouchEnd)

    return () => {
      stage.removeEventListener('touchstart', handleTouchStart)
      stage.removeEventListener('touchmove', handleTouchMove)
      stage.removeEventListener('touchend', handleTouchEnd)
      stage.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [open, applyScale])

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || scaleRef.current <= 1) return
    e.preventDefault()
    setIsDragging(true)
    dragStartRef.current = {
      x: e.clientX - offsetRef.current.x,
      y: e.clientY - offsetRef.current.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || !dragStartRef.current || scaleRef.current <= 1) return
    const nextOffset = {
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    }
    offsetRef.current = nextOffset
    setOffset(nextOffset)
  }

  const handlePointerUp = () => {
    setIsDragging(false)
    dragStartRef.current = null
  }

  return {
    scale,
    offset,
    isDragging,
    isFullscreen,
    canFullscreen,
    overlayRef,
    stageRef,
    zoomIn,
    zoomOut,
    resetZoom,
    toggleZoom,
    toggleFullscreen,
    pointerHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerUp,
    },
  }
}
