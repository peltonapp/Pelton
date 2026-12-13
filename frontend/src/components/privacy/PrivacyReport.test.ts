import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'
import type { PrivacyReport as Report } from '../../lib/types'
import type { NewsletterSender } from '../../lib/mailstats'

const api = vi.hoisted(() => ({
  privacyReport: vi.fn(),
  clearPrivacyHistory: vi.fn(),
  dismissStillSending: vi.fn(),
  blockUnsubscribedSender: vi.fn(),
  listNewsletters: vi.fn(),
  unsubscribeMessage: vi.fn(),
  setSetting: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

import PrivacyReport from './PrivacyReport.svelte'
import { confirmRequest } from '../../stores/confirm'
import { mailScreen } from '../../stores/mailscreen'
import { prefs } from '../../stores/prefs'
import { activeSearch } from '../../stores/search'
import { reportFilter } from '../../stores/trust'
import { expectAccessible } from '../../test/a11y'

const report: Report = {
  counting: true,
  trackers: 313,
  links: 80,
  mails: 500,
  senders: 3,
  rows: [
    { address: 'news@shop.example', name: 'Shop', mails: 40, pixels: 300, links: 60, receipts: 0, first: '2026-01-01T00:00:00Z', last: '2026-11-01T00:00:00Z', companies: ['Mailchimp'], unsub: null },
    {
      address: 'deals@toys.example',
      name: 'Toys',
      mails: 10,
      pixels: 12,
      links: 20,
      receipts: 1,
      first: '2026-02-01T00:00:00Z',
      last: '2026-11-15T00:00:00Z',
      companies: ['Klaviyo'],
      unsub: { at: '2026-11-03T00:00:00Z', stillSending: true, stillCount: 3, blocked: '', sender: 'deals@toys.example' },
    },
    { address: 'hello@cafe.example', name: '', mails: 2, pixels: 1, links: 0, receipts: 0, first: '2026-03-01T00:00:00Z', last: '2026-03-01T00:00:00Z', companies: [], unsub: null },
  ],
  days: [{ day: '2026-11-01', pixels: 3, links: 2, receipts: 0 }],
}

const shopLetter: NewsletterSender = {
  email: 'news@shop.example',
  name: 'Shop',
  listId: '',
  count: 40,
  unread: 0,
  bytes: 0,
  firstDate: '',
  lastDate: '',
  perWeek: 1,
  latestId: 77,
  unsubscribeKind: 'oneclick',
  unsubscribedAt: '',
}

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.privacyReport.mockResolvedValue(report)
  api.clearPrivacyHistory.mockResolvedValue(undefined)
  api.blockUnsubscribedSender.mockResolvedValue(undefined)
  api.listNewsletters.mockResolvedValue([shopLetter])
  api.unsubscribeMessage.mockResolvedValue(undefined)
  api.setSetting.mockResolvedValue(undefined)
  confirmRequest.set(null)
  reportFilter.set('')
  mailScreen.set('privacy')
  activeSearch.set(null)
  prefs.update((p) => ({ ...p, privacyCounters: true }))
})

function senders(): HTMLElement {
  return screen.getByRole('list', { name: /^Senders, sorted by/ })
}

function names(): string[] {
  return within(senders())
    .getAllByRole('button', { name: /^Show mail from / })
    .map((b) => b.getAttribute('aria-label')?.replace('Show mail from ', '') ?? '')
}

describe('PrivacyReport', () => {
  it('leads with the trackers blocked, then the services and the senders', async () => {
    render(PrivacyReport)
    expect(await screen.findByText('trackers blocked in the last 30 days')).toBeInTheDocument()
    expect(api.privacyReport).toHaveBeenCalledWith(30)
    expect(screen.getByText('from 3 senders in 500 mails')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Trackers and tracked links over time' })).toBeInTheDocument()
    const services = within(screen.getByRole('region', { name: 'Who is behind it' })).getAllByRole('button')
    expect(services.map((b) => b.querySelector('.svc-name')?.textContent)).toEqual(['Mailchimp', 'Klaviyo', 'Not identified'])
    expect(senders()).toHaveAccessibleName('Senders, sorted by Trackers')
    expect(names()).toEqual(['Shop', 'Toys', 'hello@cafe.example'])
    expect(screen.getByText(/You unsubscribed from Toys on .* but they are still sending/)).toBeInTheDocument()
    expectAccessible()
  })

  it('changes period and sort, and filters by text and by service', async () => {
    const user = userEvent.setup()
    render(PrivacyReport)
    await screen.findByRole('list', { name: /^Senders/ })
    await user.click(screen.getByRole('radio', { name: '7 days' }))
    await waitFor(() => expect(api.privacyReport).toHaveBeenLastCalledWith(7))

    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))
    await user.click(screen.getByRole('option', { name: 'Recent' }))
    expect(senders()).toHaveAccessibleName('Senders, sorted by Recent')
    expect(names()).toEqual(['Toys', 'Shop', 'hello@cafe.example'])

    const klaviyo = screen.getByRole('button', { name: /Klaviyo/ })
    await user.click(klaviyo)
    expect(klaviyo).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toEqual(['Toys'])
    await user.click(screen.getByRole('button', { name: 'Show every service' }))
    expect(names()).toHaveLength(3)

    await user.type(screen.getByRole('textbox', { name: 'Filter senders' }), 'mailchimp')
    expect(names()).toEqual(['Shop'])
    await user.clear(screen.getByRole('textbox', { name: 'Filter senders' }))
    await user.type(screen.getByRole('textbox', { name: 'Filter senders' }), 'nobody')
    expect(screen.getByText('No sender matches the filter.')).toBeInTheDocument()
  })

  it('opens filtered to the sender it was opened for', async () => {
    reportFilter.set('toys.example')
    render(PrivacyReport)
    await screen.findByRole('list', { name: /^Senders/ })
    expect(names()).toEqual(['Toys'])
    expect(get(reportFilter)).toBe('')
  })

  it('shows a sender mail by searching for it', async () => {
    const user = userEvent.setup()
    render(PrivacyReport)
    await user.click(await screen.findByRole('button', { name: 'Show mail from Shop' }))
    expect(get(mailScreen)).toBeNull()
    expect(get(activeSearch)?.chips).toEqual([expect.objectContaining({ field: 'from', value: 'news@shop.example' })])
  })

  it('unsubscribes from a sender that offers it, after asking', async () => {
    const user = userEvent.setup()
    render(PrivacyReport)
    const button = await screen.findByRole('button', { name: 'Unsubscribe from Shop' })
    expect(screen.queryByRole('button', { name: 'Unsubscribe from Toys' })).not.toBeInTheDocument()
    await user.click(button)
    await waitFor(() => expect(get(confirmRequest)).not.toBeNull())
    get(confirmRequest)?.resolve(true)
    await waitFor(() => expect(api.unsubscribeMessage).toHaveBeenCalledWith(77))
  })

  it('clears the history after asking, and blocks a sender that is still sending', async () => {
    const user = userEvent.setup()
    render(PrivacyReport)
    await screen.findByRole('list', { name: /^Senders/ })
    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    const ask = get(confirmRequest)
    expect(ask?.body).toBe('Forget every counter? Unsubscribes are kept.')
    ask?.resolve(true)
    await waitFor(() => expect(api.clearPrivacyHistory).toHaveBeenCalled())

    await user.click(screen.getByRole('button', { name: 'Move their mail to junk' }))
    expect(api.blockUnsubscribedSender).toHaveBeenCalledWith('deals@toys.example', 'junk')
    await waitFor(() => expect(screen.getByRole('status', { name: '' })).toHaveTextContent('New mail from them goes to junk'))
  })

  it('stops keeping counters from its switch and says so', async () => {
    const user = userEvent.setup()
    api.privacyReport.mockResolvedValue({ ...report, counting: false })
    render(PrivacyReport)
    expect(await screen.findByText('Counting is off. The report shows what was counted before.')).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: 'Keep a tracking report' }))
    expect(api.setSetting).toHaveBeenCalledWith('privacy_counters', 'false')
  })

  it('says when nothing tracked, and offers to start counting when it is off', async () => {
    const user = userEvent.setup()
    api.privacyReport.mockResolvedValue({ ...report, rows: [], days: [], trackers: 0, links: 0, senders: 0 })
    const { unmount } = render(PrivacyReport)
    expect(await screen.findByText('No trackers')).toBeInTheDocument()
    unmount()

    api.privacyReport.mockResolvedValue({ ...report, counting: false, rows: [], days: [] })
    render(PrivacyReport)
    expect(await screen.findByText('The tracking report is off')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(api.setSetting).toHaveBeenCalledWith('privacy_counters', 'true')
  })
})
