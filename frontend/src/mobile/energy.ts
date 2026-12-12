// energy.ts says whether the phone is saving energy (Low Power Mode on iOS,
// Battery Saver on Android). It is the one place the backend's answer comes
// in. While it is on, the phone interface drops its embellishment: no
// transitions, no looping or decorative animation; gestures still follow the
// finger. The root carries data-energy-saving so phone.css can do the same for
// every reused component.

import { writable, type Readable } from 'svelte/store'

const saving = writable(false)

/** Whether the phone is saving energy now. */
export const energySaving: Readable<boolean> = { subscribe: saving.subscribe }

let current = false

/** setEnergySaving records the phone's energy saving state and marks the root with it. */
export function setEnergySaving(on: boolean): void {
  current = on
  saving.set(on)
  document.documentElement.toggleAttribute('data-energy-saving', on)
}

/** isEnergySaving reads the state without subscribing, for code that runs once. */
export function isEnergySaving(): boolean {
  return current
}
