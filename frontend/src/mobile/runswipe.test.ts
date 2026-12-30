import { describe, expect, it } from 'vitest'
import { flingDirection, runSwipeDecision } from './runswipe'

describe('runSwipeDecision', () => {
  it('snaps back from a short, slow pull', () => {
    expect(runSwipeDecision(40, 400, false, 0.1)).toBeNull()
    expect(runSwipeDecision(-40, 400, false, -0.1)).toBeNull()
  })

  it('marks done on a pull right and keeps on a pull left', () => {
    expect(runSwipeDecision(140, 400, false)).toBe('done')
    expect(runSwipeDecision(-140, 400, false)).toBe('keep')
  })

  it('deletes on a long pull left', () => {
    expect(runSwipeDecision(-300, 400, false)).toBe('delete')
  })

  it('counts a quick flick from a short distance', () => {
    expect(runSwipeDecision(50, 400, false, 1)).toBe('done')
    expect(runSwipeDecision(-50, 400, false, -1)).toBe('keep')
  })

  it('does not count a flick against the direction of the pull', () => {
    expect(runSwipeDecision(50, 400, false, -1)).toBeNull()
  })

  it('mirrors in a right to left interface', () => {
    expect(runSwipeDecision(140, 400, true)).toBe('keep')
    expect(runSwipeDecision(-140, 400, true)).toBe('done')
    expect(runSwipeDecision(-50, 400, true, -1)).toBe('done')
  })
})

describe('flingDirection', () => {
  it('sends done and read to the inline end and keep and delete to the start', () => {
    expect(flingDirection('done', false)).toBe(1)
    expect(flingDirection('read', false)).toBe(1)
    expect(flingDirection('keep', false)).toBe(-1)
    expect(flingDirection('delete', false)).toBe(-1)
    expect(flingDirection('done', true)).toBe(-1)
  })
})
