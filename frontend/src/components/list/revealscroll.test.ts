import { describe, expect, it } from 'vitest'
import { revealOffset } from './revealscroll'

// a 300 tall pane scrolled to 1000, rows 50 tall, a margin of 20.
describe('revealOffset', () => {
  it('leaves a row that is already in view alone', () => {
    expect(revealOffset(1100, 1150, 1000, 300, 20)).toBe(1000)
  })

  it('scrolls down just far enough to show a row below with its margin', () => {
    expect(revealOffset(1300, 1350, 1000, 300, 20)).toBe(1070)
  })

  it('scrolls up just far enough to show a row above with its margin', () => {
    expect(revealOffset(950, 1000, 1000, 300, 20)).toBe(930)
  })

  it('reveals a row that is far away without centring it', () => {
    expect(revealOffset(5000, 5050, 1000, 300, 20)).toBe(4770)
    expect(revealOffset(100, 150, 1000, 300, 20)).toBe(80)
  })

  it('treats a row inside the margin as out of view', () => {
    expect(revealOffset(1260, 1290, 1000, 300, 20)).toBe(1010)
  })

  it('never scrolls above the start of the pane', () => {
    expect(revealOffset(0, 50, 100, 300, 20)).toBe(0)
  })

  it('shrinks the margin when the row barely fits', () => {
    expect(revealOffset(2000, 2280, 1000, 300, 20)).toBe(1990)
  })

  it('aligns a row taller than the pane to its top', () => {
    expect(revealOffset(2000, 2400, 1000, 300, 20)).toBe(2000)
  })

  it('without a margin it moves exactly to the row edge', () => {
    expect(revealOffset(1300, 1350, 1000, 300, 0)).toBe(1050)
  })
})
