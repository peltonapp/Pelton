import { describe, expect, it } from 'vitest'
import { earlyMessageRead, keepsSplash, windowView, type WindowView } from './Root.svelte'
import type { LockState } from './lib/types'

const locked = { locked: true } as LockState
const unlocked = { locked: false } as LockState

describe('window startup', () => {
  it('picks the view from the query', () => {
    expect(windowView('message', 3, '')).toBe('message')
    expect(windowView('message', 0, '')).toBe('main')
    expect(windowView('compose', 0, 'tok')).toBe('compose')
    expect(windowView('compose', 0, '')).toBe('main')
    expect(windowView('outbox', 0, '')).toBe('outbox')
    expect(windowView('', 0, '')).toBe('main')
  })

  it.each<[WindowView, boolean]>([
    ['main', false],
    ['message', true],
    ['compose', true],
    ['outbox', false],
    ['quick', false],
  ])('%s keeps the splash until its content is up: %s', (view, keeps) => {
    expect(keepsSplash(view)).toBe(keeps)
  })

  it('reads the message early only in an unlocked message window', () => {
    expect(earlyMessageRead('message', unlocked)).toBe(true)
    expect(earlyMessageRead('message', null)).toBe(true)
    expect(earlyMessageRead('message', locked)).toBe(false)
    expect(earlyMessageRead('main', unlocked)).toBe(false)
    expect(earlyMessageRead('compose', unlocked)).toBe(false)
  })
})
