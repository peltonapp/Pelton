// viewport.ts keeps the phone interface inside the part of the screen the
// on-screen keyboard leaves. iOS does not shrink the page for the keyboard; it
// only shrinks the visual viewport and scrolls the page under it, which would
// put the composer's send button or the field being typed in behind the keys.

/** fitArea is the box the interface should fill: the visual viewport's height and how far it is scrolled down. */
export function fitArea(view: Pick<VisualViewport, 'height' | 'offsetTop'> | null, fallback: number): { height: number; top: number } {
  // WebKit reports no height while a system sheet such as Face ID covers the
  // app; sizing to that would leave nothing on screen.
  if (!view || !(view.height > 0)) {
    return { height: fallback, top: 0 }
  }
  return { height: Math.round(view.height), top: Math.max(0, Math.round(view.offsetTop)) }
}

/**
 * stopPinchZoom keeps the interface at its own scale. The viewport tag and
 * touch-action already say so; WebKit still starts its own pinch gesture from
 * gesturestart, which is cancelled here. Returns the cleanup.
 */
export function stopPinchZoom(doc: Document = document): () => void {
  const stop = (event: Event): void => event.preventDefault()
  const kinds = ['gesturestart', 'gesturechange', 'gestureend']
  for (const kind of kinds) {
    doc.addEventListener(kind, stop, { passive: false })
  }
  return () => {
    for (const kind of kinds) {
      doc.removeEventListener(kind, stop)
    }
  }
}

// close to the curve the iOS keyboard itself moves on.
const keyboardEase = 'cubic-bezier(0.17, 0.59, 0.4, 0.77)'

/**
 * watchViewport sizes and places an element to the visual viewport as the
 * keyboard comes and goes. Returns the cleanup.
 */
export function watchViewport(el: HTMLElement): () => void {
  const view = window.visualViewport ?? null
  // the keyboard's height as the app's native side announced it, or null
  // where nothing announces it and the visual viewport is all there is.
  let keys: number | null = null
  const apply = (): void => {
    if (keys !== null) {
      el.style.height = `${Math.max(0, window.innerHeight - keys)}px`
      el.style.top = '0px'
      return
    }
    const { height, top } = fitArea(view, window.innerHeight)
    if (height > 0) {
      el.style.height = `${height}px`
      el.style.top = `${top}px`
    } else {
      el.style.removeProperty('height')
      el.style.removeProperty('top')
    }
  }
  // announced before the keyboard moves, with how long it takes, so the
  // interface moves with it instead of jumping once it has arrived.
  const onKeyboard = (event: Event): void => {
    const detail = (event as CustomEvent<{ height?: unknown; duration?: unknown }>).detail
    if (typeof detail?.height !== 'number' || typeof detail.duration !== 'number') {
      return
    }
    keys = Math.max(0, detail.height)
    // the interface is back a little before the keys are gone, not after.
    const ms = Math.round(keys === 0 ? detail.duration * 0.7 : detail.duration)
    el.style.transition = ms > 0 ? `height ${ms}ms ${keyboardEase}` : ''
    apply()
  }
  window.addEventListener('pelton-keyboard', onKeyboard)
  apply()
  // a size read while the app was covered or in the background is measured
  // again once it is in front.
  const settle = window.setTimeout(apply, 300)
  view?.addEventListener('resize', apply)
  view?.addEventListener('scroll', apply)
  window.addEventListener('resize', apply)
  window.addEventListener('focus', apply)
  window.addEventListener('pageshow', apply)
  document.addEventListener('visibilitychange', apply)
  return () => {
    window.clearTimeout(settle)
    window.removeEventListener('pelton-keyboard', onKeyboard)
    view?.removeEventListener('resize', apply)
    view?.removeEventListener('scroll', apply)
    window.removeEventListener('resize', apply)
    window.removeEventListener('focus', apply)
    window.removeEventListener('pageshow', apply)
    document.removeEventListener('visibilitychange', apply)
  }
}
