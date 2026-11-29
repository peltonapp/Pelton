import { describe, expect, it } from 'vitest'
import type { Folder, UnifiedView } from '../lib/types'
import { folderCount, folderRows, listAction, selectionKey, viewCount } from './mail'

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
