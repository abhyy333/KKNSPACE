let lockCount = 0
let savedScrollX = 0
let savedScrollY = 0
let originalHtmlOverflow = ''
let originalBodyOverflow = ''
let originalHtmlOverscroll = ''
let originalBodyOverscroll = ''
let originalBodyTouchAction = ''
let originalBodyPaddingRight = ''

export function lockPageScroll(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return

  if (lockCount === 0) {
    savedScrollX = window.scrollX || window.pageXOffset || 0
    savedScrollY = window.scrollY || window.pageYOffset || 0

    const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth

    originalHtmlOverflow = document.documentElement.style.overflow || ''
    originalBodyOverflow = document.body.style.overflow || ''
    originalHtmlOverscroll = document.documentElement.style.overscrollBehavior || ''
    originalBodyOverscroll = document.body.style.overscrollBehavior || ''
    originalBodyTouchAction = document.body.style.touchAction || ''
    originalBodyPaddingRight = document.body.style.paddingRight || ''

    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overscrollBehavior = 'none'
    document.body.style.overscrollBehavior = 'none'
    document.body.style.touchAction = 'none'

    if (scrollBarWidth > 0) {
      document.body.style.paddingRight = `${scrollBarWidth}px`
    }
  }

  lockCount++
}

export function unlockPageScroll(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return

  lockCount = Math.max(0, lockCount - 1)
  if (lockCount === 0) {
    document.documentElement.style.overflow = originalHtmlOverflow
    document.body.style.overflow = originalBodyOverflow
    document.documentElement.style.overscrollBehavior = originalHtmlOverscroll
    document.body.style.overscrollBehavior = originalBodyOverscroll
    document.body.style.touchAction = originalBodyTouchAction
    document.body.style.paddingRight = originalBodyPaddingRight

    window.scrollTo(savedScrollX, savedScrollY)
  }
}
