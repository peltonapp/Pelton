import { describe, expect, it } from 'vitest'
import { countedSteps, transferFraction, transferLabel, welcomeSteps } from './welcome'

describe('the transfer progress', () => {
  it('counts failures as handled, so the bar still reaches the end', () => {
    expect(transferFraction({ added: 1, total: 4, failed: [], done: false })).toBe(0.25)
    expect(transferFraction({ added: 2, total: 4, failed: ['a@b.c', 'd@e.f'], done: true })).toBe(1)
    expect(transferFraction({ added: 0, total: 0, failed: [], done: false })).toBe(0)
  })

  it('fills the label from its template', () => {
    const p = { added: 2, total: 5, failed: [], done: false }
    expect(transferLabel('{added} of {total} mailboxes added', p)).toBe('2 of 5 mailboxes added')
  })
})

describe('welcomeSteps', () => {
  it('asks only what a phone needs, notifications included the first time', () => {
    expect(welcomeSteps(false)).toEqual(['language', 'theme', 'mailbox', 'notifications', 'done'])
  })

  it('puts the legal notice first while it is owed', () => {
    expect(welcomeSteps(true)[0]).toBe('legal')
  })

  it('skips notifications once the phone has been asked', () => {
    expect(welcomeSteps(false, 'rerun', false)).toEqual(['language', 'theme', 'mailbox', 'done'])
    expect(welcomeSteps(false, 'first', false)).toEqual(['language', 'theme', 'mailbox', 'done'])
  })

  it('is the notice alone after the terms changed', () => {
    expect(welcomeSteps(true, 'legal')).toEqual(['legal'])
  })

  it('counts every step but the closing one', () => {
    expect(countedSteps(welcomeSteps(true))).toBe(5)
  })
})
