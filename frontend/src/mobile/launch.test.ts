import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import { get } from 'svelte/store'

const mocks = vi.hoisted(() => ({ recentLogs: vi.fn() }))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  recentLogs: mocks.recentLogs,
}))

import MobileLaunch from './MobileLaunch.svelte'
import { beginLaunch, endLaunch, launching, launchStage } from './launch'

describe('launchStage', () => {
  it('shows nothing, then a loader, a note and the log button', () => {
    expect(launchStage(0)).toBe('blank')
    expect(launchStage(499)).toBe('blank')
    expect(launchStage(500)).toBe('loader')
    expect(launchStage(4999)).toBe('loader')
    expect(launchStage(5000)).toBe('slow')
    expect(launchStage(7999)).toBe('slow')
    expect(launchStage(8000)).toBe('logs')
  })
})

describe('the launch clock', () => {
  it('keeps the first start time and clears on end', () => {
    endLaunch()
    beginLaunch(10)
    beginLaunch(99)
    expect(get(launching)).toBe(10)
    endLaunch()
    expect(get(launching)).toBeNull()
  })
})

describe('MobileLaunch', () => {
  let clock = 0
  const now = () => clock

  beforeEach(() => {
    vi.useFakeTimers()
    clock = 0
    mocks.recentLogs.mockReset().mockResolvedValue('line one\nline two\n')
    endLaunch()
  })

  afterEach(() => {
    endLaunch()
    vi.useRealTimers()
  })

  async function advance(ms: number): Promise<void> {
    clock += ms
    await vi.advanceTimersByTimeAsync(ms)
    await tick()
  }

  it('shows nothing for the first 500 ms and then the loader', async () => {
    render(MobileLaunch, { now })
    beginLaunch(0)
    await advance(499)
    expect(screen.queryByRole('status')).toBeNull()
    await advance(1)
    expect(screen.getByRole('status')).toBeTruthy()
    expect(screen.queryByText('This is taking a bit long...')).toBeNull()
  })

  it('adds the note at 5 s and the button at 8 s, which copies the logs', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(MobileLaunch, { now })
    beginLaunch(0)
    await advance(5000)
    expect(screen.getByText('This is taking a bit long...')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy debug logs' })).toBeNull()
    await advance(3000)
    await fireEvent.click(screen.getByRole('button', { name: 'Copy debug logs' }))
    await vi.advanceTimersByTimeAsync(0)
    await tick()
    expect(writeText).toHaveBeenCalledWith('line one\nline two\n')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
  })

  it('goes away once the app is ready', async () => {
    render(MobileLaunch, { now })
    beginLaunch(0)
    await advance(600)
    expect(screen.getByRole('status')).toBeTruthy()
    endLaunch()
    await tick()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
