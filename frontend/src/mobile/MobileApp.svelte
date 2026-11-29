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
  import Spinner from '../components/common/Spinner.svelte'
  import AddMailboxDialog from '../components/wizard/AddMailboxDialog.svelte'
  import MobileList from './MobileList.svelte'
  import MobileReader from './MobileReader.svelte'
  import MobileDrawer from './MobileDrawer.svelte'
  import MobileCompose from './MobileCompose.svelte'
  import { initPrefs, prefs } from '../stores/prefs'
  import { loadSidebar, refreshSidebar, sidebar } from '../stores/accounts'
  import { applyStartupSelection, openMessageId, selection } from '../stores/selection'
  import { activeSearch, clearSearch } from '../stores/search'
  import { refreshListHead } from '../stores/messages'
  import { refreshMessage } from '../stores/message'
  import { clearBodyFetchFailed, markBodyFetchFailed } from '../stores/bodyfetch'
  import { composeSessions, initComposePrefs, openCompose, requestComposeClose, setForcedComposeMode } from '../stores/compose'
  import { loadSignatures } from '../stores/signatures'
  import { loadOutbox, lastSynced, syncing } from '../stores/outbox'
  import { refreshCountsSoon } from '../stores/sidebarcounts'
  import { toastError } from '../stores/toast'
  import { getSetting, isDemoMode, setSetting, SettingKeys } from '../lib/api'
  import { onFoldersChanged, onMailBodyFailed, onMailNew, onMailUpdated, onOutboxChanged, onSyncState, type Unsubscribe } from '../lib/events'
  import { liabilityAccepted } from '../lib/liability'
  import { setDemoActive } from '../lib/demo'
  import { withStrings } from '../lib/lazyload'
  import { t } from '../lib/i18n'
  import type { SettingsPage } from '../lib/settings2'
  import type { EditorMode } from '../lib/types'
  import { closeLayer, layers, openLayer, topLayer, watchHistory, type Layer } from './nav'
  import type { WelcomeMode } from './welcome'
  import { chromeToken, paintChrome } from './chrome'
  import { watchViewport } from './viewport'
  import { watchStylesheets } from './hover'
  import { icons } from './icons'

  const loadSettings = withStrings(['settings'], () => import('./MobileSettings.svelte'))
  const loadWelcome = withStrings(['onboarding', 'wizard'], () => import('./MobileWelcome.svelte'))

  let ready = false
  // the first run on screen, and why, or null once it is done.
  let welcome: WelcomeMode | null = null
  let legal = false
  let wizardOpen = false
  let settingsPage: SettingsPage | null = null
  let phoneEl: HTMLDivElement
  const unsubscribers: Unsubscribe[] = []

  onMount(async () => {
    unsubscribers.push(watchViewport(phoneEl), watchStylesheets())
    const demo = await isDemoMode().catch(() => false)
    setDemoActive(demo)
    await initPrefs()
    // a phone has no keyboard to hint at: menus, buttons and empty states
    // reused from the desktop leave their shortcuts out. Only this window's
    // copy changes; the stored preference stays as it is.
    prefs.update((p) => ({ ...p, showShortcutHints: false }))
    await initComposePrefs()
    void loadSignatures()
    await loadSidebar()
    const data = get(sidebar).data
    if (data) {
      await applyStartupSelection(get(prefs).startupSelection, data)
    }
    void loadOutbox()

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

  function openSettings(): void {
    closeLayer('drawer')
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

<div class="phone" bind:this={phoneEl}>
  {#if !ready}
    <div class="center"><Spinner label={$t('common.spinner.loading')} /></div>
  {:else if welcome}
    {#await loadWelcome() then m}
      <svelte:component this={m.default} {legal} mode={welcome} on:finish={finishOnboarding} />
    {/await}
  {:else if noAccounts}
    <div class="center">
      <EmptyState
        icon={icons.mailboxes}
        title={$t('mobile.noAccounts.title')}
        detail={$t('mobile.noAccounts.detail')}
        actionLabel={$t('addMailbox.cta')}
        onAction={() => (wizardOpen = true)}
      />
    </div>
  {:else}
    <MobileList
      on:mailboxes={() => openLayer('drawer')}
      on:compose={compose}
      on:peek={(e) => {
        drawerPulled = true
        drawerPeek = e.detail
      }}
      on:peekEnd={(e) => endPeek(e.detail)}
    />
    {#if readerOpen}
      <MobileReader {backLabel} on:back={() => back('reader')} />
    {/if}
    {#if drawerOpen || drawerPeek !== null}
      <MobileDrawer peek={drawerPeek} pulled={drawerPulled} on:close={() => closeLayer('drawer')} on:settings={openSettings} />
    {/if}
    {#if settingsOpen}
      {#await loadSettings() then m}
        <svelte:component
          this={m.default}
          page={settingsPage}
          on:open={(e) => openSettingsPage(e.detail)}
          on:back={() => back('settingsPage')}
          on:close={closeSettings}
          on:rerunOnboarding={rerunSetup}
        />
      {/await}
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

  .center {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: env(safe-area-inset-top) var(--pane-pad) env(safe-area-inset-bottom);
  }
</style>
