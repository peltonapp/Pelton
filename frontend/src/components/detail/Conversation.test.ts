import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'
import type { MessageDetail, MessageSummary, ThreadMessage } from '../../lib/types'

const api = vi.hoisted(() => ({
  getThread: vi.fn(),
  getMessage: vi.fn(),
  setSeen: vi.fn(),
  setSetting: vi.fn(),
  listSenderReading: vi.fn(async () => []),
  setSenderFontSize: vi.fn(async () => undefined),
  setSenderColors: vi.fn(),
}))

const actions = vi.hoisted(() => ({ sendSession: vi.fn() }))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  getThread: api.getThread,
  getMessage: api.getMessage,
  setSeen: api.setSeen,
  setSetting: api.setSetting,
  listSenderReading: api.listSenderReading,
  setSenderFontSize: api.setSenderFontSize,
  setSenderColors: api.setSenderColors,
}))

vi.mock('../../lib/composeactions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/composeactions')>()),
  sendSession: actions.sendSession,
}))

import Conversation from './Conversation.svelte'
import { prefs } from '../../stores/prefs'
import { invalidateThreads } from '../../stores/threads'
import { composeSessions, type ComposeSession } from '../../stores/compose'
import { senderReading } from '../../stores/senderreading'
import { readingView } from '../../stores/readingview'

vi.stubGlobal(
  'ResizeObserver',
  class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
)

function summary(id: number, patch: Partial<MessageSummary> = {}): MessageSummary {
  return {
    id,
    accountId: 1,
    folderId: 1,
    accountEmail: 'me@example.com',
    folderName: 'INBOX',
    subject: 'Trip plans',
    fromName: 'Ada',
    fromAddress: 'ada@example.com',
    snippet: `snippet ${id}`,
    date: `2026-09-${String(10 + id).padStart(2, '0')}T12:00:00Z`,
    seen: true,
    flagged: false,
    hasAttachments: false,
    pgp: '',
    auth: '',
    flagColor: 0,
    offline: false,
    snoozeUntil: '',
    senderVip: false,
    threadId: 7,
    answered: false,
    forwarded: false,
    smime: { status: '', signer: '', email: '', issuer: '', detail: '' },
    ...patch,
  }
}

function full(m: MessageSummary, body: string, patch: Partial<MessageDetail> = {}): MessageDetail {
  return {
    ...m,
    messageId: `<${m.id}@example.com>`,
    inReplyTo: [],
    references: [],
    toAddresses: 'me@example.com',
    ccAddresses: '',
    bodyPlain: body,
    bodyQuote: body,
    bodyHtmlSafe: '',
    isHtml: false,
    hasRemoteContent: false,
    remoteAllowed: false,
    remoteHosts: [],
    trackingPixels: [],
    attachments: [],
    phishing: { level: 'none' } as MessageDetail['phishing'],
    charsetGuess: '',
    unsubscribe: null,
    pgpState: '',
    replyIds: [],
    forwardIds: [],
    ...patch,
  }
}

function member(m: MessageSummary, fromMe = false): ThreadMessage {
  return { ...m, folderRole: fromMe ? 'sent' : 'inbox', fromMe }
}

const first = summary(1, { snippet: 'Shall we go in May?' })
const mine = summary(2, { fromName: 'Me', fromAddress: 'me@example.com', snippet: 'May works' })
const bob = summary(3, { fromName: 'Bob', fromAddress: 'bob@example.com', snippet: 'Count me in', seen: false })
const latest = summary(4, { snippet: 'Booking it' })
const opened = full(latest, 'Booking it now.\n\nOn Monday, Bob wrote:\n> Count me in', {
  ccAddresses: 'bob@example.com',
  attachments: [{ id: 9, filename: 'tickets.pdf', contentType: 'application/pdf', sizeBytes: 2048, inline: false }],
})

beforeEach(() => {
  // jsdom has no Web Animations, so the transitions are stilled the way the
  // reduce motion setting stills them.
  document.documentElement.setAttribute('data-reduce-motion', '')
  invalidateThreads()
  composeSessions.set([])
  api.getThread.mockReset().mockResolvedValue({
    threadId: 7,
    messages: [member(first), member(mine, true), member(bob), member(latest)],
  })
  api.getMessage.mockReset().mockImplementation(async (id: number) => {
    const m = [first, mine, bob, latest].find((x) => x.id === id)!
    return full(m, id === 3 ? '' : `Body of ${id}`)
  })
  api.setSeen.mockReset().mockResolvedValue(undefined)
  api.setSetting.mockReset().mockResolvedValue(undefined)
  actions.sendSession.mockReset().mockResolvedValue(true)
  prefs.update((p) => ({
    ...p,
    design: 'new',
    threadedList: true,
    markReadOnOpen: true,
    messageFontSize: 14,
    readerWidth: 'full',
    defaultEditorMode: 'plaintext',
  }))
})

