// open.ts opens a message on the phone the way the desktop list does: it
// becomes the open message and, when the setting asks for it, is marked read
// at once in the list and then on the server.

import { get } from 'svelte/store'
import { openMessage } from '../stores/selection'
import { patchInList } from '../stores/messages'
import { prefs } from '../stores/prefs'
import { errorMessage, toastError } from '../stores/toast'
import { setSeen } from '../lib/api'
import type { MessageSummary } from '../lib/types'

/** openAndMark opens a message and marks it read if it was unread and the setting says to. */
export async function openAndMark(item: Pick<MessageSummary, 'id' | 'seen'>): Promise<void> {
  openMessage(item.id)
  if (item.seen || !get(prefs).markReadOnOpen) {
    return
  }
  patchInList(item.id, { seen: true })
  try {
    await setSeen(item.id, true)
  } catch (err) {
    toastError(errorMessage(err))
  }
}
