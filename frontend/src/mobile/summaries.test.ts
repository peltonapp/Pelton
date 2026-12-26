import { beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'

const api = vi.hoisted(() => ({
  previewSummary: vi.fn(async (id: number) => `about ${id}`),
  previewSummaryAvailable: vi.fn(async () => true),
  getSetting: vi.fn(async () => ({ found: true, value: 'true' })),
  setSetting: vi.fn(async () => {}),
  removePreviewSummary: vi.fn(async () => {}),
}))
vi.mock('../lib/api', () => api)

import {
  loadSummaries,
  removeSummary,
  resetSummaries,
  summaries,
  summariesAvailable,
  summariesOn,
  summariseNow,
  wantSummary,
} from './summaries'

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('preview summaries', () => {
  beforeEach(() => {
    resetSummaries()
    summariesOn.set(true)
    api.previewSummary.mockClear()
    api.previewSummaryAvailable.mockResolvedValue(true)
  })

  it('stays off on a device without a model, whatever is stored', async () => {
    api.previewSummaryAvailable.mockResolvedValue(false)
    await loadSummaries()
    expect(get(summariesAvailable)).toBe(false)
    expect(get(summariesOn)).toBe(false)
  })

  it('does not call a summary the user stopped a failure', async () => {
    let finish = (_: string): void => {}
    api.previewSummary.mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)))
    const asked = summariseNow(4)
    removeSummary(4)
    finish('')
    expect(await asked).toBe(true)
    expect(get(summaries).get(4)).toBe('')

    api.previewSummary.mockResolvedValueOnce('')
    expect(await summariseNow(5)).toBe(false)
  })

  it('writes the summary of a row that asks and keeps it', async () => {
    wantSummary(7)
    await settle()
    expect(get(summaries).get(7)).toBe('about 7')
    wantSummary(7)
    await settle()
    expect(api.previewSummary).toHaveBeenCalledTimes(1)
  })

  it('skips a row that left before its turn and takes the newest first', async () => {
    wantSummary(1)
    const drop = wantSummary(2)
    wantSummary(3)
    drop()
    await settle()
    expect(api.previewSummary.mock.calls.map((call) => call[0])).toEqual([1, 3])
    expect(get(summaries).has(2)).toBe(false)
  })
})
