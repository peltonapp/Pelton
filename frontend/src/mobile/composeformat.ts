// composeformat.ts is whether the phone's composer shows the formatting bar.
// It is off until the phone setting turns it on.

import { writable } from 'svelte/store'
import { getSetting, setSetting } from '../lib/api'

/** The key the setting is stored under. */
export const composeFormatKey = 'phone_compose_format'

/** Whether the composer shows its formatting bar on the phone. */
export const composeFormatShown = writable(false)

/** loadComposeFormat reads the setting into composeFormatShown and returns it. */
export async function loadComposeFormat(): Promise<boolean> {
  let on = false
  try {
    const stored = await getSetting(composeFormatKey)
    on = stored.found && stored.value === 'true'
  } catch {
    on = false
  }
  composeFormatShown.set(on)
  return on
}

/** setComposeFormat shows or hides the bar and stores the choice. */
export function setComposeFormat(on: boolean): void {
  composeFormatShown.set(on)
  void setSetting(composeFormatKey, String(on)).catch(() => {})
}
