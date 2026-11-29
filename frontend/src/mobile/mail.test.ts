import { describe, expect, it } from 'vitest'
import type { Folder, ThreadMessage, UnifiedView } from '../lib/types'
import { messageDetail } from '../test/fixtures'
import { conversation, folderCount, folderRows, foldedRun, listAction, selectionKey, startsOpen, stepInList, viewCount } from './mail'

function folder(id: number, patch: Partial<Folder> = {}): Folder {
  return {
    id,
    accountId: 1,
    name: `f${id}`,
    imapPath: '',
    delimiter: '/',
    parentId: null,
    role: 'normal',
    unreadCount: 0,
    totalCount: 0,
    attributes: [],
    pinned: false,
    roleOverride: '',
    syncExcluded: false,
    ...patch,
  }
}

describe('selectionKey', () => {
  it('keys a selection by what it lists, not its label', () => {
    expect(selectionKey({ kind: 'view', view: 'inbox', label: 'Inbox' })).toBe('view:inbox')
    expect(selectionKey({ kind: 'view', view: 'inbox', label: 'Posteingang' })).toBe('view:inbox')
    expect(selectionKey({ kind: 'folder', folderId: 7, accountId: 1, label: 'x' })).toBe('folder:7')
    expect(selectionKey({ kind: 'savedView', viewId: 3, label: 'x' })).toBe('saved:3')
  })
})

describe('listAction', () => {
  const search = { text: 'potato', chips: [] }

  it('loads or searches the first time', () => {
    expect(listAction(null, 'view:inbox', null)).toBe('load')
    expect(listAction(null, 'view:inbox', search)).toBe('search')
  })

  it('loads another mailbox, even while searching', () => {
    expect(listAction({ key: 'view:inbox', search }, 'folder:2', search)).toBe('load')
  })

  it('runs a new search and goes back once it ends', () => {
    expect(listAction({ key: 'view:inbox', search: null }, 'view:inbox', search)).toBe('search')
    expect(listAction({ key: 'view:inbox', search }, 'view:inbox', null)).toBe('load')
  })

  it('stays when nothing changed', () => {
    expect(listAction({ key: 'view:inbox', search }, 'view:inbox', search)).toBe('none')
  })
})

describe('folderRows', () => {
  it('puts children under their parent, deeper by one', () => {
    const rows = folderRows([folder(1), folder(2), folder(3, { parentId: 1 }), folder(4, { parentId: 3 })])
    expect(rows.map((r) => [r.folder.id, r.depth])).toEqual([
      [1, 0],
      [3, 1],
      [4, 2],
      [2, 0],
    ])
  })

  it('treats a folder with a missing parent as a root', () => {
    expect(folderRows([folder(5, { parentId: 99 })]).map((r) => r.depth)).toEqual([0])
  })

  it('leaves out a locked vault folder that hides itself', () => {
    const rows = folderRows([folder(1, { vaultLocked: true, vaultHidden: true }), folder(2, { vaultLocked: true })])
    expect(rows.map((r) => r.folder.id)).toEqual([2])
  })
})

function member(id: number, date: string, seen = true): ThreadMessage {
  return { ...messageDetail({ id, date, seen, subject: `m${id}`, fromAddress: `${id}@x.example` }), folderRole: '', fromMe: false }
}

describe('conversation', () => {
  it('is the opened message alone until the thread is there', () => {
    const opened = messageDetail({ id: 7 })
    expect(conversation(undefined, opened).map((m) => m.id)).toEqual([7])
  })

  it('is the thread when it holds the opened message', () => {
    const list = [member(1, '2026-01-01'), member(7, '2026-01-02')]
    expect(conversation(list, messageDetail({ id: 7 })).map((m) => m.id)).toEqual([1, 7])
  })

  it('puts an opened message the thread left out in date order', () => {
    const list = [member(1, '2026-01-01'), member(3, '2026-01-03')]
    const opened = messageDetail({ id: 9, date: '2026-01-02', subject: 'other' })
    expect(conversation(list, opened).map((m) => m.id)).toEqual([1, 9, 3])
  })
})

describe('startsOpen and foldedRun', () => {
  const list = [member(1, 'a'), member(2, 'b'), member(3, 'c', false), member(4, 'd'), member(5, 'e')]
  const opened = list[3]

  it('opens the newest, the opened and the unread', () => {
    expect(list.filter((m) => startsOpen(m, list, opened)).map((m) => m.id)).toEqual([3, 4, 5])
  })

  it('folds a leading run of more than two closed messages', () => {
    expect(foldedRun(list, new Set([3, 4, 5]))).toBe(0)
    const long = [member(10, 'a'), member(11, 'b'), member(12, 'c'), member(13, 'd')]
    expect(foldedRun(long, new Set([13]))).toBe(3)
  })
})

describe('stepInList', () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }]

  it('steps down and up without turning round at the ends', () => {
    expect(stepInList(items, 2, 1)).toBe(3)
    expect(stepInList(items, 2, -1)).toBe(1)
    expect(stepInList(items, 3, 1)).toBeNull()
    expect(stepInList(items, 1, -1)).toBeNull()
    expect(stepInList(items, 9, 1)).toBeNull()
  })
})

describe('counts', () => {
  const view = (key: string): UnifiedView => ({ key, label: key, unreadCount: 2, totalCount: 9 })

  it('shows totals for flagged and drafts, unread elsewhere', () => {
    expect(viewCount(view('flagged'))).toBe(9)
    expect(viewCount(view('drafts'))).toBe(9)
    expect(viewCount(view('inbox'))).toBe(2)
    expect(folderCount(folder(1, { role: 'drafts', totalCount: 4, unreadCount: 1 }))).toBe(4)
    expect(folderCount(folder(1, { unreadCount: 1, totalCount: 4 }))).toBe(1)
  })
})
