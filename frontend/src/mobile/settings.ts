// settings.ts decides which of the desktop's settings the phone shows. The
// pages themselves are the desktop's own (components/settings2/pages); the
// phone lists only the ones that mean something without windows, a keyboard
// or a file system to pick from, and hides the single settings inside them
// that do not.

import { settingsPages2, pageExists, type SettingsPage } from '../lib/settings2'

// pages a phone has a use for, in the desktop's order.
const phonePageKeys = new Set([
  'general',
  'theme',
  'motion',
  'list',
  'reading',
  'composing',
  'signatures',
  'notifications',
  'accounts',
  'vacation',
  'filters',
  'privacy',
  'encryption',
  'sync',
  'about',
])

/** The settings pages the phone lists, in the desktop's order. */
export const phonePages: SettingsPage[] = settingsPages2.filter((p) => phonePageKeys.has(p.key) && pageExists(p.key))

/**
 * The single settings (by the id their row carries) the phone hides: windows,
 * the tray and the dock, keyboard and pointer behaviour, the desktop list's
 * layout, which the phone's rows do not follow, and anything that opens a
 * folder or installs something on the computer.
 */
export const phoneHiddenSettings: ReadonlySet<string> = new Set([
  'language-custom',
  'restore-tabs',
  'start-hidden',
  'close-action',
  'trackpad-haptics',
  'trackpad-haptics-hover',
  'themes',
  'density',
  'interface-scale',
  'window-material',
  'empty-image',
  'empty-fullscreen',
  'hand-cursor',
  'swipe-left-short',
  'swipe-right-short',
  'avatar-placement',
  'row-template',
  'preview-summaries',
  'snippet',
  'preview-lines',
  'flag-highlight',
  'split-inbox',
  'split-tabs',
  'date-time',
  'multi-select',
  'selected-count',
  'select-all-scope',
  'select-all-unified',
  'row-actions',
  'row-action-list',
  'mailbox-badge',
  'pgp-status',
  'auth-status',
  'open-on-arrow',
  'sender-panel',
  'project-suggestions',
  'remember-save-dir',
  'compose-open-in',
  'smooth-caret',
  'vim-editor',
  'quick-compose',
  'quick-compose-shortcut',
  'toast-position',
  'app-lock-now',
  'privacy-report',
  'unread-badge',
  'log-folder',
  'about-updates',
  'about-check-now',
  'about-default-mail',
  'about-diagnostics',
])

/**
 * trimSettings hides the rows of a rendered settings page that the phone
 * leaves out, and then any group of rows left with nothing to show. Run it
 * again whenever the page changes, since rows come and go with other settings.
 */
export function trimSettings(root: ParentNode, hidden: ReadonlySet<string> = phoneHiddenSettings): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-setting]')) {
    if (hidden.has(el.dataset.setting ?? '')) {
      el.hidden = true
    }
  }
  for (const group of root.querySelectorAll<HTMLElement>('section.group')) {
    const box = group.querySelector<HTMLElement>(':scope > .box')
    if (!box || box.children.length === 0) {
      continue
    }
    const shown = [...box.children].some((child) => !(child as HTMLElement).hidden)
    if (!shown) {
      group.hidden = true
    }
  }
}
