import React, { useEffect, useRef } from 'react'
import { ensureGsapRegistered, getViewportMotionProfile, gsap, ScrollTrigger } from '@/lib/motion'

interface ScrollRevealProps {
  children: React.ReactNode
  className?: string
  /** Optional CSS selector for staggered children (e.g. "[data-reveal-card]") */
  staggerSelector?: string
  delay?: number
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className,
  staggerSelector,
  delay = 0,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el) return

    const profile = getViewportMotionProfile()
    if (profile === 'reduced') return

    ensureGsapRegistered()

    const targets = staggerSelector
      ? Array.from(el.querySelectorAll<HTMLElement>(staggerSelector))
      : [el]

    if (targets.length === 0) return

    const duration = profile === 'desktop' ? 0.85 : profile === 'tablet' ? 0.65 : 0.45
    const stagger = profile === 'desktop' ? 0.14 : profile === 'tablet' ? 0.1 : 0.06
    const yOffset = profile === 'desktop' ? 28 : profile === 'tablet' ? 18 : 12

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: yOffset },
        {
          opacity: 1,
          y: 0,
          duration,
          delay,
          stagger: staggerSelector ? stagger : 0,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
        }
      )
    }, el)

    const refreshId = window.setTimeout(() => {
      ScrollTrigger.refresh()
    }, 250)

    return () => {
      window.clearTimeout(refreshId)
      ctx.revert()
    }
  }, [staggerSelector, delay])

  return (
    <div ref={rootRef} className={className}>
      {children}
    </div>
  )
}
