// inboxrun.ts (store) is whether the inbox run is showing, the reminder's
// settings, and the watch that suggests a run once the reminder's time has
// come. The run's logic in lib/inboxrun loads only when it is needed, so none
// of it is part of startup.

import { get, writable } from 'svelte/store'
import { getSetting, setSetting } from '../lib/api'
import { t } from '../lib/i18n'
import type { RunReminder, RunSettingsAccess } from '../lib/inboxrun'
import { prefs } from './prefs'
import { pushActions } from './toast'

const runLogic = () => import('../lib/inboxrun')

/** The run's settings, in the settings table of the profile. */
export const runSettings: RunSettingsAccess = {
  get: async (key) => {
    const r = await getSetting(key)
    return r.found ? r.value : null
  },
  set: (key, value) => setSetting(key, value),
}

/** Whether the inbox run is showing. */
export const inboxRunOpen = writable(false)

/** Shows the inbox run, in the new design only. */
export function openInboxRun(): void {
  if (get(prefs).design !== 'classic') {
    inboxRunOpen.set(true)
  }
}

/** Leaves the inbox run. */
export function closeInboxRun(): void {
  inboxRunOpen.set(false)
}

/** The reminder's settings, null until they are read. */
export const runReminder = writable<RunReminder | null>(null)

let reminderRead: Promise<void> | null = null

/** Reads the reminder's settings. Safe to call more than once. */
export function loadRunReminder(): Promise<void> {
  reminderRead ??= runLogic()
    .then((lib) => lib.readReminder(runSettings))
    .then((r) => runReminder.set(r))
    .catch(() => undefined)
  return reminderRead
}

/** Changes the reminder's settings and stores them. */
export async function setRunReminder(change: Partial<RunReminder>): Promise<void> {
  const lib = await runLogic()
  const next = { ...(get(runReminder) ?? lib.defaultReminder), ...change }
  runReminder.set(next)
  await lib.saveReminder(runSettings, next).catch(() => undefined)
}

// how often the watch looks at the clock while the app is in use.
const watchEveryMs = 60_000

const toastTTL = 20_000

async function suggestIfDue(): Promise<void> {
  const reminder = get(runReminder)
  if (!reminder || reminder.every === 'off' || get(prefs).design === 'classic' || get(inboxRunOpen) || !document.hasFocus()) {
    return
  }
  const lib = await runLogic()
  const now = new Date()
  const [lastRun, prompted] = await Promise.all([lib.readLastRun(runSettings), lib.readPrompted(runSettings)])
  if (!lib.reminderDue(reminder, now, lastRun, prompted)) {
    return
  }
  await lib.savePrompted(runSettings, now.getTime())
  const say = get(t)
  pushActions(
    'info',
    say('inboxRun.entry.reminder'),
    [
      { label: say('inboxRun.entry.start'), run: openInboxRun },
      { label: say('inboxRun.entry.later'), run: () => undefined },
    ],
    toastTTL,
  )
}

/**
 * Watches for the reminder's time while the app is in use: at launch, once a
 * minute and when the window comes back to the front. Returns the stop.
 */
export function watchRunReminder(): () => void {
  const check = (): void => void suggestIfDue().catch(() => undefined)
  void loadRunReminder().then(check)
  const timer = setInterval(check, watchEveryMs)
  window.addEventListener('focus', check)
  return () => {
    clearInterval(timer)
    window.removeEventListener('focus', check)
  }
}
