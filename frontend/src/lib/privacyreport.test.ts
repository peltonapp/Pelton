import { describe, expect, it } from 'vitest'
import {
  activityBars,
  activityStep,
  filterSenders,
  kindTotals,
  maxTotal,
  reportPeriods,
  senderBar,
  serviceShares,
  sortSenders,
  unknownService,
} from './privacyreport'
import type { PrivacySender } from './types'

function sender(over: Partial<PrivacySender>): PrivacySender {
  return { address: 'x@example.com', name: '', mails: 1, pixels: 0, links: 0, receipts: 0, first: '', last: '', companies: [], unsub: null, ...over }
}

const rows = [
  sender({ address: 'news@shop.example', name: 'Shop', mails: 9, pixels: 9, links: 30, last: '2026-11-01T00:00:00Z', companies: ['Mailchimp'] }),
  sender({ address: 'alerts@bank.example', name: 'Bank', mails: 20, pixels: 1, receipts: 2, last: '2026-11-10T00:00:00Z' }),
  sender({ address: 'promo@toys.example', name: 'Toys', mails: 3, pixels: 3, links: 2, last: '2026-10-01T00:00:00Z', companies: ['Klaviyo', 'Mailchimp'] }),
]

describe('sortSenders', () => {
  it.each([
    // Toys and Bank tie on three, so the name decides.
    ['tracking', ['Shop', 'Bank', 'Toys']],
    ['links', ['Shop', 'Toys', 'Bank']],
    ['mails', ['Bank', 'Shop', 'Toys']],
    ['recent', ['Bank', 'Shop', 'Toys']],
    ['name', ['Bank', 'Shop', 'Toys']],
  ] as const)('by %s', (sort, want) => {
    expect(sortSenders(rows, sort).map((s) => s.name)).toEqual(want)
  })
})

describe('filterSenders', () => {
  it('matches the name, the address and the tracking company', () => {
    expect(filterSenders(rows, 'bank').map((s) => s.name)).toEqual(['Bank'])
    expect(filterSenders(rows, 'toys.example').map((s) => s.name)).toEqual(['Toys'])
    expect(filterSenders(rows, 'klaviyo').map((s) => s.name)).toEqual(['Toys'])
    expect(filterSenders(rows, '  ')).toHaveLength(3)
  })

  it('keeps only the senders of a service, together with the text', () => {
    expect(filterSenders(rows, '', 'Mailchimp').map((s) => s.name)).toEqual(['Shop', 'Toys'])
    expect(filterSenders(rows, 'shop', 'Mailchimp').map((s) => s.name)).toEqual(['Shop'])
    expect(filterSenders(rows, '', unknownService).map((s) => s.name)).toEqual(['Bank'])
  })

  it('leaves a sender that never tracked out of the unknown service', () => {
    const quiet = sender({ address: 'gone@old.example', unsub: { at: '2026-11-01T00:00:00Z', stillSending: false, stillCount: 0, blocked: '', sender: 'gone@old.example' } })
    expect(filterSenders([...rows, quiet], '', unknownService).map((s) => s.address)).toEqual(['alerts@bank.example'])
  })
})

describe('serviceShares', () => {
  it('sums each company over its senders, most first, unknown last', () => {
    expect(serviceShares(rows)).toEqual([
      { service: 'Mailchimp', senders: 2, count: 44 },
      { service: 'Klaviyo', senders: 1, count: 5 },
      { service: unknownService, senders: 1, count: 3 },
    ])
  })

  it('leaves out senders that never tracked', () => {
    expect(serviceShares([sender({ companies: ['Braze'] })])).toEqual([])
  })
})

describe('sender bars', () => {
  it('measures both parts against the sender that tried the most', () => {
    const max = maxTotal(rows)
    expect(max).toBe(39)
    expect(senderBar(rows[0], max)).toEqual({ trackers: 9 / 39, links: 30 / 39 })
    expect(senderBar(rows[1], max)).toEqual({ trackers: 3 / 39, links: 0 })
    expect(senderBar(rows[1], 0)).toEqual({ trackers: 0, links: 0 })
  })

  it('totals pixels and receipt requests', () => {
    expect(kindTotals(rows)).toEqual({ pixels: 13, receipts: 2 })
  })
})

describe('activityBars', () => {
  const days = [
    { day: '2026-11-10', pixels: 2, links: 4, receipts: 1 },
    { day: '2026-11-14', pixels: 1, links: 0, receipts: 0 },
  ]

  it('draws a bar a day for a week, filling the quiet days', () => {
    const bars = activityBars(days, 7, '2026-11-15')
    expect(bars.map((b) => b.start)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'])
    expect(bars[1]).toEqual({ start: '2026-11-10', trackers: 3, links: 4 })
    expect(bars[5]).toEqual({ start: '2026-11-14', trackers: 1, links: 0 })
    expect(bars[0]).toEqual({ start: '2026-11-09', trackers: 0, links: 0 })
  })

  it('bins a year by week and all of it by month', () => {
    expect(activityBars(days, 365, '2026-11-15').length).toBeGreaterThanOrEqual(52)
    expect(activityBars(days, 0, '2026-11-15')).toEqual([{ start: '2026-11-01', trackers: 4, links: 4 }])
    expect(activityBars([], 0, '2026-11-15')).toEqual([])
    expect(reportPeriods.map(activityStep)).toEqual(['day', 'day', 'day', 'week', 'month'])
  })
})
