// inboxrun.ts is the logic of the inbox run: going through a set of mail one
// at a time and deciding on each (done, delete, keep, mark read), with reply
// and flag on the side, undo for the whole run, a summary at the end and the
// time of the last run for "since last run" and the reminder.
//
// It imports no framework and no app store. The screen hands in the mail and
// the actions (RunActions), and reads the state through InboxRun.subscribe,
// which follows the store contract, so a desktop or a phone screen can sit on
// top of it.

import type { MessageSummary, ThreadSummary } from './types'
import { comboMatches, shortcuts } from './shortcuts'
import { swipeOutcome, type SwipeActions } from './swipe'

/** One mail of a run: a message, or a conversation shown by its newest message. */
export interface RunItem {
  /** The message the run shows and acts on first. */
  message: MessageSummary
  /** The conversation, when the run goes by conversation. */
  thread: ThreadSummary | null
}

/** The sets a run can go through. */
export type RunSetKey = 'unread' | 'inbox' | 'since'

/** One set a run can go through, with its mail. */
export interface RunSet {
  key: RunSetKey
  items: RunItem[]
}

/** A decision that moves the run on to the next mail. */
export type RunDecision = 'done' | 'delete' | 'keep' | 'read'

/** What one step of the run did. */
export type RunStepKind = RunDecision | 'flag' | 'reply'

/** One entry of the run's undo stack. */
export interface RunStep {
  id: number
  kind: RunStepKind
  /** The place of the mail in the run. */
  index: number
  /** The step moved the run on to the next mail. */
  advances: boolean
  /** What undoes the action, from RunActions; null when there is nothing to reverse. */
  token: number | null
  /** For a flag step, the state it set. */
  flagged?: boolean
}

/** Whether a mail of the run can be shown. */
export type RunItemStatus = 'ready' | 'moving' | 'lost'

/** The whole state of a run. */
export interface RunState {
  items: RunItem[]
  /** The place of the mail on screen; items.length once every mail is decided. */
  position: number
  /** The undo stack, oldest first. */
  steps: RunStep[]
  /** The messages a reply was sent to, by id. */
  replied: number[]
  /** Mail whose undone Done is waiting to show up in the inbox again, by place. */
  moving: number[]
  /** Mail that came back but could not be found again, by place. */
  lost: number[]
  startedAt: number
  /** Set when the run reached its end or was left. */
  endedAt: number | null
  nextStepId: number
}

/** How many of each decision a run made. */
export interface RunTally {
  done: number
  deleted: number
  kept: number
  read: number
  replied: number
}

/** What the end of a run shows. */
export interface RunSummary extends RunTally {
  /** Mail decided on. */
  handled: number
  total: number
  /** The run went through every mail of its set. */
  complete: boolean
  elapsedMs: number
}

/** runItemsFromMessages makes a run item of each message. */
export function runItemsFromMessages(list: readonly MessageSummary[]): RunItem[] {
  return list.map((message) => ({ message, thread: null }))
}

/** runItemsFromThreads makes a run item of each conversation, shown by its newest message. */
export function runItemsFromThreads(list: readonly ThreadSummary[]): RunItem[] {
  return list.map((thread) => ({ message: thread.head, thread }))
}

/** isUnread reports whether a mail, or any message of its conversation, is unread. */
export function isUnread(item: RunItem): boolean {
  return item.thread ? item.thread.unreadCount > 0 : !item.message.seen
}

/** arrivedSince reports whether a mail, or its conversation's newest message, arrived after a time in ms. */
export function arrivedSince(item: RunItem, since: number): boolean {
  const at = Date.parse(item.message.date)
  return Number.isFinite(at) && at > since
}

/**
 * runSets splits the mail of the inbox into the sets a run can go through:
 * the unread mail, all of it, and the mail since the last run when there was
 * one. A mail listed twice counts once.
 */
