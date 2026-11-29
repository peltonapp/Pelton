<script lang="ts">
  // the phone's reader: the open message full screen, over the list. The body
  // goes through the same MailBody as the desktop reader, so sanitising and
  // remote content blocking are the desktop's own. The actions sit in a bar at
  // the bottom; reply, reply all and forward share one button. Dragging from
  // the left edge goes back to the list.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import { fly } from 'svelte/transition'
  import Avatar from '../components/common/Avatar.svelte'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import MailBody from '../components/detail/MailBody.svelte'
  import AttachmentList from '../components/detail/AttachmentList.svelte'
  import PhishingNotice from '../components/detail/PhishingNotice.svelte'
  import ProtectedNotice from '../components/detail/ProtectedNotice.svelte'
  import { openMessageId } from '../stores/selection'
  import { messageDetail, bodyLoading, loadMessage, clearMessage } from '../stores/message'
  import { bodyFetchFailed, retryBodyFetch } from '../stores/bodyfetch'
  import { openReply, openForward } from '../stores/compose'
  import { openMove } from '../stores/move'
  import { prefs } from '../stores/prefs'
  import { archive, markFlagged, markSeen, trashMessage } from '../lib/messageactions'
  import { displayName, formatFullDate, type TimeFormat } from '../lib/format'
  import { t } from '../lib/i18n'
  import type { EditorMode, MessageDetail } from '../lib/types'
  import MobileSheet, { type SheetAction } from './MobileSheet.svelte'
  import { backDragDone, dragAxis, phoneDuration } from './gesture'
  import { icons } from './icons'

  /** What the back button names: the list the reader returns to. */
  export let backLabel: string

  const dispatch = createEventDispatcher<{ back: void }>()

  let loadedId = -1
  $: if ($openMessageId !== null && $openMessageId !== loadedId) {
    loadedId = $openMessageId
    scroller?.scrollTo({ top: 0 })
    void loadMessage($openMessageId)
  }
  onDestroy(clearMessage)

  $: detail = $messageDetail.data && $messageDetail.data.id === $openMessageId ? $messageDetail.data : null
  $: mode = $prefs.defaultEditorMode as EditorMode
  $: timeFormat = $prefs.timeFormat as TimeFormat

  let replyOpen = false

  function replyActions(d: MessageDetail): SheetAction[] {
    return [
      { label: $t('action.reply'), icon: icons.reply, run: () => void openReply(d, mode, false) },
      { label: $t('shortcut.replyAll'), icon: icons.replyAll, run: () => void openReply(d, mode, true) },
      { label: $t('action.forward'), icon: icons.forward, run: () => void openForward(d, mode) },
    ]
  }

  // --- dragging back from the left edge ---

  let scroller: HTMLDivElement
  let screenEl: HTMLElement
  let edgePointer: number | null = null
  let edgeStart = 0
  let edgeStartY = 0
  let edgeTime = 0
  let edgeAxis: 'x' | 'y' | null = null
  let shift = 0
  let settling = false

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' || event.clientX > 24) {
      return
    }
    edgePointer = event.pointerId
    edgeStart = event.clientX
    edgeStartY = event.clientY
    edgeTime = event.timeStamp
    edgeAxis = null
    settling = false
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerId !== edgePointer) {
      return
    }
    const dx = event.clientX - edgeStart
    if (edgeAxis === null) {
      edgeAxis = dragAxis(dx, event.clientY - edgeStartY)
      if (edgeAxis === 'x') {
        screenEl.setPointerCapture(event.pointerId)
      } else if (edgeAxis === 'y') {
        edgePointer = null
        return
      }
    }
    if (edgeAxis === 'x') {
      shift = Math.max(0, dx)
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== edgePointer) {
      return
    }
    edgePointer = null
    if (edgeAxis !== 'x') {
      return
    }
    const velocity = shift / Math.max(1, event.timeStamp - edgeTime)
    settling = true
    if (backDragDone(shift, screenEl.offsetWidth, velocity)) {
      shift = screenEl.offsetWidth
      setTimeout(() => dispatch('back'), phoneDuration(170))
      return
    }
    shift = 0
  }
</script>

<section
  class="screen"
  class:settling
  aria-label={detail?.subject || $t('detail.noSubject')}
  style:transform={shift > 0 ? `translateX(${shift}px)` : undefined}
  bind:this={screenEl}
  transition:fly={{ x: 400, opacity: 1, duration: phoneDuration(260) }}
  on:pointerdown={onPointerDown}
  on:pointermove={onPointerMove}
  on:pointerup={onPointerUp}
  on:pointercancel={() => {
    edgePointer = null
    settling = true
    shift = 0
  }}
  on:transitionend={() => (settling = false)}
