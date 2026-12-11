// gesture.ts holds the arithmetic of the phone's touch gestures (swiping a
// row, pulling the list down, dragging the reader back to the list) and how
// long the phone's own transitions run.

import { isEnergySaving } from './energy'

/** How far a row travels before letting go acts on it, in px. */
export const swipeCommit = 88

/** How far the list is pulled before letting go refreshes it, in px. */
export const pullCommit = 64

/** How far a drag has to go before it counts as one, in px. */
export const dragSlop = 10

/**
 * What letting go of a swiped row does: a swipe from right to left deletes,
 * one from left to right marks the message read or unread.
 */
export type SwipeAction = 'delete' | 'toggleRead'

/** How far a quick flick has to travel to count like a full swipe, in px. */
export const swipeFlick = 36

/**
 * swipeAction is what letting go of a row dragged by dx does, or null for
 * snapping back. velocity is the finger's speed along the swipe in px per
 * ms, signed like dx; a quick flick acts from a shorter distance.
 */
export function swipeAction(dx: number, velocity = 0): SwipeAction | null {
  const flick = Math.abs(dx) >= swipeFlick && Math.abs(velocity) > 0.6 && Math.sign(velocity) === Math.sign(dx)
  if (Math.abs(dx) < swipeCommit && !flick) {
    return null
  }
  return dx < 0 ? 'delete' : 'toggleRead'
}

/**
 * dragAxis tells a horizontal drag from a vertical one once it has moved past
 * the slop, or null while it is still too small to say.
 */
export function dragAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.abs(dx) < dragSlop && Math.abs(dy) < dragSlop) {
    return null
  }
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
}

/** pullOffset is how far the list moves for a finger pulled down by dy: less and less the further it goes. */
export function pullOffset(dy: number): number {
  if (dy <= 0) {
    return 0
  }
  return Math.round(pullCommit * 2 * (1 - 1 / (dy / (pullCommit * 2) + 1)))
}

/** pullProgress is how full the pull indicator is for a finger pulled down by dy: even with the finger, full where letting go refreshes. */
export function pullProgress(dy: number): number {
  return Math.min(1, Math.max(0, dy / (pullCommit * 2)))
}

/** backDragDone tells whether letting go of the reader dragged by dx goes back to the list. */
export function backDragDone(dx: number, width: number, velocity: number): boolean {
  return dx > width / 3 || (dx > dragSlop * 3 && velocity > 0.5)
}

/** phoneDuration is how long a phone transition runs: ms, or none with reduced motion or while saving energy. */
export function phoneDuration(ms: number): number {
  if (isEnergySaving() || document.documentElement.hasAttribute('data-reduce-motion')) {
    return 0
  }
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 0
  }
  return ms
}