export function runSets(items: readonly RunItem[], lastRun: number | null): RunSet[] {
  const seen = new Set<number>()
  const unique = items.filter((item) => !seen.has(item.message.id) && seen.add(item.message.id))
  const sets: RunSet[] = [
    { key: 'unread', items: unique.filter(isUnread) },
    { key: 'inbox', items: unique },
  ]
  if (lastRun !== null) {
    sets.push({ key: 'since', items: unique.filter((item) => arrivedSince(item, lastRun)) })
  }
  return sets
}

/** startRun begins a run through the given mail. */
export function startRun(items: readonly RunItem[], now: number): RunState {
  return { items: [...items], position: 0, steps: [], replied: [], moving: [], lost: [], startedAt: now, endedAt: null, nextStepId: 1 }
}

/** currentItem is the mail on screen, or null once every mail is decided. */
export function currentItem(state: RunState): RunItem | null {
  return state.items[state.position] ?? null
}

/** upcomingItems is the next count mail after the one on screen, for loading ahead. */
export function upcomingItems(state: RunState, count: number): RunItem[] {
  return state.items.slice(state.position + 1, state.position + 1 + count)
}

/** itemStatus says whether the mail at a place can be shown. */
export function itemStatus(state: RunState, index: number): RunItemStatus {
  if (state.moving.includes(index)) {
    return 'moving'
  }
  return state.lost.includes(index) ? 'lost' : 'ready'
}

/** runProgress is the place of the mail on screen, from 1, and how far the run is. */
export function runProgress(state: RunState): { at: number; total: number; fraction: number } {
  const total = state.items.length
  const at = Math.min(state.position + 1, total)
  return { at, total, fraction: total === 0 ? 1 : Math.min(state.position, total) / total }
}

/** isAtEnd reports whether every mail of the run is decided. */
export function isAtEnd(state: RunState): boolean {
  return state.position >= state.items.length
}

/** isOver reports whether the run shows its summary: it reached the end or was left. */
export function isOver(state: RunState): boolean {
  return state.endedAt !== null
}

function push(state: RunState, step: Omit<RunStep, 'id'>): RunState {
  return { ...state, steps: [...state.steps, { ...step, id: state.nextStepId }], nextStepId: state.nextStepId + 1 }
}

/**
 * decide records a decision on the mail on screen and moves on to the next
 * one; the run ends after the last. The token undoes the action; it can be
 * attached later with settleStep. Nothing happens once every mail is decided.
 * A reply moves on the same way when sending it also archived the mail.
 */
export function decide(state: RunState, decision: RunDecision | 'reply', now: number, token: number | null = null): RunState {
  if (isAtEnd(state) || isOver(state)) {
    return state
  }
  const next = push(state, { kind: decision, index: state.position, advances: true, token })
  const position = state.position + 1
  return { ...next, position, endedAt: position >= state.items.length ? now : null }
}

/**
 * noteFlag records that the mail on screen was flagged or unflagged. It does
 * not move on, and undo sets the flag back.
 */
export function noteFlag(state: RunState, flagged: boolean, token: number | null = null): RunState {
  const item = currentItem(state)
  if (!item || isOver(state)) {
    return state
  }
  const next = push(state, { kind: 'flag', index: state.position, advances: false, token, flagged })
  return withFlag(next, state.position, flagged)
}

function withFlag(state: RunState, index: number, flagged: boolean): RunState {
  const items = state.items.map((item, i) => (i === index ? { ...item, message: { ...item.message, flagged } } : item))
  return { ...state, items }
}

/** noteReply records that a reply to the mail on screen was sent. It does not move on. */
export function noteReply(state: RunState): RunState {
  const item = currentItem(state)
  if (!item || state.replied.includes(item.message.id)) {
    return state
  }
  return { ...state, replied: [...state.replied, item.message.id] }
}

/**
 * settleStep attaches the token of an action that finished after its step
 * was recorded.
 */
export function settleStep(state: RunState, stepId: number, token: number | null): RunState {
  return { ...state, steps: state.steps.map((s) => (s.id === stepId ? { ...s, token } : s)) }
}

/** lastStep is the step undo would take back, or null. */
export function lastStep(state: RunState): RunStep | null {
  return state.steps[state.steps.length - 1] ?? null
}

