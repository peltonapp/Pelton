// prefs.ts is the single store for user preferences (theme, accent, density and
// the per-row technical-info toggles). it loads them from the backend on startup,
// applies them to the dom, and persists every change back through the settings
// bindings. nothing here uses localStorage: the backend settings table is the
// source of truth.

import { writable } from 'svelte/store'
import type { QuickComposeStatus, UIPrefs, ThemePref, DensityPref, EditorMode, ViewsPlacement, CloseAction, LogLevel, SelectAllScope, SearchKind, SearchSortPref, DesignPref, LayoutMode, NavStyle, RailSide, PaneStyle, AvatarPlacement, ContactsView, ComposeOpenIn, ReaderWidth, AfterMove, AfterReplySend, FollowUpInterval, ProjectsView, NoteEditorMode, ChatNotifyMode, HtmlColors, AutoconfigLookup, KeySources } from '../lib/types'
import { getUIPrefs, setSetting, SettingKeys, systemColorScheme, setWindowTheme, getThemeApply, setQuickCompose, enableAutoEncrypt } from '../lib/api'
import { applyTheme, applyDensity, applyUnreadEmphasis,applyAccent, applyScale, applyReduceMotion, applyHandCursor, setThemeSchedule, applyUIFont, applyMonoFont, applyCorners, applyDesign, watchSystemTheme, setSystemSchemeOverride, resolveTheme } from '../theme/theme'
import { applyUserTheme } from '../theme/usertheme'
import { uiFontStack, monoFontStack } from '../lib/fonts'
import { setLocale } from '../lib/i18n'
import { refreshWindowFrame } from './windowframe'
import { SYNC_PARALLEL_DEFAULT, clampSyncParallel } from '../lib/syncparallel'

// defaults match the backend defaults so the ui renders sanely even before the
// first load resolves.
const defaults: UIPrefs = {
  theme: 'system',
  accent: '#465AF2',
  density: 'medium',
  showMailboxBadge: true,
  showDateTime: true,
  showPgp: true,
  showAuth: true,
  toastPosition: 'bottom-right',
  paneLocked: false,
  sidebarWidth: 264,
  listWidth: 380,
  sendDelaySeconds: 0,
  flagHighlight: 'flag',
  unreadEmphasis: false,
  rememberSaveDir: true,
  showShortcutHints: true,
  trackpadHaptics: true,
  trackpadHapticsHover: false,
  coachHints: true,
  coachHold: true,
  showTips: true,
  harvestAddresses: true,
  showAccountEmail: false,
  alwaysLoadImages: false,
  blockTrackingPixels: false,
  avatarSource: 'bimi_gravatar',
  avatarStyle: 'initials',
  multiSelectEnabled: true,
  showSelectedCount: true,
  selectAllScope: 'offer',
  selectAllUnified: false,
  searchSortText: 'auto',
  searchSortDated: 'auto',
  searchSortFiltered: 'auto',
  sidebarIndentGuides: false,
  rowTemplate: 'relaxed',
  rowShowAvatar: true,
  rowShowSnippet: true,
  previewLines: 1,
  uiScale: '1',
  messageFontSize: 14,
  showFlaggedCount: true,
  viewsPlacement: 'hidden',
  flagColorSync: false,
  showOfflineIndicator: true,
  showUnsyncedFolder: true,
  restoreTabs: false,
  paletteProfiles: false,
  swipeEnabled: true,
  swipeLeftAction: 'delete',
  swipeRightAction: 'unread',
  swipeLeftShort: 'archive',
  swipeRightShort: 'read',
  rowActions: true,
  rowActionList: 'archive,delete,done,snooze,pin',
  htmlColors: 'auto',
  composeVimMode: false,
  downloadIncludeAttachments: true,
  appVimMode: false,
  language: 'en',
  lowPowerMode: false,
  autoSyncIntervalSeconds: 900,
  defaultEditorMode: 'plaintext',
  composeAutocomplete: true,
  composeChips: true,
  composeMarkdown: false,
  smoothCaret: true,
  updateCheckFrequency: 'off',
  emptyStateImage: '',
  emptyStateFullscreen: false,
  cornerStyle: 'default',
  design: 'new',
  layoutMode: 'columns',
  navStyle: 'rail',
  railSide: 'left',
  railPins: '',
  spaceOrder: '',
  hiddenSpaces: '',
  paneStyle: 'hybrid',
  avatarPlacement: 'inline',
  contactsView: 'panes',
  listHeight: 320,
  nativeTitlebar: false,
  quickFilterBar: false,
  composeOpenIn: 'window',
  threadedList: true,
  afterMove: 'older',
  afterReplySend: 'nothing',
  replyQuoteHtml: true,
  sendRemindAfter: 'threeDays',
  warnMissingAttachment: true,
  warnEmptySubject: true,
  splitInbox: false,
  splitTabs: 'important,newsletters,notifications',
  splitActive: '',
  readerWidth: 'full',
  senderPanel: false,
  mailDates: true,
  myDayPanel: false,
  projectsView: 'grid',
  projectSuggestions: true,
  feedsRefreshMinutes: 30,
  feedsKeepDays: 90,
  feedsKeepCount: 500,
  feedsLoadImages: false,
  feedsMarkReadOnScroll: false,
  themeId: '',
  menuBarInApp: false,
  menuBarNativeMinimal: false,
  menuBarIcons: false,
  windowMaterial: false,
  ocrLanguages: '',
  timeFormat: 'auto',
  reduceMotion: false,
  handCursor: false,
  unreadBadge: true,
  themeDarkStart: '19:00',
  themeDarkEnd: '07:00',
  bodyFont: 'system',
  composeFont: '',
  senderFonts: true,
  uiFont: 'default',
  monoFont: 'default',
  notifyNewMail: false,
  notifyActionArchive: true,
  notifyActionMarkRead: true,
  notifyActionReply: true,
  notifyCodes: true,
  cleanLinks: false,
  privacyCounters: true,
  unsubscribeGraceDays: 10,
  autoconfigLookup: 'ask',
  verboseSync: false,
  syncProgressBar: true,
  statusClock: true,
  statusUnread: true,
  chatEnabled: false,
  autoEncrypt: false,
  chatSendReceipts: true,
  chatSendTyping: true,
  chatNotify: 'mentions',
  chatMarkdown: true,
  markReadOnOpen: true,
  openOnArrow: false,
  signatureAboveQuote: false,
  closeAction: 'background',
  startHidden: false,
  quickCompose: false,
  quickComposeShortcut: '',
  appLock: false,
  appLockIdleMinutes: 5,
  appLockOnLaunch: true,
  appLockHideNotifications: true,
  syncMessageLimit: 100,
  syncAutoBackfill: true,
  syncMaxParallel: SYNC_PARALLEL_DEFAULT,
  syncFullReconcileDays: 7,
  startupSelection: 'view:inbox',
  logToFile: false,
  logLevel: 'info',
  logMessageMetadata: false,
  crashLogs: false,
  notesVault: '',
  notesDailyFolder: 'Daily',
  notesDailyFormat: 'YYYY-MM-DD',
  notesDailyTemplate: '',
  notesTemplatesFolder: 'Templates',
  notesAttachmentsFolder: 'Attachments',
  notesProjectsFolder: 'Projects',
  notesEditorMode: 'live',
  notesLineWidth: 'medium',
}

