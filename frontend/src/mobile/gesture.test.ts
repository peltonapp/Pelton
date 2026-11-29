import { describe, expect, it } from 'vitest'
import { backDragDone, dragAxis, pullCommit, pullOffset, swipeAction, swipeCommit, swipeLong } from './gesture'

describe('swipeAction', () => {
  it('snaps back from a short swipe', () => {
    expect(swipeAction(swipeCommit - 1)).toBeNull()
    expect(swipeAction(-(swipeCommit - 1))).toBeNull()
  })

  it('archives on a swipe left and deletes on a long one', () => {
    expect(swipeAction(-swipeCommit)).toBe('archive')
    expect(swipeAction(-swipeLong)).toBe('delete')
  })

  it('toggles read on a swipe right', () => {
    expect(swipeAction(swipeCommit)).toBe('toggleRead')
  })
})

describe('dragAxis', () => {
  it('waits until the drag is past the slop', () => {
    expect(dragAxis(3, 4)).toBeNull()
  })

  it('tells sideways from up and down', () => {
    expect(dragAxis(30, 5)).toBe('x')
    expect(dragAxis(5, 30)).toBe('y')
  })
})

describe('pullOffset', () => {
  it('moves less than the finger and reaches the commit point', () => {
    expect(pullOffset(0)).toBe(0)
    expect(pullOffset(-20)).toBe(0)
    expect(pullOffset(50)).toBeLessThan(50)
    expect(pullOffset(400)).toBeGreaterThanOrEqual(pullCommit)
  })
})

describe('backDragDone', () => {
  it('goes back past a third of the width or on a quick flick', () => {
    expect(backDragDone(140, 390, 0)).toBe(true)
    expect(backDragDone(60, 390, 0.1)).toBe(false)
    expect(backDragDone(60, 390, 0.9)).toBe(true)
  })
})
