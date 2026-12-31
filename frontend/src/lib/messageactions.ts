// messageactions.ts holds the message operations that more than one surface
// runs: the message list's context menu, and the command palette. Each function
// patches the in-memory list first so the row reacts immediately, then reports
// failures as a toast rather than throwing, because every caller is a fire and
// forget menu click.
//
// Single-message actions that only ever come from a keyboard shortcut still
// live in App.svelte's dispatcher; this module is the shared subset.

import {
  setSeen,
  setFlagged,
  setFlagColor,
  deleteMessage,
  archiveMessage,
  downloadMessageOffline,
  removeOffline,
  markSpam,
  markNotSpam,
  exportMessageEml,
  exportMessagesEml,
  moveMessage,
} from './api'
import type { ArchiveUndo } from './api'
import type { MessageSummary, Folder } from './types'
import { messageList, patchInList, removeFromList, restoreToList, neighbourInList, newestFirst } from '../stores/messages'
import { prefs } from '../stores/prefs'
import { openMessageId } from '../stores/selection'
import { clearSelection } from '../stores/listselect'
import { recordDeleted, recordDeletedBatch } from '../stores/undodelete'
import { recordArchived, archivedEntry, recordArchivedBatch, type ArchivedMessage } from '../stores/undoarchive'
import { askConfirm } from '../stores/confirm'
import { isVIPAddress, addVIP, removeVIP } from '../stores/vip'
import { messageDetail } from '../stores/message'
import { recordHistory, stateKey, subjectDetail, undoEntry, undoToastTTL, type HistoryKind } from '../stores/undohistory'
import { errorMessage, goneAlready, pushAction, toastError, toastInfo, toastSuccess, withBusyToast } from '../stores/toast'
import { sidebar } from '../stores/accounts'
import { t } from './i18n'
import { get } from 'svelte/store'

// patchView carries a change into the list and into the reading pane when it
// shows the message.
function patchView(id: number, patch: Partial<MessageSummary>): void {
  patchInList(id, patch)
  messageDetail.update((s) => (s.data?.id === id ? { ...s, data: { ...s.data, ...patch } } : s))
}

// AttrSpec describes one per-message setting the history can restore: how to
// read it off a summary, how it shows in the view and how it reaches the backend.
interface AttrSpec<V> {
  domain: 'seen' | 'flag' | 'color'
  kind: HistoryKind
  read: (m: MessageSummary) => V
  patch: (v: V) => Partial<MessageSummary>
  send: (id: number, v: V) => Promise<void>
  label: (v: V) => string
}

const seenSpec: AttrSpec<boolean> = {
  domain: 'seen',
  kind: 'seen',
  read: (m) => m.seen,
  patch: (seen) => ({ seen }),
  send: setSeen,
  label: (v) => get(t)(v ? 'history.kind.read' : 'history.kind.unread'),
}

const flagSpec: AttrSpec<boolean> = {
  domain: 'flag',
  kind: 'flag',
  read: (m) => m.flagged,
  patch: (flagged) => ({ flagged }),
  send: setFlagged,
  label: (v) => get(t)(v ? 'history.kind.flagged' : 'history.kind.unflagged'),
}

const colorSpec: AttrSpec<number> = {
  domain: 'color',
  kind: 'color',
  read: (m) => m.flagColor,
  patch: (flagColor) => ({ flagColor }),
  send: setFlagColor,
  label: (v) => get(t)(v === 0 ? 'history.kind.colorCleared' : 'history.kind.color'),
}

// changeAttr sets one attribute on every item and records the ones that really
// changed as one history entry, remembering each one's earlier value so undo
// puts every message back to what it was.
async function changeAttr<V>(spec: AttrSpec<V>, items: MessageSummary[], next: V): Promise<void> {
  const changed: { item: MessageSummary; prev: V }[] = []
  await Promise.all(
    items.map(async (item) => {
      const prev = spec.read(item)
      patchView(item.id, spec.patch(next))
      try {
        await spec.send(item.id, next)
        if (prev !== next) {
          changed.push({ item, prev })
        }
      } catch (err) {
        patchView(item.id, spec.patch(prev))
        toastError(errorMessage(err))
      }
    }),
  )
  if (changed.length === 0) {
    return
  }
  const apply = async (value: (c: { prev: V }) => V): Promise<void> => {
    let failure: unknown = null
    for (const c of changed) {
      const v = value(c)
      try {
        await spec.send(c.item.id, v)
        patchView(c.item.id, spec.patch(v))
      } catch (err) {
        failure = failure ?? err
      }
    }
    if (failure !== null) {
      throw failure
    }
  }
  recordHistory({
    kind: spec.kind,
    label: spec.label(next),
    detail: subjectDetail(changed.map((c) => c.item.subject)),
    count: changed.length,
    touches: changed.map((c) => stateKey(spec.domain, c.item.id)),
    undo: () => apply((c) => c.prev),
    redo: () => apply(() => next),
  })
}

