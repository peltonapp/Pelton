package desktop

import (
	"errors"
	"strconv"

	"github.com/peltonapp/Pelton/internal/logging"
	"github.com/peltonapp/Pelton/internal/storage"
)

// ui setting keys. theme already exists in storage; the rest are
// ui-only and defined here. raw strings keep the contract in one place next to
// the defaults.
const (
	settingAccent       = "accent"
	settingDensity      = "density"
	settingShowBadge    = "show_mailbox_badge"
	settingShowDateTime = "show_datetime"
	settingShowPGP      = "show_pgp"
	// settingIndexDecrypted lets search see inside encrypted mail. Off by
	// default: the search index is an ordinary file on disk, so indexing
	// decrypted text writes the plaintext there and gives up much of what the
	// encryption was for. Toggling it rebuilds the index either way, so turning
	// it off actually removes the plaintext rather than merely stopping additions.
	settingIndexDecrypted = "search_index_decrypted"
	// the sort order search results come back in, remembered separately for the
	// three shapes a query takes (#404). "auto" lets the ui pick from the query:
	// free text has scores worth ranking by, a query built only from chips does
	// not, and a date window says the user is thinking chronologically. Splitting
	// the memory three ways is what keeps a choice made for one kind of search
	// from following the user onto a search where it makes no sense.
	settingSearchSortText     = "search_sort_text"
	settingSearchSortDated    = "search_sort_dated"
	settingSearchSortFiltered = "search_sort_filtered"
	settingShowAuth           = "show_auth"
	settingToastPosition      = "toast_position"
	settingPaneLocked         = "pane_locked"
	settingSidebarWidth       = "sidebar_width"
	settingListWidth          = "list_width"
	settingSendDelay          = "send_delay_seconds"
	settingFlagHighlight      = "flag_highlight"
	settingUnreadEmphasis     = "unread_emphasis"
	settingRememberSaveDir    = "remember_save_dir"
	settingShortcutHints      = "show_shortcut_hints"
	settingTrackpadHaptics    = "trackpad_haptics"
	settingTrackpadHover      = "trackpad_haptics_hover"
	settingAccountEmail       = "show_account_email"
	settingRemoteAlways       = "remote_images_always"
	// settingBlockTrackers keeps images that look like tracking pixels blocked
	// even once remote content is loaded, so seeing a newsletter's pictures does
	// not also confirm the open to the sender (#205). Off by default, since the
	// detection is a heuristic that will sometimes be wrong.
	settingBlockTrackers = "block_tracking_pixels"
	// settingSenderFonts keeps the font families a message asks for. On by
	// default: every other mail client honours them, and a named family cannot
	// fetch anything (the reading pane's csp limits font-src to data:). Off puts
	// every message in the reader font.
	settingSenderFonts = "sender_fonts"
	// settingHarvestAddresses keeps learning addresses from mail for compose
	// autocomplete. On by default, since it is what autocomplete was before
	// there were contacts. Off leaves only the synced address books, which is
	// what someone who maintains a real one asked for (#168).
	settingHarvestAddresses = "harvest_addresses"
	settingAvatarSource     = "avatar_source"
	settingAvatarStyle      = "avatar_style"
	settingMultiSelect      = "multi_select_enabled"
	settingSelectedCount    = "show_selected_count"
	// settingSelectAllScope is how far select-all reaches. The default offers
	// the rest rather than taking it: a mailbox holds more than the pages that
	// were scrolled to, and silently selecting all of it is not what a click on
	// a checkbox looks like it does.
	settingSelectAllScope = "select_all_scope"
	// settingSelectAllUnified offers select-all in the unified views too. Off by
	// default: those span every account, so "everything in this list" is a much
	// bigger claim there than in one mailbox.
	settingSelectAllUnified = "select_all_unified"
	settingIndentGuides     = "sidebar_indent_guides"
	settingRowTemplate      = "row_template"
	settingRowAvatar        = "row_show_avatar"
	settingRowSnippet       = "row_show_snippet"
	settingPreviewLines     = "preview_lines"
	settingUIScale          = "ui_scale"
	settingMessageFont      = "message_font_size"
	settingFlaggedCount     = "show_flagged_count"
	settingViewsPlacement   = "views_placement"
	// newer feature settings.
	settingFlagColorSync      = "flag_color_sync"
	settingShowOffline        = "show_offline_indicator"
	settingShowUnsyncedFolder = "show_unsynced_folder"
	settingRestoreTabs        = "restore_reading_tabs"
	settingPaletteProfiles    = "palette_profiles"
	settingSwipeEnabled       = "swipe_enabled"
	settingSwipeLeft          = "swipe_left_action"
	settingSwipeRight         = "swipe_right_action"
	// the new design's swipes: one action in each direction.
	settingSwipeLeftShort  = "swipe_left_short"
	settingSwipeRightShort = "swipe_right_short"
	// the quick buttons over a hovered row in the new design, and which ones
	// in what order, comma separated.
	settingRowActions    = "row_actions"
	settingRowActionList = "row_action_list"
	// how html mail is coloured in a dark theme: auto, adapt or original.
	settingHTMLColors          = "html_colors"
	settingVimMode             = "compose_vim_mode"
	settingDownloadAtts        = "download_include_attachments"
	settingDownloadPending     = "download_pending_since"
	settingAppVimMode          = "app_vim_mode"
	settingLanguage            = "language"
	settingLowPower            = "low_power_mode"
	settingAutoSync            = "auto_sync_interval_seconds"
	settingDefaultEditor       = "default_editor_mode"
	settingComposeAutocomplete = "compose_autocomplete"
	settingComposeChips        = "compose_chips"
	settingComposeMarkdown     = "compose_markdown"
	settingSmoothCaret         = "smooth_caret"
	settingEmptyStateImage     = "empty_state_image"
	settingEmptyStateFull      = "empty_state_fullscreen"
	// menu bar settings only matter on macOS: Windows/Linux always use the
	// in-app bar (no native menu is created there at all).
	settingMenuBarInApp         = "menu_bar_in_app"
	settingMenuBarNativeMinimal = "menu_bar_native_minimal"
	// the native window material: Liquid Glass on macOS, Mica on Windows. read
	// when the window is created, so a change applies at the next launch. see
	// material.go.
	settingWindowMaterial = "window_material"
	// icons in the in-app menu bar's dropdowns; off keeps the classic
	// text-only native look.
	settingMenuBarIcons = "menu_bar_icons"
	// clock preference for rendered times: auto (locale), 12, or 24.
	settingTimeFormat = "time_format"
	// disable ui transitions and animations (the os-level preference is
	// honored by the frontend css regardless).
	settingReduceMotion = "reduce_motion"
	// show the browser hand over clickable chrome instead of the native arrow.
	// hyperlinks keep the hand either way.
	settingHandCursor = "hand_cursor"
	// show the unread count on the dock icon on macOS, or the unread dot on
	// the tray icon on Windows and Linux. Stored under its original name, from
	// when only the dock showed it, so nobody who turned it off gets it back.
	settingUnreadBadge = "dock_badge"
	// dark window bounds ("HH:MM") for the schedule theme mode.
	settingThemeDarkStart = "theme_dark_start"
	settingThemeDarkEnd   = "theme_dark_end"
	// reader fallback font for mail bodies (a key from the frontend's curated
	// list; mail that declares its own fonts keeps them).
	settingBodyFont = "body_font"
	// the font new mail is written and sent in: "" for none of its own, a key
	// from the frontend's list or "sys:<family>".
	settingComposeFont = "compose_font"
	// interface and monospace fonts (#58): keys from the frontend's curated
	// lists or "sys:<family>" for an installed font, overriding the --font-ui
	// and --font-mono tokens.
	settingUIFont   = "ui_font"
	settingMonoFont = "mono_font"
	// corner style for controls and cards: default, square, or round (#60).
	settingCornerStyle = "corner_style"
	// the interface design: "new" or "classic". classic keeps the shell and
	// settings screen from before the redesign.
	settingDesign = "design"
	// how the mail panes are arranged in the new design: "columns" or "stacked".
	settingLayoutMode = "layout_mode"
	// where the Mail/Contacts/Calendar switcher sits in the new design: "rail",
	// "footer", "tabs" or "hidden"; and which edge the rail is on.
	settingNavStyle = "nav_style"
	settingRailSide = "rail_side"
	// the views pinned to the middle of the rail, comma separated: "u:inbox"
	// for a unified view, "v:12" for a saved one.
	settingRailPins = "rail_pins"
	// the order of the spaces in the navigation and the ones left out of it,
	// both comma separated space keys. empty means the default order, all shown.
	settingSpaceOrder   = "space_order"
	settingHiddenSpaces = "hidden_spaces"
	// how the panes are drawn in the new design: "hybrid", "flat" or "soft".
	settingPaneStyle = "pane_style"
	// where the sender picture goes in a list row and the reading header:
	// "column", "inline" or "hidden".
	settingAvatarPlacement = "avatar_placement"
	// how the contacts space shows its contacts: "panes" (list and detail) or
	// "grid" (a card grid).
	settingContactsView = "contacts_view"
	// height of the message list in the stacked layout, in pixels.
	settingListHeight = "list_height"
	// use the operating system's own title bar instead of the integrated one.
	settingNativeTitlebar = "native_titlebar"
	// show the quick filter bar above the message list in the new design.
	settingQuickFilterBar = "quick_filter_bar"
	// where a new message, reply or forward opens in the new design: "window",
	// "docked" or "tab".
	settingComposeOpenIn = "compose_open_in"
	// group the message list into conversations in the new design.
	settingThreadedList = "threaded_list"
	// what the reader shows after the open message is archived, deleted or
	// moved in the new design: "older", "newer" or "list".
	settingAfterMove = "after_move"
	// what plain Send does after a reply or forward is sent in the new
	// composer: "nothing" or "archive" the conversation it answered.
	settingAfterReplySend = "after_reply_send"
	settingReplyQuoteHTML = "reply_quote_html"
	// when Send and remind sets its reminder: "tomorrow", "threeDays" or
	// "week".
	settingSendRemindAfter = "send_remind_after"
	// the checks the new composer runs before sending: a text that speaks of
	// an attachment it does not carry, and an empty subject.
	settingWarnMissingAttachment = "warn_missing_attachment"
	settingWarnEmptySubject      = "warn_empty_subject"
	// split the inbox into tabs in the new design. Off by default.
	settingSplitInbox = "split_inbox"
	// the split inbox tabs in order, comma separated: important, newsletters,
	// notifications, or view:<id> for a saved view. The catch-all tab is always
	// last and not listed.
	settingSplitTabs = "split_inbox_tabs"
	// the split inbox tab last shown.
	settingSplitActive = "split_inbox_active"
	// how wide the reading column runs in the new design: "narrow", "medium"
	// or "full".
	settingReaderWidth = "reader_width"
	// show the sender panel beside the reader in the new design.
	settingSenderPanel = "sender_panel"
	// the shortcut coach of the new design: a hint naming the key after an
	// action done by mouse, and the sheet shown while the modifier is held.
	settingCoachHints = "coach_hints"
	settingCoachHold  = "coach_hold"
	// the one-time tips of the new design, shown the first time a feature's
	// context comes up.
	settingShowTips = "show_tips"
	// mark the dates a mail names in the reader, with a calendar preview on
	// hover. On by default.
	settingMailDates = "mail_dates"
	// show the My Day panel beside the mail surface in the new design.
	settingMyDayPanel = "my_day_panel"
	// how the Projects space lists projects: "grid" or "list".
	settingProjectsView = "projects_view"
	// offer to file mail from a project's people under the project, in the
	// reader. On by default.
	settingProjectSuggestions = "project_suggestions"
	// general new-mail OS notifications (#126). VIP senders are stored
	// separately in bind_vip.go and notify even when this is off.
	settingNotifyNewMail = "notify_new_mail"
	// sender and subject in new-mail notifications. On by default; off, a
	// notification only counts the new messages.
	settingNotifyShowContent = "notify_show_content"
	// the buttons a new-mail notification carries where the system supports
	// them. All on by default.
	settingNotifyActionArchive  = "notify_action_archive"
	settingNotifyActionMarkRead = "notify_action_mark_read"
	settingNotifyActionReply    = "notify_action_reply"
	// the phone apps: let the system wake Pelton to check for mail while it
	// is not on screen (on by default), and on Android keep the mail server
	// connection open through a foreground service instead (off by default).
	settingBackgroundCheck      = "background_check"
	settingInstantNotifications = "instant_notifications"
	// a one-time code that has just arrived is announced with a Copy code
	// button, also when general new-mail notifications are off. On by default.
	settingNotifyCodes = "notify_codes"
	// links opened from a mail have tracking parameters and redirect wrappers
	// taken off. Off by default.
	settingCleanLinks = "clean_links"
	// the privacy report keeps counters of what mail tried to track. On by
	// default; they never leave this device.
	settingPrivacyCounters = "privacy_counters"
	// days after an unsubscribe before more mail from the list counts as
	// still sending.
	settingUnsubscribeGrace = "unsubscribe_grace_days"
	// verbose sync surfaces the mailbox currently being synced in the status
	// line instead of a plain "Syncing" (#128). Off by default.
	settingVerboseSync = "verbose_sync"
	// settingSyncProgress shows a progress bar with real message counts while a
	// sync or a backfill runs, rather than a spinner (#313).
	settingSyncProgress = "sync_progress_bar"
	// the clock and the unread count in the status bar (#488). On by default.
	settingStatusClock  = "status_clock"
	settingStatusUnread = "status_unread"
	// opening a message marks it read (#517). On by default.
	settingMarkReadOnOpen = "mark_read_on_open"
	settingOpenOnArrow    = "open_on_arrow"
	// a reply's footer goes above the quoted original (#512). Off by default.
	settingSignatureAboveQuote = "signature_above_quote"
	// what the window's close button does: "background" (default) or "quit".
	// See close.go.
	settingCloseAction = "close_button_action"
	// the sync window: how many of a folder's newest messages are kept with
	// their bodies (raising it fetches the newly admitted ones), and whether
	// reaching the end of the list pulls the next batch automatically (#175).
	// 0 messages means no limit: sync the whole mailbox as older versions did.
	settingSyncMessageLimit = "sync_message_limit"
	settingSyncAutoBackfill = "sync_auto_backfill"
	// how many IMAP sessions one account may use at once. IDLE holds one of
	// them; sending stays outside the pool. Clamped to
	// [minSyncMaxParallel, maxSyncMaxParallel] on write and on read.
	settingSyncMaxParallel = "sync_max_parallel"
	// how many days a folder may go without a full reconcile before it is
	// re-listed in full in the background (checked at startup, after each
	// timed sync and hourly). 0 means only manual Sync does that, for folders
	// not checked in a day. Low-power mode queues none. Clamped to
	// [0, maxSyncFullReconcileDays].
	settingSyncFullReconcileDays = "sync_full_reconcile_days"
	// the order of the unified views block in the sidebar, as a comma-separated
	// list of view keys (#187). The views have no rows of their own, so unlike
	// folders and accounts their order lives here. Empty means the built-in
	// order.
	settingUnifiedViewOrder = "sidebar_unified_view_order"
	// what Pelton opens on launch: "view:<key>", "folder:<id>", or "last" to
	// restore whatever was open when the app last closed. the frontend keeps
	// that remembered selection under "last_selection" in the same form.
	settingStartupSelection = "startup_selection"
	// the notes space: the folder of Markdown files (empty means the Notes
	// folder in the data directory), where daily notes go and how they are
	// named, the note a daily note starts from, the folders of templates, of
	// pasted images and of project notes, the mode a note opens in (live,
	// source or reading)
	// and how wide its text runs (narrow, medium or full).
	settingNotesVault         = "notes_vault"
	settingNotesDailyFolder   = "notes_daily_folder"
	settingNotesDailyFormat   = "notes_daily_format"
	settingNotesDailyTemplate = "notes_daily_template"
	settingNotesTemplates     = "notes_templates_folder"
	settingNotesAttachments   = "notes_attachments_folder"
	settingNotesProjects      = "notes_projects_folder"
	settingNotesEditorMode    = "notes_editor_mode"
	settingNotesLineWidth     = "notes_line_width"
)

