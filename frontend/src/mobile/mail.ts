// mail.ts holds the decisions behind the phone's mail screens that do not need
// a component: which list a selection and a search stand for, how a mailbox's
// folders nest, and which count a mailbox row shows.

import type { Folder, MessageSummary, Selection, ThreadMessage, UnifiedView } from '../lib/types'
import type { SearchState } from '../stores/search'
import { sameMessage } from '../lib/threadrows'

/**
 * conversation is what the reader shows for an opened message: its thread,
 * oldest first, or the message alone until the thread has loaded. A thread
 * that left the opened message out (it sits in Trash) still gets it, in date
 * order.
 */
export function conversation(members: readonly ThreadMessage[] | undefined, opened: MessageSummary): ThreadMessage[] {
  const own: ThreadMessage = { ...opened, folderRole: '', fromMe: false }
  if (!members || members.length === 0) {
    return [own]
  }
  if (members.some((m) => sameMessage(m, opened))) {
    return [...members]
  }
  return [...members, own].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/** uniqueById drops every row whose id came earlier in the list. The list itself is returned when nothing repeats. */
export function uniqueById<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>()
  const out = items.filter((m) => !seen.has(m.id) && seen.add(m.id))
  return out.length === items.length ? items : out
}

/** startsOpen tells whether a message of a conversation is shown whole at first: the newest, the opened one and anything unread. */
export function startsOpen(message: ThreadMessage, list: readonly ThreadMessage[], opened: MessageSummary): boolean {
  return message.id === list[list.length - 1]?.id || !message.seen || sameMessage(message, opened)
}

/**
 * foldedRun is how many closed messages at the start of a conversation fold
 * into one line: the leading run of closed ones, when it is longer than two.
 */
export function foldedRun(list: readonly ThreadMessage[], open: ReadonlySet<number>): number {
  let run = 0
  while (run < list.length && !open.has(list[run].id)) {
    run++
  }
  return run > 2 ? run : 0
}

/** selectionKey names what a selection lists, so a change of it can be told from a relabel. */
export function selectionKey(sel: Selection): string {
  if (sel.kind === 'view') {
    return `view:${sel.view}`
  }
  if (sel.kind === 'savedView') {
    return `saved:${sel.viewId}`
  }
  return `folder:${sel.folderId}`
}

/** What the list has to do after the selection or the search changed. */
export type ListAction = 'load' | 'search' | 'none'

/** What the list showed last, for listAction to compare against. */
export interface ListShown {
  key: string
  search: SearchState | null
}

/**
 * listAction decides whether the list reads the selection again, runs the
 * search, or stays: the first time it runs whatever is asked for, another
 * mailbox loads (and ends a search), a new search runs, and an ended search
 * goes back to the mailbox.
 */
export function listAction(shown: ListShown | null, key: string, search: SearchState | null): ListAction {
  if (!shown) {
    return search ? 'search' : 'load'
  }
  if (shown.key !== key) {
    return 'load'
  }
  if (search === shown.search) {
    return 'none'
  }
  return search ? 'search' : 'load'
}

/** One folder in the drawer, with how deep it nests. */
export interface FolderRow {
  folder: Folder
  depth: number
}

/**
 * folderRows flattens an account's folders into drawer order: each folder
 * followed by its children, in the order the backend listed them. A folder
 * whose parent is missing counts as a root, and a locked vault folder that
 * asked to stay hidden is left out.
 */
export function folderRows(folders: readonly Folder[]): FolderRow[] {
  const shown = folders.filter((f) => !(f.vaultLocked && f.vaultHidden))
  const ids = new Set(shown.map((f) => f.id))
  const children = new Map<number, Folder[]>()
  const roots: Folder[] = []
  for (const f of shown) {
    if (f.parentId == null || !ids.has(f.parentId)) {
      roots.push(f)
      continue
    }
    const list = children.get(f.parentId) ?? []
    list.push(f)
    children.set(f.parentId, list)
  }
  const out: FolderRow[] = []
  const walk = (list: Folder[], depth: number): void => {
    for (const folder of list) {
      out.push({ folder, depth })
      walk(children.get(folder.id) ?? [], depth + 1)
    }
  }
  walk(roots, 0)
  return out
}

/**
 * stepInList is the message next to id in the list order: step 1 is the one
 * below (older in a list newest first), -1 the one above. null at either end
 * or for an id not in the list; unlike the reader's move after an archive it
 * never turns round.
 */
export function stepInList(items: readonly { id: number }[], id: number, step: 1 | -1): number | null {
  const at = items.findIndex((m) => m.id === id)
  if (at < 0) {
    return null
  }
  return items[at + step]?.id ?? null
}

/** viewCount is the number a unified view's row shows: totals for flagged and drafts, unread otherwise. */
export function viewCount(view: UnifiedView): number {
  return view.key === 'flagged' || view.key === 'drafts' ? view.totalCount : view.unreadCount
}

/** folderCount is the number a folder's row shows: drafts count all they hold, other folders their unread. */
export function folderCount(folder: Folder): number {
  return folder.role === 'drafts' ? folder.totalCount : folder.unreadCount
}