/**
 * undoStep takes the last step off the stack and goes back to its mail. The
 * reversal itself is the caller's, with the step's token. A run that had
 * ended goes on again.
 */
export function undoStep(state: RunState): { state: RunState; step: RunStep } | null {
  const step = lastStep(state)
  if (!step) {
    return null
  }
  let next: RunState = { ...state, steps: state.steps.slice(0, -1), position: step.index, endedAt: null }
  if (step.kind === 'flag') {
    next = withFlag(next, step.index, !step.flagged)
  }
  return { state: next, step }
}

/** leaveRun ends the run before its end, so its summary shows. */
export function leaveRun(state: RunState, now: number): RunState {
  return isOver(state) ? state : { ...state, endedAt: now }
}

/** markMoving notes that the mail at a place waits to show up in the inbox again. */
export function markMoving(state: RunState, index: number): RunState {
  return { ...state, moving: [...state.moving.filter((i) => i !== index), index], lost: state.lost.filter((i) => i !== index) }
}

/**
 * replaceItem puts the mail at a place back once it was found again, or
 * marks it lost when it was not.
 */
export function replaceItem(state: RunState, index: number, item: RunItem | null): RunState {
  const moving = state.moving.filter((i) => i !== index)
  if (!item) {
    return { ...state, moving, lost: [...state.lost.filter((i) => i !== index), index] }
  }
  const items = state.items.map((old, i) => (i === index ? item : old))
  return { ...state, items, moving, lost: state.lost.filter((i) => i !== index) }
}

/** runTally counts the decisions on the stack and the replies sent. */
export function runTally(state: RunState): RunTally {
  const count = (kind: RunStepKind) => state.steps.filter((s) => s.kind === kind).length
  return { done: count('done'), deleted: count('delete'), kept: count('keep'), read: count('read'), replied: state.replied.length }
}

/** runSummary is what the end of the run shows, timed up to now while it has not ended. */
export function runSummary(state: RunState, now: number): RunSummary {
  const handled = state.steps.filter((s) => s.advances).length
  return {
    ...runTally(state),
    handled,
    total: state.items.length,
    complete: isAtEnd(state),
    elapsedMs: Math.max(0, (state.endedAt ?? now) - state.startedAt),
  }
}

/** worthRemembering reports whether a run counts as the last run: it decided something or went through its set. */
export function worthRemembering(state: RunState): boolean {
  return state.steps.some((s) => s.advances) || (isAtEnd(state) && state.items.length > 0)
}

/** sameMail reports whether two summaries are the same mail, by what survives a move between folders. */
export function sameMail(a: MessageSummary, b: MessageSummary): boolean {
  return (
    a.accountId === b.accountId &&
    a.fromAddress.toLowerCase() === b.fromAddress.toLowerCase() &&
    a.subject === b.subject &&
    Date.parse(a.date) === Date.parse(b.date)
  )
}

/**
 * findAgain looks for a mail among fresh candidates after it was moved back
 * and got new ids: the same message, or a conversation holding it.
 */
export function findAgain(item: RunItem, candidates: readonly RunItem[]): RunItem | null {
  return candidates.find((c) => sameMail(c.message, item.message)) ?? null
}

// --- actions ---

/** What a run needs from the app to act on mail. Each action resolves to what undoes it, or null. */
export interface RunActions {
  /** Carries out done, delete or mark read on a mail. */
  decide(decision: Exclude<RunDecision, 'keep'>, item: RunItem): Promise<number | null>
  /** Flags or unflags a mail. */
  flag(item: RunItem, flagged: boolean): Promise<number | null>
  /** Reverses an action by its token, and reports whether it did. */
  undo(token: number): Promise<boolean>
  /** Finds a mail again once an undone Done brought it back with new ids. */
  relocate(item: RunItem): Promise<RunItem | null>
}

/** What came of an undo, for the screen to say. */
export interface RunUndone {
  step: RunStep
  /** The action was reversed, or there was nothing to reverse. */
  reversed: boolean
}