// defaultStartupSelection is the unified inbox, which is where every version
// before #187 opened.
const defaultStartupSelection = "view:" + viewInbox

// settingUpdateCheckFreq, settingLastUpdateCheck and defaultUpdateCheckFrequency
// are defined in bind_update.go, next to the rest of the update-check logic.

// defaults for the ui preferences, applied server side so the frontend always
// receives a complete object on startup.
const (
	defaultTheme         = "system"
	defaultAccent        = "#465AF2"
	defaultDensity       = "medium"
	defaultToastPosition = "bottom-right"
	defaultSidebarWidth  = 264
	defaultListWidth     = 380
	// flag highlight styles: flag (icon only), left, both, off.
	defaultFlagHighlight = "flag"
	// avatar source preference (fallback chain): bimi_gravatar, gravatar_bimi, bimi, or
	// pfp (generated only, no network).
	defaultAvatarSource = "bimi_gravatar"
	// generated placeholder style: initials, mono, pixel, geometric.
	defaultAvatarStyle = "initials"
	// search result order: auto, relevance, newest, oldest, subjectAsc,
	// subjectDesc. "auto" reads the order off the query rather than fixing one.
	defaultSearchSort = "auto"
	// list row template: relaxed (avatar + 3 lines), comfortable (3 lines),
	// compact (2 lines), single (1 line).
	defaultRowTemplate = "relaxed"
	// how many snippet preview lines to show where the template allows it.
	defaultPreviewLines = 1
	// interface zoom factor as a string multiplier ("1" = 100%).
	defaultUIScale = "1"
	// base font size (px) for rendered email content.
	defaultMessageFont = 14
	// how many of a folder's newest message bodies a first sync fetches. Older
	// bodies stay on the server until asked for. 0 means no limit.
	defaultSyncMessageLimit = 100
	// parallel sync connections per account: every IMAP session, the IDLE
	// one included (at 3 that is 2 background workers and the IDLE session,
	// which also serves the fast lane). Sending does not consume a slot. The
	// ui offers 2..10; the backend accepts 1..10, and the throttle may lower
	// the effective size to 1 on its own.
	defaultSyncMaxParallel = 3
	minSyncMaxParallel     = 1
	maxSyncMaxParallel     = 10
	// days between background full reconciles of a folder, and the largest
	// value the setting accepts.
	defaultSyncFullReconcileDays = 7
	maxSyncFullReconcileDays     = 365
)

