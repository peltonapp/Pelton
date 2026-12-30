import { afterEach, describe, expect, it, vi } from 'vitest'
import { endOfPrevious } from './smoothcaret'

function caretIn(parent: Element, offset: number): Range {
  const range = document.createRange()
  range.setStart(parent, offset)
  range.collapse(true)
  return range
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('endOfPrevious', () => {
  it('puts a caret between children at the end of the text before it', () => {
    document.body.innerHTML = '<p>d</p>'
    const p = document.querySelector('p')!
    // jsdom lays nothing out: the last letter is given a box by hand.
    Range.prototype.getClientRects = vi.fn(() => [{ left: 10, right: 18, top: 4, height: 20 }] as unknown as DOMRectList)

    expect(endOfPrevious(caretIn(p, 1))).toEqual({ x: 18, y: 4, h: 20 })
  })

  it('takes the left edge in right to left text', () => {
    document.body.innerHTML = '<p dir="rtl" style="direction: rtl">د</p>'
    const p = document.querySelector('p')!
    Range.prototype.getClientRects = vi.fn(() => [{ left: 10, right: 18, top: 4, height: 20 }] as unknown as DOMRectList)

    expect(endOfPrevious(caretIn(p, 1))?.x).toBe(10)
  })

  it('has nothing to say at the start of a line or after an element', () => {
    document.body.innerHTML = '<p><br></p>'
    const p = document.querySelector('p')!

    expect(endOfPrevious(caretIn(p, 0))).toBeNull()
    expect(endOfPrevious(caretIn(p, 1))).toBeNull()
  })
})
