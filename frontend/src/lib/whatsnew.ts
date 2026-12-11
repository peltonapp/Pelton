// whatsnew.ts holds the notable additions of each release and decides when
// they count as unseen. the entries are keyed by release line (year.quarter),
// so patch releases share their line's list. what is stored as seen is the
// line plus a hash of the entry ids: a nightly or a build with a commit suffix
// shows the newest list, and only a change to that list brings the dot back,
// not every new build.

import type { Space } from './types'

/** What an entry opens when it is picked. */
export type WhatsNewTarget =
  | { kind: 'space'; space: Space }
  | { kind: 'settings'; anchor: string }
  | { kind: 'history' }
  | { kind: 'calendar-view'; view: 'year' }

/** The areas the entries below the highlights are grouped under, in the order shown. */
export const whatsNewGroups = ['spaces', 'mail', 'reading', 'calendar', 'privacy'] as const

/** One area of the app an entry belongs to. Its label is whatsnew.group.<group>. */
export type WhatsNewGroup = (typeof whatsNewGroups)[number]

/** One addition worth a line. */
export interface WhatsNewEntry {
  /** Stable id; part of the content hash. */
  id: string
  titleKey: string
  bodyKey: string
  group: WhatsNewGroup
  /** One of the few largest additions, shown as a large card above the groups. */
  featured?: boolean
  /** Left out for an addition there is nothing to open for. */
  target?: WhatsNewTarget
}

/** The additions of one release line. */
export interface WhatsNewRelease {
  /** Release line, year.quarter, for example 2027.1. */
  line: string
  entries: WhatsNewEntry[]
}

/** Every release with notes, newest first. */
export const releases: WhatsNewRelease[] = [
  {
    line: '2027.1',
    entries: [
      { id: 'projects', titleKey: 'whatsnew.projects.title', bodyKey: 'whatsnew.projects.body', group: 'spaces', featured: true, target: { kind: 'space', space: 'projects' } },
      { id: 'notes', titleKey: 'whatsnew.notes.title', bodyKey: 'whatsnew.notes.body', group: 'spaces', featured: true, target: { kind: 'space', space: 'notes' } },
      { id: 'feeds', titleKey: 'whatsnew.feeds.title', bodyKey: 'whatsnew.feeds.body', group: 'spaces', target: { kind: 'space', space: 'feeds' } },
      { id: 'chat', titleKey: 'whatsnew.chat.title', bodyKey: 'whatsnew.chat.body', group: 'spaces', featured: true, target: { kind: 'settings', anchor: 'chat#chat-enabled' } },
      { id: 'undo-history', titleKey: 'whatsnew.history.title', bodyKey: 'whatsnew.history.body', group: 'reading', target: { kind: 'history' } },
      { id: 'row-actions', titleKey: 'whatsnew.rowActions.title', bodyKey: 'whatsnew.rowActions.body', group: 'mail', target: { kind: 'settings', anchor: 'list#row-actions' } },
      { id: 'reading', titleKey: 'whatsnew.reading.title', bodyKey: 'whatsnew.reading.body', group: 'reading', target: { kind: 'settings', anchor: 'reading#html-colors' } },
      { id: 'nav-keys', titleKey: 'whatsnew.navKeys.title', bodyKey: 'whatsnew.navKeys.body', group: 'reading', target: { kind: 'settings', anchor: 'shortcuts#bindings' } },
      { id: 'spaces', titleKey: 'whatsnew.spaces.title', bodyKey: 'whatsnew.spaces.body', group: 'spaces', target: { kind: 'settings', anchor: 'layout#spaces' } },
      { id: 'meeting-prep', titleKey: 'whatsnew.meetingPrep.title', bodyKey: 'whatsnew.meetingPrep.body', group: 'calendar', target: { kind: 'space', space: 'calendar' } },
      { id: 'merge-contacts', titleKey: 'whatsnew.merge.title', bodyKey: 'whatsnew.merge.body', group: 'calendar', target: { kind: 'space', space: 'contacts' } },
      { id: 'year-planner', titleKey: 'whatsnew.year.title', bodyKey: 'whatsnew.year.body', group: 'calendar', target: { kind: 'calendar-view', view: 'year' } },
      { id: 'quick-compose', titleKey: 'whatsnew.quickCompose.title', bodyKey: 'whatsnew.quickCompose.body', group: 'mail', target: { kind: 'settings', anchor: 'composing#quick-compose' } },
      { id: 'app-lock', titleKey: 'whatsnew.appLock.title', bodyKey: 'whatsnew.appLock.body', group: 'privacy', target: { kind: 'settings', anchor: 'privacy#app-lock' } },
      { id: 'clean-links', titleKey: 'whatsnew.cleanLinks.title', bodyKey: 'whatsnew.cleanLinks.body', group: 'privacy', target: { kind: 'settings', anchor: 'privacy#clean-links' } },
      { id: 'notify-actions', titleKey: 'whatsnew.notifyActions.title', bodyKey: 'whatsnew.notifyActions.body', group: 'mail', target: { kind: 'settings', anchor: 'notifications#notify-action-archive' } },
      { id: 'scheduling', titleKey: 'whatsnew.scheduling.title', bodyKey: 'whatsnew.scheduling.body', group: 'calendar', target: { kind: 'space', space: 'calendar' } },
      { id: 'send-variants', titleKey: 'whatsnew.sendVariants.title', bodyKey: 'whatsnew.sendVariants.body', group: 'mail', target: { kind: 'settings', anchor: 'composing#after-reply-send' } },
      { id: 'auto-encrypt', titleKey: 'whatsnew.autoEncrypt.title', bodyKey: 'whatsnew.autoEncrypt.body', group: 'privacy', target: { kind: 'settings', anchor: 'encryption#auto-encrypt' } },
      { id: 'sender-passport', titleKey: 'whatsnew.passport.title', bodyKey: 'whatsnew.passport.body', group: 'privacy', target: { kind: 'space', space: 'mail' } },
      { id: 'privacy-shield', titleKey: 'whatsnew.shield.title', bodyKey: 'whatsnew.shield.body', group: 'privacy', target: { kind: 'settings', anchor: 'privacy#privacy-counters' } },
      { id: 'mail-vault', titleKey: 'whatsnew.mailVault.title', bodyKey: 'whatsnew.mailVault.body', group: 'privacy', target: { kind: 'settings', anchor: 'privacy#mail-vault' } },
      { id: 'inbox-run', titleKey: 'whatsnew.inboxRun.title', bodyKey: 'whatsnew.inboxRun.body', group: 'mail', target: { kind: 'settings', anchor: 'list#inbox-run-reminder' } },
    ],
  },
]