// UIPrefsDTO is the complete set of user-facing preferences this step exposes:
// theme, accent, density and the per-row technical-info toggles. Other settings
// come later.
type UIPrefsDTO struct {
	Theme            string `json:"theme"`
	Accent           string `json:"accent"`
	Density          string `json:"density"`
	ShowMailboxBadge bool   `json:"showMailboxBadge"`
	ShowDateTime     bool   `json:"showDateTime"`
	ShowPGP          bool   `json:"showPgp"`
	ShowAuth         bool   `json:"showAuth"`
	// layout and chrome preferences.
	ToastPosition string `json:"toastPosition"`
	PaneLocked    bool   `json:"paneLocked"`
	SidebarWidth  int    `json:"sidebarWidth"`
	ListWidth     int    `json:"listWidth"`
	// SendDelaySeconds holds an outgoing message for this many seconds so the user
	// can undo. 0 disables the delay (send immediately).
	SendDelaySeconds int `json:"sendDelaySeconds"`
	// FlagHighlight controls how flagged messages stand out in the list:
	// flag (icon only), left, right, both (colored edge bars), or off.
	FlagHighlight string `json:"flagHighlight"`
	// UnreadEmphasis tints unread rows in the list so they stand out more
	// than by weight alone. Off by default.
	UnreadEmphasis bool `json:"unreadEmphasis"`
	// RememberSaveDir opens the dialog for saving attachments in the folder
	// used last. On by default.
	RememberSaveDir bool `json:"rememberSaveDir"`
	// ShowShortcutHints shows inline keyboard shortcut chips in the ui. Off by
	// default to keep the interface clean.
	ShowShortcutHints bool `json:"showShortcutHints"`
	// TrackpadHaptics gives a tap on a Mac's trackpad when a swipe passes a
	// mark or carried mail comes over a place that takes it. On by default.
	TrackpadHaptics bool `json:"trackpadHaptics"`
	// TrackpadHapticsHover also taps when the pointer comes onto a button, a
	// row or a menu entry. Off by default.
	TrackpadHapticsHover bool `json:"trackpadHapticsHover"`
	// CoachHints shows a short hint naming the key after an action done by
	// mouse, in the new design.
	CoachHints bool `json:"coachHints"`
	// CoachHold shows the shortcuts that apply on screen while the platform
	// modifier is held, in the new design.
	CoachHold bool `json:"coachHold"`
	// ShowTips shows a one-time tip the first time a feature's context comes
	// up, in the new design.
	ShowTips bool `json:"showTips"`
	// HarvestAddresses keeps learning addresses from the mail that passes
	// through, for compose autocomplete. Off leaves only synced contacts.
	HarvestAddresses bool `json:"harvestAddresses"`
	// ShowAccountEmail shows the account email instead of its display name in the
	// sidebar account header.
	ShowAccountEmail bool `json:"showAccountEmail"`
	// AlwaysLoadImages disables remote-image blocking globally. Off by default;
	// the ui guards turning it on with a tracking warning.
	AlwaysLoadImages bool `json:"alwaysLoadImages"`
	// BlockTrackingPixels keeps detected tracking pixels blocked even when the
	// rest of a message's remote content is loaded. Off by default; the private
	// preset in onboarding turns it on.
	BlockTrackingPixels bool `json:"blockTrackingPixels"`
	// AvatarSource selects the sender-photo fallback chain: bimi_gravatar,
	// gravatar_bimi, or pfp (generated only). AvatarStyle picks the generated
	// placeholder look: initials, mono, pixel, or geometric.
	AvatarSource string `json:"avatarSource"`
	AvatarStyle  string `json:"avatarStyle"`
	// MultiSelectEnabled allows selecting several messages at once for bulk
	// actions. ShowSelectedCount toggles the "N selected" count text in the
	// selection bar; both are independent so the count can be hidden while
	// multi-select stays on.
	MultiSelectEnabled bool `json:"multiSelectEnabled"`
	ShowSelectedCount  bool `json:"showSelectedCount"`
	// SelectAllScope is how far select-all reaches: "offer" selects the loaded
	// messages and offers the rest, "all" takes the whole list at once, "loaded"
	// stops at what is on screen.
	SelectAllScope string `json:"selectAllScope"`
	// SelectAllUnified offers select-all in the unified views as well. Off by
	// default: a unified list spans every account.
	SelectAllUnified bool `json:"selectAllUnified"`
	// SearchSortText/Dated/Filtered are the remembered sort order for each shape
	// of search: words typed, a date window set, and chips only. "auto" (the
	// default) leaves the choice to the query.
	SearchSortText     string `json:"searchSortText"`
	SearchSortDated    string `json:"searchSortDated"`
	SearchSortFiltered string `json:"searchSortFiltered"`
	// SidebarIndentGuides draws vertical guide lines for nested folders.
	SidebarIndentGuides bool `json:"sidebarIndentGuides"`
	// RowTemplate selects the message-list row layout: relaxed, comfortable,
	// compact, or single. RowShowAvatar/RowShowSnippet are per-field overrides and
	// PreviewLines clamps the snippet to that many lines.
	RowTemplate    string `json:"rowTemplate"`
	RowShowAvatar  bool   `json:"rowShowAvatar"`
	RowShowSnippet bool   `json:"rowShowSnippet"`
	PreviewLines   int    `json:"previewLines"`
	// UIScale zooms the whole interface (a string multiplier, "1" = 100%).
	// MessageFontSize sets the base font size in px for rendered email content.
	UIScale         string `json:"uiScale"`
	MessageFontSize int    `json:"messageFontSize"`
	// ViewsPlacement controls how saved Views (preset searches) are surfaced:
	// "hidden" (default, feature off), "sidebar" (a group in the mailbox
	// sidebar), or "tab" (a separate Views tab/rail).
	ViewsPlacement string `json:"viewsPlacement"`
	// ShowFlaggedCount shows the count and bold styling on the sidebar Flagged
	// view. Off keeps the entry but renders it plain.
	ShowFlaggedCount bool `json:"showFlaggedCount"`
	// FlagColorSync pushes color labels to the server as imap keywords so they
	// show in other clients. Off keeps colors local only.
	FlagColorSync bool `json:"flagColorSync"`
	// ShowOfflineIndicator shows the little downloaded/offline badge on pinned
	// messages. On by default; can be hidden.
	ShowOfflineIndicator bool `json:"showOfflineIndicator"`
	// ShowUnsyncedFolder marks folders the user excluded from sync in the
	// sidebar, so a folder that stopped receiving new mail says why.
	ShowUnsyncedFolder bool `json:"showUnsyncedFolder"`
	// PaletteProfiles lists every profile directly in the command palette, so
	// one is a keystroke away rather than behind the switcher step. Off by
	// default: with a single profile the entries would be noise.
	PaletteProfiles bool `json:"paletteProfiles"`
	// RestoreTabs brings back the reading-pane tabs that were open at quit.
	// Off by default: a tab is a temporary place to park a message, and most
	// of them are finished with by the time the app closes.
	RestoreTabs bool `json:"restoreTabs"`
	// Swipe gestures on message rows (trackpad only). SwipeEnabled turns them on;
	// SwipeLeftAction/SwipeRightAction pick what each direction does
	// (delete, unread, read, flag, archive, snooze, none).
	SwipeEnabled     bool   `json:"swipeEnabled"`
	SwipeLeftAction  string `json:"swipeLeftAction"`
	SwipeRightAction string `json:"swipeRightAction"`
	// The new design's swipes: one action in each direction, an action id or
	// "none".
	SwipeLeftShort  string `json:"swipeLeftShort"`
	SwipeRightShort string `json:"swipeRightShort"`
	// RowActions shows quick buttons over a hovered row in the new design;
	// RowActionList names them in order, comma separated, five at most.
	RowActions    bool   `json:"rowActions"`
	RowActionList string `json:"rowActionList"`
	// HTMLColors is how html mail is coloured in a dark theme: "auto" adapts
	// plain and lightly styled mail and keeps designed mail on a light sheet,
	// "adapt" adapts all of it, "original" keeps every message as sent.
	HTMLColors string `json:"htmlColors"`
	// ComposeVimMode enables vim keybindings in the compose editor.
	ComposeVimMode bool `json:"composeVimMode"`
	// DownloadIncludeAttachments is the remembered default for the bulk range
	// download's per-run attachment choice.
	DownloadIncludeAttachments bool `json:"downloadIncludeAttachments"`
	// AppVimMode enables global vim-style navigation (h/j/k/l and friends) for
	// moving around the app window itself, outside of compose.
	AppVimMode bool `json:"appVimMode"`
	// Language is the ui locale code (en, de, fr, nl, es, etc). Defaults to English;
	// the frontend only ever picks something else on an explicit user choice.
	Language string `json:"language"`
	// LowPowerMode pauses periodic auto-sync, blocks starting new bulk offline
	// downloads, and skips the post-sync address-book rescan.
	LowPowerMode bool `json:"lowPowerMode"`
	// AutoSyncIntervalSeconds is how often every account gets a full sync pass,
	// on top of the always-on imap idle push. 0 disables it.
	AutoSyncIntervalSeconds int `json:"autoSyncIntervalSeconds"`
	// DefaultEditorMode is the editor a new compose session starts in:
	// plaintext, markdown, or wysiwyg.
	DefaultEditorMode string `json:"defaultEditorMode"`
	// ComposeAutocomplete offers address-book suggestions while typing a
	// recipient. On by default.
	ComposeAutocomplete bool `json:"composeAutocomplete"`
	// ComposeChips renders recipients as removable chips. When off, the
	// recipient fields fall back to a plain comma-separated text input.
	ComposeChips bool `json:"composeChips"`
	// ComposeMarkdown formats Markdown as it is typed in the composer. Off by
	// default.
	ComposeMarkdown bool `json:"composeMarkdown"`
	// SmoothCaret glides the text caret of the compose editor between
	// positions in the new design. On by default.
	SmoothCaret bool `json:"smoothCaret"`
	// UpdateCheckFrequency controls the automatic GitHub-releases update
	// check: off (default), startup (every launch), weekly, or monthly. A
	// manual check ("Check now" in settings) always runs regardless.
	UpdateCheckFrequency string `json:"updateCheckFrequency"`
	// EmptyStateImage is a data-uri image shown in the reading pane when no
	// message is open. Empty means the bundled Pelton logo.
	EmptyStateImage string `json:"emptyStateImage"`
	// EmptyStateFullscreen shows the empty-state image as a full-bleed cover
	// background instead of a small centered mark. Off by default.
	EmptyStateFullscreen bool `json:"emptyStateFullscreen"`
	// CornerStyle picks the corner radius look: default, square, or round.
	CornerStyle string `json:"cornerStyle"`
	// Design picks the interface design: new or classic.
	Design string `json:"design"`
	// LayoutMode arranges the mail panes in the new design: columns or stacked.
	LayoutMode string `json:"layoutMode"`
	// NavStyle places the Mail/Contacts/Calendar switcher: rail, footer, tabs
	// or hidden.
	NavStyle string `json:"navStyle"`
	// RailSide is the window edge the rail sits on: left or right.
	RailSide string `json:"railSide"`
	// RailPins lists the views pinned to the middle of the rail, comma
	// separated, in display order.
	RailPins string `json:"railPins"`
	// SpaceOrder lists the space keys in navigation order, comma separated.
	// Keys it leaves out follow in their default order.
	SpaceOrder string `json:"spaceOrder"`
	// HiddenSpaces lists the space keys left out of the navigation, comma
	// separated. Mail is never hidden.
	HiddenSpaces string `json:"hiddenSpaces"`
	// PaneStyle draws the panes in the new design: hybrid, flat or soft.
	PaneStyle string `json:"paneStyle"`
	// AvatarPlacement puts the sender picture in its own column, inline in the
	// address line, or hides it: column, inline or hidden.
	AvatarPlacement string `json:"avatarPlacement"`
	// ContactsView is how the contacts space shows its contacts: panes or grid.
	ContactsView string `json:"contactsView"`
	// ListHeight is the message list height in the stacked layout, in pixels.
	ListHeight int `json:"listHeight"`
	// NativeTitlebar uses the operating system's title bar instead of the
	// integrated one.
	NativeTitlebar bool `json:"nativeTitlebar"`
	// QuickFilterBar shows the quick filter bar (unread, flagged, attachments,
	// contacts, text) above the message list in the new design.
	QuickFilterBar bool `json:"quickFilterBar"`
	// ComposeOpenIn is where a new message, reply or forward opens in the new
	// design: window, docked or tab.
	ComposeOpenIn string `json:"composeOpenIn"`
	// ThreadedList shows the message list as conversations in the new design.
	ThreadedList bool `json:"threadedList"`
	// AfterMove is what the reader opens once the open message is archived,
	// deleted or moved in the new design: older, newer or list.
	AfterMove string `json:"afterMove"`
	// AfterReplySend is what plain Send does after a reply or forward goes
	// out: nothing or archive.
	AfterReplySend string `json:"afterReplySend"`
	// ReplyQuoteHTML quotes an html mail with its formatting in a reply or
	// forward written in the rich editor; off quotes it as plain text.
	ReplyQuoteHTML bool `json:"replyQuoteHtml"`
	// SendRemindAfter is when Send and remind sets its reminder: tomorrow,
	// threeDays or week.
	SendRemindAfter string `json:"sendRemindAfter"`
	// WarnMissingAttachment asks before sending a message whose text speaks of
	// an attachment it does not carry. On by default.
	WarnMissingAttachment bool `json:"warnMissingAttachment"`
	// WarnEmptySubject asks before sending a message without a subject. On by
	// default.
	WarnEmptySubject bool `json:"warnEmptySubject"`
	// SplitInbox splits the inbox into tabs in the new design. SplitTabs is
	// the tab order, SplitActive the tab last shown.
	SplitInbox  bool   `json:"splitInbox"`
	SplitTabs   string `json:"splitTabs"`
	SplitActive string `json:"splitActive"`
	// ReaderWidth caps the reading column in the new design: narrow, medium
	// or full.
	ReaderWidth string `json:"readerWidth"`
	// SenderPanel shows the panel about the open message's sender beside the
	// reader in the new design.
	SenderPanel bool `json:"senderPanel"`
	// MailDates marks the dates a mail names in the reader, with a preview of
	// the calendar around them on hover.
	MailDates bool `json:"mailDates"`
	// MyDayPanel shows today's agenda and tasks beside the mail surface in the
	// new design.
	MyDayPanel bool `json:"myDayPanel"`
	// ProjectsView is how the Projects space lists projects: grid or list.
	ProjectsView string `json:"projectsView"`
	// ProjectSuggestions offers, in the reader, to file mail from a project's
	// people under that project.
	ProjectSuggestions bool `json:"projectSuggestions"`
	// FeedsRefreshMinutes is how often feeds are fetched, 0 for only by hand.
	// FeedsKeepDays and FeedsKeepCount are the retention rules (0 turns one
	// off); starred and read-later entries are always kept.
	FeedsRefreshMinutes int `json:"feedsRefreshMinutes"`
	FeedsKeepDays       int `json:"feedsKeepDays"`
	FeedsKeepCount      int `json:"feedsKeepCount"`
	// FeedsLoadImages shows the remote images of every feed without asking.
	FeedsLoadImages bool `json:"feedsLoadImages"`
	// FeedsMarkReadOnScroll marks entries read as they scroll out of the top
	// of the list.
	FeedsMarkReadOnScroll bool `json:"feedsMarkReadOnScroll"`
	// ThemeID selects an installed custom theme (see bind_themes.go). Empty
	// means the built-in default themes driven by the Theme setting.
	ThemeID string `json:"themeId"`
	// MenuBarInApp shows the in-app menu bar on macOS (it is always shown on
	// Windows/Linux regardless of this). MenuBarNativeMinimal then reduces the
	// native macOS menu to the app menu, dropping the duplicated submenus.
	MenuBarInApp         bool `json:"menuBarInApp"`
	MenuBarNativeMinimal bool `json:"menuBarNativeMinimal"`
	// WindowMaterial is the stored native material preference (Liquid Glass
	// on macOS, Mica on Windows); whether the running window has it is
	// WindowMaterialActive.
	WindowMaterial bool `json:"windowMaterial"`
	// OCRLanguages is the "+" joined list of tesseract languages the pdf
	// viewer reads with; empty follows the ui language.
	OCRLanguages string `json:"ocrLanguages"`
	// MenuBarIcons shows icons next to the in-app menu bar's dropdown items.
	MenuBarIcons bool `json:"menuBarIcons"`
	// TimeFormat picks the clock for rendered times: auto (locale), 12, or 24.
	TimeFormat string `json:"timeFormat"`
	// ReduceMotion disables ui transitions and animations.
	ReduceMotion bool `json:"reduceMotion"`
	// HandCursor shows the browser hand over clickable chrome instead of the
	// native arrow.
	HandCursor bool `json:"handCursor"`
	// UnreadBadge shows the unread count on the dock icon on macOS, or the unread
	// dot on the tray icon on Windows and Linux.
	UnreadBadge bool `json:"unreadBadge"`
	// ThemeDarkStart/ThemeDarkEnd bound the dark window ("HH:MM") for the
	// schedule theme mode.
	ThemeDarkStart string `json:"themeDarkStart"`
	ThemeDarkEnd   string `json:"themeDarkEnd"`
	// BodyFont is the reader fallback font for mail bodies.
	BodyFont string `json:"bodyFont"`
	// ComposeFont is the font new mail is written and sent in, "" for none.
	ComposeFont string `json:"composeFont"`
	// UIFont and MonoFont override the interface and monospace font tokens.
	UIFont   string `json:"uiFont"`
	MonoFont string `json:"monoFont"`
	// SenderFonts lets a message use the font families it asks for. Off renders
	// every message in BodyFont instead.
	SenderFonts bool `json:"senderFonts"`
	// NotifyNewMail raises a native OS notification when new mail lands in an
	// inbox. Off by default. VIP-sender notifications fire regardless of this
	// (see bind_vip.go), so important senders cut through when it is off.
	NotifyNewMail bool `json:"notifyNewMail"`
	// NotifyActionArchive, NotifyActionMarkRead and NotifyActionReply choose
	// which buttons a new-mail notification carries.
	NotifyActionArchive  bool `json:"notifyActionArchive"`
	NotifyActionMarkRead bool `json:"notifyActionMarkRead"`
	NotifyActionReply    bool `json:"notifyActionReply"`
	// NotifyCodes announces a one-time code that has just arrived, with a
	// button that copies it.
	NotifyCodes bool `json:"notifyCodes"`
	// CleanLinks removes tracking parameters and redirect wrappers from links
	// opened from a mail.
	CleanLinks bool `json:"cleanLinks"`
	// PrivacyCounters keeps the privacy report's counters.
	PrivacyCounters bool `json:"privacyCounters"`
	// UnsubscribeGraceDays is how long after an unsubscribe mail from the
	// list may still arrive before Pelton says they are still sending.
	UnsubscribeGraceDays int `json:"unsubscribeGraceDays"`
	// AutoconfigLookup is whether the add-mailbox wizard may look up a typed
	// address's domain: ask (default), allow or manual.
	AutoconfigLookup string `json:"autoconfigLookup"`
	// VerboseSync shows which mailbox is currently syncing in the status line,
	// with the account and server it is talking to. SyncProgressBar puts a real
	// progress bar next to it, counting message bodies rather than mailboxes.
	VerboseSync     bool `json:"verboseSync"`
	SyncProgressBar bool `json:"syncProgressBar"`
	// StatusClock shows the date and time in the status bar, StatusUnread the
	// unread count of the unified inbox.
	StatusClock  bool `json:"statusClock"`
	StatusUnread bool `json:"statusUnread"`
	// ChatEnabled turns the Matrix chat space on. Off by default: nothing
	// chat related runs or connects until it is on.
	ChatEnabled bool `json:"chatEnabled"`
	// AutoEncrypt is automatic encryption. Off by default: until it is on no
	// key is made, no header added and nothing looked up.
	AutoEncrypt bool `json:"autoEncrypt"`
	// ChatSendReceipts sends public read receipts in chat; off keeps them
	// private.
	ChatSendReceipts bool `json:"chatSendReceipts"`
	// ChatSendTyping tells chat rooms while the user types.
	ChatSendTyping bool `json:"chatSendTyping"`
	// ChatNotify picks which chat messages notify: all, mentions (direct
	// messages and mentions, the default) or off.
	ChatNotify string `json:"chatNotify"`
	// ChatMarkdown formats chat messages as Markdown when sent.
	ChatMarkdown bool `json:"chatMarkdown"`
	// MarkReadOnOpen marks a message read when it is opened in the list.
	MarkReadOnOpen bool `json:"markReadOnOpen"`
	// OpenOnArrow opens the message the arrow keys move to in the list, instead
	// of only highlighting it until Enter.
	OpenOnArrow bool `json:"openOnArrow"`
	// SignatureAboveQuote puts a reply's footer between the reply and the
	// quoted original instead of below the quote.
	SignatureAboveQuote bool `json:"signatureAboveQuote"`
	// CloseAction is what the window's close button does: "background" keeps
	// Pelton running and syncing with the window hidden, "quit" exits.
	CloseAction string `json:"closeAction"`
	// StartHidden keeps the window hidden at launch (#483).
	StartHidden bool `json:"startHidden"`
	// QuickCompose registers QuickComposeShortcut as a system-wide shortcut
	// that opens a small compose window. Off by default; the shortcut is a
	// Wails accelerator such as "Ctrl+Alt+M".
	QuickCompose         bool   `json:"quickCompose"`
	QuickComposeShortcut string `json:"quickComposeShortcut"`
	// AppLock is whether the app lock is on. It is turned on and off through
	// EnableAppLock and DisableAppLock. AppLockIdleMinutes locks after that
	// long unused (0 only on demand), AppLockOnLaunch starts locked, and
	// AppLockHideNotifications keeps senders and subjects out of
	// notifications while locked.
	AppLock                  bool `json:"appLock"`
	AppLockIdleMinutes       int  `json:"appLockIdleMinutes"`
	AppLockOnLaunch          bool `json:"appLockOnLaunch"`
	AppLockHideNotifications bool `json:"appLockHideNotifications"`
	// SyncMessageLimit is the sync window: how many of a folder's newest
	// messages are kept with their bodies. Older ones stay on the server until
	// asked for; raising it fetches the newly admitted ones. 0 means no limit.
	// SyncAutoBackfill fetches the next batch automatically on reaching the end
	// of the list; off puts it behind a button instead.
	SyncMessageLimit int  `json:"syncMessageLimit"`
	SyncAutoBackfill bool `json:"syncAutoBackfill"`
	// SyncMaxParallel is how many IMAP sessions one account may use at once,
	// IDLE included. Clamped to 1–10 (the ui offers 2–10). Sending does not
	// use one.
	SyncMaxParallel int `json:"syncMaxParallel"`
	// SyncFullReconcileDays is how many days a folder may go without a full
	// reconcile before it is re-checked in the background; 0 means only
	// manual Sync does, for folders not checked in a day.
	SyncFullReconcileDays int `json:"syncFullReconcileDays"`
	// StartupSelection is what the sidebar selects on launch: "view:<key>" for a
	// unified view, "folder:<id>" for one account folder, or "last" to restore
	// the previous session. A target that no longer exists falls back to the
	// unified inbox.
	StartupSelection string `json:"startupSelection"`
	// LogToFile writes the app's own log to a rotating file in the data
	// directory, at LogLevel. LogMessageMetadata additionally allows subjects
	// and senders into it for debugging sync. CrashLogs leaves a stack behind
	// when the app panics. All off by default on a stable build; a nightly
	// defaults the file log and crash reports on. Nothing is ever uploaded.
	LogToFile          bool   `json:"logToFile"`
	LogLevel           string `json:"logLevel"`
	LogMessageMetadata bool   `json:"logMessageMetadata"`
	CrashLogs          bool   `json:"crashLogs"`
	// NotesVault is the notes folder the user chose, empty for the Notes
	// folder in the data directory. NotesDailyFolder and NotesDailyFormat
	// place and name the daily notes (YYYY-MM-DD style tokens);
	// NotesDailyTemplate is the template note a daily note starts from, empty
	// for the built-in one. NotesTemplatesFolder holds the templates and
	// NotesAttachmentsFolder pasted images. NotesProjectsFolder holds a
	// folder of notes per project. NotesEditorMode is how a note opens: live,
	// source or reading. NotesLineWidth caps the text: narrow, medium or full.
	NotesVault             string `json:"notesVault"`
	NotesDailyFolder       string `json:"notesDailyFolder"`
	NotesDailyFormat       string `json:"notesDailyFormat"`
	NotesDailyTemplate     string `json:"notesDailyTemplate"`
	NotesTemplatesFolder   string `json:"notesTemplatesFolder"`
	NotesAttachmentsFolder string `json:"notesAttachmentsFolder"`
	NotesProjectsFolder    string `json:"notesProjectsFolder"`
	NotesEditorMode        string `json:"notesEditorMode"`
	NotesLineWidth         string `json:"notesLineWidth"`
}

