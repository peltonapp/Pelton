// runswipe.ts is what letting go of the run's card does: the desktop's
// swipeDecision for a long enough pull, and a quick flick from a shorter one.

import { swipeDecision, type RunDecision } from '../lib/inboxrun'
import { swipeFlick } from './gesture'

/** How fast a flick has to be, in px per ms. */
const flickSpeed = 0.6

/**
 * runSwipeDecision is the decision for a card let go at offset, or null to
 * snap back. velocity is the finger's speed in px per ms, signed like offset.
 * A flick toward the inline end marks done, one toward the start keeps.
 */
export function runSwipeDecision(offset: number, width: number, rtl: boolean, velocity = 0): RunDecision | null {
  const pulled = swipeDecision(offset, width, rtl)
  if (pulled) {
    return pulled
  }
  const flick = Math.abs(offset) >= swipeFlick && Math.abs(velocity) > flickSpeed && Math.sign(velocity) === Math.sign(offset)
  if (!flick) {
    return null
  }
  return offset > 0 !== rtl ? 'done' : 'keep'
}

/** flingDirection is the side a decided card leaves to: 1 for right, -1 for left. Done and mark read go toward the inline end. */
export function flingDirection(decision: RunDecision, rtl: boolean): 1 | -1 {
  const towardEnd = decision === 'done' || decision === 'read'
  return towardEnd !== rtl ? 1 : -1
}
