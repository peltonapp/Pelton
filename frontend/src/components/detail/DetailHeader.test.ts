import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'

const api = vi.hoisted(() => ({
  unsubscribeMessage: vi.fn(),
  checkSMIMERevocation: vi.fn(),
  senderPassport: vi.fn(),
  privacyShield: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

import DetailHeader from './DetailHeader.svelte'
import ConfirmDialog from '../common/ConfirmDialog.svelte'
import { prefs } from '../../stores/prefs'
import { confirmRequest } from '../../stores/confirm'
import { messageDetail } from '../../test/fixtures'
import { passport, shield } from '../../test/trust'

const oneClick = { kind: 'oneclick' as const, target: 'https://example.org/u', done: false }

// Modal uses the Web Animations API; jsdom does not implement it.
beforeAll(() => {
  if (!Element.prototype.animate) {
    Element.prototype.animate = () =>
      ({
        finished: Promise.resolve(),
        cancel: () => {},
        finish: () => {},
        onfinish: null,
      }) as unknown as Animation
  }
})

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.unsubscribeMessage.mockResolvedValue(undefined)
  api.senderPassport.mockResolvedValue(passport())
  api.privacyShield.mockResolvedValue(shield())
  confirmRequest.set(null)
})

describe('DetailHeader unsubscribe', () => {
  it('asks in the confirm dialog in the new design', async () => {
    const user = userEvent.setup()
    prefs.update((p) => ({ ...p, design: 'new' }))
    render(ConfirmDialog)
    render(DetailHeader, { props: { detail: messageDetail({ id: 801, unsubscribe: oneClick }), compact: true } })

    await user.click(screen.getByRole('button', { name: 'Unsubscribe' }))
    const dialog = await screen.findByRole('dialog', { name: 'Really unsubscribe?' })
    expect(api.unsubscribeMessage).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Unsubscribe' }))
    await waitFor(() => expect(api.unsubscribeMessage).toHaveBeenCalledWith(801))
    expect(await screen.findByRole('button', { name: 'Unsubscribed' })).toBeDisabled()
  })

  it('does nothing when the dialog is cancelled', async () => {
    const user = userEvent.setup()
    prefs.update((p) => ({ ...p, design: 'new' }))
    render(ConfirmDialog)
    const { container: header } = render(DetailHeader, { props: { detail: messageDetail({ id: 802, unsubscribe: oneClick }), compact: true } })

    await user.click(screen.getByRole('button', { name: 'Unsubscribe' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(get(confirmRequest)).toBeNull()
    expect(api.unsubscribeMessage).not.toHaveBeenCalled()
    expect(within(header).getByRole('button', { name: 'Unsubscribe' })).toBeEnabled()
  })

  it('keeps the two-click confirmation in the classic design', async () => {
    const user = userEvent.setup()
    prefs.update((p) => ({ ...p, design: 'classic' }))
    render(DetailHeader, { props: { detail: messageDetail({ id: 803, unsubscribe: oneClick }) } })

    await user.click(screen.getByRole('button', { name: 'Unsubscribe' }))
    expect(screen.getByRole('button', { name: 'Really unsubscribe?' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Really unsubscribe?' }))
    await waitFor(() => expect(api.unsubscribeMessage).toHaveBeenCalledWith(803))
  })
})

describe('DetailHeader sender', () => {
  const relay = 'notifications_at_replit_com_abcd1234@privaterelay.appleid.com'
  // the stored From of a message sent through Apple's Hide My Email relay.
  const appleRelay = { fromName: 'Replit', fromAddress: `Replit <${relay}>` }

  it('shows the name once and the bare address in the new design', () => {
    prefs.update((p) => ({ ...p, design: 'new' }))
    const { container } = render(DetailHeader, { props: { detail: messageDetail({ id: 811, ...appleRelay }), compact: true } })

    expect(container.querySelector('.from-name')?.textContent).toBe('Replit')
    expect(container.querySelector('.from-line')?.textContent).not.toContain('<Replit')
    expect(container.querySelector('.sub-line')?.textContent).toContain(relay)
  })

  it('copies the whole address from the line under the name in a conversation card', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    prefs.update((p) => ({ ...p, design: 'new' }))
    render(DetailHeader, { props: { detail: messageDetail({ id: 815, ...appleRelay }), compact: true } })

    await user.click(screen.getByRole('button', { name: relay }))
    expect(writeText).toHaveBeenCalledWith(relay)
  })

  it('opens the whole address in place with a copy action', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    prefs.update((p) => ({ ...p, design: 'new' }))
    render(DetailHeader, { props: { detail: messageDetail({ id: 812, ...appleRelay }) } })

    await user.click(screen.getByRole('button', { name: `<${relay}>` }))
    expect(screen.getByText(`<${relay}>`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy address' }))
    expect(writeText).toHaveBeenCalledWith(relay)
  })

  it('takes out a right-to-left override from the name and the subject', () => {
    const rlo = String.fromCodePoint(0x202e)
    prefs.update((p) => ({ ...p, design: 'new' }))
    render(DetailHeader, {
      props: { detail: messageDetail({ id: 813, fromName: `Anna ${rlo}moc.lapyap`, subject: `Invoice ${rlo}fdp.exe` }) },
    })

    expect(screen.getByRole('heading', { name: 'Invoice fdp.exe' })).toBeInTheDocument()
    expect(screen.getByText('Anna moc.lapyap')).toBeInTheDocument()
  })

  it('keeps the classic header as it was', () => {
    prefs.update((p) => ({ ...p, design: 'classic' }))
    const { container } = render(DetailHeader, { props: { detail: messageDetail({ id: 814, ...appleRelay }) } })

    expect(container.querySelector('.from-addr')?.textContent).toBe(`<Replit <${relay}>>`)
    expect(screen.queryByRole('button', { name: `<${relay}>` })).toBeNull()
  })
})
