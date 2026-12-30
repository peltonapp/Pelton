import { describe, expect, it } from 'vitest'
import { swipeStageHaptic } from './trackpadhaptic'

describe('swipeStageHaptic', () => {
  it('is silent while the stage stays', () => {
    expect(swipeStageHaptic('none', 'none')).toBeNull()
    expect(swipeStageHaptic('short', 'short')).toBeNull()
  })

  it('marks the first stage and going back with an alignment', () => {
    expect(swipeStageHaptic('none', 'short')).toBe('alignment')
    expect(swipeStageHaptic('short', 'none')).toBe('alignment')
    expect(swipeStageHaptic('long', 'short')).toBe('alignment')
  })

  it('marks reaching the long stage with a level change', () => {
    expect(swipeStageHaptic('short', 'long')).toBe('level')
    expect(swipeStageHaptic('none', 'long')).toBe('level')
  })
})