// GetUIPrefs returns all ui preferences with defaults filled in, so startup is a
// single round trip and the frontend never has to know the default values.
func (a *App) GetUIPrefs() (UIPrefsDTO, error) {
	if err := a.ready(); err != nil {
		return UIPrefsDTO{}, err
	}
	return UIPrefsDTO{
		Theme:                a.stringSetting(storage.SettingTheme, defaultTheme),
		Accent:               a.stringSetting(settingAccent, defaultAccent),
		Density:              a.stringSetting(settingDensity, defaultDensity),
		ShowMailboxBadge:     a.boolSetting(settingShowBadge, true),
		ShowDateTime:         a.boolSetting(settingShowDateTime, true),
		ShowPGP:              a.boolSetting(settingShowPGP, true),
		ShowAuth:             a.boolSetting(settingShowAuth, true),
		ToastPosition:        a.stringSetting(settingToastPosition, defaultToastPosition),
		PaneLocked:           a.boolSetting(settingPaneLocked, false),
		SidebarWidth:         a.intSetting(settingSidebarWidth, defaultSidebarWidth),
		ListWidth:            a.intSetting(settingListWidth, defaultListWidth),
		SendDelaySeconds:     a.intSetting(settingSendDelay, 0),
		FlagHighlight:        a.stringSetting(settingFlagHighlight, defaultFlagHighlight),
		UnreadEmphasis:       a.boolSetting(settingUnreadEmphasis, false),
		RememberSaveDir:      a.boolSetting(settingRememberSaveDir, true),
		ShowShortcutHints:    a.boolSetting(settingShortcutHints, true),
		TrackpadHaptics:      a.boolSetting(settingTrackpadHaptics, true),
		TrackpadHapticsHover: a.boolSetting(settingTrackpadHover, false),
		CoachHints:           a.boolSetting(settingCoachHints, true),
		CoachHold:            a.boolSetting(settingCoachHold, true),
		ShowTips:             a.boolSetting(settingShowTips, true),
		HarvestAddresses:     a.harvestAddresses(),
		ShowAccountEmail:     a.boolSetting(settingAccountEmail, false),
		AlwaysLoadImages:     a.boolSetting(settingRemoteAlways, false),
		BlockTrackingPixels:  a.blockTrackers(),
		AvatarSource:         a.stringSetting(settingAvatarSource, defaultAvatarSource),
		AvatarStyle:          a.stringSetting(settingAvatarStyle, defaultAvatarStyle),
		MultiSelectEnabled:   a.boolSetting(settingMultiSelect, true),
		ShowSelectedCount:    a.boolSetting(settingSelectedCount, true),
		SelectAllScope:       a.stringSetting(settingSelectAllScope, "offer"),
		SelectAllUnified:     a.boolSetting(settingSelectAllUnified, false),
		SearchSortText:       a.stringSetting(settingSearchSortText, defaultSearchSort),
		SearchSortDated:      a.stringSetting(settingSearchSortDated, defaultSearchSort),
		SearchSortFiltered:   a.stringSetting(settingSearchSortFiltered, defaultSearchSort),
		SidebarIndentGuides:  a.boolSetting(settingIndentGuides, false),
		RowTemplate:          a.stringSetting(settingRowTemplate, defaultRowTemplate),
		RowShowAvatar:        a.boolSetting(settingRowAvatar, true),
		RowShowSnippet:       a.boolSetting(settingRowSnippet, true),
		PreviewLines:         a.intSetting(settingPreviewLines, defaultPreviewLines),
		UIScale:              a.stringSetting(settingUIScale, defaultUIScale),
		MessageFontSize:      a.intSetting(settingMessageFont, defaultMessageFont),
		ShowFlaggedCount:     a.boolSetting(settingFlaggedCount, true),
		ViewsPlacement:       a.stringSetting(settingViewsPlacement, "hidden"),

		FlagColorSync:              a.boolSetting(settingFlagColorSync, false),
		ShowOfflineIndicator:       a.boolSetting(settingShowOffline, true),
		ShowUnsyncedFolder:         a.boolSetting(settingShowUnsyncedFolder, true),
		RestoreTabs:                a.boolSetting(settingRestoreTabs, false),
		PaletteProfiles:            a.boolSetting(settingPaletteProfiles, false),
		SwipeEnabled:               a.boolSetting(settingSwipeEnabled, true),
		SwipeLeftAction:            a.stringSetting(settingSwipeLeft, "delete"),
		SwipeRightAction:           a.stringSetting(settingSwipeRight, "unread"),
		SwipeLeftShort:             a.stringSetting(settingSwipeLeftShort, "archive"),
		SwipeRightShort:            a.stringSetting(settingSwipeRightShort, "read"),
		RowActions:                 a.boolSetting(settingRowActions, true),
		RowActionList:              a.stringSetting(settingRowActionList, "archive,delete,done,snooze,pin"),
		HTMLColors:                 a.stringSetting(settingHTMLColors, "auto"),
		ComposeVimMode:             a.boolSetting(settingVimMode, false),
		DownloadIncludeAttachments: a.boolSetting(settingDownloadAtts, true),
		AppVimMode:                 a.boolSetting(settingAppVimMode, false),
		Language:                   a.stringSetting(settingLanguage, "en"),
		LowPowerMode:               a.boolSetting(settingLowPower, false),
		AutoSyncIntervalSeconds:    a.intSetting(settingAutoSync, 900),
		DefaultEditorMode:          a.stringSetting(settingDefaultEditor, "plaintext"),
		ComposeAutocomplete:        a.boolSetting(settingComposeAutocomplete, true),
		ComposeChips:               a.boolSetting(settingComposeChips, true),
		ComposeMarkdown:            a.boolSetting(settingComposeMarkdown, false),
		SmoothCaret:                a.boolSetting(settingSmoothCaret, true),
		UpdateCheckFrequency:       a.stringSetting(settingUpdateCheckFreq, defaultUpdateCheckFrequency),
		EmptyStateImage:            a.stringSetting(settingEmptyStateImage, ""),
		EmptyStateFullscreen:       a.boolSetting(settingEmptyStateFull, false),
		CornerStyle:                a.stringSetting(settingCornerStyle, "default"),
		Design:                     a.stringSetting(settingDesign, "new"),
		LayoutMode:                 a.stringSetting(settingLayoutMode, "columns"),
		NavStyle:                   a.stringSetting(settingNavStyle, "rail"),
		RailSide:                   a.stringSetting(settingRailSide, "left"),
		RailPins:                   a.stringSetting(settingRailPins, ""),
		SpaceOrder:                 a.stringSetting(settingSpaceOrder, ""),
		HiddenSpaces:               a.stringSetting(settingHiddenSpaces, ""),
		PaneStyle:                  a.stringSetting(settingPaneStyle, "hybrid"),
		AvatarPlacement:            a.stringSetting(settingAvatarPlacement, "inline"),
		ContactsView:               a.stringSetting(settingContactsView, "panes"),
		ListHeight:                 a.intSetting(settingListHeight, 320),
		NativeTitlebar:             a.boolSetting(settingNativeTitlebar, false),
		QuickFilterBar:             a.boolSetting(settingQuickFilterBar, false),
		ComposeOpenIn:              a.stringSetting(settingComposeOpenIn, "window"),
		ThreadedList:               a.boolSetting(settingThreadedList, true),
		AfterMove:                  a.stringSetting(settingAfterMove, "older"),
		AfterReplySend:             a.stringSetting(settingAfterReplySend, "nothing"),
		ReplyQuoteHTML:             a.boolSetting(settingReplyQuoteHTML, true),
		SendRemindAfter:            a.stringSetting(settingSendRemindAfter, "threeDays"),
		WarnMissingAttachment:      a.boolSetting(settingWarnMissingAttachment, true),
		WarnEmptySubject:           a.boolSetting(settingWarnEmptySubject, true),
		SplitInbox:                 a.boolSetting(settingSplitInbox, false),
		SplitTabs:                  a.stringSetting(settingSplitTabs, defaultSplitTabs),
		SplitActive:                a.stringSetting(settingSplitActive, ""),
		ReaderWidth:                a.stringSetting(settingReaderWidth, "full"),
		SenderPanel:                a.boolSetting(settingSenderPanel, false),
		MailDates:                  a.boolSetting(settingMailDates, true),
		MyDayPanel:                 a.boolSetting(settingMyDayPanel, false),
		ProjectsView:               a.stringSetting(settingProjectsView, "grid"),
		ProjectSuggestions:         a.boolSetting(settingProjectSuggestions, true),
		FeedsRefreshMinutes:        a.intSetting(settingFeedsRefresh, defaultFeedsRefresh),
		FeedsKeepDays:              a.intSetting(settingFeedsKeepDays, defaultFeedsKeepDays),
		FeedsKeepCount:             a.intSetting(settingFeedsKeepCount, defaultFeedsKeepCount),
		FeedsLoadImages:            a.boolSetting(settingFeedsLoadImages, false),
		FeedsMarkReadOnScroll:      a.boolSetting(settingFeedsMarkScroll, false),
		ThemeID:                    a.stringSetting(settingThemeID, ""),
		MenuBarInApp:               a.boolSetting(settingMenuBarInApp, false),
		MenuBarNativeMinimal:       a.boolSetting(settingMenuBarNativeMinimal, false),
		WindowMaterial:             a.boolSetting(settingWindowMaterial, false),
		OCRLanguages:               a.stringSetting(settingOCRLanguages, ""),
		MenuBarIcons:               a.boolSetting(settingMenuBarIcons, false),
		TimeFormat:                 a.stringSetting(settingTimeFormat, "auto"),
		ReduceMotion:               a.boolSetting(settingReduceMotion, false),
		HandCursor:                 a.boolSetting(settingHandCursor, false),
		UnreadBadge:                a.boolSetting(settingUnreadBadge, true),
		ThemeDarkStart:             a.stringSetting(settingThemeDarkStart, "19:00"),
		ThemeDarkEnd:               a.stringSetting(settingThemeDarkEnd, "07:00"),
		BodyFont:                   a.stringSetting(settingBodyFont, "system"),
		ComposeFont:                a.stringSetting(settingComposeFont, ""),
		UIFont:                     a.stringSetting(settingUIFont, "default"),
		MonoFont:                   a.stringSetting(settingMonoFont, "default"),
		SenderFonts:                a.senderFonts(),
		NotifyNewMail:              a.boolSetting(settingNotifyNewMail, false),
		NotifyActionArchive:        a.boolSetting(settingNotifyActionArchive, true),
		NotifyActionMarkRead:       a.boolSetting(settingNotifyActionMarkRead, true),
		NotifyActionReply:          a.boolSetting(settingNotifyActionReply, true),
		NotifyCodes:                a.boolSetting(settingNotifyCodes, true),
		CleanLinks:                 a.boolSetting(settingCleanLinks, false),
		PrivacyCounters:            a.privacyCounting(),
		UnsubscribeGraceDays:       a.unsubscribeGraceDays(),
		AutoconfigLookup:           a.stringSetting(settingAutoconfigLookup, "ask"),
		VerboseSync:                a.boolSetting(settingVerboseSync, false),
		SyncProgressBar:            a.boolSetting(settingSyncProgress, true),
		StatusClock:                a.boolSetting(settingStatusClock, true),
		StatusUnread:               a.boolSetting(settingStatusUnread, true),
		ChatEnabled:                a.boolSetting(settingChatEnabled, false),
		AutoEncrypt:                a.boolSetting(settingAutoEncrypt, false),
		ChatSendReceipts:           a.boolSetting(settingChatSendReceipts, true),
		ChatSendTyping:             a.boolSetting(settingChatSendTyping, true),
		ChatNotify:                 a.stringSetting(settingChatNotify, "mentions"),
		ChatMarkdown:               a.boolSetting(settingChatMarkdown, true),
		MarkReadOnOpen:             a.boolSetting(settingMarkReadOnOpen, true),
		OpenOnArrow:                a.boolSetting(settingOpenOnArrow, false),
		SignatureAboveQuote:        a.boolSetting(settingSignatureAboveQuote, false),
		CloseAction:                a.stringSetting(settingCloseAction, closeActionBackground),
		StartHidden:                a.startHiddenEnabled(),
		QuickCompose:               a.boolSetting(settingQuickCompose, false),
		QuickComposeShortcut:       a.stringSetting(settingQuickComposeShortcut, defaultQuickComposeShortcut()),
		AppLock:                    a.boolSetting(settingAppLock, false) && a.lockMethod() != "",
		AppLockIdleMinutes:         max(a.intSetting(settingAppLockIdle, defaultAppLockIdle), 0),
		AppLockOnLaunch:            a.boolSetting(settingAppLockOnLaunch, true),
		AppLockHideNotifications:   a.boolSetting(settingAppLockHideNotifications, true),
		SyncMessageLimit:           a.syncMessageLimit(),
		SyncAutoBackfill:           a.boolSetting(settingSyncAutoBackfill, true),
		SyncMaxParallel:            a.syncMaxParallel(),
		SyncFullReconcileDays:      a.fullReconcileDays(),
		StartupSelection:           a.stringSetting(settingStartupSelection, defaultStartupSelection),
		LogToFile:                  a.logsOn(),
		LogLevel:                   logging.LevelName(a.logLevel()),
		LogMessageMetadata:         a.boolSetting(settingLogMessageMetadata, false),
		CrashLogs:                  a.crashLogsOn(),
		NotesVault:                 a.stringSetting(settingNotesVault, ""),
		NotesDailyFolder:           a.stringSetting(settingNotesDailyFolder, "Daily"),
		NotesDailyFormat:           a.stringSetting(settingNotesDailyFormat, "YYYY-MM-DD"),
		NotesDailyTemplate:         a.stringSetting(settingNotesDailyTemplate, ""),
		NotesTemplatesFolder:       a.stringSetting(settingNotesTemplates, "Templates"),
		NotesAttachmentsFolder:     a.stringSetting(settingNotesAttachments, defaultAttachmentsDir),
		NotesProjectsFolder:        a.stringSetting(settingNotesProjects, defaultProjectsDir),
		NotesEditorMode:            a.stringSetting(settingNotesEditorMode, "live"),
		NotesLineWidth:             a.stringSetting(settingNotesLineWidth, "medium"),
	}, nil
}

