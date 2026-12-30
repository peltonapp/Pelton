import { describe, expect, it } from 'vitest'
import { plainText } from './hiddentext'

const ch = (...codes: number[]): string => String.fromCodePoint(...codes)
const rlo = ch(0x202e)
const zwsp = ch(0x200b)
const zwj = ch(0x200d)
const zwnj = ch(0x200c)

describe('plainText', () => {
  it('takes out a right-to-left override, so a file name reads as what it is', () => {
    expect(plainText(`invoice${rlo}fdp.exe`)).toBe('invoicefdp.exe')
  })

  it('takes out isolates and embeddings, closed or not', () => {
    expect(plainText(`${ch(0x2068)}Anna${ch(0x2069)} replied`)).toBe('Anna replied')
    expect(plainText(`${ch(0x202b)}abc`)).toBe('abc')
  })

  it('takes out invisible spaces, soft hyphens and byte order marks', () => {
    expect(plainText(`Pay${zwsp}Pal${ch(0x00ad)} Se${ch(0x2060)}cure${ch(0xfeff)}`)).toBe('PayPal Secure')
  })

  it('takes out a joiner next to a latin letter', () => {
    expect(plainText(`Pay${zwj}Pal`)).toBe('PayPal')
  })

  it('keeps joiners inside emoji and in persian text', () => {
    const family = `${ch(0x1f468)}${zwj}${ch(0x1f469)}${zwj}${ch(0x1f467)}`
    expect(plainText(family)).toBe(family)
    const persian = `می${zwnj}خواهم`
    expect(plainText(persian)).toBe(persian)
  })

  it('leaves ordinary text alone', () => {
    expect(plainText('Jürgen Müller <j@example.de>')).toBe('Jürgen Müller <j@example.de>')
    expect(plainText('مرحبا بالعالم')).toBe('مرحبا بالعالم')
  })
})
