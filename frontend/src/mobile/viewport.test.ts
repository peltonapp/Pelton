import { describe, expect, it } from 'vitest'
import { fitArea, watchViewport } from './viewport'

describe('fitArea', () => {
  it('fills the window without a visual viewport', () => {
    expect(fitArea(null, 800)).toEqual({ height: 800, top: 0 })
  })

  it('shrinks to what the keyboard leaves and follows its scroll', () => {
    expect(fitArea({ height: 420.4, offsetTop: 210.6 }, 800)).toEqual({ height: 420, top: 211 })
  })

  it('falls back to the window when the visual viewport has no height', () => {
    expect(fitArea({ height: 0, offsetTop: 0 }, 800)).toEqual({ height: 800, top: 0 })
  })

  it('never places the interface above the screen', () => {
    expect(fitArea({ height: 800, offsetTop: -4 }, 800)).toEqual({ height: 800, top: 0 })
  })
})

describe('watchViewport', () => {
  it('sizes the element at once and stops on cleanup', () => {
    const el = document.createElement('div')
    const stop = watchViewport(el)
    expect(el.style.height).toBe(`${window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight}px`)
    stop()
  })

  it('moves with a keyboard the app announces', () => {
    const el = document.createElement('div')
    const stop = watchViewport(el)
    window.dispatchEvent(new CustomEvent('pelton-keyboard', { detail: { height: 300, duration: 250 } }))
    expect(el.style.height).toBe(`${window.innerHeight - 300}px`)
    expect(el.style.top).toBe('0px')
    expect(el.style.transition).toContain('175ms')
    window.dispatchEvent(new CustomEvent('pelton-keyboard', { detail: { height: 0, duration: 250 } }))
    expect(el.style.height).toBe(`${window.innerHeight}px`)
    stop()
  })
})
