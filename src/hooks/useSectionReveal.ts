import { useEffect, type RefObject } from 'react'
import { ensureGsapRegistered, getViewportMotionProfile, gsap } from '@/lib/motion'

export function useSectionReveal(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return

    const profile = getViewportMotionProfile()
    if (profile === 'reduced') return

    ensureGsapRegistered()

    const duration = profile === 'desktop' ? 0.45 : profile === 'tablet' ? 0.34 : 0.24
    const offsetY = profile === 'desktop' ? 14 : profile === 'tablet' ? 10 : 6

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: offsetY },
        {
          opacity: 1,
          y: 0,
          duration,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            once: true,
          },
        }
      )
    }, el)

    return () => {
      ctx.revert()
    }
  }, [ref])
}
