// inboxrunactions.ts connects the inbox run to the app on the desktop: where
// its mail comes from, and the actions behind its decisions. Each decision
// runs the action the rest of the app runs for it (done, trash, mark read,
// flag), and the run undoes it through the undo history those record into.

import { get } from 'svelte/store'
import { getThread, listViewMessages, listViewThreads } from './api'
import { doneTargets, markDone } from './triage'
import { bulkMarkSeen, bulkTrash, markFlagged } from './messageactions'
import { findAgain, runItemsFromMessages, runItemsFromThreads, type RunActions, type RunItem } from './inboxrun'
import { invalidateThreads, threadedOn } from '../stores/threads'
import { prefs } from '../stores/prefs'
import { newestHistoryId, undoEntry } from '../stores/undohistory'
import type { MessageSummary, ThreadMessage, ThreadSummary } from './types'

const pageSize = 200

/** The most mail a run is offered; a larger inbox is cut to its newest. */
export const runCap = 1000

/** The mail of the unified inbox a run can go through, newest first. */
export interface InboxMail {
  items: RunItem[]
  /** The inbox holds more than runCap. */
  capped: boolean
}

/** runByConversation reports whether a run goes by conversation, as the list does. */
export function runByConversation(): boolean {
  return threadedOn(get(prefs))
}

/**
 * loadInboxMail reads the unified inbox from the local cache, by
 * conversation when the list is grouped, up to limit. It asks no server.
 */
export async function loadInboxMail(limit = runCap): Promise<InboxMail> {
  // conversations read before now may name mail that has moved since.
  invalidateThreads()
  const threaded = runByConversation()
  const items: RunItem[] = []
  let offset = 0
  let total = 0
  do {
    if (threaded) {
      const page = await listViewThreads('inbox', pageSize, offset)
      const threads = [...(offset === 0 ? (page.pinned ?? []) : []), ...(page.threads ?? [])]
      items.push(...runItemsFromThreads(threads))
      total = page.total + (offset === 0 ? (page.pinned?.length ?? 0) : 0)
      offset += page.threads?.length ?? 0
      if ((page.threads?.length ?? 0) === 0) {
        break
      }
    } else {
      const page = await listViewMessages('inbox', pageSize, offset)
      const messages = [...(offset === 0 ? (page.pinned ?? []) : []), ...(page.messages ?? [])]
      items.push(...runItemsFromMessages(messages))
      total = page.total + (offset === 0 ? (page.pinned?.length ?? 0) : 0)
      offset += page.messages?.length ?? 0
      if ((page.messages?.length ?? 0) === 0) {
        break
      }
    }
  } while (items.length < Math.min(total, limit))
  return { items: items.slice(0, limit), capped: total > limit }
}

function conversations(item: RunItem): Record<number, ThreadSummary> | undefined {
  return item.thread ? { [item.message.id]: item.thread } : undefined
}

// recorded runs an action and returns the undo history entry it recorded, or
// null when it recorded none.
async function recorded(work: () => Promise<void>): Promise<number | null> {
  const before = newestHistoryId()
  await work()
  const after = newestHistoryId()
  return after > before ? after : null
}

// the run's actions go one at a time, so each one's history entry is the one
// it recorded and not that of an action running beside it.
let queue: Promise<unknown> = Promise.resolve()

function queued<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => undefined)
  return next
}

// a decision acts on the conversation as it is stored now, not as a card
// read it earlier: mail that moved since has other ids or is gone.
async function loadThread(threadId: number): Promise<ThreadMessage[]> {
  return threadId === 0 ? [] : ((await getThread(threadId)).messages ?? [])
}

async function members(item: RunItem): Promise<MessageSummary[]> {
  if (!item.thread || item.thread.count < 2) {
    return [item.message]
  }
  const list = await loadThread(item.thread.threadId)
  return list.length > 0 ? list : [item.message]
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// a message moved back reaches the local inbox with the next sync of that
// folder, which the move itself starts; the run looks for it for a while.
const relocateTries = 10
const relocateEveryMs = 1500

/** The desktop's actions behind a run's decisions. */
export const desktopRunActions: RunActions = {
  decide: (decision, item) =>
    queued(() => {
      switch (decision) {
        case 'done':
          return recorded(() => markDone([item.message], conversations(item)))
        case 'delete':
          return recorded(async () => bulkTrash(await doneTargets([item.message], conversations(item), loadThread), false))
        case 'read':
          return recorded(async () => {
            const unread = (await members(item)).filter((m) => !m.seen)
            if (unread.length > 0) {
              await bulkMarkSeen(unread, true)
            }
          })
      }
    }),
  flag: (item, flagged) => queued(() => recorded(() => markFlagged(item.message, flagged))),
  undo: (token) => queued(() => undoEntry(token)),
  relocate: async (item) => {
    for (let i = 0; i < relocateTries; i++) {
      await wait(relocateEveryMs)
      const found = findAgain(item, (await loadInboxMail(pageSize)).items)
      if (found) {
        return found
      }
    }
    return null
  },
}