/** Marks one message read or unread. */
export function markSeen(item: MessageSummary, seen: boolean): Promise<void> {
  return changeAttr(seenSpec, [item], seen)
}

/** Marks a message read because the user opened it, if they want opening to do that. */
export function markOpened(item: MessageSummary): void {
  if (!item.seen && get(prefs).markReadOnOpen) {
    void markSeen(item, true)
  }
}

/** Flags or unflags one message. */
export function markFlagged(item: MessageSummary, flagged: boolean): Promise<void> {
  return changeAttr(flagSpec, [item], flagged)
}

/** Sets a message's color label; 0 clears it. */
export function markColor(item: MessageSummary, color: number): Promise<void> {
  return changeAttr(colorSpec, [item], color)
}

/** Stars or unstars the message's sender. */
export async function toggleSenderVIP(item: MessageSummary): Promise<void> {
  try {
    if (isVIPAddress(item.fromAddress)) {
      await removeVIP(item.fromAddress)
    } else {
      await addVIP(item.fromAddress)
    }
  } catch (err) {
    toastError(errorMessage(err))
  }
}

/** Downloads a message for offline reading, or drops the offline copy. */
export async function setOffline(item: MessageSummary, offline: boolean): Promise<void> {
  const previous = item.offline
  patchInList(item.id, { offline })
  try {
    if (offline) {
      await downloadMessageOffline(item.id)
      toastSuccess(get(t)('messageList.toast.savedOffline'))
    } else {
      await removeOffline(item.id)
    }
  } catch (err) {
    // the optimistic flag would otherwise keep claiming a download that failed
    patchInList(item.id, { offline: previous })
    toastError(errorMessage(err))
  }
}

/**
 * nextAfterLeaving picks the message the reader opens once the open message
 * leaves the list. The new design follows the afterMove preference: the older
 * or newer neighbour, falling back to the other side at either end, or null
 * for back to the list. Classic keeps its own behaviour: a delete moves on to
 * the neighbour below and anything else closes the pane.
 */
export function nextAfterLeaving(openId: number, leaving: ReadonlySet<number>, classicAdvance: boolean): number | null {
  const p = get(prefs)
  if (p.design === 'classic') {
    return classicAdvance ? neighbourInList(openId, leaving) : null
  }
  if (p.afterMove === 'list') {
    return null
  }
  const older = newestFirst() ? 'below' : 'above'
  const newer = older === 'below' ? 'above' : 'below'
  return neighbourInList(openId, leaving, p.afterMove === 'newer' ? newer : older)
}

/**
 * Takes rows out of the list after they were archived, deleted or moved, and
 * moves the reader on when it was showing one of them, so working down a
 * mailbox never goes back to an empty pane in between. alsoLeaving names the
 * rest of a batch, so the reader does not land on a row about to go as well.
 * classicAdvance keeps the classic design's delete behaviour (see
 * nextAfterLeaving).
 *
 * It removes the rows itself because the neighbour has to be read while the
 * open row is still there to have one.
 */
export function leaveList(ids: readonly number[], alsoLeaving?: ReadonlySet<number>, classicAdvance = false): void {
  const leaving = new Set([...ids, ...(alsoLeaving ?? [])])
  const open = get(openMessageId)
  const wasOpen = open !== null && ids.includes(open)
  const next = wasOpen ? nextAfterLeaving(open, leaving, classicAdvance) : null
  for (const id of ids) {
    removeFromList(id)
  }
  if (wasOpen) {
    openMessageId.set(next)
  }
}

/**
 * Drops a deleted message from the list and moves the detail pane on.
 * alsoDeleting names the rest of a batch, so a bulk delete does not land on a
 * row that is about to go as well.
 */
export function dropDeleted(id: number, alsoDeleting?: ReadonlySet<number>): void {
  leaveList([id], alsoDeleting, true)
}

