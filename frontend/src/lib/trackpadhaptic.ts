// trackpadhaptic.ts gives a tap on a Mac's Force Touch trackpad at the few
// moments a gesture reaches something the trackpad does not click for by
// itself: a swipe passing a mark, or carried mail arriving over a place that
// takes it. Clicks and presses already have the trackpad's own click, so
// nothing here is tied to them.

import { get } from 'svelte/store'
import { trackpadHaptic as play } from './api'
import { isMac } from './platform'
import { prefs } from '../stores/prefs'

/** alignment: reaching a mark. level: passing into a further stage. */
export type TrackpadHapticKind = 'generic' | 'alignment' | 'level'

/** Gives the tap, when this is a Mac and the taps are wanted. */
export function trackpadHaptic(kind: TrackpadHapticKind): void {
  if (!isMac || !get(prefs).trackpadHaptics) {
    return
  }
  play(kind)
}

/** The stages of a swipe, in the order a longer swipe passes them. */
const stageRank = { none: 0, short: 1, long: 2 } as const

/**
 * The tap for a swipe that moved from one stage to another, or null for none.
 * Reaching the first mark is an alignment, going on to the long one a level
 * change, and coming back gives the lighter alignment each time.
 */
export function swipeStageHaptic(from: keyof typeof stageRank, to: keyof typeof stageRank): TrackpadHapticKind | null {
  if (from === to) {
    return null
  }
  return stageRank[to] > stageRank[from] && to === 'long' ? 'level' : 'alignment'
}