/**
 * InboxRun holds one run and carries out its decisions. A decision moves on
 * at once and its action runs behind it, so the next mail is on screen
 * without waiting; undo waits for the action it takes back.
 *
 * It follows the store contract (subscribe), so a Svelte screen reads it
 * with $run.
 */
export class InboxRun {
  private value: RunState
  private readonly listeners = new Set<(state: RunState) => void>()
  private readonly pending = new Map<number, Promise<unknown>>()
  private undoing: Promise<RunUndone | null> | null = null

  constructor(
    items: readonly RunItem[],
    private readonly actions: RunActions,
    private readonly clock: () => number = Date.now,
  ) {
    this.value = startRun(items, clock())
  }

  /** The state now. */
  get state(): RunState {
    return this.value
  }

  /** Calls fn with the state now and on every change; returns the unsubscribe. */
  subscribe(fn: (state: RunState) => void): () => void {
    this.listeners.add(fn)
    fn(this.value)
    return () => this.listeners.delete(fn)
  }

  private set(next: RunState): void {
    if (next === this.value) {
      return
    }
    this.value = next
    for (const fn of this.listeners) {
      fn(next)
    }
  }

  // track runs an action behind its step and attaches its token when it lands.
  private track(stepId: number, work: Promise<number | null>): void {
    const done = work
      .catch(() => null)
      .then((token) => {
        this.set(settleStep(this.value, stepId, token))
      })
      .finally(() => this.pending.delete(stepId))
    this.pending.set(stepId, done)
  }

  /**
   * Decides on the mail on screen and moves on. Returns false when there was
   * nothing to decide, or while an undo is under way. A mail that cannot be
   * shown can only be kept.
   */
  decide(decision: RunDecision): boolean {
    const item = currentItem(this.value)
    if (!item || isOver(this.value) || this.undoing) {
      return false
    }
    if (decision !== 'keep' && itemStatus(this.value, this.value.position) !== 'ready') {
      return false
    }
    const stepId = this.value.nextStepId
    this.set(decide(this.value, decision, this.clock()))
    if (decision !== 'keep') {
      this.track(stepId, this.actions.decide(decision, item))
    }
    return true
  }

  /** Flags the mail on screen, or takes its flag away. Returns the new state of the flag, or null. */
  toggleFlag(): boolean | null {
    const item = currentItem(this.value)
    if (!item || isOver(this.value) || this.undoing || itemStatus(this.value, this.value.position) !== 'ready') {
      return null
    }
    const flagged = !item.message.flagged
    const stepId = this.value.nextStepId
    this.set(noteFlag(this.value, flagged))
    this.track(stepId, this.actions.flag(item, flagged))
    return flagged
  }

  /**
   * Records a reply sent to the mail on screen. moveOn goes on to the next
   * mail, for a reply whose sending also archived it.
   */
  replied(moveOn: boolean): void {
    if (isOver(this.value) || this.undoing) {
      return
    }
    const next = noteReply(this.value)
    this.set(moveOn ? decide(next, 'reply', this.clock()) : next)
  }

  /** Ends the run early; its summary shows. */
  leave(): void {
    this.set(leaveRun(this.value, this.clock()))
  }

  /** Whether an action of the run is still on its way. */
  get busy(): boolean {
    return this.pending.size > 0
  }

  /**
   * Takes back the last step: waits for its action, reverses it and goes back
   * to its mail. A step whose reversal failed stays on the stack. A Done that
   * was taken back gave the mail new ids, so the run looks for it again.
   */
  undo(): Promise<RunUndone | null> {
    this.undoing ??= this.undoLast().finally(() => (this.undoing = null))
    return this.undoing
  }

  private async undoLast(): Promise<RunUndone | null> {
    const step = lastStep(this.value)
    if (!step) {
      return null
    }
    await this.pending.get(step.id)
    const settled = this.value.steps.find((s) => s.id === step.id) ?? step
    if (settled.token !== null) {
      let ok = false
      try {
        ok = await this.actions.undo(settled.token)
      } catch {
        ok = false
      }
      if (!ok) {
        return { step: settled, reversed: false }
      }
    }
    const taken = undoStep(this.value)
    if (!taken) {
      return null
    }
    let next = taken.state
    if (settled.kind === 'done' && settled.token !== null) {
      next = markMoving(next, settled.index)
      this.set(next)
      void this.findAgain(settled.index)
    } else {
      this.set(next)
    }
    return { step: settled, reversed: true }
  }