export const prefs = writable<UIPrefs>(defaults)

// syncWindowChrome matches the native window chrome (the Windows caption bar) to
// the resolved theme so it does not stay light under a dark ui.
function syncWindowChrome(pref: ThemePref): void {
  setWindowTheme(resolveTheme(pref) === 'dark')
}

// applyAll pushes the current preferences onto the document.
function applyAll(p: UIPrefs): void {
  setThemeSchedule(p.themeDarkStart, p.themeDarkEnd)
  applyTheme(p.theme as ThemePref)
  syncWindowChrome(p.theme as ThemePref)
  applyDensity(p.density as DensityPref)
  applyUnreadEmphasis(p.unreadEmphasis)
  applyAccent(p.accent)
  applyScale(p.uiScale)
  applyReduceMotion(p.reduceMotion)
  applyHandCursor(p.handCursor)
  applyUIFont(uiFontStack(p.uiFont))
  applyMonoFont(monoFontStack(p.monoFont))
  applyCorners(p.cornerStyle)
  applyDesign(p.design, p.paneStyle)
  setLocale(p.language)
}

// initPrefs loads preferences, applies them, and keeps the theme in sync with
// the os while in system mode. call once at startup.
export async function initPrefs(): Promise<void> {
  // the scheme is read while the prefs are, since neither waits on the other.
  const schemeRead = systemColorScheme()
  schemeRead.catch(() => undefined)
  const loaded = await getUIPrefs()
  prefs.set(loaded)

  // on Linux the css prefers-color-scheme query never reports the desktop dark
  // preference, so resolve it natively first; elsewhere this returns "" and the
  // media query is used. done before applyAll so the first paint is correct.
  try {
    const scheme = await schemeRead
    if (scheme === 'dark' || scheme === 'light') {
      setSystemSchemeOverride(scheme)
    }
  } catch {
    // fall back to the media query
  }

  applyAll(loaded)
  void refreshWindowFrame()

  // a persisted custom theme applies after the base prefs so its base wins.
  // a missing or broken theme folder falls back to the default silently; the
  // stored selection stays, so reinstalling the theme brings it back.
  if (loaded.themeId) {
    try {
      applyUserTheme(await getThemeApply(loaded.themeId))
    } catch {
      applyUserTheme(null)
    }
  }

  watchSystemTheme(() => {
    let current: UIPrefs = defaults
    prefs.subscribe((p) => (current = p))()
    // a custom theme pins its own base; the os scheme only matters without one.
    if (current.theme === 'system' && !current.themeId) {
      applyTheme('system')
      syncWindowChrome('system')
    }
  })

  // the schedule mode flips at its window bounds without any external event:
  // re-evaluate once a minute and when the window regains focus (a timer that
  // slept through os suspend fires late, so the focus check covers wake).
  const reapplySchedule = (): void => {
    let current: UIPrefs = defaults
    prefs.subscribe((p) => (current = p))()
    if (current.theme === 'schedule' && !current.themeId) {
      applyTheme('schedule')
      syncWindowChrome('schedule')
    }
  }
  setInterval(reapplySchedule, 60_000)
  window.addEventListener('focus', reapplySchedule)
}

// the setters below update the store, apply the change immediately, and persist
// it. they are fire-and-forget for persistence; a failed write only means the
// choice will not survive a restart, not that the ui should block.

export function setTheme(theme: ThemePref): void {
  prefs.update((p) => ({ ...p, theme }))
  applyTheme(theme)
  syncWindowChrome(theme)
  void setSetting(SettingKeys.theme, theme)
}

// setThemeId activates an installed custom theme ('' returns to the built-in
// default). It loads and applies the theme before persisting, so a broken
// theme folder surfaces as a rejection here instead of a half-applied ui.
export async function setThemeId(themeId: string): Promise<void> {
  if (themeId) {
    applyUserTheme(await getThemeApply(themeId))
    syncWindowChrome(themeIdBase())
  } else {
    applyUserTheme(null)
    let current: UIPrefs = defaults
    prefs.subscribe((p) => (current = p))()
    applyTheme(current.theme as ThemePref)
    syncWindowChrome(current.theme as ThemePref)
  }
  prefs.update((p) => ({ ...p, themeId }))
  void setSetting(SettingKeys.themeId, themeId)
}

