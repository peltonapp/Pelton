// icons.ts gathers the outline icons the phone screens draw, from the same
// Phosphor set the rest of the interface uses, at the regular weight.

import archive from '@phosphor-icons/core/assets/regular/archive.svg?raw'
import back from '@phosphor-icons/core/assets/regular/caret-left.svg?raw'
import close from '@phosphor-icons/core/assets/regular/x.svg?raw'
import picked from '@phosphor-icons/core/assets/fill/check-circle-fill.svg?raw'
import unpicked from '@phosphor-icons/core/assets/regular/circle.svg?raw'
import run from '@phosphor-icons/core/assets/regular/cards.svg?raw'
import undo from '@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw'
import keep from '@phosphor-icons/core/assets/regular/skip-forward.svg?raw'
import done from '@phosphor-icons/core/assets/regular/check.svg?raw'
import compose from '@phosphor-icons/core/assets/regular/note-pencil.svg?raw'
import drafts from '@phosphor-icons/core/assets/regular/file.svg?raw'
import flag from '@phosphor-icons/core/assets/regular/flag.svg?raw'
import flagFilled from '@phosphor-icons/core/assets/fill/flag-fill.svg?raw'
import folder from '@phosphor-icons/core/assets/regular/folder-simple.svg?raw'
import forward from '@phosphor-icons/core/assets/regular/arrow-bend-up-right.svg?raw'
import forwardChevron from '@phosphor-icons/core/assets/regular/caret-right.svg?raw'
import settings from '@phosphor-icons/core/assets/regular/gear-six.svg?raw'
import inbox from '@phosphor-icons/core/assets/regular/tray.svg?raw'
import junk from '@phosphor-icons/core/assets/regular/warning.svg?raw'
import mailboxes from '@phosphor-icons/core/assets/regular/sidebar-simple.svg?raw'
import markRead from '@phosphor-icons/core/assets/regular/envelope-simple-open.svg?raw'
import markUnread from '@phosphor-icons/core/assets/regular/envelope-simple.svg?raw'
import move from '@phosphor-icons/core/assets/regular/folder-simple-dashed.svg?raw'
import offline from '@phosphor-icons/core/assets/regular/cloud-slash.svg?raw'
import paperclip from '@phosphor-icons/core/assets/regular/paperclip.svg?raw'
import toTop from '@phosphor-icons/core/assets/regular/arrow-line-up.svg?raw'
import toBottom from '@phosphor-icons/core/assets/regular/arrow-line-down.svg?raw'
import qrCode from '@phosphor-icons/core/assets/regular/qr-code.svg?raw'
import reply from '@phosphor-icons/core/assets/regular/arrow-bend-up-left.svg?raw'
import replyAll from '@phosphor-icons/core/assets/regular/arrow-bend-double-up-left.svg?raw'
import search from '@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw'
import sort from '@phosphor-icons/core/assets/regular/arrows-down-up.svg?raw'
import check from '@phosphor-icons/core/assets/regular/check.svg?raw'
import dot from '@phosphor-icons/core/assets/regular/dot-outline.svg?raw'
import sent from '@phosphor-icons/core/assets/regular/paper-plane-tilt.svg?raw'
import trash from '@phosphor-icons/core/assets/regular/trash.svg?raw'

/** The phone screens' icons, as raw svg for Ph. */
export const icons = {
  archive,
  back,
  close,
  compose,
  done,
  keep,
  run,
  undo,
  flag,
  flagFilled,
  folder,
  forward,
  forwardChevron,
  mailboxes,
  markRead,
  markUnread,
  move,
  offline,
  paperclip,
  toTop,
  toBottom,
  picked,
  unpicked,
  qrCode,
  reply,
  replyAll,
  search,
  sort,
  check,
  dot,
  settings,
  trash,
}

const roleIcons: Record<string, string> = {
  inbox,
  unread: markUnread,
  flagged: flag,
  sent,
  drafts,
  archive,
  junk,
  trash,
}

/** roleIcon is the icon of a folder role or a unified view key, a plain folder for any other. */
export function roleIcon(key: string): string {
  return roleIcons[key] ?? folder
}
