import { describe, expect, it } from 'vitest'
import { chromeToken, isDark, parseColor } from './chrome'

describe('parseColor', () => {
  it('reads rgb, rgba, hex and color(srgb) forms', () => {
    expect(parseColor('rgb(246, 246, 247)')).toEqual({ r: 246, g: 246, b: 247 })
    expect(parseColor('rgba(26, 28, 31, 1)')).toEqual({ r: 26, g: 28, b: 31 })
    expect(parseColor('rgb(26 28 31)')).toEqual({ r: 26, g: 28, b: 31 })
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseColor('#1a1c1f')).toEqual({ r: 26, g: 28, b: 31 })
    expect(parseColor('color(srgb 1 0.5 0)')).toEqual({ r: 255, g: 128, b: 0 })
  })

  it('gives null for anything else', () => {
    expect(parseColor('transparent')).toBeNull()
    expect(parseColor('')).toBeNull()
  })
})

describe('isDark', () => {
  it('tells the light and dark surfaces apart', () => {
    expect(isDark({ r: 255, g: 255, b: 255 })).toBe(false)
    expect(isDark({ r: 246, g: 246, b: 247 })).toBe(false)
    expect(isDark({ r: 26, g: 28, b: 31 })).toBe(true)
  })
})

describe('chromeToken', () => {
  it('follows the surface of the screen on top', () => {
    expect(chromeToken(null, false)).toBe('--surface-raised')
    expect(chromeToken('reader', false)).toBe('--surface-raised')
    expect(chromeToken('drawer', false)).toBe('--surface-sunken')
    expect(chromeToken('settingsPage', false)).toBe('--surface-sunken')
    expect(chromeToken(null, true)).toBe('--surface-base')
  })
})