  private async findAgain(index: number): Promise<void> {
    const item = this.value.items[index]
    let found: RunItem | null = null
    try {
      found = item ? await this.actions.relocate(item) : null
    } catch {
      found = null
    }
    this.set(replaceItem(this.value, index, found))
  }
}

// --- keys and swipes ---

/** What a key can ask of a run. */
export type RunCommand = RunDecision | 'reply' | 'flag' | 'undo' | 'leave'

/** The keys of each command, as combos; the first one is shown on its button. */
export type RunKeys = Record<Exclude<RunCommand, 'leave'>, string[]>

// the keys a run adds to the app's own: j moves on and k goes back, the way
// they move through the list, and Shift+U marks read while the mark read
// action has no key of its own.
const runOwnKeys = { keep: ['j'], undo: ['k'], read: 'shift+u' }

/**
 * runKeys maps each command to its keys, from the app's bindings: done and
 * archive mark a mail done, and delete, mark read, reply, flag and undo keep
 * their keys. A key taken by an earlier command is left out of a later one.
 */
export function runKeys(bindings: Record<string, string>): RunKeys {
  const deleteDefault = shortcuts.find((s) => s.action === 'delete-message')
  const deleteKeys = [bindings['delete-message'] ?? '']
  if (deleteDefault?.alt && deleteKeys[0] === deleteDefault.combo) {
    deleteKeys.push(deleteDefault.alt)
  }
  const wanted: [keyof RunKeys, string[]][] = [
    ['done', [bindings.done ?? '', bindings.archive ?? '']],
    ['delete', deleteKeys],
    ['keep', runOwnKeys.keep],
    ['read', [bindings['mark-read'] || runOwnKeys.read]],
    ['reply', [bindings.reply ?? '']],
    ['flag', [bindings.flag ?? '']],
    ['undo', [bindings.undo ?? '', ...runOwnKeys.undo]],
  ]
  const taken = new Set<string>()
  const out = {} as RunKeys
  for (const [command, combos] of wanted) {
    out[command] = combos.filter((c) => c !== '' && !taken.has(c))
    for (const c of out[command]) {
      taken.add(c)
    }
  }
  return out
}

/** runCommandFor is the command a key press asks for, or null. Escape leaves. */
export function runCommandFor(event: KeyboardEvent, keys: RunKeys): RunCommand | null {
  if (event.key === 'Escape' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    return 'leave'
  }
  for (const command of Object.keys(keys) as (keyof RunKeys)[]) {
    if (keys[command].some((combo) => comboMatches(event, combo))) {
      return command
    }
  }
  return null
}

/**
 * What a swipe of the card does, named for a left to right interface: toward
 * the end marks done, toward the start keeps, and a long pull toward the
 * start deletes.
 */
export const runSwipeActions: SwipeActions = { rightShort: 'done', rightLong: 'done', leftShort: 'keep', leftLong: 'delete' }

/** swipeDecision is the decision a card let go at offset would make, or null below the threshold. */
export function swipeDecision(offset: number, width: number, rtl: boolean): RunDecision | null {
  const outcome = swipeOutcome(offset, width, runSwipeActions, rtl)
  return outcome.stage === 'none' ? null : (outcome.action as RunDecision)
}

// --- last run and reminder ---

/** Reads and writes the settings a run keeps; the app's settings table on desktop. */
export interface RunSettingsAccess {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
}

/** The settings keys a run keeps. */
export const runSettingKeys = {
  lastRun: 'inbox_run_last',
  reminder: 'inbox_run_reminder',
  reminderTime: 'inbox_run_reminder_time',
  reminderDay: 'inbox_run_reminder_day',
  prompted: 'inbox_run_prompted',
} as const

