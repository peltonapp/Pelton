// hoverhaptic.ts is the optional tap when the pointer comes onto something
// that can be pressed: a button, a link, a row, a menu entry. It is off unless
// asked for, since it makes the trackpad tick a great deal.

import { prefs } from '../stores/prefs'
import { trackpadHaptic } from './trackpadhaptic'

const pressable = 'button, a[href], summary, select, [role="button"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="tab"], [role="treeitem"], [role="switch"], [role="checkbox"], [role="radio"]'

/** The least time between two taps, in ms, so a sweep across a list does not buzz. */
export const hoverGapMs = 45
/** How long after scrolling a hover is taken to be the page moving under the pointer, in ms. */
export const scrollQuietMs = 180

/** The pressable thing an element belongs to, or null. A disabled one counts as nothing. */
export function hoverTarget(el: Element | null): Element | null {
  const target = el?.closest(pressable) ?? null
  if (!target || target.matches(':disabled, [aria-disabled="true"]')) {
    return null
  }
  return target
}

/** What decides a tap. Times are in ms. */
export interface HoverMoment {
  prev: Element | null
  next: Element | null
  now: number
  lastTap: number
  lastScroll: number
  /** True while a mouse button is held, when the trackpad has clicked already. */
  pressed: boolean
}

/** Whether coming onto next deserves a tap. */
export function hoverTaps(m: HoverMoment): boolean {
  if (!m.next || m.next === m.prev || m.pressed) {
    return false
  }
  return m.now - m.lastTap >= hoverGapMs && m.now - m.lastScroll >= scrollQuietMs
}

/**
 * Follows the pointer while hover taps are wanted and gives them. Returns the
 * function that stops it for good.
 */
export function watchHoverHaptics(): () => void {
  let prev: Element | null = null
  let lastTap = 0
  let lastScroll = 0

  const onOver = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') {
      return
    }
    const next = hoverTarget(event.target as Element | null)
    if (hoverTaps({ prev, next, now: event.timeStamp, lastTap, lastScroll, pressed: event.buttons !== 0 })) {
      lastTap = event.timeStamp
      trackpadHaptic('alignment')
    }
    prev = next
  }
  const onWheel = (event: WheelEvent): void => {
    lastScroll = event.timeStamp
  }

  let listening = false
  const stop = prefs.subscribe((p) => {
    const want = p.trackpadHaptics && p.trackpadHapticsHover
    if (want === listening) {
      return
    }
    listening = want
    if (want) {
      document.addEventListener('pointerover', onOver, { passive: true })
      document.addEventListener('wheel', onWheel, { passive: true, capture: true })
    } else {
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('wheel', onWheel, { capture: true })
    }
  })
  return () => {
    stop()
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('wheel', onWheel, { capture: true })
  }
}
