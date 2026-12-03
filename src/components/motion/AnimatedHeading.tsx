import React, { useEffect, useMemo, useRef } from 'react'
import { ensureGsapRegistered, getViewportMotionProfile, gsap } from '@/lib/motion'

interface AnimatedHeadingProps {
  as?: 'h1' | 'h2' | 'h3'
  text: string
  className?: string
  immediate?: boolean
  delay?: number
}

export const AnimatedHeading: React.FC<AnimatedHeadingProps> = ({
  as = 'h1',
  text,
  className,
  immediate = false,
  delay = 0,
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

    const duration = profile === 'desktop' ? 0.78 : profile === 'tablet' ? 0.58 : 0.42
    const stagger = profile === 'desktop' ? 0.048 : profile === 'tablet' ? 0.032 : 0.02
    const offsetY = profile === 'desktop' ? 16 : profile === 'tablet' ? 12 : 8

    const ctx = gsap.context(() => {
      gsap.fromTo(
        wordNodes,
        { opacity: 0, y: offsetY },
        {
          opacity: 1,
          y: 0,
          duration,
          delay,
          stagger,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          ...(immediate
            ? {}
            : {
                scrollTrigger: {
                  trigger: el,
                  start: 'top 88%',
                  once: true,
                },
              }),
        }
      )
    }, el)

    return () => {
      ctx.revert()
    }
  }, [words, immediate, delay])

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
