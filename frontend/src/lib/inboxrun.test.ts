import { describe, expect, it, vi } from 'vitest'
import {
  InboxRun,
  currentItem,
  decide,
  findAgain,
  isAtEnd,
  isOver,
  leaveRun,
  noteFlag,
  noteReply,
  parseReminder,
  readLastRun,
  readReminder,
  reminderDue,
  reminderSlot,
  runCommandFor,
  runItemsFromMessages,
  runItemsFromThreads,
  runKeys,
  runProgress,
  runSets,
  runSettingKeys,
  runSummary,
  saveLastRun,
  saveReminder,
  startRun,
  swipeDecision,
  undoStep,
  upcomingItems,
  worthRemembering,
  type RunActions,
  type RunItem,
  type RunSettingsAccess,
} from './inboxrun'
import { shortcuts } from './shortcuts'
import type { MessageSummary, ThreadSummary } from './types'

function message(id: number, over: Partial<MessageSummary> = {}): MessageSummary {
  return {
    id,
    accountId: 1,
    folderId: 1,
    accountEmail: 'me@example.com',
    folderName: 'INBOX',
    subject: `Subject ${id}`,
    fromName: 'Sender',
    fromAddress: `sender${id}@example.com`,
    snippet: '',
    date: new Date(Date.UTC(2026, 11, id)).toISOString(),
    seen: false,
    flagged: false,
    hasAttachments: false,
    pgp: '',
    auth: '',
    flagColor: 0,
    offline: false,
    snoozeUntil: '',
    senderVip: false,
    smime: { status: '', signer: '', email: '', issuer: '', detail: '' },
    threadId: 0,
    answered: false,
    forwarded: false,
    ...over,
  }
}

function thread(head: MessageSummary, unreadCount: number, count = 2): ThreadSummary {
  return {
    threadId: head.id * 10,
    head,
    count,
    unreadCount,
    participants: [],
    hasAttachments: false,
    flagged: false,
    answered: false,
    forwarded: false,
    messageIds: [head.id],
  }
}

function items(n: number): RunItem[] {
  return runItemsFromMessages(Array.from({ length: n }, (_, i) => message(i + 1)))
}

function memoryStore(initial: Record<string, string> = {}): RunSettingsAccess & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    get: async (key) => (key in data ? data[key] : null),
    set: async (key, value) => {
      data[key] = value
    },
  }
}