function readTime(raw: string | null): number | null {
  const n = raw === null ? NaN : Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** readLastRun is when the last run began, in ms, or null when there was none. */
export async function readLastRun(store: RunSettingsAccess): Promise<number | null> {
  return readTime(await store.get(runSettingKeys.lastRun))
}

/**
 * saveLastRun remembers a run as the last one, by the time it began: what
 * arrived after that is what "since the last run" brings.
 */
export function saveLastRun(store: RunSettingsAccess, state: RunState): Promise<void> {
  return store.set(runSettingKeys.lastRun, String(state.startedAt))
}

/** How often the reminder suggests a run. */
export type ReminderEvery = 'off' | 'daily' | 'weekly'

/** When the reminder suggests a run. */
export interface RunReminder {
  every: ReminderEvery
  /** The time of day, HH:MM. */
  time: string
  /** The day of the week for a weekly reminder, 0 for Sunday. */
  weekday: number
}

/** The reminder until it is set: off, at nine on Mondays when turned on. */
export const defaultReminder: RunReminder = { every: 'off', time: '09:00', weekday: 1 }

function parseClock(time: string): [number, number] | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!m) {
    return null
  }
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? [h, min] : null
}

/** parseReminder reads the stored reminder settings, falling back to the defaults. */
export function parseReminder(every: string | null, time: string | null, weekday: string | null): RunReminder {
  const day = Number(weekday)
  return {
    every: every === 'daily' || every === 'weekly' ? every : 'off',
    time: time !== null && parseClock(time) ? time : defaultReminder.time,
    weekday: weekday !== null && Number.isInteger(day) && day >= 0 && day <= 6 ? day : defaultReminder.weekday,
  }
}

/** readReminder reads the reminder settings. */
export async function readReminder(store: RunSettingsAccess): Promise<RunReminder> {
  const [every, time, day] = await Promise.all([
    store.get(runSettingKeys.reminder),
    store.get(runSettingKeys.reminderTime),
    store.get(runSettingKeys.reminderDay),
  ])
  return parseReminder(every, time, day)
}

/** saveReminder stores the reminder settings. */
export async function saveReminder(store: RunSettingsAccess, reminder: RunReminder): Promise<void> {
  await Promise.all([
    store.set(runSettingKeys.reminder, reminder.every),
    store.set(runSettingKeys.reminderTime, reminder.time),
    store.set(runSettingKeys.reminderDay, String(reminder.weekday)),
  ])
}

/**
 * reminderSlot is the latest moment at or before now the reminder was set
 * for, in local time, or null while it is off.
 */
export function reminderSlot(reminder: RunReminder, now: Date): Date | null {
  const clock = parseClock(reminder.time)
  if (reminder.every === 'off' || !clock) {
    return null
  }
  const slot = new Date(now)
  slot.setHours(clock[0], clock[1], 0, 0)
  if (reminder.every === 'daily') {
    if (slot > now) {
      slot.setDate(slot.getDate() - 1)
    }
    return slot
  }
  slot.setDate(slot.getDate() - ((slot.getDay() - reminder.weekday + 7) % 7))
  if (slot > now) {
    slot.setDate(slot.getDate() - 7)
  }
  return slot
}

/**
 * reminderDue reports whether to suggest a run now: the latest reminder time
 * has passed, and neither a run nor a suggestion came after it.
 */
export function reminderDue(reminder: RunReminder, now: Date, lastRun: number | null, lastPrompt: number | null): boolean {
  const slot = reminderSlot(reminder, now)
  if (!slot) {
    return false
  }
  const at = slot.getTime()
  return (lastRun ?? 0) < at && (lastPrompt ?? 0) < at
}

/** readPrompted is when the reminder last suggested a run, or null. */
export async function readPrompted(store: RunSettingsAccess): Promise<number | null> {
  return readTime(await store.get(runSettingKeys.prompted))
}

/** savePrompted remembers that the reminder suggested a run now. */
export function savePrompted(store: RunSettingsAccess, now: number): Promise<void> {
  return store.set(runSettingKeys.prompted, String(now))
}
