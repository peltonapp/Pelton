import { beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { idle } from '../lib/async'

vi.mock('../lib/api', () => ({
  listAccounts: vi.fn(),
  listFolders: vi.fn(),
  listUnifiedViews: vi.fn(),
  listPinnedFolders: vi.fn(),
}))

import { listAccounts, listFolders, listPinnedFolders, listUnifiedViews } from '../lib/api'
import { loadComposeAccounts, refreshSidebar, sidebar } from './accounts'

const accounts = vi.mocked(listAccounts)
const folders = vi.mocked(listFolders)
const views = vi.mocked(listUnifiedViews)
const pinned = vi.mocked(listPinnedFolders)

/** A promise a test settles by hand. */
function gate<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const account = { id: 1, email: 'a@example.com' } as never
const inbox = { id: 10, name: 'INBOX', role: 'inbox' } as never

beforeEach(() => {
  sidebar.set(idle())
  accounts.mockReset().mockResolvedValue([account])
  folders.mockReset().mockResolvedValue([inbox])
  views.mockReset().mockResolvedValue([])
  pinned.mockReset().mockResolvedValue([])
})

describe('refreshSidebar', () => {
  it('asks for the views and the pinned folders without waiting for the accounts', async () => {
    const held = gate<never[]>()
    accounts.mockReturnValue(held.promise)
    const done = refreshSidebar()
    expect(views).toHaveBeenCalledTimes(1)
    expect(pinned).toHaveBeenCalledTimes(1)
    held.resolve([])
    await done
    expect(get(sidebar).status).toBe('ready')
  })
})

describe('loadComposeAccounts', () => {
  it('is ready once the accounts are, without waiting for folders, views or pins', async () => {
    const held = gate<never[]>()
    folders.mockReturnValue(held.promise)
    await loadComposeAccounts()
    const state = get(sidebar)
    expect(state.status).toBe('ready')
    expect(state.data?.accounts).toEqual([account])
    expect(state.data?.foldersByAccount).toEqual({})
    expect(views).not.toHaveBeenCalled()
    expect(pinned).not.toHaveBeenCalled()

    held.resolve([inbox])
    await vi.waitFor(() => expect(get(sidebar).data?.foldersByAccount[1]).toEqual([inbox]))
  })

  it('records a failed account read', async () => {
    accounts.mockRejectedValue(new Error('no store'))
    await loadComposeAccounts()
    expect(get(sidebar).status).toBe('error')
  })
})
