import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { closeLayer, layers, openLayer, popLayer, pushLayer, resetNav, topLayer, watchHistory, withoutLayer } from './nav'

describe('layer stack', () => {
  it('pushes a layer on top and moves one already open there', () => {
    expect(pushLayer([], 'reader')).toEqual(['reader'])
    expect(pushLayer(['reader', 'drawer'], 'reader')).toEqual(['drawer', 'reader'])
  })

  it('pops the top layer', () => {
    expect(popLayer(['reader', 'compose'])).toEqual(['reader'])
    expect(popLayer([])).toEqual([])
  })

  it('drops a layer wherever it sits', () => {
    expect(withoutLayer(['search', 'reader', 'compose'], 'reader')).toEqual(['search', 'compose'])
  })

  it('names the top layer, or null over the bare list', () => {
    expect(topLayer(['search', 'reader'])).toBe('reader')
    expect(topLayer([])).toBeNull()
  })
})

describe('history', () => {
  let stop: () => void = () => {}
  let back: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetNav()
    back = vi.spyOn(history, 'back').mockImplementation(() => {})
  })

  afterEach(() => {
    stop()
    back.mockRestore()
    resetNav()
  })

  it('adds one history entry per layer opened', () => {
    const push = vi.spyOn(history, 'pushState')
    openLayer('reader')
    openLayer('reader')
    openLayer('drawer')
    expect(get(layers)).toEqual(['reader', 'drawer'])
    expect(push).toHaveBeenCalledTimes(2)
    push.mockRestore()
  })

  it('consumes the history entry of a layer closed from the app', () => {
    openLayer('reader')
    closeLayer('reader')
    expect(get(layers)).toEqual([])
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('closes the top layer on the system back', () => {
    const onBack = vi.fn(() => true)
    stop = watchHistory(onBack)
    openLayer('search')
    openLayer('reader')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onBack).toHaveBeenCalledWith('reader')
    expect(get(layers)).toEqual(['search'])
  })

  it('keeps a layer whose handler refuses to close', () => {
    stop = watchHistory(() => false)
    openLayer('compose')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(get(layers)).toEqual(['compose'])
  })

  it('ignores the pop it caused itself', () => {
    const onBack = vi.fn(() => true)
    stop = watchHistory(onBack)
    openLayer('search')
    openLayer('reader')
    closeLayer('reader')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onBack).not.toHaveBeenCalled()
    expect(get(layers)).toEqual(['search'])
  })
})