function fakeActions(over: Partial<RunActions> = {}): RunActions & { calls: string[] } {
  const calls: string[] = []
  let token = 100
  return {
    calls,
    decide: vi.fn(async (decision, item) => {
      calls.push(`${decision}:${item.message.id}`)
      return token++
    }),
    flag: vi.fn(async (item, flagged) => {
      calls.push(`flag:${item.message.id}:${flagged}`)
      return token++
    }),
    undo: vi.fn(async (t) => {
      calls.push(`undo:${t}`)
      return true
    }),
    relocate: vi.fn(async (item) => ({ ...item, message: { ...item.message, id: item.message.id + 1000 } })),
    ...over,
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('sets', () => {
  it('splits the inbox into unread, all, and since the last run', () => {
    const list = runItemsFromMessages([message(1), message(2, { seen: true }), message(3)])
    const sets = runSets(list, Date.UTC(2026, 11, 2))
    expect(sets.map((s) => [s.key, s.items.map((i) => i.message.id)])).toEqual([
      ['unread', [1, 3]],
      ['inbox', [1, 2, 3]],
      ['since', [3]],
    ])
  })

  it('offers no since set before the first run', () => {
    expect(runSets(items(2), null).map((s) => s.key)).toEqual(['unread', 'inbox'])
  })

  it('counts a conversation once and reads its unread count', () => {
    const list = runItemsFromThreads([thread(message(1, { seen: true }), 1), thread(message(2), 0)])
    const sets = runSets([...list, list[0]], null)
    expect(sets[0].items.map((i) => i.message.id)).toEqual([1])
    expect(sets[1].items).toHaveLength(2)
  })
})

describe('state', () => {
  it('moves on with each decision and ends after the last', () => {
    let s = startRun(items(2), 0)
    expect(runProgress(s)).toEqual({ at: 1, total: 2, fraction: 0 })
    expect(upcomingItems(s, 3).map((i) => i.message.id)).toEqual([2])
    s = decide(s, 'keep', 10)
    expect(currentItem(s)?.message.id).toBe(2)
    s = decide(s, 'done', 20, 7)
    expect(isAtEnd(s)).toBe(true)
    expect(isOver(s)).toBe(true)
    expect(currentItem(s)).toBeNull()
    expect(runProgress(s)).toEqual({ at: 2, total: 2, fraction: 1 })
    expect(decide(s, 'keep', 30)).toBe(s)
  })

  it('undoes back to the mail and goes on after the end', () => {
    let s = decide(decide(startRun(items(2), 0), 'read', 1, 5), 'delete', 2, 6)
    const taken = undoStep(s)
    expect(taken?.step).toMatchObject({ kind: 'delete', index: 1, token: 6 })
    s = taken!.state
    expect(isOver(s)).toBe(false)
    expect(currentItem(s)?.message.id).toBe(2)
    expect(undoStep(startRun([], 0))).toBeNull()
  })

  it('keeps flags and replies on the mail without moving on', () => {
    let s = startRun(items(2), 0)
    s = noteFlag(s, true, 3)
    s = noteReply(noteReply(s))
    expect(currentItem(s)?.message.flagged).toBe(true)
    expect(s.position).toBe(0)
    expect(s.replied).toEqual([1])
    s = undoStep(s)!.state
    expect(currentItem(s)?.message.flagged).toBe(false)
  })

  it('sums up what was decided and how long it took', () => {
    let s = startRun(items(5), 1000)
    s = decide(s, 'done', 1100)
    s = decide(s, 'delete', 1200)
    s = noteReply(s)
    s = decide(s, 'keep', 1300)
    s = leaveRun(s, 61_000)
    expect(runSummary(s, 99_000)).toEqual({ done: 1, deleted: 1, kept: 1, read: 0, replied: 1, handled: 3, total: 5, complete: false, elapsedMs: 60_000 })
    expect(worthRemembering(s)).toBe(true)
    expect(worthRemembering(leaveRun(startRun(items(1), 0), 5))).toBe(false)
  })
})

describe('InboxRun', () => {
  it('moves on at once and runs the action behind it', async () => {
    const actions = fakeActions()
    const run = new InboxRun(items(3), actions, () => 0)
    const seen: number[] = []
    run.subscribe((s) => seen.push(s.position))
    expect(run.decide('done')).toBe(true)
    expect(run.state.position).toBe(1)
    expect(run.decide('keep')).toBe(true)
    await flush()
    expect(actions.calls).toEqual(['done:1'])
    expect(run.state.steps.map((s) => s.token)).toEqual([100, null])
    expect(seen).toContain(2)
  })

  it('undoes with the token, after the action has landed', async () => {
    let finish: (v: number) => void = () => {}
    const actions = fakeActions({ decide: vi.fn(() => new Promise<number>((r) => (finish = r))) })
    const run = new InboxRun(items(2), actions, () => 0)
    run.decide('delete')
    const undone = run.undo()
    expect(run.decide('keep')).toBe(false)
    finish(42)
    expect(await undone).toMatchObject({ reversed: true, step: { kind: 'delete', token: 42 } })
    expect(actions.undo).toHaveBeenCalledWith(42)
    expect(run.state.position).toBe(0)
  })

  it('leaves the step in place when the reversal fails', async () => {
    const run = new InboxRun(items(2), fakeActions({ undo: vi.fn(async () => false) }), () => 0)
    run.decide('read')
    await flush()
    expect(await run.undo()).toMatchObject({ reversed: false })
    expect(run.state.position).toBe(1)
    expect(run.state.steps).toHaveLength(1)
  })

  it('finds a mail again after an undone done', async () => {
    const actions = fakeActions()
    const run = new InboxRun(items(2), actions, () => 0)
    run.decide('done')
    await flush()
    await run.undo()
    expect(run.state.position).toBe(0)
    await flush()
    expect(actions.relocate).toHaveBeenCalled()
    expect(currentItem(run.state)?.message.id).toBe(1001)
    expect(run.state.moving).toEqual([])
  })

  it('marks a mail lost when it cannot be found again, and only lets it be kept', async () => {
    const run = new InboxRun(items(2), fakeActions({ relocate: vi.fn(async () => null) }), () => 0)
    run.decide('done')
    await flush()
    await run.undo()
    await flush()
    expect(run.state.lost).toEqual([0])
    expect(run.decide('done')).toBe(false)
    expect(run.toggleFlag()).toBeNull()
    expect(run.decide('keep')).toBe(true)
  })

  it('toggles the flag through the actions', async () => {
    const actions = fakeActions()
    const run = new InboxRun(items(1), actions, () => 0)
    expect(run.toggleFlag()).toBe(true)
    await flush()
    expect(actions.calls).toEqual(['flag:1:true'])
    await run.undo()
    expect(actions.undo).toHaveBeenCalledWith(100)
    expect(currentItem(run.state)?.message.flagged).toBe(false)
  })

  it('counts a sent reply, and moves on when sending archived the mail', () => {
    const run = new InboxRun(items(3), fakeActions(), () => 0)
    run.replied(false)
    expect(run.state.position).toBe(0)
    run.replied(true)
    expect(run.state.position).toBe(1)
    expect(runSummary(run.state, 0)).toMatchObject({ replied: 1, handled: 1, kept: 0, done: 0 })
  })

  it('steps back over a keep without asking the actions', async () => {
    const actions = fakeActions()
    const run = new InboxRun(items(2), actions, () => 0)
    run.decide('keep')
    expect(await run.undo()).toMatchObject({ reversed: true, step: { kind: 'keep' } })
    expect(actions.undo).not.toHaveBeenCalled()
  })
})

describe('keys', () => {
  const defaults = Object.fromEntries(shortcuts.map((s) => [s.action, s.combo]))

  function press(key: string, over: Partial<KeyboardEventInit> = {}): KeyboardEvent {
    return new KeyboardEvent('keydown', { key, ...over })
  }

  it('follows the app keys and adds its own', () => {
    const keys = runKeys(defaults)
    expect(keys.done).toEqual(['d', 'e'])
    expect(keys.delete).toEqual(['backspace', 'delete'])
    expect(keys.keep).toEqual(['j'])
    expect(keys.read).toEqual(['shift+u'])
    expect(keys.reply).toEqual(['r'])
    expect(keys.flag).toEqual(['s'])
    expect(keys.undo).toEqual(['mod+z', 'k'])
    expect(runCommandFor(press('d'), keys)).toBe('done')
    expect(runCommandFor(press('U', { shiftKey: true }), keys)).toBe('read')
    expect(runCommandFor(press('Delete'), keys)).toBe('delete')
    expect(runCommandFor(press('Escape'), keys)).toBe('leave')
    expect(runCommandFor(press('x'), keys)).toBeNull()
  })

  it('uses a mark read key the user bound and skips keys taken twice', () => {
    const keys = runKeys({ ...defaults, 'mark-read': 'm', reply: 'd', 'delete-message': 'x' })
    expect(keys.read).toEqual(['m'])
    expect(keys.reply).toEqual([])
    expect(keys.delete).toEqual(['x'])
  })
})

describe('swipe', () => {
  it('marks done toward the end, keeps or deletes toward the start', () => {
    expect(swipeDecision(200, 500, false)).toBe('done')
    expect(swipeDecision(-200, 500, false)).toBe('keep')
    expect(swipeDecision(-400, 500, false)).toBe('delete')
    expect(swipeDecision(200, 500, true)).toBe('keep')
    expect(swipeDecision(40, 500, false)).toBeNull()
  })
})

describe('findAgain', () => {
  it('matches by account, sender, subject and date', () => {
    const old = runItemsFromMessages([message(1)])[0]
    const fresh = runItemsFromMessages([message(2), { ...message(1), id: 99, fromAddress: 'SENDER1@example.com' }])
    expect(findAgain(old, fresh)?.message.id).toBe(99)
    expect(findAgain(old, fresh.slice(0, 1))).toBeNull()
  })
})

describe('last run', () => {
  it('stores when the run began', async () => {
    const store = memoryStore()
    expect(await readLastRun(store)).toBeNull()
    await saveLastRun(store, startRun([], 1234))
    expect(store.data[runSettingKeys.lastRun]).toBe('1234')
    expect(await readLastRun(store)).toBe(1234)
    expect(await readLastRun(memoryStore({ [runSettingKeys.lastRun]: 'junk' }))).toBeNull()
  })
})

describe('reminder', () => {
  it('reads what was stored and falls back to the defaults', async () => {
    expect(parseReminder('hourly', '25:00', '9')).toEqual({ every: 'off', time: '09:00', weekday: 1 })
    const store = memoryStore()
    await saveReminder(store, { every: 'weekly', time: '17:30', weekday: 5 })
    expect(await readReminder(store)).toEqual({ every: 'weekly', time: '17:30', weekday: 5 })
  })

  it('finds the latest daily and weekly time', () => {
    // Thursday 10 December 2026, 08:00 local time.
    const now = new Date(2026, 11, 10, 8, 0)
    expect(reminderSlot({ every: 'off', time: '09:00', weekday: 1 }, now)).toBeNull()
    expect(reminderSlot({ every: 'daily', time: '09:00', weekday: 1 }, now)).toEqual(new Date(2026, 11, 9, 9, 0))
    expect(reminderSlot({ every: 'daily', time: '07:30', weekday: 1 }, now)).toEqual(new Date(2026, 11, 10, 7, 30))
    expect(reminderSlot({ every: 'weekly', time: '09:00', weekday: 1 }, now)).toEqual(new Date(2026, 11, 7, 9, 0))
    expect(reminderSlot({ every: 'weekly', time: '09:00', weekday: 4 }, now)).toEqual(new Date(2026, 11, 3, 9, 0))
    expect(reminderSlot({ every: 'weekly', time: '07:00', weekday: 4 }, now)).toEqual(new Date(2026, 11, 10, 7, 0))
  })

  it('is due once the time passed with no run or suggestion after it', () => {
    const reminder = { every: 'daily' as const, time: '09:00', weekday: 1 }
    const now = new Date(2026, 11, 10, 9, 30)
    const slot = new Date(2026, 11, 10, 9, 0).getTime()
    expect(reminderDue(reminder, now, null, null)).toBe(true)
    expect(reminderDue(reminder, now, slot + 1, null)).toBe(false)
    expect(reminderDue(reminder, now, null, slot + 1)).toBe(false)
    expect(reminderDue(reminder, now, slot - 1, slot - 1)).toBe(true)
    expect(reminderDue({ ...reminder, every: 'off' }, now, null, null)).toBe(false)
  })
})
