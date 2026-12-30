import { beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'

vi.mock('../lib/api', async (original) => ({
  ...(await original<typeof import('../lib/api')>()),
  getSetting: vi.fn(async () => ({ value: '', found: false })),
  setSetting: vi.fn(),
}))

import { activeTabId, closeTab, composeTabId, dropComposeTab, openComposeTab, openInTab, tabs } from './tabs'
import { closeRequest } from './compose'

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('closing a compose tab from another tab', () => {
  beforeEach(() => {
    tabs.set([])
    activeTabId.set(null)
    closeRequest.set(null)
  })

  it('brings the tab forward so its composer can ask', () => {
    openComposeTab(7)
    openInTab(42, 'A mail')
    closeTab(composeTabId(7))
    expect(get(activeTabId)).toBe(composeTabId(7))
    expect(get(closeRequest)).toBe(7)
  })

  it('goes back to the tab that was showing once the compose tab has closed', async () => {
    openComposeTab(7)
    openInTab(42, 'A mail')
    closeTab(composeTabId(7))
    dropComposeTab(7)
    await settle()
    expect(get(activeTabId)).toBe(42)
  })

  it('stays where the user went when they moved on before it closed', async () => {
    openComposeTab(7)
    openInTab(42, 'A mail')
    openInTab(43, 'Another')
    activeTabId.set(42)
    closeTab(composeTabId(7))
    activeTabId.set(43)
    await settle()
    dropComposeTab(7)
    await settle()
    expect(get(activeTabId)).toBe(43)
  })
})
