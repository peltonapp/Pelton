import { describe, expect, it } from 'vitest'
import { placeBelow, popupMaxWidth, shiftInline } from './popupplace'

const viewport = { width: 1200, height: 800 }

function anchor(over: Partial<Parameters<typeof placeBelow>[0]> = {}) {
  return { top: 100, bottom: 130, left: 400, right: 560, width: 160, ...over }
}

describe('placeBelow', () => {
  it('sits just under the anchor', () => {
    const at = placeBelow(anchor(), viewport, 1, false)
    expect(at).toEqual({ top: 134, start: 400, width: 160, below: true })
  })

  it('flips above when the space below is too small to use', () => {
    const at = placeBelow(anchor({ top: 700, bottom: 730 }), viewport, 1, false)
    expect(at.below).toBe(false)
    // the anchor's own top: the caller pulls the popup up by its own height,
    // which is the only place that height is known.
    expect(at.top).toBe(700)
  })

  it('stays below when there is no more space above than below', () => {
    const at = placeBelow(anchor({ top: 20, bottom: 50 }), { width: 1200, height: 200 }, 1, false)
    expect(at.below).toBe(true)
  })

  // the bug this exists for: css `zoom` leaves the rect in screen pixels while
  // a fixed popup is placed in the zoomed layout space, so the popup drifted
  // further from its button the further down and across the window it sat.
  it('converts out of the interface zoom', () => {
    const at = placeBelow(anchor(), viewport, 2, false)
    expect(at).toEqual({ top: 69, start: 200, width: 80, below: true })
  })

  it('measures the flip against the zoomed viewport too', () => {
    // 730 screen pixels is 365 layout pixels, and a 800px window is 400 of
    // them: 35 left below, well under the minimum, so it flips.
    const at = placeBelow(anchor({ top: 700, bottom: 730 }), viewport, 2, false)
    expect(at.below).toBe(false)
    expect(at.top).toBe(350)
  })

  it('measures from the right edge when the interface reads right to left', () => {
    const at = placeBelow(anchor(), viewport, 1, true)
    expect(at.start).toBe(viewport.width - 560)
  })

  it('treats a missing or nonsense scale as 100%', () => {
    expect(placeBelow(anchor(), viewport, 0, false)).toEqual(placeBelow(anchor(), viewport, 1, false))
  })
})

describe('popupMaxWidth', () => {
  it('leaves a margin on each side', () => {
    expect(popupMaxWidth(1200)).toBe(1184)
  })

  it('never goes below zero', () => {
    expect(popupMaxWidth(10)).toBe(0)
  })
})

describe('shiftInline', () => {
  const at = (start: number, width = 160) => ({ top: 134, start, width, below: true })

  it('keeps a popup that fits where it was placed', () => {
    expect(shiftInline(at(400), 300, 1200)).toBe(400)
  })

  it('lines a popup that would overflow up with the anchor end edge', () => {
    // anchor from 1000 to 1160; a 300 wide popup would end at 1300.
    expect(shiftInline(at(1000), 300, 1200)).toBe(860)
  })

  it('pins against the viewport end when the anchor itself runs past it', () => {
    expect(shiftInline(at(1100, 160), 300, 1200)).toBe(892)
  })

  it('never pushes the popup past the start edge', () => {
    // anchor from 20 to 120 in a narrow window; the popup fills the room.
    expect(shiftInline(at(20, 100), 284, 300)).toBe(8)
  })
})