// GetSetting returns a single setting's raw value. found is false when the key
// has never been written, so the frontend can fall back to its own default.
func (a *App) GetSetting(key string) (SettingResult, error) {
	if err := a.ready(); err != nil {
		return SettingResult{}, err
	}
	value, err := a.store.Get(a.ctx, key)
	if isSettingMissing(err) {
		return SettingResult{Found: false}, nil
	}
	if err != nil {
		return SettingResult{}, err
	}
	return SettingResult{Value: value, Found: true}, nil
}

// SetSetting writes a single setting.
func (a *App) SetSetting(key, value string) error {
	if err := a.ready(); err != nil {
		return err
	}
	if protectedLockSettings[key] {
		return errLockSetting
	}
	if key == settingQuickCompose || key == settingQuickComposeShortcut {
		return errQuickComposeSetting
	}
	if key == settingSyncMaxParallel {
		n, err := strconv.Atoi(value)
		if err != nil {
			n = defaultSyncMaxParallel
		}
		value = strconv.Itoa(clampSyncMaxParallel(n))
	}
	if key == settingSyncFullReconcileDays {
		n, err := strconv.Atoi(value)
		if err != nil {
			n = defaultSyncFullReconcileDays
		}
		value = strconv.Itoa(clampFullReconcileDays(n))
	}
	var limitRaisedFrom, limitRaisedTo int
	var raiseMessageLimit bool
	if key == settingSyncMessageLimit {
		limitRaisedFrom = a.syncMessageLimit()
		n, err := strconv.Atoi(value)
		if err != nil {
			n = defaultSyncMessageLimit
		}
		if n < 0 {
			n = 0
		}
		limitRaisedTo = n
		value = strconv.Itoa(n)
		raiseMessageLimit = syncMessageLimitExpanded(limitRaisedFrom, limitRaisedTo)
	}
	if err := a.store.Set(a.ctx, key, value); err != nil {
		return err
	}
	if key == settingAppLockIdle && a.lock != nil {
		a.applyLockSettings()
	}
	if raiseMessageLimit {
		from, to := limitRaisedFrom, limitRaisedTo
		goSafe("expanding sync window", func() { a.enqueueSyncLimitDelta(from, to) })
	}
	if key == settingSyncMaxParallel {
		a.reconfigureSyncPools()
	}
	if key == storage.SettingTheme {
		a.applyNativeTheme(value)
	}
	if key == settingLanguage || key == settingMenuBarInApp || key == settingMenuBarNativeMinimal {
		a.RebuildMenu()
	}
	if key == settingLogToFile || key == settingLogLevel || key == settingLogMessageMetadata || key == settingCrashLogs {
		a.applyLogSettings()
	}
	if key == settingDesign || key == settingNativeTitlebar {
		a.refreshWindowFrame()
	}
	if key == settingCharsetFallback {
		a.applyCharsetFallback()
	}
	if key == settingBackgroundCheck || key == settingInstantNotifications {
		a.applyBackgroundCheck()
	}
	if key == settingStartHidden {
		if err := a.writeStartHidden(value == "true"); err != nil {
			return err
		}
	}
	if key == settingUnreadBadge || key == settingLanguage {
		a.applyUnreadBadge()
	}
	if key == settingChatEnabled {
		a.chatSettingChanged(value)
	}
	if key == settingAutoEncrypt || key == settingKeySourceAutocrypt {
		a.loadAutoEncryptFlags()
	}
	if key == settingIndexDecrypted {
		// rebuilt from scratch rather than re-indexed in place: switching this
		// off has to remove the plaintext already written, and overwriting
		// documents would leave it in the index's older segments.
		goSafe("rebuilding the search index", func() { _ = a.rebuildSearchIndex() })
	}
	return nil
}

