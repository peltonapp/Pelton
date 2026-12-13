import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({
  senderPassport: vi.fn(),
  privacyShield: vi.fn(),
  setSenderMark: vi.fn(),
}))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  ...api,
}))

const native = vi.hoisted(() => ({ haptic: vi.fn() }))
vi.mock('./native', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./native')>()),
  ...native,
}))

import MobileCard from './MobileCard.svelte'
import { passports, shields } from '../stores/trust'
import { messageDetail } from '../test/fixtures'
import { passport, shield } from '../test/trust'
import type { MessageDetail, ThreadMessage } from '../lib/types'

let nextId = 500

function thread(detail: MessageDetail): ThreadMessage {
  return {
    id: detail.id,
    fromName: detail.fromName,
    fromAddress: detail.fromAddress,
    date: detail.date,
    seen: true,
    fromMe: false,
    snippet: 'Hello',
  } as ThreadMessage
}

function renderCard(patch: Partial<MessageDetail> = {}) {
  const detail = messageDetail({
    id: ++nextId,
    fromName: 'Anna Beck',
    fromAddress: 'Anna Beck <anna@example.org>',
    isHtml: false,
    bodyPlain: 'Hi there',
    attachments: [],
    ...patch,
  })
  render(MobileCard, { props: { message: thread(detail), detail, open: true } })
  return detail
}

beforeEach(() => {
  api.senderPassport.mockReset().mockResolvedValue(passport())
  api.privacyShield.mockReset().mockResolvedValue(shield())
  native.haptic.mockReset()
  document.documentElement.setAttribute('data-reduce-motion', '')
  passports.set(new Map())
  shields.set(new Map())
})

describe('MobileCard trust', () => {
  it('shows the name once and the bare address', async () => {
    renderCard()
    expect(await screen.findByText('anna@example.org')).toBeInTheDocument()
    expect(screen.getAllByText('Anna Beck')).toHaveLength(1)
    expect(screen.queryByText(/Anna Beck <anna@example.org>/)).not.toBeInTheDocument()
  })

  it('keeps a verified sender to a quiet mark that opens the evidence in a sheet', async () => {
    const user = userEvent.setup()
    renderCard()
    const mark = await screen.findByRole('button', { name: /Verified: really from example.org/ })
    expect(screen.queryByText(/Verified: really from example.org/)).not.toBeInTheDocument()
    await user.click(mark)
    expect(native.haptic).toHaveBeenCalledWith('light')
    const sheet = await screen.findByRole('dialog', { name: 'Who sent this' })
    expect(sheet).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Who sent this' })).not.toBeInTheDocument())
  })

  it('shows a lookalike with its reason without a tap', async () => {
    api.senderPassport.mockResolvedValue(
      passport({ state: 'lookalike', lookalike: { kind: 'domain', of: 'paypal.com' }, domain: 'paypa1.com', address: 'a@paypa1.com' }),
    )
    renderCard()
    const reason = await screen.findByText(/paypal\.com/)
    expect(reason).toHaveClass('reason', 'bad')
  })
})

describe('MobileCard trackers', () => {
  it('shows the blocked tracker count and lists them in a sheet', async () => {
    const user = userEvent.setup()
    renderCard({
      isHtml: true,
      bodyHtmlSafe: '<p>Hi</p>',
      hasRemoteContent: true,
      remoteAllowed: false,
      trackingPixels: [
        { host: 'x.list-manage.com', url: 'https://x.list-manage.com/open', reasons: ['tiny'] },
        { host: 'beacon.test', url: 'https://beacon.test/p.gif', reasons: ['hidden'] },
      ],
    })
    const button = await screen.findByRole('button', { name: /2 of them look like tracking pixels/ })
    expect(button).toHaveTextContent('2')
    await user.click(button)
    const sheet = await screen.findByRole('dialog', { name: 'Blocked tracking pixels' })
    expect(sheet).toHaveTextContent('x.list-manage.com')
    expect(sheet).toHaveTextContent('too small to see')
    expect(sheet).toHaveTextContent('beacon.test')
  })
})
