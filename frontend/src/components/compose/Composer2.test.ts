import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'

const api = vi.hoisted(() => ({
  sendMessage: vi.fn(),
  saveDraft: vi.fn(),
  deleteDraft: vi.fn(),
  uploadDraft: vi.fn(),
  composeProtectionStatus: vi.fn(),
  showMessageInMainWindow: vi.fn(),
  listOccurrences: vi.fn(),
  readAttachment: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

vi.mock('../../stores/outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../stores/outbox')>()),
  loadOutbox: vi.fn(),
}))

vi.mock('../../stores/signatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../stores/signatures')>()),
  getAccountSignatures: vi.fn().mockResolvedValue({ headerId: 0, footerId: 0 }),
}))

import Composer2 from './Composer2.svelte'
import { expectAxeClean } from '../../test/axe'
import { availabilityRequest, composeSessions, getSession, openCompose, openForward, openReply, updateCompose, type ComposeSession } from '../../stores/compose'
import { prefs } from '../../stores/prefs'
import { calendars, calendarSettingsLoaded } from '../../stores/calendar'
import type { MessageDetail } from '../../lib/types'

let unsubscribe: (() => void) | null = null

// mount renders a composer re-rendered from the store, the way its hosts do.
function mount(id: number, layout: 'window' | 'docked' | 'tab' = 'window'): void {
  updateCompose(id, { signaturesApplied: true })
  const session = getSession(id) as ComposeSession
  const { rerender } = render(Composer2, { props: { session, layout } })
  unsubscribe = composeSessions.subscribe((list) => {
    const next = list.find((s) => s.id === id)
    if (next) {
      void rerender({ session: next, layout })
    }
  })
}

function original(): MessageDetail {
  return {
    id: 42,
    accountId: 1,
    folderId: 20,
    accountEmail: 'me@example.com',
    fromName: 'Ada Lovelace',
    fromAddress: 'ada@example.com',
    toAddresses: 'me@example.com, charles@example.com',
    ccAddresses: '',
    subject: 'Engine notes',
    date: '2026-10-01',
    bodyQuote: 'the notes',
    messageId: '<n1@x>',
    references: [],
    inReplyTo: [],
  } as unknown as MessageDetail
}

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.sendMessage.mockResolvedValue(7)
  api.saveDraft.mockResolvedValue(3)
  api.uploadDraft.mockResolvedValue('<d@x>')
  api.showMessageInMainWindow.mockResolvedValue(undefined)
  api.composeProtectionStatus.mockResolvedValue({ canSign: false, canEncrypt: false, suggested: 'none', recipients: [] })
  prefs.update((p) => ({ ...p, reduceMotion: true, composeVimMode: false, sendDelaySeconds: 0 }))
})

afterEach(() => {
  unsubscribe?.()
  unsubscribe = null
  composeSessions.set([])
})

