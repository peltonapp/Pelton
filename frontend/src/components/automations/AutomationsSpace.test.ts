import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'
import { catalogFixture } from '../../test/scriptfixtures'

const api = vi.hoisted(() => ({
  scriptRegistry: vi.fn(),
  listScripts: vi.fn(),
  scriptRuns: vi.fn(),
  listScriptLibraries: vi.fn(),
  scriptPlacements: vi.fn(),
  createScript: vi.fn(),
  scriptLogDays: vi.fn(),
  scriptAskSeconds: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

const { default: AutomationsSpace } = await import('./AutomationsSpace.svelte')
const store = await import('../../stores/scripts')
const { contextMenu } = await import('../../stores/contextmenu')

vi.stubGlobal(
  'ResizeObserver',
  class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
)

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  api.scriptRegistry.mockResolvedValue(catalogFixture)
  api.listScripts.mockResolvedValue([])
  api.scriptRuns.mockResolvedValue([])
  api.listScriptLibraries.mockResolvedValue([])
  api.scriptPlacements.mockResolvedValue({})
  api.scriptLogDays.mockResolvedValue(30)
  api.scriptAskSeconds.mockResolvedValue(120)
  store.catalog.set(null)
  store.scripts.set([])
  store.selectedScriptId.set(null)
  store.selectedLibraryId.set(null)
  store.galleryOpen.set(false)
  store.editorDirty.set(false)
  contextMenu.set(null)
})

describe('AutomationsSpace', () => {
  it('offers to try again when loading failed', async () => {
    api.scriptRegistry.mockRejectedValueOnce(new Error('offline'))
    render(AutomationsSpace)
    expect(await screen.findByText('offline')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText('offline')).not.toBeInTheDocument())
    expect(api.scriptRegistry).toHaveBeenCalledTimes(2)
  })

  it('asks which kind of automation to make from the list button', async () => {
    render(AutomationsSpace)
    const button = (await screen.findAllByRole('button', { name: 'New automation' }))[0]
    await userEvent.click(button)
    const entries = get(contextMenu)?.entries as { label: string; hint: string }[]
    expect(entries.map((e) => e.label)).toEqual(['Rule builder (blocks)', 'Lua script'])
    expect(entries.map((e) => e.hint)).toEqual(['Build it from steps, no code', 'Write it as code'])
  })
})
