import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'

const mocks = vi.hoisted(() => ({
  acceptLiability: vi.fn(),
  askNotifications: vi.fn(),
  transferAvailable: vi.fn(),
  scanTransfer: vi.fn(),
  refreshSidebar: vi.fn(),
  progress: null as null | ((e: import('../lib/events').TransferProgressEvent) => void),
}))

vi.mock('../lib/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/events')>()),
  onTransferProgress: (cb: (e: import('../lib/events').TransferProgressEvent) => void) => {
    mocks.progress = cb
    return () => {
      mocks.progress = null
    }
  },
}))

vi.mock('../stores/accounts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../stores/accounts')>()),
  refreshSidebar: mocks.refreshSidebar,
}))

vi.mock('../lib/liability', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/liability')>()),
  acceptLiability: mocks.acceptLiability,
}))

vi.mock('./native', () => ({
  askNotifications: mocks.askNotifications,
  transferAvailable: mocks.transferAvailable,
  scanTransfer: mocks.scanTransfer,
}))

import MobileWelcome from './MobileWelcome.svelte'

// jsdom has neither web animations, which the step transitions run on, nor
// element scrolling.
Element.prototype.animate ??= function () {
  const animation = { onfinish: null as (() => void) | null, cancel() {}, finished: Promise.resolve() }
  queueMicrotask(() => animation.onfinish?.())
  return animation as unknown as Animation
}
Element.prototype.scrollTo ??= function () {}

beforeEach(() => {
  mocks.acceptLiability.mockReset().mockResolvedValue(undefined)
  mocks.askNotifications.mockReset().mockResolvedValue(true)
  mocks.transferAvailable.mockReset().mockResolvedValue(false)
})

describe('MobileWelcome', () => {
  it('records the acknowledgement with one button and no checkbox', async () => {
    const finish = vi.fn()
    render(MobileWelcome, { props: { legal: true, mode: 'legal' }, events: { finish } })
    expect(screen.getByText(/Pelton connects to your real mailboxes/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Warranty and liability' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }))
    expect(mocks.acceptLiability).toHaveBeenCalledTimes(1)
    expect(finish).toHaveBeenCalledTimes(1)
  })

  it('moves on from the notice to the language', async () => {
    render(MobileWelcome, { props: { legal: true } })
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }))
    expect(await screen.findByRole('heading', { name: 'Choose your language' })).toBeInTheDocument()
  })

  it('asks for the notification permission and says what came of it', async () => {
    render(MobileWelcome, { props: { mode: 'first' } })
    // the footer's button is the last one; the mailbox step's wizard has its own.
    for (const name of ['Continue', 'Continue', 'Skip for now']) {
      await userEvent.click(screen.getAllByRole('button', { name }).at(-1) as HTMLElement)
    }
    await userEvent.click(await screen.findByRole('button', { name: 'Allow notifications' }))
    expect(mocks.askNotifications).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Notifications are on.')).toBeInTheDocument()
  })

  it('offers the code scan only when the phone can do it', async () => {
    mocks.transferAvailable.mockResolvedValue(true)
    render(MobileWelcome, { props: { mode: 'rerun' } })
    for (let i = 0; i < 2; i++) {
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    }
    expect(await screen.findByRole('button', { name: 'Scan a code from your computer' })).toBeInTheDocument()
  })

  it('shows the import as it goes, holds the buttons, and names a mailbox that failed', async () => {
    mocks.transferAvailable.mockResolvedValue(true)
    mocks.refreshSidebar.mockReset().mockResolvedValue(undefined)
    let finish: (added: boolean) => void = () => {}
    mocks.scanTransfer.mockReset().mockReturnValue(new Promise<boolean>((resolve) => (finish = resolve)))
    render(MobileWelcome, { props: { mode: 'rerun' } })
    for (let i = 0; i < 2; i++) {
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    }
    const scan = await screen.findByRole('button', { name: 'Scan a code from your computer' })
    await userEvent.click(scan)
    expect(mocks.scanTransfer).toHaveBeenCalledTimes(1)

    await act(() => mocks.progress?.({ added: 1, total: 3, failed: [], done: false }))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33')
    expect(screen.getByText('1 of 3 mailboxes added')).toBeInTheDocument()
    expect(scan).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()

    await act(() => mocks.progress?.({ added: 2, total: 3, failed: ['bad@example.org'], done: true }))
    await act(() => finish(true))
    expect(await screen.findByText('These could not be added: bad@example.org')).toBeInTheDocument()
    expect(screen.getByText('2 of 3 mailboxes added')).toBeInTheDocument()
    expect(scan).toBeEnabled()
  })
})
