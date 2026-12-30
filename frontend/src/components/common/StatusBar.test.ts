import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'

const api = vi.hoisted(() => ({
  isDevMode: vi.fn(async () => false),
  isNightly: vi.fn(async () => false),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

import StatusBar from './StatusBar.svelte'
import { emptySyncCounts, syncCounts, syncing, syncPhase } from '../../stores/outbox'
import { prefs } from '../../stores/prefs'
import { downloadProgress, attachmentProgress } from '../../stores/progress'

describe('StatusBar folder check line', () => {
  afterEach(() => {
    syncing.set(false)
    syncPhase.set('')
    syncCounts.set(emptySyncCounts)
  })

  it('shows the background folder check calmly, with no spinner or bar', () => {
    prefs.update((p) => ({ ...p, syncProgressBar: true }))
    syncing.set(false)
    syncPhase.set('verify')
    syncCounts.set({ ...emptySyncCounts, foldersDone: 1, foldersTotal: 3 })
    const { container } = render(StatusBar)
    expect(screen.getByText('Checking folders (1/3)')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(container.querySelector('.spin')).toBeNull()
  })
})

describe('StatusBar progress shapes', () => {
  afterEach(() => {
    syncing.set(false)
    syncPhase.set('')
    syncCounts.set(emptySyncCounts)
    downloadProgress.set(null)
    attachmentProgress.set(null)
    prefs.update((p) => ({ ...p, design: 'new' }))
  })

  function startSync(): void {
    prefs.update((p) => ({ ...p, syncProgressBar: true }))
    syncing.set(true)
    syncCounts.set({ ...emptySyncCounts, done: 25, total: 100 })
  }

  it('draws sync progress as a pie in the new design', () => {
    prefs.update((p) => ({ ...p, design: 'new' }))
    startSync()
    const { container } = render(StatusBar)
    const bar = screen.getByRole('progressbar', { name: 'Sync progress' })
    expect(bar.tagName.toLowerCase()).toBe('svg')
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(container.querySelector('.arc')).not.toBeNull()
    expect(container.querySelector('.wedge')).not.toBeNull()
    expect(container.querySelector('.bar')).toBeNull()
  })

  it('keeps the sync bar in the classic design', () => {
    prefs.update((p) => ({ ...p, design: 'classic' }))
    startSync()
    const { container } = render(StatusBar)
    const bar = screen.getByRole('progressbar', { name: 'Sync progress' })
    expect(bar.tagName.toLowerCase()).toBe('span')
    expect(container.querySelector('svg.pie')).toBeNull()
  })

  it('draws a download and an attachment save as a pie in the new design', () => {
    prefs.update((p) => ({ ...p, design: 'new' }))
    downloadProgress.set({ running: true, done: 3, total: 10, percent: 30, etaSeconds: 0, label: '', error: '' })
    const { container, unmount } = render(StatusBar)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30')
    expect(container.querySelector('.bar')).toBeNull()
    unmount()
    downloadProgress.set(null)
    attachmentProgress.set({
      running: true,
      attachmentId: 1,
      filename: 'a.pdf',
      bytesDone: 50,
      bytesTotal: 100,
      filesDone: 0,
      filesTotal: 1,
      error: '',
    })
    render(StatusBar)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  })
})
