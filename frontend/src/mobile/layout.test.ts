import { describe, expect, it } from 'vitest'
import { fullFrom, layoutFor, splitFrom } from './layout'

describe('layoutFor', () => {
  it('stacks screens on a phone', () => {
    expect(layoutFor(390)).toBe('stack')
    expect(layoutFor(splitFrom - 1)).toBe('stack')
  })

  it('puts the list beside the reader on a tablet or a wide landscape phone', () => {
    expect(layoutFor(splitFrom)).toBe('split')
    expect(layoutFor(932)).toBe('split')
  })

  it('keeps the mailboxes beside them on the widest screens', () => {
    expect(layoutFor(fullFrom)).toBe('full')
    expect(layoutFor(1366)).toBe('full')
  })
})
