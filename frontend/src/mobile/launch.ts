// launch.ts decides what the phone shows while it starts. A start that takes
// a moment shows nothing but the page background, so a quick one does not
// flicker; only when it drags on does a loader appear, then a note, then a
// way to copy the log.

import { writable } from 'svelte/store'

/** How long a start may take before the loader shows. */
export const loaderAfterMs = 500
/** How long before the loader says the start is slow. */
export const slowAfterMs = 5000
/** How long before the loader offers the debug log. */
export const logsAfterMs = 8000

/** What the launch screen shows, in the order a long start reaches them. */
export type LaunchStage = 'blank' | 'loader' | 'slow' | 'logs'

/** launchStage returns what to show once a start has taken elapsedMs. */
export function launchStage(elapsedMs: number): LaunchStage {
  if (elapsedMs >= logsAfterMs) {
    return 'logs'
  }
  if (elapsedMs >= slowAfterMs) {
    return 'slow'
  }
  if (elapsedMs >= loaderAfterMs) {
    return 'loader'
  }
  return 'blank'
}

/**
 * launching is the time the current start began, in performance.now() terms,
 * or null while nothing is starting. main.ts sets it before the first await so
 * the clock covers the whole start, and the app clears it once it is ready.
 */
export const launching = writable<number | null>(null)

/** beginLaunch starts the clock unless it is already running. */
export function beginLaunch(at: number = performance.now()): void {
  launching.update((since) => since ?? at)
}

/** endLaunch stops the clock: the app is ready. */
export function endLaunch(): void {
  launching.set(null)
}
