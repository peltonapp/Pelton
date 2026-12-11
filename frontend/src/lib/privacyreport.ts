// privacyreport.ts holds the tracking report's arithmetic: the order and the
// filters of its senders, the mail services behind them, how long each bar
// is and the activity chart's buckets. Kept out of the component so all of it
// can be tested without rendering.

import { volumeBuckets } from './mailstats'
import type { PrivacyDay, PrivacySender } from './types'

/** The periods the report covers, in days; 0 is all of the history. */
export const reportPeriods = [7, 30, 90, 365, 0] as const

/** One of reportPeriods. */
export type ReportPeriod = (typeof reportPeriods)[number]

/** What the report can be sorted by. */
export type ReportSort = 'tracking' | 'links' | 'mails' | 'recent' | 'name'

/** Every sort, in the order the menu offers them. */
export const reportSorts: ReportSort[] = ['tracking', 'links', 'mails', 'recent', 'name']

/** The service key of senders whose tracking no known company is behind. */
export const unknownService = ''

function label(s: PrivacySender): string {
  return (s.name || s.address).toLowerCase()
}

/** Tracking requests of a sender: pixels and read receipt requests. */
export function trackersOf(s: PrivacySender): number {
  return s.pixels + s.receipts
}

/** Everything a sender's mail tried: trackers and tracked links. */
export function totalOf(s: PrivacySender): number {
  return trackersOf(s) + s.links
}

/** The senders in the order sort asks for; ties fall back to the name. */
export function sortSenders(rows: readonly PrivacySender[], sort: ReportSort): PrivacySender[] {
  const key = (s: PrivacySender): number => {
    switch (sort) {
      case 'tracking':
        return trackersOf(s)
      case 'links':
        return s.links
      case 'mails':
        return s.mails
      case 'recent':
        return Date.parse(s.last || s.unsub?.at || '') || 0
    }
    return 0
  }
  return [...rows].sort((a, b) => key(b) - key(a) || label(a).localeCompare(label(b)))
}

/**
 * The senders whose name, address or tracking company contains text and,
 * unless service is null, whose tracking goes through that service.
 */
export function filterSenders(rows: readonly PrivacySender[], text: string, service: string | null = null): PrivacySender[] {
  const q = text.trim().toLowerCase()
  return rows.filter((s) => {
    if (service !== null && !usesService(s, service)) {
      return false
    }
    return q === '' || label(s).includes(q) || s.address.includes(q) || s.companies.some((c) => c.toLowerCase().includes(q))
  })
}

function usesService(s: PrivacySender, service: string): boolean {
  if (service === unknownService) {
    return s.companies.length === 0 && totalOf(s) > 0
  }
  return s.companies.includes(service)
}

/** One mail service of the "who is behind it" breakdown. */
export interface ServiceShare {
  /** The company, or unknownService. */
  service: string
  /** Senders whose tracking went through it. */
  senders: number
  /** Trackers and tracked links in their mail. */
  count: number
}

/**
 * Groups the senders that tracked by the company behind their tracking, most
 * first, ties by name. A sender with several companies counts for each, and
 * one with none counts as unknownService, which is listed last.
 */
export function serviceShares(rows: readonly PrivacySender[]): ServiceShare[] {
  const by = new Map<string, ServiceShare>()
  for (const s of rows) {
    const count = totalOf(s)
    if (count === 0) {
      continue
    }
    for (const service of s.companies.length > 0 ? s.companies : [unknownService]) {
      const share = by.get(service) ?? { service, senders: 0, count: 0 }
      share.senders += 1
      share.count += count
      by.set(service, share)
    }
  }
  return [...by.values()].sort((a, b) => {
    if ((a.service === unknownService) !== (b.service === unknownService)) {
      return a.service === unknownService ? 1 : -1
    }
    return b.count - a.count || a.service.localeCompare(b.service)
  })
}

/** How far the two parts of a sender's bar reach, as fractions of the longest bar. */
export interface SenderBar {
  trackers: number
  links: number
}

/** The largest total of any sender, the length every bar is measured against. */
export function maxTotal(rows: readonly PrivacySender[]): number {
  return rows.reduce((m, s) => Math.max(m, totalOf(s)), 0)
}

/** The two parts of a sender's bar against max, the sender that tried the most. */
export function senderBar(s: PrivacySender, max: number): SenderBar {
  if (max <= 0) {
    return { trackers: 0, links: 0 }
  }
  return { trackers: trackersOf(s) / max, links: s.links / max }
}

/** Pixels and receipt requests summed over the senders. */
export function kindTotals(rows: readonly PrivacySender[]): { pixels: number; receipts: number } {
  return rows.reduce((t, s) => ({ pixels: t.pixels + s.pixels, receipts: t.receipts + s.receipts }), { pixels: 0, receipts: 0 })
}

/** One bar of the activity chart: a day, a week or a month. */
export interface ActivityBar {
  /** First day the bar covers, YYYY-MM-DD. */
  start: string
  trackers: number
  links: number
}

/** What one activity bar covers for a period: a day up to 90 days, a week for a year, a month for all. */
export function activityStep(period: ReportPeriod): 'day' | 'week' | 'month' {
  if (period === 0) {
    return 'month'
  }
  return period === 365 ? 'week' : 'day'
}

/** Bins the report's days into activity bars that end on today, filling the days without mail. */
export function activityBars(days: readonly PrivacyDay[], period: ReportPeriod, today: string): ActivityBar[] {
  const volume = days.map((d) => ({ day: d.day, received: d.pixels + d.receipts, sent: d.links }))
  const range = period === 0 ? 'all' : (String(period) as '7' | '30' | '90' | '365')
  return volumeBuckets(volume, range, today).map((b) => ({ start: b.start, trackers: b.received, links: b.sent }))
}
