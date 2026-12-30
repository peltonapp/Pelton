// the icon of each What's new entry, by entry id.

import projects from '@phosphor-icons/core/assets/duotone/kanban-duotone.svg?raw'
import notes from '@phosphor-icons/core/assets/duotone/notebook-duotone.svg?raw'
import feeds from '@phosphor-icons/core/assets/duotone/rss-duotone.svg?raw'
import chat from '@phosphor-icons/core/assets/duotone/chats-circle-duotone.svg?raw'
import history from '@phosphor-icons/core/assets/duotone/clock-counter-clockwise-duotone.svg?raw'
import rowActions from '@phosphor-icons/core/assets/duotone/hand-swipe-left-duotone.svg?raw'
import reading from '@phosphor-icons/core/assets/duotone/book-open-text-duotone.svg?raw'
import navKeys from '@phosphor-icons/core/assets/duotone/arrows-left-right-duotone.svg?raw'
import spaces from '@phosphor-icons/core/assets/duotone/squares-four-duotone.svg?raw'
import meetingPrep from '@phosphor-icons/core/assets/duotone/users-three-duotone.svg?raw'
import merge from '@phosphor-icons/core/assets/duotone/git-merge-duotone.svg?raw'
import year from '@phosphor-icons/core/assets/duotone/calendar-dots-duotone.svg?raw'
import quickCompose from '@phosphor-icons/core/assets/duotone/lightning-duotone.svg?raw'
import appLock from '@phosphor-icons/core/assets/duotone/lock-key-duotone.svg?raw'
import cleanLinks from '@phosphor-icons/core/assets/duotone/link-break-duotone.svg?raw'
import notifyActions from '@phosphor-icons/core/assets/duotone/bell-ringing-duotone.svg?raw'
import scheduling from '@phosphor-icons/core/assets/duotone/calendar-check-duotone.svg?raw'
import sendVariants from '@phosphor-icons/core/assets/duotone/paper-plane-tilt-duotone.svg?raw'
import autoEncrypt from '@phosphor-icons/core/assets/duotone/key-duotone.svg?raw'
import passport from '@phosphor-icons/core/assets/duotone/identification-card-duotone.svg?raw'
import shield from '@phosphor-icons/core/assets/duotone/shield-check-duotone.svg?raw'
import vault from '@phosphor-icons/core/assets/duotone/vault-duotone.svg?raw'
import fallback from '@phosphor-icons/core/assets/duotone/sparkle-duotone.svg?raw'

const icons: Record<string, string> = {
  projects,
  notes,
  feeds,
  chat,
  'undo-history': history,
  'row-actions': rowActions,
  reading,
  'nav-keys': navKeys,
  spaces,
  'meeting-prep': meetingPrep,
  'merge-contacts': merge,
  'year-planner': year,
  'quick-compose': quickCompose,
  'app-lock': appLock,
  'clean-links': cleanLinks,
  'notify-actions': notifyActions,
  scheduling,
  'send-variants': sendVariants,
  'auto-encrypt': autoEncrypt,
  'sender-passport': passport,
  'privacy-shield': shield,
  'mail-vault': vault,
}

/** The raw svg of an entry's icon, a sparkle for an entry without its own. */
export function whatsNewIcon(id: string): string {
  return icons[id] ?? fallback
}