function card(name: string): HTMLElement {
  return screen.getByRole('article', { name })
}

describe('the conversation reader', () => {
  it('stacks the conversation with the newest and unread messages open', async () => {
    render(Conversation, { props: { detail: opened } })
    expect(await screen.findByRole('article', { name: 'Bob' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Trip plans' })).toBeInTheDocument()
    expect(screen.getByText('4 messages')).toBeInTheDocument()

    // the older read messages are one line each.
    expect(within(card('Me')).getByText('May works')).toBeInTheDocument()
    expect(within(card('Me')).getByRole('button', { expanded: false })).toBeInTheDocument()
    const [oldest, open] = screen.getAllByRole('article', { name: 'Ada' })
    expect(within(oldest).getByText('Shall we go in May?')).toBeInTheDocument()
    expect(within(oldest).queryByText(/Body of 1/)).toBeNull()

    // the opened message is open, with its quote folded.
    expect(within(open).getByText(/Booking it now\./)).toBeInTheDocument()
    expect(within(open).queryByText(/Count me in/)).toBeNull()

    // the unread reply is open, read on opening, and says it has no text.
    await waitFor(() => expect(api.setSeen).toHaveBeenCalledWith(3, true))
    expect(await within(card('Bob')).findByText('No text')).toBeInTheDocument()
  })

  it('unfolds the quoted text on request', async () => {
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened } })
    await user.click(await screen.findByRole('button', { name: 'Show quoted text' }))
    expect(screen.getByText(/> Count me in/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide quoted text' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens a closed message on a click and loads it', async () => {
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened } })
    await screen.findByRole('article', { name: 'Bob' })
    await user.click(within(card('Me')).getByRole('button'))
    expect(api.getMessage).toHaveBeenCalledWith(2)
    expect(await within(card('Me')).findByText('Body of 2')).toBeInTheDocument()
  })

  it('shows the attachments as chips', async () => {
    render(Conversation, { props: { detail: opened } })
    const chips = await screen.findByRole('list', { name: 'Attachments' })
    expect(within(chips).getByText('tickets.pdf')).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: 'Preview tickets.pdf' })).toBeInTheDocument()
    expect(within(chips).getByRole('button', { name: 'Download tickets.pdf' })).toBeInTheDocument()
  })

  it('sends the floating bar actions for the opened message', async () => {
    const user = userEvent.setup()
    const action = vi.fn()
    render(Conversation, { props: { detail: opened }, events: { action } })
    const bar = await screen.findByRole('toolbar', { name: 'Message actions' })
    await user.click(within(bar).getByRole('button', { name: 'Forward' }))
    expect(action).toHaveBeenCalledWith(expect.objectContaining({ detail: { kind: 'forward', message: opened } }))
    await user.click(within(bar).getByRole('button', { name: 'Archive' }))
    expect(action).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { kind: 'archive', message: opened } }))
  })

  it('sends a quick reply without opening the composer', async () => {
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened } })
    const box = await screen.findByRole('textbox', { name: 'Quick reply' })
    await user.type(box, 'See you there')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(actions.sendSession).toHaveBeenCalledTimes(1)
    const session = actions.sendSession.mock.calls[0][1] as ComposeSession
    expect(session.to).toBe('Ada <ada@example.com>')
    expect(session.subject).toBe('Re: Trip plans')
    expect(session.body.startsWith('See you there\n\n')).toBe(true)
    expect(get(composeSessions)).toEqual([])
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('carries a quick reply into the composer, to everyone when asked', async () => {
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened } })
    const box = await screen.findByRole('textbox', { name: 'Quick reply' })
    await user.type(box, 'Longer answer')
    await user.click(screen.getByRole('button', { name: 'Reply all', pressed: false }))
    await user.click(screen.getByRole('button', { name: 'Continue in the composer' }))
    const sessions = get(composeSessions)
    expect(sessions).toHaveLength(1)
    expect(sessions[0].cc).toContain('bob@example.com')
    expect(sessions[0].body.startsWith('Longer answer')).toBe(true)
    expect(actions.sendSession).not.toHaveBeenCalled()
  })

  it('starts the quick reply empty when another conversation opens', async () => {
    const other = summary(10, { threadId: 8, fromName: 'Cy', fromAddress: 'cy@example.com', subject: 'Invoice' })
    api.getThread.mockImplementation(async (id: number) =>
      id === 8
        ? { threadId: 8, messages: [member(other)] }
        : { threadId: 7, messages: [member(first), member(mine, true), member(bob), member(latest)] },
    )
    const user = userEvent.setup()
    const { rerender } = render(Conversation, { props: { detail: opened } })
    await user.type(await screen.findByRole('textbox', { name: 'Quick reply' }), 'See you there')
    await user.click(screen.getByRole('button', { name: 'Reply all', pressed: false }))
    await rerender({ detail: full(other, 'Please pay') })
    expect(await screen.findByRole('article', { name: 'Cy' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Quick reply' })).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Reply all', pressed: true })).toBeNull()
  })

  it('keeps the text size for the sender, with a reset, and changes the reading width', async () => {
    const user = userEvent.setup()
    const before = get(prefs).messageFontSize
    render(Conversation, { props: { detail: opened } })
    await user.click(await screen.findByRole('button', { name: 'Larger text' }))
    expect(api.setSenderFontSize).toHaveBeenCalledWith('ada@example.com', before + 2)
    expect(get(senderReading).get('ada@example.com')?.fontSize).toBe(before + 2)
    expect(get(prefs).messageFontSize).toBe(before)
    await user.click(screen.getByRole('button', { name: 'Reset text size for Ada' }))
    expect(api.setSenderFontSize).toHaveBeenLastCalledWith('ada@example.com', 0)
    expect(get(senderReading).has('ada@example.com')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Reset text size for Ada' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Narrow column' }))
    expect(get(prefs).readerWidth).toBe('narrow')
    expect(api.setSetting).toHaveBeenCalledWith('reader_width', 'narrow')
    expect(screen.getByRole('radio', { name: 'Narrow column' })).toHaveAttribute('aria-checked', 'true')
  })

  it('folds a long run of older messages into one line', async () => {
    const many = [1, 2, 3, 4, 5, 6].map((id) => summary(id, { fromName: `P${id}`, fromAddress: `p${id}@example.com` }))
    api.getThread.mockResolvedValue({ threadId: 7, messages: many.map((m) => member(m)) })
    const user = userEvent.setup()
    render(Conversation, { props: { detail: full(many[5], 'Last') } })
    const more = await screen.findByRole('button', { name: '3 older messages' })
    expect(screen.queryByRole('article', { name: 'P2' })).toBeNull()
    await user.click(more)
    expect(screen.getByRole('article', { name: 'P3' })).toBeInTheDocument()
  })

  it('shows the message alone when the list is not grouped', async () => {
    prefs.update((p) => ({ ...p, threadedList: false }))
    render(Conversation, { props: { detail: opened } })
    expect(await screen.findByText(/Booking it now\./)).toBeInTheDocument()
    expect(api.getThread).not.toHaveBeenCalled()
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('says how long a long message takes to read, and nothing for a short one', async () => {
    prefs.update((p) => ({ ...p, threadedList: false }))
    const long = full(latest, Array.from({ length: 700 }, (_, i) => `word${i}`).join(' '))
    const { unmount } = render(Conversation, { props: { detail: long } })
    expect(await screen.findByText('3 min read')).toBeInTheDocument()
    unmount()
    render(Conversation, { props: { detail: opened } })
    await screen.findByText(/Booking it now\./)
    expect(screen.queryByText(/min read/)).toBeNull()
  })
})