/** A release's entries as the What's new page lays them out. */
export interface WhatsNewLayout {
  featured: WhatsNewEntry[]
  groups: { group: WhatsNewGroup; entries: WhatsNewEntry[] }[]
}

/**
 * Splits entries into the featured ones and the rest by group, groups in
 * whatsNewGroups order and entries in their given order. Empty groups are left
 * out.
 */
export function layoutEntries(entries: readonly WhatsNewEntry[]): WhatsNewLayout {
  const featured = entries.filter((e) => e.featured)
  const groups = whatsNewGroups
    .map((group) => ({ group, entries: entries.filter((e) => !e.featured && e.group === group) }))
    .filter((g) => g.entries.length > 0)
  return { featured, groups }
}

/**
 * The release line of a version string, or null for anything that is not a
 * plain release: nightlies (nightly-...), builds with a commit suffix
 * (v2026.4.8-12-gabc), dev builds.
 */
export function releaseLine(version: string): string | null {
  const m = /^v?(\d{4})\.(\d+)(?:\.\d+)?$/.exec(version.trim())
  return m ? `${m[1]}.${Number(m[2])}` : null
}

function compareLines(a: string, b: string): number {
  const [ay, aq] = a.split('.').map(Number)
  const [by, bq] = b.split('.').map(Number)
  return ay !== by ? ay - by : aq - bq
}

/**
 * The notes that belong to a running version: the newest release not newer
 * than its line, or the newest of all for a version without a line. Null when
 * the version predates every release with notes.
 */
export function releaseFor(version: string, list: readonly WhatsNewRelease[] = releases): WhatsNewRelease | null {
  const sorted = [...list].sort((a, b) => compareLines(b.line, a.line))
  const line = releaseLine(version)
  if (line === null) {
    return sorted[0] ?? null
  }
  return sorted.find((r) => compareLines(r.line, line) <= 0) ?? null
}

// fnv-1a over the ids, short and stable across runs; it only has to tell one
// list from another, not resist anyone.
function hashIds(ids: readonly string[]): string {
  let h = 0x811c9dc5
  for (const ch of ids.join('\n')) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** What is stored once a release's notes have been seen. */
export function seenKey(release: WhatsNewRelease): string {
  return `${release.line}:${hashIds(release.entries.map((e) => e.id))}`
}

/** Whether a running version has notes the stored key has not seen. */
export function hasUnseen(stored: string, version: string, list: readonly WhatsNewRelease[] = releases): boolean {
  const release = releaseFor(version, list)
  return release !== null && release.entries.length > 0 && seenKey(release) !== stored
}
