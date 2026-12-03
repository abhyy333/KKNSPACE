import React, { useEffect, useMemo, useRef } from 'react'
import { ensureGsapRegistered, getViewportMotionProfile, gsap } from '@/lib/motion'

interface AnimatedHeadingProps {
  as?: 'h1' | 'h2' | 'h3'
  text: string
  className?: string
  immediate?: boolean
}

export const AnimatedHeading: React.FC<AnimatedHeadingProps> = ({
  as = 'h1',
  text,
  className,
  immediate = false,
}) => {
  const containerRef = useRef<HTMLHeadingElement | null>(null)
  const words = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text])

  useEffect(() => {
    const el = containerRef.current
    if (!el || words.length === 0) return

    const profile = getViewportMotionProfile()
    if (profile === 'reduced') return

    ensureGsapRegistered()

    const wordNodes = el.querySelectorAll<HTMLElement>('[data-kkn-word]')
    if (wordNodes.length === 0) return

    const duration = profile === 'desktop' ? 0.45 : profile === 'tablet' ? 0.35 : 0.24
    const stagger = profile === 'desktop' ? 0.032 : profile === 'tablet' ? 0.02 : 0.012
    const offsetY = profile === 'desktop' ? 10 : profile === 'tablet' ? 8 : 5

    const ctx = gsap.context(() => {
      gsap.fromTo(
        wordNodes,
        { opacity: 0, y: offsetY },
        {
          opacity: 1,
          y: 0,
          duration,
          stagger,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          ...(immediate
            ? {}
            : {
                scrollTrigger: {
                  trigger: el,
                  start: 'top 92%',
                  once: true,
                },
              }),
        }
      )
    }, el)

    return () => {
      ctx.revert()
    }
  }, [words, immediate])

  const Tag = as

  return (
    <Tag ref={containerRef} aria-label={text} className={className}>
      {words.map((word, idx) => (
        <React.Fragment key={`${idx}-${word}`}>
          <span
            data-kkn-word
            aria-hidden="true"
            className="inline-block will-change-transform"
          >
            {word}
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      ))}
    </Tag>
  )
}
