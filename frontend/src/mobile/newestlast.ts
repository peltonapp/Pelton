// newestlast.ts is the phone's choice to list mail the way a chat does: the
// newest at the bottom, older mail above it. It is off until the phone
// setting turns it on.

import { writable } from 'svelte/store'
import { getSetting, setSetting } from '../lib/api'

/** The key the setting is stored under. */
export const newestLastKey = 'phone_newest_last'

/** Whether the list puts the newest mail at the bottom. */
export const newestLast = writable(false)

/** loadNewestLast reads the setting into newestLast and returns it. */
export async function loadNewestLast(): Promise<boolean> {
  let on = false
  try {
    const stored = await getSetting(newestLastKey)
    on = stored.found && stored.value === 'true'
  } catch {
    on = false
  }
  newestLast.set(on)
  return on
}

/** setNewestLast turns the order around and stores the choice. */
export function setNewestLast(on: boolean): void {
  newestLast.set(on)
  void setSetting(newestLastKey, String(on)).catch(() => {})
}
