import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

let pluginRegistered = false

export function ensureGsapRegistered(): void {
  if (pluginRegistered || typeof window === 'undefined') return
  gsap.registerPlugin(ScrollTrigger)
  pluginRegistered = true
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4
  const memory = (navigator as { deviceMemory?: number }).deviceMemory
  if (cores <= 2) return true
  if (typeof memory === 'number' && memory <= 2) return true
  return false
}

export type ViewportMotionProfile = 'reduced' | 'mobile' | 'tablet' | 'desktop'

export function getViewportMotionProfile(): ViewportMotionProfile {
  if (prefersReducedMotion() || isLowEndDevice()) {
    return 'reduced'
  }
  if (typeof window === 'undefined') return 'desktop'
  if (window.innerWidth < 640) return 'mobile'
  if (window.innerWidth < 1024) return 'tablet'
  return 'desktop'
}

export { gsap, ScrollTrigger }