describe('Composer2', () => {
  it('sends from the toolbar and closes', async () => {
    const id = openCompose(1, 'wysiwyg')
    updateCompose(id, { to: 'ann@example.com', subject: 'Hi' })
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await vi.waitFor(() => expect(api.sendMessage).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(getSession(id)).toBeUndefined())
  })

  it('takes the window layout in a window of its own', () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id, 'window')

    const composer = screen.getByRole('dialog', { name: 'Compose message' })
    expect(composer).toHaveClass('composer', 'window')
  })

  it('stays out of the window layout when docked', () => {
    const docked = openCompose(1, 'wysiwyg')
    mount(docked, 'docked')
    expect(screen.getByRole('dialog', { name: 'Compose message' })).not.toHaveClass('window')
  })

  it('waits for the forwarded files before sending', async () => {
    let release: (value: unknown) => void = () => {}
    api.readAttachment.mockImplementation(() => new Promise((resolve) => (release = resolve)))
    const plan = { id: 1, filename: 'plan.pdf', contentType: 'application/pdf', sizeBytes: 4, inline: false }
    const id = openForward({ ...original(), attachments: [plan] } as MessageDetail, 'plaintext')
    updateCompose(id, { to: 'ann@example.com' })
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(api.sendMessage).not.toHaveBeenCalled()

    release({ filename: '', contentType: '', sizeBytes: 4, data: 'cGxhbg==', tooLarge: false })
    await vi.waitFor(() => expect(api.sendMessage).toHaveBeenCalledOnce())
    expect(api.sendMessage.mock.calls[0][0].attachments.map((a: { filename: string }) => a.filename)).toEqual(['plan.pdf'])
  })

  it('sends to an address still being typed when Send is clicked', async () => {
    prefs.update((p) => ({ ...p, composeChips: true, composeAutocomplete: false }))
    const id = openCompose(1, 'wysiwyg')
    updateCompose(id, { subject: 'Hi' })
    mount(id)
    const to = screen.getByRole('textbox', { name: 'To' })
    await vi.waitFor(() => expect(to).toHaveFocus())

    await userEvent.type(to, 'bob@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await vi.waitFor(() => expect(api.sendMessage).toHaveBeenCalledOnce())
    expect(api.sendMessage.mock.calls[0][0].to.map((a: { email: string }) => a.email)).toEqual(['bob@example.com'])
  })

  it('refuses to send with no recipient and stays open', async () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(api.sendMessage).not.toHaveBeenCalled()
    expect(getSession(id)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  })

  it('keeps the window layout class in a compose window', () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id)
    expect(screen.getByRole('dialog')).toHaveClass('composer', 'window')
  })

  it('has no window layout class in a tab', () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id, 'tab')
    expect(screen.getByRole('dialog')).toHaveClass('tab')
    expect(screen.getByRole('dialog')).not.toHaveClass('window')
  })

  it('has no editor mode switch', async () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id)
    expect(screen.queryByRole('radiogroup', { name: 'Editor mode' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Markdown' })).toBeNull()
    await expectAxeClean()
  })

  it('reveals Cc from the To row', async () => {
    const id = openCompose(1, 'wysiwyg')
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Cc' }))

    expect(getSession(id)?.showCc).toBe(true)
  })

  it('shows what a reply answers and folds the quote', () => {
    const id = openReply(original(), 'wysiwyg', false)
    mount(id)

    expect(screen.getByText('Replying to Ada Lovelace - Engine notes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show quoted text' })).toBeInTheDocument()
  })

  it('switches a reply to reply all in place', async () => {
    const id = openReply(original(), 'wysiwyg', false)
    mount(id)

    await userEvent.click(screen.getByRole('radio', { name: 'Reply all' }))

    expect(getSession(id)?.to).toBe('Ada Lovelace <ada@example.com>, charles@example.com')
    expect(getSession(id)?.origin?.kind).toBe('replyAll')
  })

  it('shows the original from a window through the main window', async () => {
    const id = openReply(original(), 'wysiwyg', false)
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Show original' }))

    expect(api.showMessageInMainWindow).toHaveBeenCalledWith(42)
  })

  it('asks before closing unsaved text', async () => {
    const id = openCompose(1, 'wysiwyg')
    updateCompose(id, { subject: 'Draft' })
    mount(id)

    await userEvent.click(screen.getByRole('button', { name: 'Close compose' }))

    expect(screen.getByRole('alertdialog', { name: 'Save or discard this message' })).toBeInTheDocument()
    expect(getSession(id)).toBeDefined()
  })

  it('opens a vim mode session in the plain text editor', () => {
    prefs.update((p) => ({ ...p, composeVimMode: true }))
    const id = openCompose(1, 'wysiwyg')
    mount(id)
    expect(get(composeSessions).find((s) => s.id === id)?.mode).toBe('plaintext')
  })

  it('inserts free times from the availability panel into the message', async () => {
    calendars.set([{ id: 1, accountId: 0, accountName: '', name: 'Work', description: '', color: '', local: true, readOnly: false, visible: true, lastSync: '', lastError: '', default: true }])
    calendarSettingsLoaded.set(true)
    api.listOccurrences.mockResolvedValue([])
    const id = openCompose(1, 'wysiwyg')
    mount(id)
    await vi.waitFor(() => expect(document.querySelector('.ProseMirror')).not.toBeNull())

    await userEvent.click(screen.getByRole('button', { name: 'Share availability' }))
    await userEvent.click(await screen.findByRole('radio', { name: 'Next week' }))
    const insert = await screen.findByRole('button', { name: 'Insert' })
    await vi.waitFor(() => expect(insert).toBeEnabled())
    await userEvent.click(insert)

    await vi.waitFor(() => expect(getSession(id)?.body).toContain('Times are in'))
    expect(screen.queryByRole('dialog', { name: 'Share availability' })).toBeNull()
  })

  it('opens the availability panel when the palette asks', async () => {
    calendarSettingsLoaded.set(true)
    api.listOccurrences.mockResolvedValue([])
    const id = openCompose(1, 'wysiwyg')
    mount(id, 'docked')
    availabilityRequest.set(id)
    expect(await screen.findByRole('dialog', { name: 'Share availability' })).toBeInTheDocument()
    expect(get(availabilityRequest)).toBeNull()
  })
})
