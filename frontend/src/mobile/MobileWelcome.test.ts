import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'

const mocks = vi.hoisted(() => ({
  acceptLiability: vi.fn(),
  askNotifications: vi.fn(),
  transferAvailable: vi.fn(),
  scanTransfer: vi.fn(),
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
  mocks.askNotifications.mockReset().mockResolvedValue('granted')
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
})
