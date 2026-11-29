import { describe, expect, it } from 'vitest'
import { countedSteps, welcomeSteps } from './welcome'

describe('welcomeSteps', () => {
  it('asks only what a phone needs, notifications included the first time', () => {
    expect(welcomeSteps(false)).toEqual(['language', 'theme', 'mailbox', 'notifications', 'done'])
  })

  it('puts the legal notice first while it is owed', () => {
    expect(welcomeSteps(true)[0]).toBe('legal')
  })

  it('skips notifications when run again', () => {
    expect(welcomeSteps(false, 'rerun')).toEqual(['language', 'theme', 'mailbox', 'done'])
  })

  it('is the notice alone after the terms changed', () => {
    expect(welcomeSteps(true, 'legal')).toEqual(['legal'])
  })

  it('counts every step but the closing one', () => {
    expect(countedSteps(welcomeSteps(true))).toBe(5)
  })
})
