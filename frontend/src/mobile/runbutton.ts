// runbutton.ts is whether the list's bottom bar offers the inbox run. It is on
// until the phone setting turns it off.

import { writable } from 'svelte/store'
import { getSetting, setSetting } from '../lib/api'

/** The key the setting is stored under. */
export const runButtonKey = 'phone_run_button'

/** Whether the inbox run button shows in the list's bottom bar. */
export const runButtonShown = writable(true)

/** loadRunButton reads the setting into runButtonShown and returns it. */
export async function loadRunButton(): Promise<boolean> {
  let on = true
  try {
    const stored = await getSetting(runButtonKey)
    on = !stored.found || stored.value !== 'false'
  } catch {
    on = true
  }
  runButtonShown.set(on)
  return on
}

/** setRunButton shows or hides the button and stores the choice. */
export function setRunButton(on: boolean): void {
  runButtonShown.set(on)
  void setSetting(runButtonKey, String(on)).catch(() => {})
}
