import { describe, expect, it } from 'vitest'
import { composeFontKey, composeFontStack, composeFonts } from './fonts'
import { withFont, withoutFont } from './mailcompose'

describe('compose fonts', () => {
  it('finds every listed font again from its stack, quoted or not', () => {
    for (const font of composeFonts) {
      expect(composeFontKey(font.stack ?? '')).toBe(font.key)
      expect(composeFontKey((font.stack ?? '').replace(/"/g, ''))).toBe(font.key)
    }
  })

  it('names an installed font by its family', () => {
    expect(composeFontStack('sys:Avenir Next')).toBe('"Avenir Next", sans-serif')
    expect(composeFontKey('"Avenir Next", sans-serif')).toBe('sys:Avenir Next')
    expect(composeFontKey('')).toBe('')
    expect(composeFontStack('')).toBeNull()
  })

  it('wraps sent html in the font and takes the wrapper off again', () => {
    const html = '<p>Hello <strong>there</strong></p>'
    const sent = withFont(html, '"Times New Roman", Times, serif')
    expect(sent).toBe(`<div style="font-family: 'Times New Roman', Times, serif">${html}</div>`)
    expect(withoutFont(sent)).toBe(html)
    expect(withFont(html, null)).toBe(html)
    expect(withFont('', 'Georgia, serif')).toBe('')
    expect(withoutFont(html)).toBe(html)
  })
})
