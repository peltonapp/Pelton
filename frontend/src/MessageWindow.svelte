<script lang="ts">
  // MessageWindow is the root of a message opened in a window of its own
  // (#573, #298): the reading pane alone, filling the window. main.ts mounts it
  // instead of App when the window was opened with ?window=message. It shares
  // the backend with the main window but none of its state, so it loads the
  // preferences it needs to look and behave the same.
  //
  // The reader comes first: the message is read while the preferences load,
  // and the composer and the dialogs load once the reader is up. Until then the
  // splash shows the outline of the reader (index.html).
  import { onDestroy, onMount } from 'svelte'
  import MessageDetail from './components/detail/MessageDetail.svelte'
  import Toasts from './components/common/Toasts.svelte'
  import ContextMenu from './components/common/ContextMenu.svelte'
  import ConfirmDialog from './components/common/ConfirmDialog.svelte'
  import { initPrefs, prefs } from './stores/prefs'
  import { initComposePrefs, composeSessions, setForcedComposeMode } from './stores/compose'
  import { routeComposeSessions } from './stores/composeroute'
  import { messageDetail, primeMessage } from './stores/message'
  import { loadSignatures } from './stores/signatures'
  import { loadSnippets } from './stores/snippets'
  import { loadVIPSenders } from './stores/vip'
  import { loadVirusTotalConfig } from './stores/virustotal'
  import { openMessageId } from './stores/selection'
  import { closeCurrentWindow, titleBarDoubleClick } from './lib/api'
  import { isMac } from './lib/i18n'
  import { loadClassicCompose, loadComposer, warmUp } from './lib/lazyload'
  import { dismissSplash } from './lib/splash'
  import type { MessageDetail as Detail } from './lib/types'

  /** The message this window shows. */
  export let messageId: number
  /** A read of that message already under way, or null. */
  export let message: Promise<Detail> | null = null

  let ready = false

  // replies from here follow the compose placement of the new design; there
  // is no tab bar in a message window, so a tab opens docked instead.
  $: classic = $prefs.design === 'classic'
  $: setForcedComposeMode(classic ? null : $prefs.composeVimMode ? 'plaintext' : 'wysiwyg')
  onDestroy(routeComposeSessions({ tabs: false }))

  if (message) {
    primeMessage(messageId, message)
  }

  onMount(async () => {
    if (isMac) {
      document.documentElement.dataset.titlebar = 'mac'
    }
    try {
      await Promise.all([initPrefs(), initComposePrefs()])
    } catch (err) {
      dismissSplash()
      throw err
    }
    openMessageId.set(messageId)
    ready = true
    void loadSignatures()
    void loadSnippets()
    void loadVIPSenders()
    void loadVirusTotalConfig()
    warmUp([$prefs.design === 'classic' ? loadClassicCompose : loadComposer])
  })

  // the splash outlines the reader until the message, or why it could not be
  // read, is on screen.
  $: if (ready && ($messageDetail.status === 'ready' || $messageDetail.status === 'error')) {
    dismissSplash()
  }

  function loadDialogs(classicDesign: boolean) {
    return Promise.all([
      import('./components/detail/AttachmentPreview.svelte'),
      classicDesign ? import('./components/detail/classic/MoveDialog.svelte') : import('./components/detail/MoveDialog.svelte'),
      classicDesign ? import('./components/detail/classic/SnoozeDialog.svelte') : import('./components/detail/SnoozeDialog.svelte'),
    ]).then(([preview, move, snooze]) => ({ preview: preview.default, move: move.default, snooze: snooze.default }))
  }

  $: dialogs = ready ? loadDialogs(classic) : null

  // a message deleted, archived or moved from here is gone from this window's
  // point of view (the reading pane moves on or empties), and an empty window
  // is no use, so it closes.
  $: if (ready && $openMessageId !== messageId) {
    closeCurrentWindow()
  }

  // Cmd/Ctrl+W closes this window. On macOS the native menu already does it;
  // Windows and Linux have no menu bar in a message window.
  function onKeydown(event: KeyboardEvent): void {
    if (!isMac && event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'w') {
      event.preventDefault()
      closeCurrentWindow()
    }
  }
</script>

<svelte:window on:keydown={onKeydown} />

{#if isMac}
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="titlebar-drag"
    style="--wails-draggable:drag"
    aria-hidden="true"
    on:dblclick={titleBarDoubleClick}
  ></div>
{/if}

<div class="message-window" class:mac={isMac}>
  {#if ready}
    <MessageDetail />
  {/if}
</div>

{#if $composeSessions.length > 0}
  <div class="compose-layer">
    {#each $composeSessions as session (session.id)}
      {#if classic}
        {#await loadClassicCompose() then m}
          <svelte:component this={m.default} {session} />
        {/await}
      {:else if session.placement === 'docked'}
        {#await loadComposer() then m}
          <svelte:component this={m.default} {session} layout="docked" />
        {/await}
      {/if}
    {/each}
  </div>
{/if}

<Toasts />
<ContextMenu />
<ConfirmDialog />
{#if dialogs}
  {#await dialogs then d}
    <svelte:component this={d.snooze} />
    <svelte:component this={d.preview} />
    <svelte:component this={d.move} />
  {/await}
{/if}

<style>
  .message-window {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    width: 100%;
    overflow: hidden;
  }

  /* the hidden macOS title bar: keep the strip under the traffic lights
     clear, as the main window does. */
  .message-window.mac {
    padding-top: var(--titlebar-lights);
  }

  .titlebar-drag {
    position: fixed;
    inset: 0 0 auto 0;
    height: var(--titlebar-lights);
    z-index: 700;
  }

  .compose-layer {
    position: fixed;
    bottom: var(--space-5);
    right: var(--space-5);
    left: var(--space-5);
    display: flex;
    flex-wrap: wrap-reverse;
    justify-content: flex-end;
    gap: var(--space-4);
    align-items: flex-end;
    z-index: 90;
    pointer-events: none;
  }

  .compose-layer > :global(.compose) {
    pointer-events: auto;
  }
</style>
