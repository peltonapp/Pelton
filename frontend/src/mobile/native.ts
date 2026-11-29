// native.ts reaches the phone's own features through api.ts: the system
// notification permission and taking a mailbox over from a computer by
// scanning a code. The backend calls are looked up by name, so the phone
// interface works (with these features hidden) on a backend that does not
// have them yet.

import * as api from '../lib/api'

/** What asking for the notification permission came to. */
export type NotifyPermission = 'granted' | 'denied' | 'unavailable'

type Call = (...args: unknown[]) => Promise<unknown>

// backendCall finds an api.ts function by name, or null when there is none.
function backendCall(name: string): Call | null {
  const fn = (api as unknown as Record<string, unknown>)[name]
  return typeof fn === 'function' ? (fn as Call) : null
}

/**
 * askNotifications shows the system's notification prompt (or reports the
 * answer given before) through requestNotificationPermission.
 */
export async function askNotifications(): Promise<NotifyPermission> {
  const call = backendCall('requestNotificationPermission')
  if (!call) {
    return 'unavailable'
  }
  try {
    const answer = await call()
    if (answer === true || answer === 'granted') {
      return 'granted'
    }
    return answer === false || answer === 'denied' ? 'denied' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/** A kind of tap the phone can be felt to make. */
export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error'

/** haptic gives a short tap of the phone's vibration through hapticFeedback, or nothing where there is none. */
export function haptic(kind: HapticKind): void {
  const call = backendCall('hapticFeedback')
  if (!call) {
    return
  }
  try {
    void call(kind).catch(() => {})
  } catch {
    // no vibration to give.
  }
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
