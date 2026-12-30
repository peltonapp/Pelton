import { describe, expect, it } from 'vitest'
import type { Account } from '../../lib/types'
import { canCreate, clock, nextFrame, secondsLeft, transferable } from './phoneTransfer'

describe('phoneTransfer', () => {
  it('offers only mailboxes with a server', () => {
    const accounts = [
      { id: 1, email: 'a@example.org', local: false },
      { id: 2, email: 'Local Folders', local: true },
    ] as Account[]
    expect(transferable(accounts).map((a) => a.id)).toEqual([1])
  })

  it('makes codes only with a mailbox, the confirmation and a needed passphrase', () => {
    const base = { ids: [1], confirmed: true, needsPassphrase: false, passphrase: '' }
    expect(canCreate(base)).toBe(true)
    expect(canCreate({ ...base, ids: [] })).toBe(false)
    expect(canCreate({ ...base, confirmed: false })).toBe(false)
    expect(canCreate({ ...base, needsPassphrase: true })).toBe(false)
    expect(canCreate({ ...base, needsPassphrase: true, passphrase: 'secret' })).toBe(true)
  })

  it('cycles through the codes of a sequence', () => {
    expect(nextFrame(0, 1)).toBe(0)
    expect(nextFrame(0, 3)).toBe(1)
    expect(nextFrame(2, 3)).toBe(0)
  })

  it('counts down to the expiry and stops at zero', () => {
    const now = Date.parse('2026-11-29T12:00:00Z')
    expect(secondsLeft('2026-11-29T12:10:00Z', now)).toBe(600)
    expect(secondsLeft('2026-11-29T11:59:00Z', now)).toBe(0)
    expect(secondsLeft('not a date', now)).toBe(0)
    expect(clock(600)).toBe('10:00')
    expect(clock(65)).toBe('1:05')
  })
})