// applyNativeTheme pushes the app's theme choice onto the native window
// chrome (title bar/menu strip on Windows; no-op on macOS/Linux).
func (a *App) applyNativeTheme(theme string) {
	switch theme {
	case "dark", "oled":
		a.setNativeTheme(nativeThemeDark)
	case "light":
		a.setNativeTheme(nativeThemeLight)
	default:
		a.setNativeTheme(nativeThemeSystem)
	}
}

// SettingResult is a setting lookup that distinguishes unset from empty.
type SettingResult struct {
	Value string `json:"value"`
	Found bool   `json:"found"`
}

// stringSetting reads a string setting, returning def when unset, on error, or
// if the store hasn't opened yet (domReady can fire before startup finishes
// opening a large store, see app.go) so startup never fails on a missing
// preference.
func (a *App) stringSetting(key, def string) string {
	if a.store == nil {
		return def
	}
	value, err := a.store.Get(a.ctx, key)
	if err != nil || value == "" {
		return def
	}
	return value
}

// boolSetting reads a bool setting, returning def when unset, unparsable, or
// if the store hasn't opened yet.
func (a *App) boolSetting(key string, def bool) bool {
	if a.store == nil {
		return def
	}
	value, err := a.store.GetBool(a.ctx, key)
	if err != nil {
		return def
	}
	return value
}