>
  <header class="bar">
    <button type="button" class="tool back" on:click={() => dispatch('back')}>
      <Ph svg={icons.back} size={22} />
      <span class="back-label">{backLabel}</span>
    </button>
    {#if detail}
      <button
        type="button"
        class="tool"
        aria-label={detail.seen ? $t('shortcut.markUnread') : $t('shortcut.markRead')}
        on:click={() => detail && void markSeen(detail, !detail.seen)}
      >
        <Ph svg={detail.seen ? icons.markUnread : icons.markRead} size={24} />
      </button>
    {/if}
  </header>

  <div class="scroll selectable" bind:this={scroller}>
    {#if detail}
      <article>
        <h1>{detail.subject || $t('detail.noSubject')}</h1>
        <div class="from">
          <Avatar name={detail.fromName} email={detail.fromAddress} size={40} />
          <div class="who">
            <span class="name">{displayName(detail.fromName, detail.fromAddress)}</span>
            {#if detail.fromName && detail.fromAddress}
              <span class="address">{detail.fromAddress}</span>
            {/if}
          </div>
          {#if detail.flagged}
            <span class="flagged" title={$t('a11y.flagged')}><Ph svg={icons.flagFilled} size={18} /></span>
          {/if}
        </div>
        <p class="meta">
          <time datetime={detail.date}>{formatFullDate(detail.date, timeFormat)}</time>
          {#if detail.toAddresses}<span>{$t('detail.header.to')} {detail.toAddresses}</span>{/if}
          {#if detail.ccAddresses}<span>{$t('detail.header.cc')} {detail.ccAddresses}</span>{/if}
        </p>

        {#if $bodyLoading}
          <div class="note" aria-live="polite"><Spinner inline label={$t('detail.loadingMessage')} /></div>
        {:else if $bodyFetchFailed === detail.id}
          <div class="note" role="alert">
            <span>{$t('detail.bodyFetchFailed')}</span>
            <button type="button" class="link" on:click={() => detail && void retryBodyFetch(detail.id)}>{$t('detail.bodyFetchRetry')}</button>
          </div>
        {/if}

        <div class="body">
          {#if detail.phishing.level !== 'none'}
            <PhishingNotice report={detail.phishing} messageId={detail.id} />
          {/if}
          {#if detail.pgpState !== '' && detail.pgpState !== 'open'}
            <ProtectedNotice state={detail.pgpState} messageId={detail.id} on:opened={() => detail && void loadMessage(detail.id)} />
          {:else}
            <MailBody {detail} collapseQuotes adaptive />
          {/if}
        </div>

        {#if detail.attachments.length > 0}
          <div class="attachments">
            <AttachmentList messageId={detail.id} attachments={detail.attachments} />
          </div>
        {/if}
      </article>
    {:else if $messageDetail.status === 'error'}
      <div class="state">
        <ErrorState message={$messageDetail.error} onRetry={() => $openMessageId !== null && void loadMessage($openMessageId)} />
      </div>
    {:else}
      <div class="state"><Spinner label={$t('detail.loadingMessage')} /></div>
    {/if}
  </div>

  <footer class="bottom" aria-label={$t('reader.actions')}>
    <button type="button" class="tool" disabled={!detail} aria-label={$t('action.archive')} on:click={() => detail && void archive(detail)}>
      <Ph svg={icons.archive} size={24} />
    </button>
    <button type="button" class="tool" disabled={!detail} aria-label={$t('action.delete')} on:click={() => detail && void trashMessage(detail)}>
      <Ph svg={icons.trash} size={24} />
    </button>
    <button type="button" class="tool" disabled={!detail} aria-label={$t('detail.moveDialog.title')} on:click={() => detail && openMove(detail)}>
      <Ph svg={icons.move} size={24} />
    </button>
    <button
      type="button"
      class="tool"
      class:on={detail?.flagged}
      disabled={!detail}
      aria-label={detail?.flagged ? $t('messageList.unflag') : $t('messageList.flag')}
      aria-pressed={detail?.flagged ?? false}
      on:click={() => detail && void markFlagged(detail, !detail.flagged)}
    >
      <Ph svg={detail?.flagged ? icons.flagFilled : icons.flag} size={24} />
    </button>
    <button type="button" class="tool" disabled={!detail} aria-label={$t('action.reply')} aria-haspopup="menu" on:click={() => (replyOpen = true)}>
      <Ph svg={icons.reply} size={24} />
    </button>
  </footer>
</section>

{#if replyOpen && detail}
  <MobileSheet label={$t('action.reply')} actions={replyActions(detail)} on:close={() => (replyOpen = false)} />
{/if}

<style>
  .screen {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    background: var(--surface-raised);
    border-inline-start: var(--hairline) solid var(--border-default);
    touch-action: pan-y;
  }

  .screen.settling {
    transition: transform var(--motion-base) var(--ease-out);
  }

  .bar,
  .bottom {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    padding-inline: max(var(--space-2), env(safe-area-inset-left)) max(var(--space-2), env(safe-area-inset-right));
    background: var(--surface-raised);
  }

  .bar {
    gap: var(--space-2);
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-top));
    padding-top: env(safe-area-inset-top);
    border-bottom: var(--hairline) solid var(--border-default);
  }

  .bottom {
    justify-content: space-around;
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    border-top: var(--hairline) solid var(--border-default);
  }

  .tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-width: var(--target-min);
    height: var(--target-min);
    padding: 0 var(--space-2);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
    -webkit-tap-highlight-color: transparent;
  }

  .tool:active {
    background: var(--surface-hover);
  }

  .tool:disabled {
    color: var(--text-tertiary);
  }

  .tool.on {
    color: var(--warning);
  }

  .back {
    flex: 1;
    min-width: 0;
    justify-content: flex-start;
    padding-inline-start: 0;
  }

  .back-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }

  .selectable {
    -webkit-user-select: text;
    user-select: text;
  }

  article {
    padding: var(--space-5) var(--pane-pad) var(--space-6);
  }

  h1 {
    margin: 0 0 var(--space-5);
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .from {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name {
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .address {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flagged {
    color: var(--warning);
  }

  .meta {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: var(--space-4) 0 var(--space-5);
    padding-bottom: var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    overflow-wrap: anywhere;
  }

  .note {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .link {
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
  }

  .body {
    min-width: 0;
  }

  .attachments {
    margin-top: var(--space-5);
  }

  .state {
    display: flex;
    justify-content: center;
    padding: var(--space-6) var(--pane-pad);
  }
</style>