/**
 * Deletes one message. Its row leaves the list and the pane moves on before
 * the delete is stored, so the next message is on screen at once; a delete
 * that fails puts the row back.
 */
export async function trashMessage(item: MessageSummary): Promise<void> {
  const row = listRow(item.id) ?? item
  dropDeleted(item.id)
  try {
    await deleteMessage(item.id)
    recordDeleted(item)
  } catch (err) {
    if (goneAlready(err)) {
      return
    }
    restoreToList(row)
    toastError(errorMessage(err))
  }
}

function listRow(id: number): MessageSummary | undefined {
  return get(messageList).data?.items.find((m) => m.id === id)
}

/**
 * Reports a failed export-on-archive copy. The archive itself succeeded, so
 * this is a warning about the copy and never a failed action: staying quiet
 * would leave the user believing a local copy exists when it does not.
 */
export function reportArchiveExport(undo: ArchiveUndo): void {
  if (undo.exportError) {
    toastError(get(t)('mailboxes.export.failed').replace('{error}', undo.exportError))
  }
}

/**
 * Moves messages to a folder of their account as one undo step. Messages
 * already in that folder are left alone. The rows leave the list at once and
 * a failure is reported as a toast.
 */
export async function moveToFolder(items: MessageSummary[], folder: Folder): Promise<void> {
  const targets = items.filter((m) => m.folderId !== folder.id)
  if (targets.length === 0) {
    return
  }
  leaveList(targets.map((m) => m.id))
  const undone: ArchivedMessage[] = []
  let failure = ''
  for (const target of targets) {
    try {
      const entry = archivedEntry(target, await moveMessage(target.id, folder.id))
      if (entry) {
        undone.push(entry)
      }
    } catch (err) {
      failure = errorMessage(err)
    }
  }
  const say = get(t)
  const entry = recordArchivedBatch(undone, { kind: 'move', label: say('history.kind.move').replace('{folder}', folder.name) })
  if (failure !== '') {
    toastError(failure)
    return
  }
  const message =
    targets.length === 1
      ? say('detail.moveDialog.moved').replace('{folder}', folder.name)
      : say('detail.moveDialog.movedCount').replace('{n}', String(targets.length)).replace('{folder}', folder.name)
  if (entry === null) {
    toastInfo(message)
    return
  }
  pushAction('info', message, { label: say('menu.undo'), run: () => void undoEntry(entry) }, undoToastTTL)
}

/** Archives one message, recording it for undo and moving the reader on if it was open. */
export async function archive(item: MessageSummary): Promise<void> {
  try {
    const undo = await archiveMessage(item.id)
    reportArchiveExport(undo)
    recordArchived(item, undo)
    leaveList([item.id])
  } catch (err) {
    toastError(errorMessage(err))
  }
}

/**
 * Where a message stands for the spam marks: 'spam' when it sits in its
 * account's spam folder, 'markable' when that account has one to move it to,
 * and 'none' when it has no spam folder at all, so there is nothing to offer.
 */
export function spamState(item: MessageSummary): 'spam' | 'markable' | 'none' {
  const folders = get(sidebar).data?.foldersByAccount[item.accountId] ?? []
  if (folders.find((f) => f.id === item.folderId)?.role === 'junk') {
    return 'spam'
  }
  return folders.some((f) => f.role === 'junk') ? 'markable' : 'none'
}

/**
 * Marks a message as spam, or rescues it when it already is, recording the move
 * for undo and closing it if it was open. Rescue sends it back to the folder it
 * was marked from, or to the inbox for mail the server filtered. Resolves to
 * whether the message moved.
 */
export async function toggleSpam(item: MessageSummary): Promise<boolean> {
  const state = spamState(item)
  if (state === 'none') {
    toastError(get(t)('spam.noFolder'))
    return false
  }
  try {
    const undo = state === 'spam' ? await markNotSpam(item.id) : await markSpam(item.id)
    recordArchived(item, undo, { kind: 'spam', label: get(t)(state === 'spam' ? 'history.kind.notSpam' : 'history.kind.spam') })
    leaveList([item.id])
    toastSuccess(get(t)(state === 'spam' ? 'spam.toast.notSpam' : 'spam.toast.marked'))
    return true
  } catch (err) {
    toastError(errorMessage(err))
    return false
  }
}

