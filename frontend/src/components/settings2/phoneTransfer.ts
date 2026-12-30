// phoneTransfer.ts is the logic of the "Set up on your phone" dialog: which
// mailboxes can go, whether the codes may be made yet, and the timing of the
// codes on screen.

import type { Account } from '../../lib/types'

/** How long each QR code of a sequence stays on screen, in milliseconds. */
export const frameMs = 1200

/** transferable returns the mailboxes a phone can take over: those with a server. */
export function transferable(accounts: Account[]): Account[] {
  return accounts.filter((a) => !a.local)
}

/** What the dialog has before the codes are made. */
export interface TransferChoice {
  /** The chosen mailboxes. */
  ids: number[]
  /** The explicit yes to showing passwords as codes. */
  confirmed: boolean
  /** Whether the app lock's passphrase has to be typed. */
  needsPassphrase: boolean
  passphrase: string
}

/** canCreate reports whether the codes may be asked for. */
export function canCreate(c: TransferChoice): boolean {
  return c.ids.length > 0 && c.confirmed && (!c.needsPassphrase || c.passphrase !== '')
}

/** nextFrame returns which code of count to show after index. */
export function nextFrame(index: number, count: number): number {
  return count <= 1 ? 0 : (index + 1) % count
}

/** secondsLeft returns the whole seconds until expiresAt (RFC 3339), never below zero. */
export function secondsLeft(expiresAt: string, now: number): number {
  const end = Date.parse(expiresAt)
  if (Number.isNaN(end)) {
    return 0
  }
  return Math.max(0, Math.ceil((end - now) / 1000))
}

/** clock formats seconds as m:ss. */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}
