// summaries.ts is the phone's option to show a preview line written by the
// device's own language model (Apple Intelligence) in place of a mail's first
// lines. It is off until turned on, and only offered where the device has
// such a model. A row asks for its summary when it comes on screen; they are
// written one at a time, the row asked last first, and kept by the backend
// so each mail is summarised once.

import { get, writable } from 'svelte/store'
import { getSetting, previewSummary, previewSummaryAvailable, setSetting } from '../lib/api'

/** The key the setting is stored under. */
export const summariesKey = 'phone_preview_summaries'

/** Whether this device can write summaries at all. */
export const summariesAvailable = writable(false)

/** Whether the list shows summaries. */
export const summariesOn = writable(false)

/** The summaries known so far, by message id. Empty means the mail has none. */
export const summaries = writable<Map<number, string>>(new Map())

// the rows waiting for a summary, and how many rows want each of them.
const waiting: number[] = []
const wanted = new Map<number, number>()
let working = false

// a kept summary comes back at once; one that took this long was written
// just now, which the row shows with its arrival animation.
const writtenMs = 250
const fresh = new Set<number>()

/** takeFresh reports, once, that a message's summary was written just now. */
export function takeFresh(id: number): boolean {
  return fresh.delete(id)
}

/** loadSummaries reads whether the device can summarise and the setting. */
export async function loadSummaries(): Promise<void> {
  const available = await previewSummaryAvailable().catch(() => false)
  summariesAvailable.set(available)
  if (!available) {
    summariesOn.set(false)
    return
  }
  const stored = await getSetting(summariesKey).catch(() => ({ found: false, value: '' }))
  summariesOn.set(stored.found && stored.value === 'true')
}

/** setSummaries turns the summaries on or off and stores the choice. */
export function setSummaries(on: boolean): void {
  summariesOn.set(on)
  void setSetting(summariesKey, String(on)).catch(() => {})
}

/**
 * wantSummary asks for the summary of a message that is on screen. The
 * returned function takes the request back, for a row that has left.
 */
export function wantSummary(id: number): () => void {
  if (get(summaries).has(id)) {
    return () => {}
  }
  wanted.set(id, (wanted.get(id) ?? 0) + 1)
  if (!waiting.includes(id)) {
    waiting.push(id)
  }
  void work()
  let taken = false
  return () => {
    if (taken) {
      return
    }
    taken = true
    const left = (wanted.get(id) ?? 1) - 1
    if (left > 0) {
      wanted.set(id, left)
    } else {
      wanted.delete(id)
    }
  }
}

async function work(): Promise<void> {
  if (working) {
    return
  }
  working = true
  try {
    for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
      if (!wanted.has(id) || !get(summariesOn)) {
        wanted.delete(id)
        continue
      }
      const asked = Date.now()
      const text = await previewSummary(id).catch(() => '')
      wanted.delete(id)
      const found = id
      if (text !== '' && Date.now() - asked >= writtenMs) {
        fresh.add(found)
      }
      summaries.update((known) => new Map(known).set(found, text))
    }
  } finally {
    working = false
  }
}

/** resetSummaries forgets everything, for tests. */
export function resetSummaries(): void {
  waiting.length = 0
  wanted.clear()
  fresh.clear()
  working = false
  summaries.set(new Map())
}
