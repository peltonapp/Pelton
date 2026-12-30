import { afterEach, describe, expect, it } from 'vitest'
import { get } from 'svelte/store'
import { energySaving, isEnergySaving, setEnergySaving } from './energy'
import { phoneDuration } from './gesture'

describe('energy saving', () => {
  afterEach(() => setEnergySaving(false))

  it('starts off', () => {
    expect(get(energySaving)).toBe(false)
    expect(isEnergySaving()).toBe(false)
  })

  it('marks the root and stops the phone transitions while on', () => {
    expect(phoneDuration(260)).toBe(260)
    setEnergySaving(true)
    expect(get(energySaving)).toBe(true)
    expect(document.documentElement.hasAttribute('data-energy-saving')).toBe(true)
    expect(phoneDuration(260)).toBe(0)
    setEnergySaving(false)
    expect(document.documentElement.hasAttribute('data-energy-saving')).toBe(false)
  })
})
