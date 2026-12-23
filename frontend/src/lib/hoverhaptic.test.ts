import { describe, expect, it } from 'vitest'
import { hoverGapMs, hoverTaps, hoverTarget, scrollQuietMs } from './hoverhaptic'

function page(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

describe('hoverTarget', () => {
  it('finds the pressable thing around an element', () => {
    const root = page('<button id="b"><span id="s">Go</span></button><div role="option" id="o"><i id="i"></i></div><p id="p">text</p>')
    expect(hoverTarget(root.querySelector('#s'))?.id).toBe('b')
    expect(hoverTarget(root.querySelector('#i'))?.id).toBe('o')
    expect(hoverTarget(root.querySelector('#p'))).toBeNull()
    expect(hoverTarget(null)).toBeNull()
  })

  it('takes a disabled control for nothing', () => {
    const root = page('<button id="b" disabled><span id="s">Go</span></button><div role="button" aria-disabled="true" id="d"></div>')
    expect(hoverTarget(root.querySelector('#s'))).toBeNull()
    expect(hoverTarget(root.querySelector('#d'))).toBeNull()
  })
})

describe('hoverTaps', () => {
  const a = document.createElement('button')
  const b = document.createElement('button')
  const calm = { prev: a, next: b, now: 1000, lastTap: 0, lastScroll: 0, pressed: false }

  it('taps on coming onto another pressable thing', () => {
    expect(hoverTaps(calm)).toBe(true)
    expect(hoverTaps({ ...calm, prev: null })).toBe(true)
  })

  it('stays quiet within the same thing and on leaving', () => {
    expect(hoverTaps({ ...calm, next: a })).toBe(false)
    expect(hoverTaps({ ...calm, next: null })).toBe(false)
  })

  it('stays quiet while a button is held, right after a tap and while scrolling', () => {
    expect(hoverTaps({ ...calm, pressed: true })).toBe(false)
    expect(hoverTaps({ ...calm, lastTap: 1000 - hoverGapMs + 1 })).toBe(false)
    expect(hoverTaps({ ...calm, lastScroll: 1000 - scrollQuietMs + 1 })).toBe(false)
  })
})