// themeIdBase reads the base the injected theme pinned on the root element,
// so the native window chrome can follow it.
function themeIdBase(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

// setCornerStyle picks the corner radius look and applies it immediately.
export function setCornerStyle(value: string): void {
  prefs.update((p) => ({ ...p, cornerStyle: value }))
  applyCorners(value)
  void setSetting(SettingKeys.cornerStyle, value)
}

/** Switches between the redesign and the classic interface. */
export function setDesign(design: DesignPref): void {
  let pane: PaneStyle = defaults.paneStyle
  prefs.update((p) => {
    pane = p.paneStyle
    return { ...p, design }
  })
  applyDesign(design, pane)
  void setSetting(SettingKeys.design, design).then(refreshWindowFrame)
}

/** Arranges the mail panes side by side or with the list above the reader. */
export function setLayoutMode(layoutMode: LayoutMode): void {
  prefs.update((p) => ({ ...p, layoutMode }))
  void setSetting(SettingKeys.layoutMode, layoutMode)
}

/** Places the Mail/Contacts/Calendar switcher. */
export function setNavStyle(navStyle: NavStyle): void {
  prefs.update((p) => ({ ...p, navStyle }))
  void setSetting(SettingKeys.navStyle, navStyle)
}

/** The ids of the views pinned to the rail, in display order. */
export function railPinIds(railPins: string): string[] {
  return railPins === '' ? [] : railPins.split(',')
}

/** Pins a view to the rail, or takes it off again. */
export function toggleRailPin(id: string): void {
  prefs.update((p) => {
    const ids = railPinIds(p.railPins)
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
    const railPins = next.join(',')
    void setSetting(SettingKeys.railPins, railPins)
    return { ...p, railPins }
  })
}

/** Stores the order of the spaces in the navigation, as a comma list of keys. */
export function setSpaceOrder(spaceOrder: string): void {
  prefs.update((p) => ({ ...p, spaceOrder }))
  void setSetting(SettingKeys.spaceOrder, spaceOrder)
}

/** Stores the spaces left out of the navigation, as a comma list of keys. */
export function setHiddenSpaces(hiddenSpaces: string): void {
  prefs.update((p) => ({ ...p, hiddenSpaces }))
  void setSetting(SettingKeys.hiddenSpaces, hiddenSpaces)
}

/** Moves the rail to the left or right window edge. */
export function setRailSide(railSide: RailSide): void {
  prefs.update((p) => ({ ...p, railSide }))
  void setSetting(SettingKeys.railSide, railSide)
}

/** Picks how the panes are drawn in the new design. */
export function setPaneStyle(paneStyle: PaneStyle): void {
  let design: DesignPref = defaults.design
  prefs.update((p) => {
    design = p.design
    return { ...p, paneStyle }
  })
  applyDesign(design, paneStyle)
  void setSetting(SettingKeys.paneStyle, paneStyle)
}

/** Puts the sender picture in its own column, inline, or hides it. */
export function setAvatarPlacement(avatarPlacement: AvatarPlacement): void {
  prefs.update((p) => ({ ...p, avatarPlacement }))
  void setSetting(SettingKeys.avatarPlacement, avatarPlacement)
}

/** Persists the message list height of the stacked layout. */
export function setListHeight(listHeight: number): void {
  prefs.update((p) => ({ ...p, listHeight }))
  void setSetting(SettingKeys.listHeight, String(Math.round(listHeight)))
}

/** Chooses between the integrated title bar and the operating system's. */
export function setNativeTitlebar(nativeTitlebar: boolean): void {
  prefs.update((p) => ({ ...p, nativeTitlebar }))
  void setSetting(SettingKeys.nativeTitlebar, String(nativeTitlebar)).then(refreshWindowFrame)
}

/** Shows or hides the quick filter bar above the message list. */
export function setQuickFilterBar(quickFilterBar: boolean): void {
  prefs.update((p) => ({ ...p, quickFilterBar }))
  void setSetting(SettingKeys.quickFilterBar, String(quickFilterBar))
}

/** Chooses between the list with a detail pane and the card grid in Contacts. */
export function setContactsView(contactsView: ContactsView): void {
  prefs.update((p) => ({ ...p, contactsView }))
  void setSetting(SettingKeys.contactsView, contactsView)
}

/** Picks where a new message, reply or forward opens in the new design. */
export function setComposeOpenIn(composeOpenIn: ComposeOpenIn): void {
  prefs.update((p) => ({ ...p, composeOpenIn }))
  void setSetting(SettingKeys.composeOpenIn, composeOpenIn)
}

/** Groups the message list into conversations, or lists every message. */
export function setThreadedList(threadedList: boolean): void {
  prefs.update((p) => ({ ...p, threadedList }))
  void setSetting(SettingKeys.threadedList, String(threadedList))
}

/** Picks what the reader opens after the open message is archived, deleted or moved. */
export function setAfterMove(afterMove: AfterMove): void {
  prefs.update((p) => ({ ...p, afterMove }))
  void setSetting(SettingKeys.afterMove, afterMove)
}

/** Picks what plain Send does with the conversation a reply answered. */
export function setAfterReplySend(afterReplySend: AfterReplySend): void {
  prefs.update((p) => ({ ...p, afterReplySend }))
  void setSetting(SettingKeys.afterReplySend, afterReplySend)
}

/** Picks whether a reply quotes an html mail with its formatting. */
export function setReplyQuoteHtml(value: boolean): void {
  prefs.update((p) => ({ ...p, replyQuoteHtml: value }))
  void setSetting(SettingKeys.replyQuoteHtml, String(value))
}

/** Picks when Send and remind sets its reminder. */
export function setSendRemindAfter(sendRemindAfter: FollowUpInterval): void {
  prefs.update((p) => ({ ...p, sendRemindAfter }))
  void setSetting(SettingKeys.sendRemindAfter, sendRemindAfter)
}

/** Turns the missing attachment check before sending on or off. */
export function setWarnMissingAttachment(warnMissingAttachment: boolean): void {
  prefs.update((p) => ({ ...p, warnMissingAttachment }))
  void setSetting(SettingKeys.warnMissingAttachment, String(warnMissingAttachment))
}

/** Turns the empty subject check before sending on or off. */
export function setWarnEmptySubject(warnEmptySubject: boolean): void {
  prefs.update((p) => ({ ...p, warnEmptySubject }))
  void setSetting(SettingKeys.warnEmptySubject, String(warnEmptySubject))
}

/** Turns the split inbox on or off. */
export function setSplitInbox(splitInbox: boolean): void {
  prefs.update((p) => ({ ...p, splitInbox }))
  void setSetting(SettingKeys.splitInbox, String(splitInbox))
}

/** Stores the split inbox tab order, comma separated, without the catch-all. */
export function setSplitTabs(splitTabs: string): void {
  prefs.update((p) => ({ ...p, splitTabs }))
  void setSetting(SettingKeys.splitTabs, splitTabs)
}

/** Remembers the split inbox tab last shown. */
export function setSplitActive(splitActive: string): void {
  prefs.update((p) => ({ ...p, splitActive }))
  void setSetting(SettingKeys.splitActive, splitActive)
}

/** Picks how wide the reading column runs in the new design. */
export function setReaderWidth(readerWidth: ReaderWidth): void {
  prefs.update((p) => ({ ...p, readerWidth }))
  void setSetting(SettingKeys.readerWidth, readerWidth)
}

/** Shows or hides the sender panel beside the reader in the new design. */
export function setSenderPanel(senderPanel: boolean): void {
  prefs.update((p) => ({ ...p, senderPanel }))
  void setSetting(SettingKeys.senderPanel, String(senderPanel))
}

/** Turns the marking of dates in an open mail on or off. */
export function setMailDates(mailDates: boolean): void {
  prefs.update((p) => ({ ...p, mailDates }))
  void setSetting(SettingKeys.mailDates, String(mailDates))
}

/** Shows or hides the My Day panel beside the mail surface. */
export function setMyDayPanel(myDayPanel: boolean): void {
  prefs.update((p) => ({ ...p, myDayPanel }))
  void setSetting(SettingKeys.myDayPanel, String(myDayPanel))
}

/** Lists projects as a grid of tiles or as rows. */
export function setProjectsView(projectsView: ProjectsView): void {
  prefs.update((p) => ({ ...p, projectsView }))
  void setSetting(SettingKeys.projectsView, projectsView)
}

/** Turns the reader's "add to project" suggestions on or off. */
export function setProjectSuggestions(projectSuggestions: boolean): void {
  prefs.update((p) => ({ ...p, projectSuggestions }))
  void setSetting(SettingKeys.projectSuggestions, String(projectSuggestions))
}

/** The Feeds preferences a setter takes, by name. */
export type FeedPrefs = Pick<UIPrefs, 'feedsRefreshMinutes' | 'feedsKeepDays' | 'feedsKeepCount' | 'feedsLoadImages' | 'feedsMarkReadOnScroll'>

/** Saves one Feeds preference: refresh interval, retention, images or mark on scroll. */
export function setFeedPref<K extends keyof FeedPrefs>(key: K, value: FeedPrefs[K]): void {
  prefs.update((p) => ({ ...p, [key]: value }))
  void setSetting(SettingKeys[key], String(value))
}

/** Turns the gliding caret of the compose editor on or off. */
export function setSmoothCaret(smoothCaret: boolean): void {
  prefs.update((p) => ({ ...p, smoothCaret }))
  void setSetting(SettingKeys.smoothCaret, String(smoothCaret))
}

/** Turns Markdown conversion in the compose editor on or off. */
export function setComposeMarkdown(composeMarkdown: boolean): void {
  prefs.update((p) => ({ ...p, composeMarkdown }))
  void setSetting(SettingKeys.composeMarkdown, String(composeMarkdown))
}

export function setDensity(density: DensityPref): void {
  prefs.update((p) => ({ ...p, density }))
  applyDensity(density)
  void setSetting(SettingKeys.density, density)
}

// setUIScale zooms the whole interface and persists the multiplier.
export function setUIScale(scale: string): void {
  prefs.update((p) => ({ ...p, uiScale: scale }))
  applyScale(scale)
  void setSetting(SettingKeys.uiScale, scale)
}

// setMessageFontSize sets the base font size (px) for rendered email content.
export function setMessageFontSize(size: number): void {
  prefs.update((p) => ({ ...p, messageFontSize: size }))
  void setSetting(SettingKeys.messageFontSize, String(size))
}

// setShowFlaggedCount toggles the count and bold styling on the sidebar Flagged
// view (the entry itself always stays).
export function setShowFlaggedCount(value: boolean): void {
  prefs.update((p) => ({ ...p, showFlaggedCount: value }))
  void setSetting(SettingKeys.showFlaggedCount, String(value))
}

// setViewsPlacement controls how saved Views are surfaced: hidden, sidebar or tab.
export function setViewsPlacement(value: ViewsPlacement): void {
  prefs.update((p) => ({ ...p, viewsPlacement: value }))
  void setSetting(SettingKeys.viewsPlacement, value)
}

// setFlagColorSync toggles pushing color labels to the server as imap keywords.
export function setFlagColorSync(value: boolean): void {
  prefs.update((p) => ({ ...p, flagColorSync: value }))
  void setSetting(SettingKeys.flagColorSync, String(value))
}

// setNotifyNewMail toggles native OS notifications for new inbox mail. VIP
// senders still notify when this is off.
export function setNotifyNewMail(value: boolean): void {
  prefs.update((p) => ({ ...p, notifyNewMail: value }))
  void setSetting(SettingKeys.notifyNewMail, String(value))
}

/** The buttons a new-mail notification can carry. */
export type NotifyAction = 'archive' | 'markRead' | 'reply'

const notifyActionKeys = {
  archive: ['notifyActionArchive', SettingKeys.notifyActionArchive],
  markRead: ['notifyActionMarkRead', SettingKeys.notifyActionMarkRead],
  reply: ['notifyActionReply', SettingKeys.notifyActionReply],
} as const

// setNotifyAction shows or hides one button on new-mail notifications.
export function setNotifyAction(action: NotifyAction, value: boolean): void {
  const [field, key] = notifyActionKeys[action]
  prefs.update((p) => ({ ...p, [field]: value }))
  void setSetting(key, String(value))
}

// setNotifyCodes turns the notification for a fresh one-time code on or off.
export function setNotifyCodes(value: boolean): void {
  prefs.update((p) => ({ ...p, notifyCodes: value }))
  void setSetting(SettingKeys.notifyCodes, String(value))
}

// setCleanLinks turns tracking and redirect cleaning of opened links on or off.
export function setCleanLinks(value: boolean): void {
  prefs.update((p) => ({ ...p, cleanLinks: value }))
  void setSetting(SettingKeys.cleanLinks, String(value))
}

/** Turns the tracking report's counters on or off. */
export function setPrivacyCounters(value: boolean): void {
  prefs.update((p) => ({ ...p, privacyCounters: value }))
  void setSetting(SettingKeys.privacyCounters, String(value))
}

/** Sets how many days after an unsubscribe mail may still come. */
export function setUnsubscribeGraceDays(days: number): void {
  prefs.update((p) => ({ ...p, unsubscribeGraceDays: days }))
  void setSetting(SettingKeys.unsubscribeGraceDays, String(days))
}

/**
 * Sets whether the add-mailbox wizard may look up a typed address's domain.
 * Resolves once stored, since the backend refuses lookups until it is.
 */
export function setAutoconfigLookup(value: AutoconfigLookup): Promise<void> {
  prefs.update((p) => ({ ...p, autoconfigLookup: value }))
  return setSetting(SettingKeys.autoconfigLookup, value)
}

// setShowOfflineIndicator toggles the little downloaded badge on pinned messages.
export function setShowOfflineIndicator(value: boolean): void {
  prefs.update((p) => ({ ...p, showOfflineIndicator: value }))
  void setSetting(SettingKeys.showOfflineIndicator, String(value))
}

// setShowUnsyncedFolder toggles the marker on folders excluded from sync.
export function setShowUnsyncedFolder(value: boolean): void {
  prefs.update((p) => ({ ...p, showUnsyncedFolder: value }))
  void setSetting(SettingKeys.showUnsyncedFolder, String(value))
}

// setRestoreTabs toggles bringing the reading-pane tabs back at launch.
export function setRestoreTabs(value: boolean): void {
  prefs.update((p) => ({ ...p, restoreTabs: value }))
  void setSetting(SettingKeys.restoreTabs, String(value))
}

// setPaletteProfiles toggles listing profiles directly in the command palette.
export function setPaletteProfiles(value: boolean): void {
  prefs.update((p) => ({ ...p, paletteProfiles: value }))
  void setSetting(SettingKeys.paletteProfiles, String(value))
}

// setSwipeEnabled toggles trackpad swipe gestures on message rows.
export function setSwipeEnabled(value: boolean): void {
  prefs.update((p) => ({ ...p, swipeEnabled: value }))
  void setSetting(SettingKeys.swipeEnabled, String(value))
}

// the settings key each kind of search remembers its sort order under (#404).
const searchSortKeys: Record<SearchKind, string> = {
  text: SettingKeys.searchSortText,
  dated: SettingKeys.searchSortDated,
  filtered: SettingKeys.searchSortFiltered,
}

// setSearchSort remembers a sort order for one kind of search. Picking an order
// while looking at a date range is a statement about date ranges, so it is
// stored against that kind rather than becoming the order for every search.
export function setSearchSort(kind: SearchKind, pref: SearchSortPref): void {
  prefs.update((p) => {
    if (kind === 'text') {
      return { ...p, searchSortText: pref }
    }
    if (kind === 'dated') {
      return { ...p, searchSortDated: pref }
    }
    return { ...p, searchSortFiltered: pref }
  })
  void setSetting(searchSortKeys[kind], pref)
}

// searchSortPref reads back what a kind of search is set to.
export function searchSortPref(p: UIPrefs, kind: SearchKind): SearchSortPref {
  if (kind === 'text') {
    return p.searchSortText
  }
  return kind === 'dated' ? p.searchSortDated : p.searchSortFiltered
}

// setSwipeLeftAction / setSwipeRightAction pick what each swipe direction does.
export function setSwipeLeftAction(action: string): void {
  prefs.update((p) => ({ ...p, swipeLeftAction: action }))
  void setSetting(SettingKeys.swipeLeftAction, action)
}

export function setSwipeRightAction(action: string): void {
  prefs.update((p) => ({ ...p, swipeRightAction: action }))
  void setSetting(SettingKeys.swipeRightAction, action)
}

/** The two swipe slots of the new design, one for each direction. */
export type SwipeSlot = 'swipeLeftShort' | 'swipeRightShort'

/** Sets what one swipe of the new design does: a row action id or 'none'. */
export function setSwipeSlot(slot: SwipeSlot, action: string): void {
  prefs.update((p) => ({ ...p, [slot]: action }))
  void setSetting(SettingKeys[slot], action)
}

/** Turns the quick buttons over a hovered row on or off. */
export function setRowActions(value: boolean): void {
  prefs.update((p) => ({ ...p, rowActions: value }))
  void setSetting(SettingKeys.rowActions, String(value))
}

/** Stores which quick buttons a row shows, in order, comma separated. */
export function setRowActionList(value: string): void {
  prefs.update((p) => ({ ...p, rowActionList: value }))
  void setSetting(SettingKeys.rowActionList, value)
}

/** Sets how html mail is coloured in a dark theme. */
export function setHtmlColors(value: HtmlColors): void {
  prefs.update((p) => ({ ...p, htmlColors: value }))
  void setSetting(SettingKeys.htmlColors, value)
}

// setComposeVimMode toggles vim keybindings in the compose editor.
export function setComposeVimMode(value: boolean): void {
  prefs.update((p) => ({ ...p, composeVimMode: value }))
  void setSetting(SettingKeys.composeVimMode, String(value))
}

// setDownloadIncludeAttachments remembers the range-download attachment choice.
export function setDownloadIncludeAttachments(value: boolean): void {
  prefs.update((p) => ({ ...p, downloadIncludeAttachments: value }))
  void setSetting(SettingKeys.downloadIncludeAttachments, String(value))
}

// setAppVimMode toggles global vim-style navigation of the app window.
export function setAppVimMode(value: boolean): void {
  prefs.update((p) => ({ ...p, appVimMode: value }))
  void setSetting(SettingKeys.appVimMode, String(value))
}

// setLanguage persists the chosen ui language and applies it immediately.
// The value is a built-in code or "user:<id>" for a custom language file.
export function setLanguage(language: string): void {
  prefs.update((p) => ({ ...p, language }))
  setLocale(language)
  void setSetting(SettingKeys.language, language)
}

// setLowPowerMode toggles pausing periodic auto-sync, bulk downloads and
// address-book rescans.
export function setLowPowerMode(value: boolean): void {
  prefs.update((p) => ({ ...p, lowPowerMode: value }))
  void setSetting(SettingKeys.lowPowerMode, String(value))
}

// setDefaultEditorMode sets the editor a new compose session starts in.
export function setDefaultEditorMode(mode: EditorMode): void {
  prefs.update((p) => ({ ...p, defaultEditorMode: mode }))
  void setSetting(SettingKeys.defaultEditorMode, mode)
}

// setComposeAutocomplete toggles address-book suggestions while typing a
// recipient.
export function setComposeAutocomplete(value: boolean): void {
  prefs.update((p) => ({ ...p, composeAutocomplete: value }))
  void setSetting(SettingKeys.composeAutocomplete, String(value))
}

// setComposeChips toggles rendering recipients as removable chips versus a
// plain comma-separated text field.
export function setComposeChips(value: boolean): void {
  prefs.update((p) => ({ ...p, composeChips: value }))
  void setSetting(SettingKeys.composeChips, String(value))
}

/** Sets whether the composer formats Markdown as it is typed. */

// setUpdateCheckFrequency persists how often the app checks GitHub releases
// for a newer version: 'off', 'startup', 'weekly', or 'monthly'.
export function setUpdateCheckFrequency(value: string): void {
  prefs.update((p) => ({ ...p, updateCheckFrequency: value }))
  void setSetting(SettingKeys.updateCheckFrequency, value)
}

// setEmptyStateImage persists the reading-pane empty-state image as a data uri;
// an empty string restores the bundled Pelton logo.
export function setEmptyStateImage(value: string): void {
  prefs.update((p) => ({ ...p, emptyStateImage: value }))
  void setSetting(SettingKeys.emptyStateImage, value)
}

// setEmptyStateFullscreen toggles showing the empty-state image as a full-bleed
// cover background instead of a small centered mark.
export function setEmptyStateFullscreen(value: boolean): void {
  prefs.update((p) => ({ ...p, emptyStateFullscreen: value }))
  void setSetting(SettingKeys.emptyStateFullscreen, String(value))
}

// setAutoSyncInterval persists how often a full sync pass runs, in seconds (0
// disables it).
export function setAutoSyncInterval(seconds: number): void {
  prefs.update((p) => ({ ...p, autoSyncIntervalSeconds: seconds }))
  void setSetting(SettingKeys.autoSyncIntervalSeconds, String(seconds))
}

export function setAccent(accent: string): void {
  prefs.update((p) => ({ ...p, accent }))
  applyAccent(accent)
  void setSetting(SettingKeys.accent, accent)
}

// setBodyFont picks the reader fallback font for mail bodies.
export function setBodyFont(value: string): void {
  prefs.update((p) => ({ ...p, bodyFont: value }))
  void setSetting(SettingKeys.bodyFont, value)
}

// setComposeFont picks the font new mail is written and sent in.
export function setComposeFont(value: string): void {
  prefs.update((p) => ({ ...p, composeFont: value }))
  void setSetting(SettingKeys.composeFont, value)
}

// setSenderFonts decides whether a message may use the fonts it asks for. Off,
// everything renders in the reader font above. Takes effect on the next message
// opened, since the sanitizing happens backend-side.
export function setSenderFonts(value: boolean): void {
  prefs.update((p) => ({ ...p, senderFonts: value }))
  void setSetting(SettingKeys.senderFonts, String(value))
}

// setThemeDarkTimes updates the schedule mode's dark window and reapplies the
// theme immediately when that mode is active.
export function setThemeDarkTimes(start: string, end: string): void {
  prefs.update((p) => ({ ...p, themeDarkStart: start, themeDarkEnd: end }))
  setThemeSchedule(start, end)
  let current: UIPrefs = defaults
  prefs.subscribe((p) => (current = p))()
  if (current.theme === 'schedule' && !current.themeId) {
    applyTheme('schedule')
    syncWindowChrome('schedule')
  }
  void setSetting(SettingKeys.themeDarkStart, start)
  void setSetting(SettingKeys.themeDarkEnd, end)
}

// setWindowMaterial stores the native window material preference (Liquid
// Glass on macOS, Mica on Windows). The window takes it at the next launch.
export function setWindowMaterial(value: boolean): void {
  prefs.update((p) => ({ ...p, windowMaterial: value }))
  void setSetting(SettingKeys.windowMaterial, String(value))
}

// setOCRLanguages picks the pdf viewer's tesseract languages, "+" joined,
// where "" follows the ui language.
export function setOCRLanguages(value: string): void {
  prefs.update((p) => ({ ...p, ocrLanguages: value }))
  void setSetting(SettingKeys.ocrLanguages, value)
}

// setMenuBarInApp shows the in-app menu bar on macOS. setMenuBarNativeMinimal
// reduces the native macOS menu to the app menu while the in-app bar is on;
// the backend rebuilds the native menu when either setting is written.
export function setMenuBarInApp(value: boolean): void {
  prefs.update((p) => ({ ...p, menuBarInApp: value }))
  void setSetting(SettingKeys.menuBarInApp, String(value))
}

export function setMenuBarNativeMinimal(value: boolean): void {
  prefs.update((p) => ({ ...p, menuBarNativeMinimal: value }))
  void setSetting(SettingKeys.menuBarNativeMinimal, String(value))
}

// setMenuBarIcons toggles icons in the in-app menu bar's dropdowns.
export function setMenuBarIcons(value: boolean): void {
  prefs.update((p) => ({ ...p, menuBarIcons: value }))
  void setSetting(SettingKeys.menuBarIcons, String(value))
}

// setTimeFormat picks the clock for rendered times: 'auto' (locale), '12', '24'.
export function setTimeFormat(value: string): void {
  prefs.update((p) => ({ ...p, timeFormat: value }))
  void setSetting(SettingKeys.timeFormat, value)
}

// setReduceMotion toggles the ui transition/animation kill switch.
export function setReduceMotion(value: boolean): void {
  prefs.update((p) => ({ ...p, reduceMotion: value }))
  applyReduceMotion(value)
  void setSetting(SettingKeys.reduceMotion, String(value))
}

// setHandCursor switches clickable chrome between the native arrow and the
// browser hand.
export function setHandCursor(value: boolean): void {
  prefs.update((p) => ({ ...p, handCursor: value }))
  applyHandCursor(value)
  void setSetting(SettingKeys.handCursor, String(value))
}

// setUnreadBadgeEnabled toggles the unread badge on the dock or tray icon. The backend
// re-applies or clears the badge itself when this setting lands.
export function setUnreadBadgeEnabled(value: boolean): void {
  prefs.update((p) => ({ ...p, unreadBadge: value }))
  void setSetting(SettingKeys.unreadBadge, String(value))
}

// setUIFont / setMonoFont override the interface and monospace font tokens,
// applying live like the other appearance settings.
export function setUIFont(value: string): void {
  prefs.update((p) => ({ ...p, uiFont: value }))
  applyUIFont(uiFontStack(value))
  void setSetting(SettingKeys.uiFont, value)
}

export function setMonoFont(value: string): void {
  prefs.update((p) => ({ ...p, monoFont: value }))
  applyMonoFont(monoFontStack(value))
  void setSetting(SettingKeys.monoFont, value)
}

// setVerboseSync toggles surfacing the currently-syncing mailbox in the status
// line.
export function setVerboseSync(value: boolean): void {
  prefs.update((p) => ({ ...p, verboseSync: value }))
  void setSetting(SettingKeys.verboseSync, String(value))
}

// setSyncProgressBar toggles the progress bar in the status line. It covers
// backfills as well as syncs, since scrolling into older mail is the other
// place you sit and wait.
export function setSyncProgressBar(value: boolean): void {
  prefs.update((p) => ({ ...p, syncProgressBar: value }))
  void setSetting(SettingKeys.syncProgressBar, String(value))
}

// setStatusClock shows or hides the date and time in the status bar.
export function setStatusClock(value: boolean): void {
  prefs.update((p) => ({ ...p, statusClock: value }))
  void setSetting(SettingKeys.statusClock, String(value))
}

// setStatusUnread shows or hides the unread count in the status bar.
export function setStatusUnread(value: boolean): void {
  prefs.update((p) => ({ ...p, statusUnread: value }))
  void setSetting(SettingKeys.statusUnread, String(value))
}

// setChatEnabled turns the chat space on or off. The backend starts or stops
// the chat account to match.
export function setChatEnabled(value: boolean): void {
  prefs.update((p) => ({ ...p, chatEnabled: value }))
  void setSetting(SettingKeys.chatEnabled, String(value))
}

// setAutoEncrypt switches automatic encryption on with the sources the user
// allowed in its setup, or off. The backend makes the keys.
export async function setAutoEncrypt(value: boolean, sources?: KeySources): Promise<void> {
  if (value && sources) {
    await enableAutoEncrypt(sources)
  } else {
    await setSetting(SettingKeys.autoEncrypt, String(value))
  }
  prefs.update((p) => ({ ...p, autoEncrypt: value }))
}

// setChatSendReceipts picks public (on) or private (off) chat read receipts.
export function setChatSendReceipts(value: boolean): void {
  prefs.update((p) => ({ ...p, chatSendReceipts: value }))
  void setSetting(SettingKeys.chatSendReceipts, String(value))
}

// setChatSendTyping picks whether chat rooms see the user typing.
export function setChatSendTyping(value: boolean): void {
  prefs.update((p) => ({ ...p, chatSendTyping: value }))
  void setSetting(SettingKeys.chatSendTyping, String(value))
}

// setChatNotify picks which chat messages raise a notification.
export function setChatNotify(value: ChatNotifyMode): void {
  prefs.update((p) => ({ ...p, chatNotify: value }))
  void setSetting(SettingKeys.chatNotify, value)
}

// setChatMarkdown picks whether chat messages are sent as Markdown.
export function setChatMarkdown(value: boolean): void {
  prefs.update((p) => ({ ...p, chatMarkdown: value }))
  void setSetting(SettingKeys.chatMarkdown, String(value))
}

// setMarkReadOnOpen picks whether opening a message marks it read.
export function setMarkReadOnOpen(value: boolean): void {
  prefs.update((p) => ({ ...p, markReadOnOpen: value }))
  void setSetting(SettingKeys.markReadOnOpen, String(value))
}

// setOpenOnArrow picks whether the arrow keys open the row they move to.
export function setOpenOnArrow(value: boolean): void {
  prefs.update((p) => ({ ...p, openOnArrow: value }))
  void setSetting(SettingKeys.openOnArrow, String(value))
}

// setSignatureAboveQuote picks whether a reply's footer goes above the quote.
export function setSignatureAboveQuote(value: boolean): void {
  prefs.update((p) => ({ ...p, signatureAboveQuote: value }))
  void setSetting(SettingKeys.signatureAboveQuote, String(value))
}

// setCloseAction picks what the window's close button does. The backend reads
// the setting on each close, so the change takes effect without a restart.
export function setCloseAction(value: CloseAction): void {
  prefs.update((p) => ({ ...p, closeAction: value }))
  void setSetting(SettingKeys.closeAction, value)
}

// setStartHidden picks whether Pelton launches with its window hidden.
export function setStartHidden(value: boolean): void {
  prefs.update((p) => ({ ...p, startHidden: value }))
  void setSetting(SettingKeys.startHidden, String(value))
}

/**
 * Turns quick compose on or off with a shortcut. The store follows only what
 * the backend actually registered and stored; the returned status says why a
 * shortcut was refused.
 */
export async function setQuickComposePref(enabled: boolean, shortcut: string): Promise<QuickComposeStatus> {
  const status = await setQuickCompose(enabled, shortcut)
  if (!status.error) {
    prefs.update((p) => ({ ...p, quickCompose: status.enabled, quickComposeShortcut: status.shortcut }))
  }
  return status
}

/** Records in the store that the app lock was turned on or off by the backend. */
export function noteAppLock(on: boolean): void {
  prefs.update((p) => ({ ...p, appLock: on }))
}

/** Sets how many idle minutes lock the app; 0 locks only on demand and at launch. */
export function setAppLockIdleMinutes(value: number): void {
  prefs.update((p) => ({ ...p, appLockIdleMinutes: value }))
  void setSetting(SettingKeys.appLockIdleMinutes, String(value))
}

/** Picks whether Pelton starts locked while the lock is on. */
export function setAppLockOnLaunch(value: boolean): void {
  prefs.update((p) => ({ ...p, appLockOnLaunch: value }))
  void setSetting(SettingKeys.appLockOnLaunch, String(value))
}

/** Picks whether notifications leave out senders and subjects while locked. */
export function setAppLockHideNotifications(value: boolean): void {
  prefs.update((p) => ({ ...p, appLockHideNotifications: value }))
  void setSetting(SettingKeys.appLockHideNotifications, String(value))
}

// setSyncMessageLimit sets how many of each folder's newest message bodies are
// kept locally (0 = all). Raising it fetches the extra bodies in the
// background; lowering it never discards mail that is already cached.
export function setSyncMessageLimit(value: number): void {
  prefs.update((p) => ({ ...p, syncMessageLimit: value }))
  void setSetting(SettingKeys.syncMessageLimit, String(value))
}

// setSyncMaxParallel sets how many connections one mailbox may use at once,
// the one listening for new mail included. User input is clamped to the
// ui's 2–10; the backend accepts 1–10 and clamps again on write.
export function setSyncMaxParallel(value: number): void {
  const n = clampSyncParallel(value)
  prefs.update((p) => ({ ...p, syncMaxParallel: n }))
  void setSetting(SettingKeys.syncMaxParallel, String(n))
}

// setSyncFullReconcileDays sets how many days a folder may go without a full
// check before startup re-checks it in the background. 0 leaves it to manual
// Sync. Values outside 0–365 are clamped; the backend clamps again on write.
export function setSyncFullReconcileDays(value: number): void {
  const n = Math.min(365, Math.max(0, value))
  prefs.update((p) => ({ ...p, syncFullReconcileDays: n }))
  void setSetting(SettingKeys.syncFullReconcileDays, String(n))
}

// setSyncAutoBackfill toggles fetching the next batch of older mail
// automatically on reaching the end of the list, as opposed to on a button.
export function setSyncAutoBackfill(value: boolean): void {
  prefs.update((p) => ({ ...p, syncAutoBackfill: value }))
  void setSetting(SettingKeys.syncAutoBackfill, String(value))
}

// toggle keys map a boolean preference to its setting key so setToggle stays
// generic over the four technical-info switches.
type ToggleKey = 'showMailboxBadge' | 'showDateTime' | 'showPgp' | 'showAuth'

const toggleSettingKey: Record<ToggleKey, string> = {
  showMailboxBadge: SettingKeys.showMailboxBadge,
  showDateTime: SettingKeys.showDateTime,
  showPgp: SettingKeys.showPgp,
  showAuth: SettingKeys.showAuth,
}

export function setToggle(key: ToggleKey, value: boolean): void {
  prefs.update((p) => ({ ...p, [key]: value }))
  void setSetting(toggleSettingKey[key], String(value))
}

export function setToastPosition(position: string): void {
  prefs.update((p) => ({ ...p, toastPosition: position }))
  void setSetting(SettingKeys.toastPosition, position)
}

// setSendDelay persists the undo-send window in seconds (0 disables it).
export function setSendDelay(seconds: number): void {
  prefs.update((p) => ({ ...p, sendDelaySeconds: seconds }))
  void setSetting(SettingKeys.sendDelay, String(seconds))
}

// setFlagHighlight persists how flagged rows are highlighted.
export function setFlagHighlight(style: string): void {
  prefs.update((p) => ({ ...p, flagHighlight: style }))
  void setSetting(SettingKeys.flagHighlight, style)
}

// setUnreadEmphasis turns the tint on unread rows on or off.
export function setUnreadEmphasis(value: boolean): void {
  prefs.update((p) => ({ ...p, unreadEmphasis: value }))
  applyUnreadEmphasis(value)
  void setSetting(SettingKeys.unreadEmphasis, String(value))
}

// setRememberSaveDir turns opening the save dialog in the last folder on or off.
export function setRememberSaveDir(value: boolean): void {
  prefs.update((p) => ({ ...p, rememberSaveDir: value }))
  void setSetting(SettingKeys.rememberSaveDir, String(value))
}

// setShortcutHints toggles the inline keyboard shortcut chips.
export function setShortcutHints(value: boolean): void {
  prefs.update((p) => ({ ...p, showShortcutHints: value }))
  void setSetting(SettingKeys.shortcutHints, String(value))
}

// setTrackpadHaptics turns the Mac trackpad taps on or off.
export function setTrackpadHaptics(value: boolean): void {
  prefs.update((p) => ({ ...p, trackpadHaptics: value }))
  void setSetting(SettingKeys.trackpadHaptics, String(value))
}

// setTrackpadHapticsHover turns the tap on hovering something pressable on or off.
export function setTrackpadHapticsHover(value: boolean): void {
  prefs.update((p) => ({ ...p, trackpadHapticsHover: value }))
  void setSetting(SettingKeys.trackpadHapticsHover, String(value))
}

/** Turns the hint that names the key after a mouse action on or off. */
export function setCoachHints(value: boolean): void {
  prefs.update((p) => ({ ...p, coachHints: value }))
  void setSetting(SettingKeys.coachHints, String(value))
}

/** Turns the shortcut sheet shown while the modifier is held on or off. */
export function setCoachHold(value: boolean): void {
  prefs.update((p) => ({ ...p, coachHold: value }))
  void setSetting(SettingKeys.coachHold, String(value))
}

/** Turns the one-time tips on or off. */
export function setShowTips(value: boolean): void {
  prefs.update((p) => ({ ...p, showTips: value }))
  void setSetting(SettingKeys.showTips, String(value))
}

// setHarvestAddresses toggles learning addresses from mail for autocomplete.
// Off, only contacts from a synced address book are offered.
export function setHarvestAddresses(value: boolean): void {
  prefs.update((p) => ({ ...p, harvestAddresses: value }))
  void setSetting(SettingKeys.harvestAddresses, String(value))
}

// setShowAccountEmail toggles showing the account email instead of its name.
export function setShowAccountEmail(value: boolean): void {
  prefs.update((p) => ({ ...p, showAccountEmail: value }))
  void setSetting(SettingKeys.accountEmail, String(value))
}

// setAlwaysLoadImages toggles the global remote-image override. the settings ui
// guards enabling it with a tracking warning.
export function setAlwaysLoadImages(value: boolean): void {
  prefs.update((p) => ({ ...p, alwaysLoadImages: value }))
  void setSetting(SettingKeys.alwaysLoadImages, String(value))
}

// setBlockTrackingPixels keeps images that look like tracking pixels blocked
// even once the rest of a message's remote content is loaded. Off by default,
// because the detection is a heuristic that will sometimes be wrong; each load
// button offers to load them anyway when it is.
export function setBlockTrackingPixels(value: boolean): void {
  prefs.update((p) => ({ ...p, blockTrackingPixels: value }))
  void setSetting(SettingKeys.blockTrackingPixels, String(value))
}

// setAvatarSource selects the sender-photo fallback chain (bimi_gravatar,
// gravatar_bimi, pfp).
export function setAvatarSource(source: string): void {
  prefs.update((p) => ({ ...p, avatarSource: source }))
  void setSetting(SettingKeys.avatarSource, source)
}

// setAvatarStyle selects the generated placeholder look (initials, mono, pixel,
// geometric).
export function setAvatarStyle(style: string): void {
  prefs.update((p) => ({ ...p, avatarStyle: style }))
  void setSetting(SettingKeys.avatarStyle, style)
}

// setMultiSelectEnabled toggles whether several rows can be selected at once.
export function setMultiSelectEnabled(value: boolean): void {
  prefs.update((p) => ({ ...p, multiSelectEnabled: value }))
  void setSetting(SettingKeys.multiSelectEnabled, String(value))
}

// setShowSelectedCount toggles the "N selected" count text in the selection bar.
export function setShowSelectedCount(value: boolean): void {
  prefs.update((p) => ({ ...p, showSelectedCount: value }))
  void setSetting(SettingKeys.showSelectedCount, String(value))
}

// setSelectAllScope picks how far select-all reaches.
export function setSelectAllScope(value: SelectAllScope): void {
  prefs.update((p) => ({ ...p, selectAllScope: value }))
  void setSetting(SettingKeys.selectAllScope, value)
}

// setSelectAllUnified offers select-all in the unified views as well.
export function setSelectAllUnified(value: boolean): void {
  prefs.update((p) => ({ ...p, selectAllUnified: value }))
  void setSetting(SettingKeys.selectAllUnified, String(value))
}

// setStartupSelection picks what the sidebar opens on at launch: 'view:<key>',
// 'folder:<id>', or 'last' to restore the previous session. Read once at
// startup, so the change takes effect on the next launch.
export function setStartupSelection(value: string): void {
  prefs.update((p) => ({ ...p, startupSelection: value }))
  void setSetting(SettingKeys.startupSelection, value)
}

// setLogToFile turns the rotating log file on or off. Off stops writing but
// leaves what is already on disk; deleting it is a separate, explicit action.
export function setLogToFile(value: boolean): void {
  prefs.update((p) => ({ ...p, logToFile: value }))
  void setSetting(SettingKeys.logToFile, String(value))
}

// setLogLevel picks how much detail the log records.
export function setLogLevel(value: LogLevel): void {
  prefs.update((p) => ({ ...p, logLevel: value }))
  void setSetting(SettingKeys.logLevel, value)
}

// setLogMessageMetadata allows subjects and senders into the log for debugging
// sync. Its own opt-in, since it is the one logging switch that writes anything
// about the user's mail.
export function setLogMessageMetadata(value: boolean): void {
  prefs.update((p) => ({ ...p, logMessageMetadata: value }))
  void setSetting(SettingKeys.logMessageMetadata, String(value))
}

// setCrashLogs toggles leaving a file with the stack behind when Pelton
// crashes.
export function setCrashLogs(value: boolean): void {
  prefs.update((p) => ({ ...p, crashLogs: value }))
  void setSetting(SettingKeys.crashLogs, String(value))
}

/** The notes preferences that are plain strings, settable through setNotesPref. */
export type NotesPrefKey =
  | 'notesDailyFolder'
  | 'notesDailyFormat'
  | 'notesDailyTemplate'
  | 'notesTemplatesFolder'
  | 'notesAttachmentsFolder'
  | 'notesProjectsFolder'

/** setNotesPref stores one of the notes space's folder and naming settings. */
export function setNotesPref(key: NotesPrefKey, value: string): void {
  prefs.update((p) => ({ ...p, [key]: value }))
  void setSetting(SettingKeys[key], value)
}

/** setNotesEditorMode sets the mode a note opens in. */
export function setNotesEditorMode(value: NoteEditorMode): void {
  prefs.update((p) => ({ ...p, notesEditorMode: value }))
  void setSetting(SettingKeys.notesEditorMode, value)
}

/** setNotesLineWidth caps how wide a note's text runs. */
export function setNotesLineWidth(value: ReaderWidth): void {
  prefs.update((p) => ({ ...p, notesLineWidth: value }))
  void setSetting(SettingKeys.notesLineWidth, value)
}

/** setNotesVaultPref mirrors the notes folder after the backend changed it. */
export function setNotesVaultPref(value: string): void {
  prefs.update((p) => ({ ...p, notesVault: value }))
}

// setSidebarIndentGuides toggles the nested-folder guide lines.
export function setSidebarIndentGuides(value: boolean): void {
  prefs.update((p) => ({ ...p, sidebarIndentGuides: value }))
  void setSetting(SettingKeys.sidebarIndentGuides, String(value))
}

// setRowTemplate selects the message-list row layout.
export function setRowTemplate(template: string): void {
  prefs.update((p) => ({ ...p, rowTemplate: template }))
  void setSetting(SettingKeys.rowTemplate, template)
}

// setRowShowAvatar / setRowShowSnippet are per-field overrides on the template.
export function setRowShowAvatar(value: boolean): void {
  prefs.update((p) => ({ ...p, rowShowAvatar: value }))
  void setSetting(SettingKeys.rowShowAvatar, String(value))
}

export function setRowShowSnippet(value: boolean): void {
  prefs.update((p) => ({ ...p, rowShowSnippet: value }))
  void setSetting(SettingKeys.rowShowSnippet, String(value))
}

// setPreviewLines clamps the snippet to 1..3 lines.
export function setPreviewLines(lines: number): void {
  const clamped = Math.max(1, Math.min(3, Math.round(lines)))
  prefs.update((p) => ({ ...p, previewLines: clamped }))
  void setSetting(SettingKeys.previewLines, String(clamped))
}

export function setPaneLocked(locked: boolean): void {
  prefs.update((p) => ({ ...p, paneLocked: locked }))
  void setSetting(SettingKeys.paneLocked, String(locked))
}

// setPaneWidths persists the two resizable column widths. it is called as the
// user finishes dragging a divider, not on every pixel, to avoid hammering the
// settings table.
export function setPaneWidths(sidebarWidth: number, listWidth: number): void {
  prefs.update((p) => ({ ...p, sidebarWidth, listWidth }))
  void setSetting(SettingKeys.sidebarWidth, String(Math.round(sidebarWidth)))
  void setSetting(SettingKeys.listWidth, String(Math.round(listWidth)))
}
