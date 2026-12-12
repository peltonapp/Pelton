// lockprompt.ts keeps one choice about the lock screen on this device: whether
// the system prompt (Face ID, Touch ID, a fingerprint, the device passcode)
// comes up by itself or waits for the Unlock button. The lock screen reads it
// while the app is locked, when the backend answers nothing about settings,
// so it lives in the page's own storage.

import { writable } from 'svelte/store'

const key = 'pelton.lock.autoPrompt'

function read(): boolean {
  try {
    return window.localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}

/** Whether the lock screen opens the system prompt by itself. On unless turned off. */
export const lockAutoPrompt = writable(read())

/** setLockAutoPrompt stores the choice for this device. */
export function setLockAutoPrompt(on: boolean): void {
  lockAutoPrompt.set(on)
  try {
    if (on) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, 'off')
    }
  } catch {
    // storage is unavailable: the choice holds until the app restarts.
  }
}
