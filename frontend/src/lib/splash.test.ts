import { afterEach, describe, expect, it, vi } from 'vitest'
import { dismissSplash } from './splash'

afterEach(() => {
  vi.useRealTimers()
  document.getElementById('splash')?.remove()
})

describe('dismissSplash', () => {
  it('fades the splash out and then drops it', () => {
    vi.useFakeTimers()
    const splash = document.createElement('div')
    splash.id = 'splash'
    document.body.appendChild(splash)

    dismissSplash()
    expect(splash).toHaveClass('out')
    expect(document.getElementById('splash')).not.toBeNull()

    vi.runAllTimers()
    expect(document.getElementById('splash')).toBeNull()
  })

  it('does nothing without a splash or a second time', () => {
    expect(() => dismissSplash()).not.toThrow()
    vi.useFakeTimers()
    const splash = document.createElement('div')
    splash.id = 'splash'
    document.body.appendChild(splash)
    dismissSplash()
    dismissSplash()
    expect(vi.getTimerCount()).toBe(1)
  })
})
