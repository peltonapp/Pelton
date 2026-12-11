import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import type { MessageSummary } from '../lib/types'
import type { RunItem } from '../lib/inboxrun'

const api = vi.hoisted(() => ({
  getSetting: vi.fn(),
  setSetting: vi.fn(),
  getMessage: vi.fn(),
  getThread: vi.fn(),
}))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  ...api,
}))

const desk = vi.hoisted(() => ({
  items: [] as RunItem[],
  decide: vi.fn(),
  flag: vi.fn(),
  undo: vi.fn(),
  relocate: vi.fn(),
}))

vi.mock('../lib/inboxrunactions', () => ({
  runCap: 1000,
  runByConversation: () => false,
  loadInboxMail: async () => ({ items: desk.items, capped: false }),
  desktopRunActions: { decide: desk.decide, flag: desk.flag, undo: desk.undo, relocate: desk.relocate },
}))

const native = vi.hoisted(() => ({ haptic: vi.fn() }))
vi.mock('./native', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./native')>()),
  ...native,
}))

vi.stubGlobal(
  'ResizeObserver',
  class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
)

import MobileRun from './MobileRun.svelte'
import { runSettingKeys } from '../lib/inboxrun'

function message(id: number, over: Partial<MessageSummary> = {}): MessageSummary {
  return {
    id,
    accountId: 1,
    folderId: 1,
    accountEmail: 'me@example.com',
    folderName: 'INBOX',
    subject: `Subject ${id}`,
    fromName: `Sender ${id}`,
    fromAddress: `sender${id}@example.com`,
    snippet: '',
    date: new Date(Date.UTC(2026, 11, id)).toISOString(),
    seen: false,
    flagged: false,
    hasAttachments: false,
    pgp: '',
    auth: '',
    flagColor: 0,
    offline: false,
    snoozeUntil: '',
    senderVip: false,
    smime: { status: '', signer: '', email: '', issuer: '', detail: '' },
    threadId: 0,
    answered: false,
    forwarded: false,
    ...over,
  }
}

beforeEach(() => {
  document.documentElement.setAttribute('data-reduce-motion', '')
  desk.items = [message(1), message(2), message(3, { seen: true })].map((m) => ({ message: m, thread: null }))
  let token = 10
  desk.decide.mockReset().mockImplementation(async () => token++)
  desk.flag.mockReset().mockImplementation(async () => token++)
  desk.undo.mockReset().mockResolvedValue(true)
  desk.relocate.mockReset().mockImplementation(async (item: RunItem) => item)
  api.getSetting.mockReset().mockResolvedValue({ value: '', found: false })
  api.setSetting.mockReset().mockResolvedValue(undefined)
  api.getMessage.mockReset().mockReturnValue(new Promise(() => {}))
  api.getThread.mockReset().mockReturnValue(new Promise(() => {}))
  native.haptic.mockReset()
})

describe('MobileRun', () => {
  it('offers the sets with their counts and starts on the unread mail', async () => {
    const user = userEvent.setup()
    render(MobileRun)
    const unread = await screen.findByRole('radio', { name: /Unread mail in the inbox/ })
    expect(unread).toBeChecked()
    expect(screen.getByRole('radio', { name: /The whole inbox/ })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /New since the last run/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByRole('heading', { name: 'Subject 1' })).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
  })

  it('moves on to the next mail on a decision and feels it', async () => {
    const user = userEvent.setup()
    render(MobileRun)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await screen.findByRole('heading', { name: 'Subject 1' })

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('heading', { name: 'Subject 2' })).toBeInTheDocument()
    expect(desk.decide).toHaveBeenCalledWith('done', expect.objectContaining({ message: expect.objectContaining({ id: 1 }) }))
    expect(native.haptic).toHaveBeenCalledWith('success')

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('heading', { name: 'Subject 1' })).toBeInTheDocument()
    expect(desk.undo).toHaveBeenCalledWith(10)
  })

  it('keeps without touching the mail', async () => {
    const user = userEvent.setup()
    render(MobileRun)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await screen.findByRole('heading', { name: 'Subject 1' })
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(await screen.findByRole('heading', { name: 'Subject 2' })).toBeInTheDocument()
    expect(desk.decide).not.toHaveBeenCalled()
    expect(native.haptic).toHaveBeenCalledWith('selection')
  })

  it('sums up at the end, remembers the run and closes from the summary', async () => {
    const user = userEvent.setup()
    const closed = vi.fn()
    render(MobileRun, { events: { close: closed } })
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await screen.findByRole('heading', { name: 'Subject 1' })
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('heading', { name: 'Run finished' })).toBeInTheDocument()
    expect(screen.getByText('Kept').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Deleted').nextElementSibling).toHaveTextContent('1')
    expect(api.setSetting).toHaveBeenCalledWith(runSettingKeys.lastRun, expect.any(String))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('says so when there is nothing to go through', async () => {
    desk.items = []
    render(MobileRun)
    expect(await screen.findByText('Nothing to go through')).toBeInTheDocument()
  })
})
