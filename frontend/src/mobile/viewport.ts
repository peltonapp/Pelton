// viewport.ts keeps the phone interface inside the part of the screen the
// on-screen keyboard leaves. iOS does not shrink the page for the keyboard; it
// only shrinks the visual viewport and scrolls the page under it, which would
// put the composer's send button or the field being typed in behind the keys.

/** fitArea is the box the interface should fill: the visual viewport's height and how far it is scrolled down. */
export function fitArea(view: Pick<VisualViewport, 'height' | 'offsetTop'> | null, fallback: number): { height: number; top: number } {
  if (!view) {
    return { height: fallback, top: 0 }
  }
  return { height: Math.round(view.height), top: Math.max(0, Math.round(view.offsetTop)) }
}

/**
 * watchViewport sizes and places an element to the visual viewport as the
 * keyboard comes and goes. Returns the cleanup.
 */
export function watchViewport(el: HTMLElement): () => void {
  const view = window.visualViewport ?? null
  const apply = (): void => {
    const { height, top } = fitArea(view, window.innerHeight)
    el.style.height = `${height}px`
    el.style.top = `${top}px`
  }
  apply()
  view?.addEventListener('resize', apply)
  view?.addEventListener('scroll', apply)
  window.addEventListener('resize', apply)
  return () => {
    view?.removeEventListener('resize', apply)
    view?.removeEventListener('scroll', apply)
    window.removeEventListener('resize', apply)
  }
}