// intSetting reads an int setting, returning def when unset, unparsable, or if
// the store hasn't opened yet.
func (a *App) intSetting(key string, def int) int {
	if a.store == nil {
		return def
	}
	value, err := a.store.GetInt(a.ctx, key)
	if err != nil {
		return def
	}
	return value
}

// clampSyncMaxParallel keeps a parallel-sync setting inside 1–10.
func clampSyncMaxParallel(n int) int {
	if n < minSyncMaxParallel {
		return minSyncMaxParallel
	}
	if n > maxSyncMaxParallel {
		return maxSyncMaxParallel
	}
	return n
}

// syncMessageLimitExpanded reports whether newLimit admits more local bodies
// than oldLimit. Zero means unlimited (all local bodies per protocol rules).
func syncMessageLimitExpanded(oldLimit, newLimit int) bool {
	if newLimit == oldLimit {
		return false
	}
	if oldLimit == 0 {
		return false
	}
	if newLimit == 0 {
		return true
	}
	return newLimit > oldLimit
}

// syncMaxParallel is how many sync connections one account may use at once.
// An unset or unparsable value is the default; a stored value outside 1–10 is
// clamped so a hand-edited setting cannot open more sessions than the pool
// allows.
func (a *App) syncMaxParallel() int {
	return clampSyncMaxParallel(a.intSetting(settingSyncMaxParallel, defaultSyncMaxParallel))
}

