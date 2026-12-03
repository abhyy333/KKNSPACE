import React, { useEffect } from 'react'
import Lenis from 'lenis'
import { ensureGsapRegistered, gsap, isLowEndDevice, prefersReducedMotion, ScrollTrigger } from '@/lib/motion'

interface SmoothScrollProviderProps {
  children: React.ReactNode
}

export const SmoothScrollProvider: React.FC<SmoothScrollProviderProps> = ({ children }) => {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (prefersReducedMotion() || isLowEndDevice()) return

    ensureGsapRegistered()

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1,
      autoRaf: false,
      prevent: (node) =>
        Boolean(
          node.closest(
            '[role="dialog"], [data-lenis-prevent], .overflow-y-auto, .overflow-x-auto, select, textarea'
          )
        ),
    })

    const onLenisScroll = () => {
      ScrollTrigger.update()
    }
    lenis.on('scroll', onLenisScroll)

    const tick = (time: number) => {
      lenis.raf(time * 1000)
    }

    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handleReducedChange = () => {
      if (mediaQuery.matches) {
        gsap.ticker.remove(tick)
        lenis.destroy()
      }
    }
    mediaQuery.addEventListener('change', handleReducedChange)

    return () => {
      mediaQuery.removeEventListener('change', handleReducedChange)
      gsap.ticker.remove(tick)
      lenis.off('scroll', onLenisScroll)
      lenis.destroy()
    }
  }, [])

  return <>{children}</>
}
