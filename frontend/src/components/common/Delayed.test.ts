import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import Probe from './DelayedProbe.test.svelte'

describe('Delayed', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('shows its content only after the delay', async () => {
    render(Probe, { delay: 500 })
    expect(screen.queryByText('waiting')).toBeNull()
    await vi.advanceTimersByTimeAsync(499)
    expect(screen.queryByText('waiting')).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(screen.getByText('waiting')).toBeTruthy()
  })
})
