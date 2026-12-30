import { afterEach, describe, expect, it } from 'vitest'
import { applyTheme, resolveTheme } from './theme'
import { contrastRatio } from './accent'
import { BASE_TOKENS, TEXT_TOKENS } from './legible'

const oledSurfaces = ['#000000', '#0d0d0f', '#17171a']

describe('oled theme', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-oled')
    document.documentElement.removeAttribute('data-theme')
  })

  it('resolves to dark', () => {
    expect(resolveTheme('oled')).toBe('dark')
  })

  it('sets data-theme dark and data-oled, and clears data-oled for every other choice', () => {
    const root = document.documentElement
    applyTheme('oled')
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.hasAttribute('data-oled')).toBe(true)
    for (const pref of ['dark', 'light'] as const) {
      applyTheme(pref)
      expect(root.getAttribute('data-theme')).toBe(pref)
      expect(root.hasAttribute('data-oled')).toBe(false)
    }
  })

  it('keeps the dark text tokens at 4.5:1 on the black surfaces', () => {
    for (const fg of ['text-primary', ...TEXT_TOKENS]) {
      for (const s of oledSurfaces) {
        expect(contrastRatio(BASE_TOKENS.dark[fg], s), `${fg} on ${s}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