// accountSyncMaxParallel is how many sync connections one account may use: its
// own override when set, otherwise the global setting, clamped to 1–10.
func (a *App) accountSyncMaxParallel(accountID int64) int {
	if a.store != nil {
		if acct, err := a.store.GetAccount(a.ctx, accountID); err == nil && acct.SyncMaxParallel != nil {
			return clampSyncMaxParallel(*acct.SyncMaxParallel)
		}
	}
	return a.syncMaxParallel()
}

// reconfigureSyncPools pushes the current parallelism onto every running pool.
// Accounts with an override keep it; they land on the same value either way.
// A pool between two runtimes of its account gets it too.
func (a *App) reconfigureSyncPools() {
	a.sessionPoolsMu.Lock()
	ids := make([]int64, 0, len(a.sessionPools))
	for id := range a.sessionPools {
		ids = append(ids, id)
	}
	a.sessionPoolsMu.Unlock()
	for _, id := range ids {
		a.reconfigureAccountPool(id)
	}
}

// reconfigureAccountPool re-reads one account's parallelism into its pool,
// if it has one (see accountSessions.applyUserSetting). The setting is read
// under the account's resize lock, so of two applies the later one applies
// the newer value.
func (a *App) reconfigureAccountPool(accountID int64) {
	if s := a.accountShared(accountID); s != nil {
		s.applyUserSetting(func() int { return a.accountSyncMaxParallel(accountID) })
	}
}

// isSettingMissing reports whether err is the not-found sentinel, so callers can
// treat an unset key as "use the default" rather than an error.
func isSettingMissing(err error) bool {
	return errors.Is(err, storage.ErrSettingNotFound)
}

// lowPowerMode reports whether background work of Pelton's own should wait:
// the low-power setting, read fresh each call (a local sqlite read) so
// background loops always see live changes without needing their own
// change-notification plumbing, or on a phone the system's energy saving.
func (a *App) lowPowerMode() bool {
	return a.energySaving() || a.boolSetting(settingLowPower, false)
}
