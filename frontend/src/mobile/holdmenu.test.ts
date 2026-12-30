import { describe, expect, it } from 'vitest'
import { fan, pick } from './MobileHoldMenu.svelte'

const step = (39 * Math.PI) / 180
const box = { width: 390, height: 800, top: 56 }

describe('fan', () => {
  it('opens straight up where there is room', () => {
    const { base, spokes } = fan(5, { x: 195, y: 500 }, box, 96, 54, step)
    expect(base).toBeCloseTo(-Math.PI / 2)
    expect(spokes).toHaveLength(5)
    expect(spokes[2].x).toBeCloseTo(0)
    expect(spokes[2].y).toBeCloseTo(-96)
    expect(spokes[0].x).toBeLessThan(0)
    expect(spokes[4].x).toBeGreaterThan(0)
  })

  it('turns away from an edge and keeps every choice on the screen', () => {
    for (const centre of [
      { x: 20, y: 500 },
      { x: 370, y: 500 },
      { x: 195, y: 90 },
      { x: 20, y: 90 },
      { x: 370, y: 770 },
    ]) {
      const { spokes, shift } = fan(5, centre, box, 96, 54, step)
      for (const s of spokes) {
        expect(centre.x + shift.x + s.x).toBeGreaterThanOrEqual(27)
        expect(centre.x + shift.x + s.x).toBeLessThanOrEqual(box.width - 27)
        expect(centre.y + shift.y + s.y).toBeGreaterThanOrEqual(box.top + 27)
        expect(centre.y + shift.y + s.y).toBeLessThanOrEqual(box.height - 27)
      }
    }
  })
})

describe('pick', () => {
  const { spokes } = fan(5, { x: 195, y: 500 }, box, 96, 54, step)

  it('takes the choice the finger points at', () => {
    expect(pick(spokes, 0, -90, 96, step)).toBe(2)
    expect(pick(spokes, spokes[0].x, spokes[0].y, 96, step)).toBe(0)
    expect(pick(spokes, spokes[4].x * 1.5, spokes[4].y * 1.5, 96, step)).toBe(4)
  })

  it('takes none near the centre, far away or pointing elsewhere', () => {
    expect(pick(spokes, 4, -6, 96, step)).toBe(-1)
    expect(pick(spokes, 0, -400, 96, step)).toBe(-1)
    expect(pick(spokes, 0, 90, 96, step)).toBe(-1)
  })
})
