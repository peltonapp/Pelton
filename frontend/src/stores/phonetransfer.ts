// phonetransfer.ts says whether the dialog that shows mailboxes as codes for
// the phone app is open. The settings page, the command palette and the
// mailbox wizard all open the same one.

import { writable } from 'svelte/store'

/** The "Set up on your phone" dialog is showing. */
export const phoneTransferOpen = writable(false)

/** Opens the dialog that shows mailboxes as codes for the phone app. */
export function openPhoneTransfer(): void {
  phoneTransferOpen.set(true)
}
