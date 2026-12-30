// native.ts reaches the phone's own features through api.ts: the system
// notification permission, taps of vibration, and taking a mailbox over from
// a computer by scanning a code. The scan is looked up by name, since the
// backend does not have it yet; the phone hides it until it does.

import * as api from '../lib/api'

/** What the phone says about notifications for Pelton. */
export type NotifyPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported'

/** notifyPermission reads the permission without asking; anything unreadable counts as unsupported. */
export async function notifyPermission(): Promise<NotifyPermission> {
  try {
    const answer = await api.notificationPermission()
    return answer === 'granted' || answer === 'denied' || answer === 'undetermined' ? answer : 'unsupported'
  } catch {
    return 'unsupported'
  }
}

/** askNotifications shows the system's notification prompt once and resolves to whether notifications are allowed. */
export async function askNotifications(): Promise<boolean> {
  try {
    return await api.requestNotificationPermission()
  } catch {
    return false
  }
}

/** A kind of tap the phone can be felt to make. */
export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error'

// the setting that turns the taps off, and what it says now.
const hapticsKey = 'phone_haptics'
let hapticsOn = true

/** loadHaptics reads whether taps are wanted; they are unless turned off. */
export async function loadHaptics(): Promise<boolean> {
  try {
    const stored = await api.getSetting(hapticsKey)
    hapticsOn = !stored.found || stored.value !== 'false'
  } catch {
    hapticsOn = true
  }
  return hapticsOn
}

/** setHaptics turns the taps on or off and remembers it. */
export function setHaptics(on: boolean): void {
  hapticsOn = on
  void api.setSetting(hapticsKey, String(on)).catch(() => {})
}

// taps on every button press are asked for separately, and are off until then.
const buttonHapticsKey = 'phone_haptics_buttons'
let buttonHapticsOn = false

/** loadButtonHaptics reads whether every button press is felt. */
export async function loadButtonHaptics(): Promise<boolean> {
  try {
    const stored = await api.getSetting(buttonHapticsKey)
    buttonHapticsOn = stored.found && stored.value === 'true'
  } catch {
    buttonHapticsOn = false
  }
  return buttonHapticsOn
}

/** setButtonHaptics turns the tap on every button press on or off and remembers it. */
export function setButtonHaptics(on: boolean): void {
  buttonHapticsOn = on
  void api.setSetting(buttonHapticsKey, String(on)).catch(() => {})
}

/** pressHaptic gives the tap of a pressed button, when those are wanted. */
export function pressHaptic(): void {
  if (buttonHapticsOn) {
    haptic('light')
  }
}

/** haptic gives a short tap of the phone's vibration, or nothing where there is none or they are turned off. */
export function haptic(kind: HapticKind): void {
  if (!hapticsOn) {
    return
  }
  try {
    void api.hapticFeedback(kind).catch(() => {})
  } catch {
    // no vibration to give.
  }
}

type Call = (...args: unknown[]) => Promise<unknown>

// backendCall finds an api.ts function by name, or null when there is none.
function backendCall(name: string): Call | null {
  const fn = (api as unknown as Record<string, unknown>)[name]
  return typeof fn === 'function' ? (fn as Call) : null
}

/** transferAvailable says whether a mailbox can be taken over from a computer by scanning a code. */
export async function transferAvailable(): Promise<boolean> {
  const call = backendCall('accountTransferAvailable')
  if (!call || !backendCall('startAccountTransferScan')) {
    return false
  }
  try {
    return (await call()) === true
  } catch {
    return false
  }
}

/** scanTransfer opens the camera to scan the code a computer shows; true once a mailbox was added. */
export async function scanTransfer(): Promise<boolean> {
  const call = backendCall('startAccountTransferScan')
  if (!call) {
    return false
  }
  return (await call()) === true
}