// --- bulk variants ---
//
// These clear the multi-selection up front: the rows are about to change or
// disappear, and leaving them selected would let a second action run against a
// set the user can no longer see.

/** Marks every given message read or unread. */
export async function bulkMarkSeen(items: MessageSummary[], seen: boolean): Promise<void> {
  clearSelection()
  await changeAttr(seenSpec, items, seen)
}

/** Flags or unflags every given message. */
export async function bulkMarkFlagged(items: MessageSummary[], flagged: boolean): Promise<void> {
  clearSelection()
  await changeAttr(flagSpec, items, flagged)
}

/** Sets the same color label on every given message. */
export async function bulkMarkColor(items: MessageSummary[], color: number): Promise<void> {
  clearSelection()
  await changeAttr(colorSpec, items, color)
}

/** Downloads every given message for offline reading, or drops the copies. */
export async function bulkSetOffline(items: MessageSummary[], offline: boolean): Promise<void> {
  clearSelection()
  await Promise.all(items.map((item) => setOffline(item, offline)))
}

/**
 * Deletes every given message, after asking when it is more than one. The
 * question lives here rather than at each button, so the menu, the toolbar, a
 * shortcut and the command palette all ask it.
 *
 * Sequential rather than parallel: each delete mutates the list, and the server
 * is happier with a queue than with fifty concurrent stores. The whole batch is
 * one undo step, so one press brings all of them back. ask false skips the
 * question, for a delete of one conversation chosen as a whole.
 */
export async function bulkTrash(items: MessageSummary[], ask = true): Promise<void> {
  if (ask && items.length > 1 && !(await confirmBulkDelete(items.length))) {
    return
  }
  clearSelection()
  const rows = items.map((item) => listRow(item.id) ?? item)
  leaveList(
    items.map((m) => m.id),
    undefined,
    true,
  )
  const deleted: MessageSummary[] = []
  for (const [i, item] of items.entries()) {
    try {
      await deleteMessage(item.id)
      deleted.push(item)
    } catch (err) {
      if (goneAlready(err)) {
        continue
      }
      restoreToList(rows[i])
      toastError(errorMessage(err))
    }
  }
  recordDeletedBatch(deleted)
}

// confirmBulkDelete asks before a delete that covers more than one message.
// Deleting one stays instant: it is a single row, visibly gone, and undo is a
// keypress away.
function confirmBulkDelete(count: number): Promise<boolean> {
  const label = get(t)
  return askConfirm({
    title: label('messageList.bulk.deleteConfirmTitle').replace('{n}', String(count)),
    body: label('messageList.bulk.deleteConfirmBody'),
    confirmLabel: label('messageList.bulk.deleteConfirmAction').replace('{n}', String(count)),
    danger: true,
  })
}

/**
 * Exports messages as .eml files: one asks for a file name, several ask for a
 * folder. The dialogs and the work run in the backend; a cancelled dialog does
 * nothing and any failure is reported as a toast.
 */
export async function exportEml(ids: number[]): Promise<void> {
  if (ids.length === 0) {
    return
  }
  try {
    if (ids.length === 1) {
      const path = await withBusyToast(get(t)('export.working'), () => exportMessageEml(ids[0]))
      if (path) {
        toastSuccess(get(t)('export.eml.done'))
      }
      return
    }
    const result = await withBusyToast(get(t)('export.working'), () => exportMessagesEml(ids))
    if (!result.dir) {
      return
    }
    if (result.failed > 0) {
      const text = get(t)('export.eml.partial')
        .replace('{done}', String(result.exported))
        .replace('{failed}', String(result.failed))
      toastError(`${text} ${result.firstError}`)
      return
    }
    toastSuccess(get(t)('export.eml.doneCount').replace('{n}', String(result.exported)))
  } catch (err) {
    toastError(errorMessage(err))
  }
}

/** Archives every given message, sequentially, as one undo step. */
export async function bulkArchive(items: MessageSummary[]): Promise<void> {
  clearSelection()
  const batch = new Set(items.map((m) => m.id))
  const undone: ArchivedMessage[] = []
  for (const item of items) {
    try {
      const undo = await archiveMessage(item.id)
      reportArchiveExport(undo)
      const entry = archivedEntry(item, undo)
      if (entry) {
        undone.push(entry)
      }
      leaveList([item.id], batch)
    } catch (err) {
      toastError(errorMessage(err))
    }
  }
  recordArchivedBatch(undone)
}
