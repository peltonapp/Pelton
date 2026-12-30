import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/svelte'

const api = vi.hoisted(() => ({
  insightsStorage: vi.fn(),
  insightsVolume: vi.fn(),
  insightsPeople: vi.fn(),
  openMessageWindow: vi.fn(),
}))

vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  ...api,
}))

import Insights from './Insights.svelte'
import { clearInsights } from '../../../stores/insights'
import { dayKey } from '../../../lib/caldate'

const reply = { available: true, count: 4, medianSeconds: 600 }

beforeEach(() => {
  clearInsights()
  const today = new Date()
  const days = [0, 1, 2].map((back) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)
    return { day: dayKey(d), received: 3 + back, sent: 1 }
  })
  api.insightsStorage.mockReset().mockResolvedValue({
    accounts: [
      { id: 1, email: 'ada@example.org', label: 'Work', local: false, count: 30, bytes: 3000, folders: [{ id: 1, name: 'INBOX', role: 'inbox', count: 30, bytes: 3000 }] },
      { id: 2, email: 'bob@example.org', label: '', local: false, count: 10, bytes: 1000, folders: [{ id: 2, name: 'Archive', role: 'archive', count: 10, bytes: 1000 }] },
    ],
    senders: [{ email: 'news@example.org', name: 'News', count: 5, bytes: 2000 }],
    attachments: [],
  })
  api.insightsVolume.mockReset().mockResolvedValue({ since: '', days, hours: [], hasSent: true })
  api.insightsPeople.mockReset().mockResolvedValue({
    writesTo: [{ email: 'cy@example.org', name: 'Cy', count: 2, bytes: 0 }],
    writesYou: [],
    myReplies: reply,
    theirReplies: reply,
  })
})

describe('Insights page order', () => {
  it('shows the headline band first, the mailboxes last', async () => {
    const { container } = render(Insights)
    await waitFor(() => expect(screen.getByText('Mailboxes')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByText('Work')).toBeInTheDocument())

    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['Volume', 'People', 'Storage', 'Mailboxes'])

    const hero = container.querySelector('.tile.hero') as HTMLElement
    const volume = container.querySelector('[data-setting="insights-volume"]') as HTMLElement
    const mailboxes = container.querySelector('[data-setting="insights-mailboxes"]') as HTMLElement
    expect(hero).not.toBeNull()
    expect(hero.compareDocumentPosition(volume) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(volume.compareDocumentPosition(mailboxes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('gives each mailbox its share of the stored mail and a sparkline to the volume tiles', async () => {
    const { container } = render(Insights)
    await waitFor(() => expect(screen.getByText('75% of stored mail')).toBeInTheDocument())
    expect(screen.getByText('25% of stored mail')).toBeInTheDocument()
    await waitFor(() => expect(container.querySelectorAll('[data-testid="sparkline"]').length).toBe(2))
  })
})
