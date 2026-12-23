<script lang="ts">
  // the phone interface: mail only, one screen at a time. The message list is
  // always underneath; the reader, the mailbox drawer, settings and the
  // composer stack over it (nav.ts), and the system back closes the top one.
  // It loads and listens the way App.svelte does for the desktop, on the same
  // stores, so both read and change the same state. It registers no keyboard
  // shortcuts.
  import './phone.css'
  import { onDestroy, onMount } from 'svelte'
  import { get } from 'svelte/store'
  import Toasts from '../components/common/Toasts.svelte'
  import ContextMenu from '../components/common/ContextMenu.svelte'
  import ConfirmDialog from '../components/common/ConfirmDialog.svelte'
  import EmptyState from '../components/common/EmptyState.svelte'
  import AddMailboxDialog from '../components/wizard/AddMailboxDialog.svelte'
  import MobileList from './MobileList.svelte'
  import MobileReader from './MobileReader.svelte'
  import MobileDrawer from './MobileDrawer.svelte'
  import MobileCompose from './MobileCompose.svelte'
  import MobileOutbox from './MobileOutbox.svelte'
  import { initPrefs, prefs } from '../stores/prefs'
  import { refreshSidebar, sidebar } from '../stores/accounts'
  import { applyStartupSelection, openMessageId, revealMessage, selection } from '../stores/selection'
  import { activeSearch, clearSearch } from '../stores/search'
  import { refreshListHead, usePhoneSearch } from '../stores/messages'
  import { refreshMessage } from '../stores/message'
  import { clearBodyFetchFailed, markBodyFetchFailed } from '../stores/bodyfetch'
  import { composeSessions, initComposePrefs, openCompose, requestComposeClose, setForcedComposeMode } from '../stores/compose'
  import { loadSignatures } from '../stores/signatures'
  import { loadOutbox, lastSynced, syncing } from '../stores/outbox'
  import { refreshCountsSoon } from '../stores/sidebarcounts'
  import { errorMessage, toastError } from '../stores/toast'
  import Ph from '../components/common/Ph.svelte'
  import { energySaving, getSetting, isDemoMode, setSetting, setUnreadBadge, SettingKeys } from '../lib/api'
  import {
    onEnergySaving,
    onFoldersChanged,
    onMailBodyFailed,
    onMailNew,
    onMailUpdated,
    onOpenMessage,
    onOutboxChanged,
    onSyncState,
    type OpenMessageEvent,
    type Unsubscribe,
  } from '../lib/events'
  import { liabilityAccepted } from '../lib/liability'
  import { setDemoActive } from '../lib/demo'
  import { withStrings } from '../lib/lazyload'
  import { t } from '../lib/i18n'
  import type { SettingsPage } from '../lib/settings2'
  import type { EditorMode } from '../lib/types'
  import { forgetPick } from './pick'
  import { closeLayer, layers, openLayer, topLayer, watchHistory, type Layer } from './nav'
  import type { WelcomeMode } from './welcome'
  import { phoneLayout } from './layout'
  import { chromeToken, paintChrome } from './chrome'
  import { stopPinchZoom, watchViewport } from './viewport'
  import { watchStylesheets } from './hover'
  import { setEnergySaving } from './energy'
  import { haptic, loadButtonHaptics, loadHaptics, pressHaptic, notifyPermission, scanTransfer, transferAvailable } from './native'
  import { icons } from './icons'
  import { loadRunButton } from './runbutton'
  import { loadSummaries } from './summaries'
  import { loadNewestLast } from './newestlast'
  import { loadComposeFormat } from './composeformat'
  import { vaultDialog } from '../stores/vaultdialog'
  import { loadVaultDialogs } from '../lib/lazyload'
  import { beginLaunch, endLaunch } from './launch'

  const loadSettings = withStrings(['settings', 'wizard'],() => import('./MobileSettings.svelte'))
  const loadRun = withStrings(['inboxrun'], () => import('./MobileRun.svelte'))
  const loadWelcome =withStrings(['onboarding', 'wizard'], () => import('./MobileWelcome.svelte'))

  let ready = false
  // the first run on screen, and why, or null once it is done.
  let welcome: WelcomeMode | null = null
  // the phone has not been asked about notifications yet.
  let askNotify = false
  // a message a tapped notification asked for before the mailboxes were known.
  let pendingOpen: OpenMessageEvent | null = null

  // showMessage opens the message a notification was about, in its own
  // mailbox, so going back lands on the list it belongs to.
  function showMessage(e: OpenMessageEvent): void {
    closeLayer('settingsPage')
    closeLayer('settings')
    closeLayer('drawer')
    revealMessage(e.messageId, e.accountId, e.folderId, get(sidebar).data ?? null)
  }
  let legal = false
  let wizardOpen = false
  // this phone can take mailboxes over from a computer by scanning its codes.
  let canScan = false

  async function scanFromComputer(): Promise<void> {
    try {
      if (await scanTransfer()) {
        await refreshSidebar()
      }
    } catch (err) {
      toastError(errorMessage(err))
    }
  }
  let settingsPage: SettingsPage | null = null
  let settingsMailbox: import('../lib/types').Account | null = null
  let phoneEl: HTMLDivElement
  const unsubscribers: Unsubscribe[] = []

  onMount(async () => {
    beginLaunch()
    void loadHaptics()
    usePhoneSearch()
    void loadButtonHaptics()
    void loadRunButton()
    void loadSummaries()
    void loadNewestLast()
    void loadComposeFormat()
    // a tapped notification can arrive the moment the page runs, before the
    // mailboxes are known; it is held until they are.
    unsubscribers.push(
      onOpenMessage((e) => {
        if (ready) {
          showMessage(e)
        } else {
          pendingOpen = e
        }
      }),
      onEnergySaving(setEnergySaving),
      stopPinchZoom(),
      watchViewport(phoneEl),
      watchStylesheets(),
    )
    void energySaving()
      .then(setEnergySaving)
      .catch(() => {})
    const demo = await isDemoMode().catch(() => false)
    setDemoActive(demo)
    await initPrefs()
    // a phone has no keyboard to hint at: menus, buttons and empty states
    // reused from the desktop leave their shortcuts out. Only this window's
    // copy changes; the stored preference stays as it is.
    prefs.update((p) => ({ ...p, showShortcutHints: false }))
    await initComposePrefs()
    void loadSignatures()
    await refreshSidebar()
    const data = get(sidebar).data
    if (data) {
      await applyStartupSelection(get(prefs).startupSelection, data)
    }
    void loadOutbox()

    askNotify = (await notifyPermission()) === 'undetermined'
    void transferAvailable().then((ok) => (canScan = ok))
    if (!demo) {
      legal = !(await liabilityAccepted().catch(() => true))
      try {
        const done = await getSetting(SettingKeys.onboarded)
        welcome = done.found && done.value === 'true' ? (legal ? 'legal' : null) : 'first'
      } catch {
        welcome = legal ? 'legal' : null
      }
    }
    ready = true
    endLaunch()
    if (pendingOpen) {
      showMessage(pendingOpen)
      pendingOpen = null
    }

    // the strips around the page follow the theme as well as the screen.
    const themeWatch = new MutationObserver(() => repaint())
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] })
    unsubscribers.push(() => themeWatch.disconnect())

    unsubscribers.push(
      onMailNew(() => {
        void refreshSidebar()
        void refreshListHead(get(selection))
      }),
      onMailUpdated((e) => {
        clearBodyFetchFailed(e.messageId)
        if (get(openMessageId) === e.messageId) {
          void refreshMessage(e.messageId)
        }
      }),
      onMailBodyFailed((e) => {
        if (get(openMessageId) === e.messageId) {
          markBodyFetchFailed(e.messageId)
        }
      }),
      onSyncState((e) => {
        syncing.set(e.running)
        if (!e.running) {
          lastSynced.set(Date.now())
        }
      }),
      onFoldersChanged(() => void refreshSidebar()),
      onOutboxChanged(() => {
        void loadOutbox()
        refreshCountsSoon()
      }),
      watchHistory(onSystemBack),
    )
  })

  onDestroy(() => {
    for (const off of unsubscribers) {
      off()
    }
  })

  // the composer has one editor, as in the desktop's new design.
  $: setForcedComposeMode($prefs.composeVimMode ? 'plaintext' : 'wysiwyg')

  // the app icon carries the unified inbox's unread count.
  $: if ($sidebar.data) {
    setUnreadBadge($sidebar.data.views?.find((v) => v.key === 'inbox')?.unreadCount ?? 0)
  }

  $: accounts = $sidebar.data?.accounts ?? []
  $: noAccounts = ready && $sidebar.status === 'ready' && accounts.length === 0

  // --- the layers follow the state they show ---

  $: if ($openMessageId !== null) {
    openLayer('reader')
  } else {
    closeLayer('reader')
  }

  $: if ($activeSearch !== null) {
    openLayer('search')
  } else {
    closeLayer('search')
  }

  $: composing = $composeSessions.length > 0 ? $composeSessions[$composeSessions.length - 1] : null
  $: if (composing) {
    openLayer('compose')
  } else {
    closeLayer('compose')
  }

  $: drawerOpen = $layers.includes('drawer')
  $: readerOpen = $layers.includes('reader') && $openMessageId !== null
  $: settingsOpen = $layers.includes('settings')
  $: if (!$layers.includes('settingsPage')) {
    settingsPage = null
    settingsMailbox = null
  }

  $: onboardingShown = !ready || welcome !== null || noAccounts
  $: chrome = chromeToken(topLayer($layers), onboardingShown)
  $: if (ready) {
    paintChrome(chrome)
  }

  function repaint(): void {
    paintChrome(chrome)
  }

  // a layer closed by the system back also takes its state with it; the
  // composer asks first and stays open meanwhile.
  function onSystemBack(layer: Layer): boolean {
    if (layer === 'compose') {
      if (composing) {
        requestComposeClose(composing.id)
      }
      return false
    }
    leave(layer)
    return true
  }

  function leave(layer: Layer): void {
    if (layer === 'reader') {
      openMessageId.set(null)
    } else if (layer === 'search') {
      clearSearch()
    } else if (layer === 'settingsPage') {
      settingsPage = null
      settingsMailbox = null
    } else if (layer === 'pick') {
      forgetPick()
    }
  }

  function back(layer: Layer): void {
    leave(layer)
    closeLayer(layer)
  }

  $: backLabel = $activeSearch ? $t('search.results.title') : $selection.label

  function compose(): void {
    const sel = get(selection)
    const accountId = sel.kind === 'folder' ? sel.accountId : accounts[0]?.id
    if (accountId === undefined) {
      toastError($t('app.toast.addMailboxFirst'))
      return
    }
    openCompose(accountId, $prefs.defaultEditorMode as EditorMode)
  }

  // the drawer pulled out by a drag from the list's left edge: how far, while
  // the finger is down, and whether it came out that way.
  let outboxOpen = false
  let drawerPeek: number | null = null
  let drawerPulled = false

  function endPeek(open: boolean): void {
    if (open) {
      openLayer('drawer')
    }
    drawerPeek = null
  }

  $: if (!drawerOpen && drawerPeek === null) {
    drawerPulled = false
  }

  // settings slide in over the mailboxes, which wait under them for the way back.
  function openSettings(): void {
    haptic('light')
    openLayer('settings')
  }

  function openSettingsPage(page: SettingsPage): void {
    settingsPage = page
    openLayer('settingsPage')
  }

  function closeSettings(): void {
    back('settingsPage')
    closeLayer('settings')
  }

  // setup run again from About: settings make way for it.
  function rerunSetup(): void {
    closeSettings()
    closeLayer('drawer')
    welcome = 'rerun'
  }

  function finishOnboarding(): void {
    welcome = null
    legal = false
    void setSetting(SettingKeys.onboarded, 'true')
    void refreshSidebar()
  }

  function closeWizard(): void {
    wizardOpen = false
    void refreshSidebar()
  }