describe('the reading view', () => {
  it('opens from the reader button', async () => {
    readingView.set(false)
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened } })
    await user.click(await screen.findByRole('button', { name: 'Reading view' }))
    expect(get(readingView)).toBe(true)
  })

  it('leaves the side material out and offers the way back', async () => {
    readingView.set(true)
    const user = userEvent.setup()
    render(Conversation, { props: { detail: opened, reading: true } })
    expect(screen.queryByRole('button', { name: 'Reading view' })).toBeNull()
    expect(screen.queryByRole('button', { name: /sender panel/i })).toBeNull()
    expect(screen.getByRole('toolbar', { name: 'Message actions' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Leave reading view' }))
    expect(get(readingView)).toBe(false)
  })
})

describe('html mail in a dark theme', () => {
  const html = (body: string): MessageDetail => full(latest, '', { isHtml: true, bodyHtmlSafe: body })

  beforeEach(() => {
    document.documentElement.setAttribute('data-theme', 'dark')
    prefs.update((p) => ({ ...p, threadedList: false, htmlColors: 'auto' }))
    senderReading.set(new Map())
    api.setSenderColors.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme')
  })

  it('adapts lightly styled mail and remembers original colours for the sender', async () => {
    const user = userEvent.setup()
    render(Conversation, { props: { detail: html('<p>Hi <span style="color:#000">there</span></p>') } })
    await user.click(await screen.findByRole('button', { name: 'Show original colors' }))
    expect(api.setSenderColors).toHaveBeenLastCalledWith('ada@example.com', 'original')
    await user.click(screen.getByRole('button', { name: 'Adapt to theme' }))
    expect(api.setSenderColors).toHaveBeenLastCalledWith('ada@example.com', 'adapt')
    expect(screen.getByRole('button', { name: 'Show original colors' })).toBeInTheDocument()
  })

  it('keeps designed mail as sent, and adapting it is remembered for the sender until turned off', async () => {
    const user = userEvent.setup()
    const designed = '<table width="600" bgcolor="#eeeeee"><tr><td><table bgcolor="#0a3d62"><tr><td style="color:#fff">News</td></tr></table></td></tr></table>'
    render(Conversation, { props: { detail: html(designed) } })
    const adapt = await screen.findByRole('button', { name: 'Adapt to theme' })
    expect(adapt).toHaveAccessibleDescription(/Applies to all mail from Ada/)
    expect(adapt.closest('[data-head-end]')).not.toBeNull()
    await user.click(adapt)
    expect(api.setSenderColors).toHaveBeenLastCalledWith('ada@example.com', 'adapt')
    expect(get(senderReading).get('ada@example.com')?.colors).toBe('adapt')
    await user.click(screen.getByRole('button', { name: 'Show original colors' }))
    expect(api.setSenderColors).toHaveBeenLastCalledWith('ada@example.com', '')
    expect(get(senderReading).has('ada@example.com')).toBe(false)
  })

  it('sets the tracking pixel line and the colours toggle on one line, with the breakdown under it', async () => {
    const user = userEvent.setup()
    const pixel = { url: 'https://t.example/o.gif', host: 't.example', reasons: ['tiny'] }
    render(Conversation, {
      props: { detail: full(latest, '', { isHtml: true, bodyHtmlSafe: '<p>Hi</p>', hasRemoteContent: true, remoteHosts: ['t.example'], trackingPixels: [pixel] }) },
    })
    const pixels = await screen.findByRole('button', { name: /1 of them look like tracking pixels/ })
    const colors = screen.getByRole('button', { name: 'Show original colors' })
    expect(pixels.parentElement).toBe(colors.parentElement)
    await user.click(pixels)
    expect(pixels).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('t.example', { selector: '.pixel-host' }).closest('.reader-line')).toBeNull()
  })

  it('offers nothing in a light theme', async () => {
    document.documentElement.setAttribute('data-theme', 'light')
    render(Conversation, { props: { detail: html('<p>Hi</p>') } })
    await screen.findAllByRole('article')
    expect(screen.queryByRole('button', { name: 'Show original colors' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Adapt to theme' })).toBeNull()
  })
})

describe('a one-time code in the conversation', () => {
  it('shows the code on the card of the message that has it and copies it whole', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const coded = { ...bob, code: '482913' }
    api.getMessage.mockImplementation(async (id: number) => {
      const m = [first, mine, coded, latest].find((x) => x.id === id)!
      return full(m, `Body of ${id}`)
    })
    render(Conversation, { props: { detail: opened } })
    const bobCard = await screen.findByRole('article', { name: 'Bob' })
    const copy = await within(bobCard).findByRole('button', { name: 'Copy code 482913' })
    expect(within(bobCard).getByText('482 913')).toBeInTheDocument()
    const [, open] = screen.getAllByRole('article', { name: 'Ada' })
    expect(within(open).queryByRole('button', { name: /Copy code/ })).toBeNull()

    await user.click(copy)
    expect(writeText).toHaveBeenCalledWith('482913')
    await waitFor(() => expect(copy).toHaveTextContent('Copied'))
  })
})
