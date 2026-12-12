import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/svelte'
import type { Editor } from '@tiptap/core'
import { get } from 'svelte/store'
import { isMac } from '../../lib/i18n'

const api = vi.hoisted(() => ({
  sendMessage: vi.fn(),
  saveDraft: vi.fn(),
  deleteDraft: vi.fn(),
  composeProtectionStatus: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

vi.mock('../../stores/outbox', () => ({
  loadOutbox: vi.fn(),
}))

vi.mock('../../stores/signatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../stores/signatures')>()),
  getAccountSignatures: vi.fn().mockResolvedValue({ headerId: 0, footerId: 0 }),
}))

import Compose from './Compose.svelte'
import { composeSessions, openCompose, updateCompose, type ComposeSession } from '../../stores/compose'

const sendKey = { key: 'Enter', metaKey: isMac, ctrlKey: !isMac }
const signature = '<p><img src="https://example.com/logo.png" width="240" alt="Company logo"></p>'

let unsubscribe: (() => void) | null = null

function openRichPane(body: string): void {
  const id = openCompose(1, 'wysiwyg')
  updateCompose(id, { signaturesApplied: true, to: 'ann@example.com', subject: 'Hi', body })
  const session = get(composeSessions).find((s) => s.id === id) as ComposeSession
  const { rerender } = render(Compose, { props: { session } })
  unsubscribe = composeSessions.subscribe((list) => {
    const next = list.find((s) => s.id === id)
    if (next) {
      void rerender({ session: next })
    }
  })
}

// edit types text into the rich editor, so the body the pane sends is the
// editor's own html rather than the one it was opened with.
async function edit(text: string): Promise<void> {
  const view = await vi.waitFor(() => {
    const el = document.querySelector('.ProseMirror') as (HTMLElement & { editor?: Editor }) | null
    expect(el?.editor).toBeDefined()
    return el!.editor!
  })
  view.commands.insertContent(text)
}

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.sendMessage.mockResolvedValue(1)
  api.saveDraft.mockResolvedValue(1)
  api.composeProtectionStatus.mockResolvedValue({ canSign: false, canEncrypt: false, suggested: 'none' })
})

afterEach(() => {
  unsubscribe?.()
  unsubscribe = null
  composeSessions.set([])
})

describe('signature image in the rich composer', () => {
  it('sends the signature image after the body was edited', async () => {
    openRichPane(`<p>Hello</p>${signature}`)

    await edit('x')
    await fireEvent.keyDown(screen.getByLabelText('Subject'), sendKey)

    await vi.waitFor(() => expect(api.sendMessage).toHaveBeenCalledOnce())
    const html: string = api.sendMessage.mock.calls[0][0].html
    expect(html).toContain('x')
    expect(html).toContain('<img src="https://example.com/logo.png"')
    expect(html).toContain('width="240"')
    expect(html).toContain('alt="Company logo"')
  })

  it('leaves out a signature image with a script source', async () => {
    openRichPane('<p>Hello</p><p><img src="javascript:alert(1)"></p>')

    await edit('x')
    await fireEvent.keyDown(screen.getByLabelText('Subject'), sendKey)

    await vi.waitFor(() => expect(api.sendMessage).toHaveBeenCalledOnce())
    expect(api.sendMessage.mock.calls[0][0].html).not.toContain('<img')
  })
})
