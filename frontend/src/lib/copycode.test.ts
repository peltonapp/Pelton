import { describe, expect, it } from 'vitest'
import { groupCode } from './copycode'

describe('groupCode', () => {
  it('splits a code into groups that read at a glance', () => {
    expect(groupCode('482913')).toBe('482 913')
    expect(groupCode('12345678')).toBe('1234 5678')
    expect(groupCode('123456789')).toBe('123 456 789')
    expect(groupCode('1234567')).toBe('1234 567')
    expect(groupCode('AB12CD')).toBe('AB1 2CD')
  })

  it('leaves short codes and codes with their own separators alone', () => {
    expect(groupCode('4829')).toBe('4829')
    expect(groupCode('G-482913')).toBe('G-482913')
  })
})