</script>

<!-- svelte-ignore a11y-no-static-element-interactions a11y-click-events-have-key-events -->
<div
  class="phone"
  bind:this={phoneEl}
  on:click|capture={(e) => {
    if (e.target instanceof Element && e.target.closest('button, [role="button"], a[href]')) {
      pressHaptic()
    }
  }}
>
  {#if !ready}
    <!-- the page background alone; MobileLaunch adds a loader if this drags on -->
  {:else if welcome}
    {#await loadWelcome() then m}
      <svelte:component this={m.default} {legal} mode={welcome} notifications={askNotify} on:finish={finishOnboarding} />
    {/await}
  {:else if noAccounts}
    <div class="center column">
      <EmptyState
        icon={icons.mailboxes}
        title={$t('mobile.noAccounts.title')}
        detail={$t('mobile.noAccounts.detail')}
        actionLabel={$t('addMailbox.cta')}
        onAction={() => (wizardOpen = true)}
      />
      {#if canScan}
        <div class="from-computer">
          <button type="button" class="scan-link" on:click={scanFromComputer}>
            <Ph svg={icons.qrCode} size={18} />
            <span>{$t('mobile.welcome.mailbox.scan')}</span>
          </button>
          <p>{$t('mobile.welcome.mailbox.scanHint')}</p>
        </div>
      {/if}
    </div>
  {:else}
    <div class="panes {$phoneLayout}">
      {#if $phoneLayout === 'full'}
        <div class="pane side">
          <MobileDrawer persistent on:settings={openSettings} />
        </div>
      {/if}
      <div class="pane list">
        <MobileList
          showSelection={$phoneLayout !== 'stack'}
          drawer={$phoneLayout !== 'full'}
          on:mailboxes={() => {
            haptic('light')
            openLayer('drawer')
          }}
          on:compose={compose}
          on:run={() => {
            haptic('light')
            openLayer('run')
          }}
          on:outbox={() => (outboxOpen = true)}
          on:peek={(e) => {
            drawerPulled = true
            drawerPeek = e.detail
          }}
          on:peekEnd={(e) => endPeek(e.detail)}
        />
      </div>
      {#if $phoneLayout !== 'stack'}
        <div class="pane reader">
          {#if readerOpen}
            <MobileReader split {backLabel} on:back={() => back('reader')} />
          {:else}
            <div class="center">
              <EmptyState icon={icons.markUnread} title={$t('mobile.reader.empty')} />
            </div>
          {/if}
        </div>
      {/if}
    </div>
    {#if $phoneLayout === 'stack' && readerOpen}
      <MobileReader {backLabel} on:back={() => back('reader')} />
    {/if}
    {#if $phoneLayout !== 'full' && (drawerOpen || drawerPeek !== null)}
      <MobileDrawer peek={drawerPeek} pulled={drawerPulled} on:close={() => closeLayer('drawer')} on:settings={openSettings} />
    {/if}
    {#if settingsOpen}
      {#await loadSettings() then m}
        <svelte:component
          this={m.default}
          page={settingsPage}
          mailbox={settingsMailbox}
          on:open={(e) => openSettingsPage(e.detail)}
          on:openMailbox={(e) => {
            settingsMailbox = e.detail
            openLayer('settingsPage')
          }}
          on:back={() => back('settingsPage')}
          on:close={closeSettings}
          on:rerunOnboarding={rerunSetup}
        />
      {/await}
    {/if}
    {#if $layers.includes('run')}
      {#await loadRun() then m}
        <svelte:component this={m.default} on:close={() => closeLayer('run')} />
      {/await}
    {/if}
    {#if outboxOpen}
      <MobileOutbox on:close={() => (outboxOpen = false)} />
    {/if}
    {#if composing}
      <MobileCompose session={composing} />
    {/if}
  {/if}
</div>

{#if wizardOpen}
  <AddMailboxDialog on:close={closeWizard} />
{/if}

<Toasts />

{#if $vaultDialog}
  {#await loadVaultDialogs() then m}
    <svelte:component this={m.default} />
  {/await}
{/if}
<ContextMenu />
<ConfirmDialog />
{#await import('../components/detail/MoveDialog.svelte') then m}
  <svelte:component this={m.default} />
{/await}
{#await import('../components/detail/AttachmentPreview.svelte') then m}
  <svelte:component this={m.default} />
{/await}

<style>
  .phone {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 100%;
    overflow: hidden;
    background: var(--surface-raised);
  }

  /* every button answers to a finger's width in both directions without
     looking any bigger. Written without weight, so a button's own rules win. */
  :global(:where(.phone) :where(button, [role='button'], a[href]):where(:not(.switch, .swatch, .row, .item, .scrim))) {
    position: relative;
  }

  :global(:where(.phone) :where(button, [role='button'], a[href]):where(:not(.switch, .swatch, .row, .item, .scrim))::after) {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: max(100%, var(--target-min));
    height: max(100%, var(--target-min));
    transform: translate(-50%, -50%);
  }

  /* the screens side by side on a wide screen; on a phone the list fills it
     and the rest stacks over it. */
  .panes {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr;
    /* the panes hold only positioned content, so the row needs its height
       spelled out or it collapses to nothing. */
    grid-template-rows: minmax(0, 1fr);
  }

  .panes.split {
    grid-template-columns: var(--mobile-list-width) minmax(0, 1fr);
  }

  .panes.full {
    grid-template-columns: var(--mobile-side-width) var(--mobile-list-width) minmax(0, 1fr);
  }

  .pane {
    position: relative;
    min-width: 0;
    overflow: hidden;
  }

  .pane.side,
  .pane.list {
    border-inline-end: var(--hairline) solid var(--border-default);
  }

  .center.column {
    flex-direction: column;
    gap: var(--space-5);
  }

  .from-computer {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    max-width: 22rem;
    text-align: center;
  }

  .from-computer p {
    margin: 0;
    font-size: var(--fz-label);
    line-height: 1.4;
    color: var(--text-tertiary);
  }

  .scan-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--target-min);
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-list);
  }

  .center {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: env(safe-area-inset-top) var(--pane-pad) env(safe-area-inset-bottom);
  }
</style>
