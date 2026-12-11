import { afterEach, describe, expect, it } from 'vitest'
import { get } from 'svelte/store'
import { composeSessions, openReply, replyRecipients } from './compose'
import { sidebar } from './accounts'
import { idle, ready } from '../lib/async'
import type { Folder, MessageDetail } from '../lib/types'

const inbox = { id: 1, accountId: 7, name: 'INBOX', role: 'inbox' } as Folder
const sent = { id: 2, accountId: 7, name: 'Gesendet', role: 'sent' } as Folder

function message(folderId: number): MessageDetail {
  return {
    accountId: 7,
    folderId,
    fromAddress: 'me@example.com',
    toAddresses: 'ann@example.com, bob@example.com',
    ccAddresses: 'cat@example.com',
    subject: 'Plans',
    bodyQuote: 'See you there.',
    messageId: '<plans@example.com>',
    references: '',
  } as unknown as MessageDetail
}

function replyTo(folderId: number, replyAll: boolean) {
  const id = openReply(message(folderId), 'plaintext', replyAll)
  return get(composeSessions).find((s) => s.id === id)!
}

afterEach(() => {
  composeSessions.set([])
  sidebar.set(idle())
})

describe('reply recipients (#485)', () => {
  it('replies all from Sent to the people the message went to', () => {
    // named "Gesendet": the role decides, not the name.
    sidebar.set(ready({ accounts: [], foldersByAccount: { 7: [inbox, sent] }, views: [], pinned: [] }))

    const session = replyTo(sent.id, true)

    expect(session.to).toBe('ann@example.com, bob@example.com')
    expect(session.cc).toBe('cat@example.com')
  })

  it('replies to the sender first everywhere else', () => {
    sidebar.set(ready({ accounts: [], foldersByAccount: { 7: [inbox, sent] }, views: [], pinned: [] }))

    expect(replyTo(inbox.id, true).to).toBe('me@example.com, ann@example.com, bob@example.com')
  })

  it('replies from Sent to the people the message went to', () => {
    sidebar.set(ready({ accounts: [], foldersByAccount: { 7: [inbox, sent] }, views: [], pinned: [] }))

    const session = replyTo(sent.id, false)

    expect(session.to).toBe('ann@example.com, bob@example.com')
    expect(session.cc).toBe('')
  })

  it('replies to the recipients of your own message outside Sent', () => {
    const own = { ...message(inbox.id), accountEmail: 'Me@example.com' } as MessageDetail

    expect(replyRecipients(own, false).to).toBe('ann@example.com, bob@example.com')
    expect(replyRecipients(own, true)).toEqual({ to: 'ann@example.com, bob@example.com', cc: 'cat@example.com' })
  })

  it('keeps a Reply-To on your own message', () => {
    const own = { ...message(inbox.id), accountEmail: 'me@example.com', replyTo: 'desk@example.com' } as MessageDetail

    expect(replyRecipients(own, false).to).toBe('desk@example.com')
  })

  it('answers a note to yourself to yourself', () => {
    const note = { ...message(inbox.id), accountEmail: 'me@example.com', toAddresses: '', ccAddresses: '' } as MessageDetail

    expect(replyRecipients(note, false).to).toBe('me@example.com')
  })

  it('falls back to the sender first while the folders are not loaded', () => {
    expect(replyTo(sent.id, true).to).toBe('me@example.com, ann@example.com, bob@example.com')
  })
})
