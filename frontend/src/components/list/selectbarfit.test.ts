import { describe, expect, it } from 'vitest'
import { fitSelectBar, type SelectBarSizes } from './selectbarfit'

// two lead buttons of 30, a label of 80 or 20, actions of 30.
const sizes = (room: number, label = 80, shortLabel = 20): SelectBarSizes => ({ room, lead: 60, label, shortLabel, slot: 30 })

describe('fitSelectBar', () => {
  it('shows everything before the bar has a width', () => {
    expect(fitSelectBar(sizes(0), 7)).toEqual({ shown: 7, short: false })
  })

  it('shows every action when they all fit', () => {
    expect(fitSelectBar(sizes(60 + 80 + 7 * 30), 7)).toEqual({ shown: 7, short: false })
  })

  it('folds the actions that do not fit behind the more button', () => {
    // one short of fitting: six slots remain, one goes to the more button.
    expect(fitSelectBar(sizes(60 + 80 + 7 * 30 - 1), 7)).toEqual({ shown: 5, short: false })
  })

  it('keeps the full label while two actions stay inline', () => {
    expect(fitSelectBar(sizes(60 + 80 + 3 * 30), 7)).toEqual({ shown: 2, short: false })
  })

  it('drops the label to the number before fewer than two actions stay inline', () => {
    expect(fitSelectBar(sizes(60 + 80 + 3 * 30 - 1), 7)).toEqual({ shown: 3, short: true })
  })

  it('shows every action with the short label when that is enough', () => {
    expect(fitSelectBar(sizes(60 + 20 + 7 * 30, 300), 7)).toEqual({ shown: 7, short: true })
  })

  it('leaves only the more button at the narrowest', () => {
    expect(fitSelectBar(sizes(60 + 20 + 30), 7)).toEqual({ shown: 0, short: true })
    expect(fitSelectBar(sizes(10), 7)).toEqual({ shown: 0, short: true })
  })

  it('never shortens a label that is turned off', () => {
    expect(fitSelectBar(sizes(60 + 2 * 30, 0, 0), 7)).toEqual({ shown: 1, short: false })
  })
})
