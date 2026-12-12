<script lang="ts">
  // the phone's reader: the open message's conversation, full screen over the
  // list, oldest first. The newest message, the opened one and anything
  // unread start open; the others are one line each and open on a tap, and a
  // long run of closed older ones folds into one line. Bodies go through the
  // desktop's MailBody, so sanitising and remote content blocking are the
  // desktop's own. The actions in the bottom bar act on the opened message.
  // Dragging from the left edge goes back to the list; swiping elsewhere
  // moves to the next or previous message of the list.
  import { createEventDispatcher, onDestroy, tick } from 'svelte'
  import { fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import { openMessageId } from '../stores/selection'
  import { messageDetail, loadMessage, clearMessage } from '../stores/message'
  import { messageList } from '../stores/messages'
  import { threadedOn, threadMessages, cardDetails, loadThread, loadCard } from '../stores/threads'
  import { openReply, openForward } from '../stores/compose'
  import { openMove } from '../stores/move'
  import { prefs } from '../stores/prefs'
  import { errorMessage, toastError } from '../stores/toast'
  import { archive, markFlagged, markSeen, trashMessage } from '../lib/messageactions'
  import { sameMessage } from '../lib/threadrows'
  import { t } from '../lib/i18n'
  import type { EditorMode, MessageDetail, ThreadMessage } from '../lib/types'
  import MobileSheet, { type SheetAction } from './MobileSheet.svelte'
  import MobileCard from './MobileCard.svelte'
  import { conversation, foldedRun, startsOpen, stepInList } from './mail'
  import { backDragDone, dragAxis, phoneDuration } from './gesture'
  import { edgeBack, edgeWidth } from './edgeback'
  import { openAndMark } from './open'
  import { haptic } from './native'
  import { icons } from './icons'

  /** What the back button names: the list the reader returns to. */
  export let backLabel: string
  /** Beside the list on a wide screen rather than pushed over it: no back button, no edge swipe, no slide in. */
  export let split = false

  const dispatch = createEventDispatcher<{ back: void }>()

  let scroller: HTMLDivElement
  let loadedId = -1
  $: if ($openMessageId !== null && $openMessageId !== loadedId) {
    loadedId = $openMessageId
    void tick().then(() => {
      scroller?.scrollTo({ top: 0 })
      enterFrom = 0
    })
    void loadMessage($openMessageId)
  }
  onDestroy(clearMessage)

  $: detail = $messageDetail.data && $messageDetail.data.id === $openMessageId ? $messageDetail.data : null
  $: mode = $prefs.defaultEditorMode as EditorMode

  // --- the conversation ---

  $: threadId = detail && threadedOn($prefs) ? detail.threadId : 0
  $: if (threadId !== 0) {
    loadThread(threadId).catch(() => undefined)
  }
  $: messages = detail ? conversation(threadId === 0 ? undefined : $threadMessages.get(threadId), detail) : []

  let openIds = new Set<number>()
  let known = new Set<number>()
  let shownFor = -1
  let revealed = false

  $: if (detail) syncOpen(messages, detail)

  function syncOpen(list: ThreadMessage[], opened: MessageDetail): void {
    if (opened.id !== shownFor) {
      shownFor = opened.id
      openIds = new Set()
      known = new Set()
      revealed = false
    }
    const next = new Set(openIds)
    let changed = false
    for (const m of list) {
      if (!known.has(m.id)) {
        known.add(m.id)
        if (startsOpen(m, list, opened)) {
          next.add(m.id)
          changed = true
        }
      }
    }
    if (changed) {
      openIds = next
    }
  }

  function toggle(id: number): void {
    const next = new Set(openIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    openIds = next
  }

  // the full messages of the open cards other than the opened one.
  const fetching = new Set<number>()
  $: for (const m of messages) {
    if (detail && openIds.has(m.id) && !sameMessage(m, detail) && !$cardDetails.has(m.id) && !fetching.has(m.id)) {
      fetching.add(m.id)
      loadCard(m.id)
        .catch((err) => toastError(errorMessage(err)))
        .finally(() => fetching.delete(m.id))
    }
  }

  function cardDetail(m: ThreadMessage, opened: MessageDetail, cards: Map<number, MessageDetail>): MessageDetail | null {
    return sameMessage(m, opened) ? opened : (cards.get(m.id) ?? null)
  }

  $: folded = revealed ? 0 : foldedRun(messages, openIds)

  // --- reply sheet ---

  let replyOpen = false

  function replyActions(d: MessageDetail): SheetAction[] {
    return [
      { label: $t('action.reply'), icon: icons.reply, run: () => void openReply(d, mode, false) },
      { label: $t('shortcut.replyAll'), icon: icons.replyAll, run: () => void openReply(d, mode, true) },
      { label: $t('action.forward'), icon: icons.forward, run: () => void openForward(d, mode) },
    ]
  }

  // --- swiping to the next or previous message of the list ---

  let swipe: { id: number; x: number; y: number; time: number } | null = null
  let swipeAxis: 'x' | 'y' | null = null
  let swipeDx = 0
  let settling = false
  // which side the next message comes in from: 1 from the right, -1 from the left.
  let enterFrom = 0

  $: listItems = $messageList.data?.items ?? []
  $: older = $openMessageId !== null ? stepInList(listItems, $openMessageId, 1) : null
  $: newer = $openMessageId !== null ? stepInList(listItems, $openMessageId, -1) : null

  function onSwipeDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' || event.clientX <= edgeWidth) {
      return
    }
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
    swipeAxis = null
    swipeDx = 0
    settling = false
  }

  function onSwipeMove(event: PointerEvent): void {
    if (!swipe || event.pointerId !== swipe.id) {
      return
    }
    const dx = event.clientX - swipe.x
    if (swipeAxis === null) {
      swipeAxis = dragAxis(dx, event.clientY - swipe.y)
      if (swipeAxis === 'y') {
        swipe = null
        return
      }
    }
    if (swipeAxis === 'x') {
      // past the end of the list the content only gives a little.
      const target = dx < 0 ? older : newer
      swipeDx = target === null ? dx / 4 : dx
    }
  }

  function onSwipeUp(event: PointerEvent): void {
    if (!swipe || event.pointerId !== swipe.id) {
      return
    }
    const started = swipe
    swipe = null
    if (swipeAxis !== 'x') {
      return
    }
    const target = swipeDx < 0 ? older : newer
    const velocity = Math.abs(swipeDx) / Math.max(1, event.timeStamp - started.time)
    settling = true
    if (target !== null && backDragDone(Math.abs(swipeDx), scroller.offsetWidth, velocity)) {
      const item = listItems.find((m) => m.id === target)
      enterFrom = swipeDx < 0 ? 1 : -1
      swipeDx = 0
      haptic('selection')
      if (item) {
        void openAndMark(item)
      }
      return
    }
    swipeDx = 0
  }
</script>

<section
  class="screen"
  aria-label={detail?.subject || $t('detail.noSubject')}
  class:split
  transition:fly={{ x: 400, opacity: 1, duration: split ? 0 : phoneDuration(260) }}
  use:edgeBack={{ onBack: () => dispatch('back'), enabled: !split }}
>
  <header class="bar">
    {#if split}
      <span class="back"></span>
    {:else}
      <button type="button" class="tool back" on:click={() => dispatch('back')}>
        <Ph svg={icons.back} size={22} />
        <span class="back-label">{backLabel}</span>
      </button>
    {/if}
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

  <!-- the pointer handlers only watch for a sideways swipe; scrolling is native. -->
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="scroll"
    bind:this={scroller}
    on:pointerdown={onSwipeDown}
    on:pointermove={onSwipeMove}
    on:pointerup={onSwipeUp}
    on:pointercancel={() => {
      swipe = null
      settling = true
      swipeDx = 0
    }}
  >
    {#key $openMessageId}
      <div
        class="page"
        class:settling
        style:transform={swipeDx !== 0 ? `translateX(${swipeDx}px)` : undefined}
        in:fly={{ x: enterFrom * 120, opacity: 0, duration: enterFrom === 0 ? 0 : phoneDuration(260) }}
      >
        {#if detail}
          <h1 class="selectable">{detail.subject || $t('detail.noSubject')}</h1>
          {#if messages.length > 1}
            <p class="count">{$t('thread.count').replace('{count}', String(messages.length))}</p>
          {/if}
          {#if folded > 0}
            <button type="button" class="fold" on:click={() => (revealed = true)}>
              {$t('reader.moreMessages').replace('{count}', String(folded))}
            </button>
          {/if}
          {#each messages.slice(folded) as m (m.id)}
            <MobileCard
              message={m}
              detail={cardDetail(m, detail, $cardDetails)}
              open={openIds.has(m.id) || messages.length === 1}
              primary={sameMessage(m, detail)}
              alone={messages.length === 1}
              on:toggle={(e) => toggle(e.detail)}
            />
          {/each}
        {:else if $messageDetail.status === 'error'}
          <div class="state">
            <ErrorState message={$messageDetail.error} onRetry={() => $openMessageId !== null && void loadMessage($openMessageId)} />
          </div>
        {:else}
          <div class="state"><Spinner label={$t('detail.loadingMessage')} /></div>
        {/if}
      </div>
    {/key}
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

  .screen.split {
    z-index: auto;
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

  .tool :global(svg) {
    transition: transform var(--motion-base) var(--ease-spring);
  }

  .tool:active :global(svg) {
    transform: scale(0.86);
    transition-duration: var(--motion-fast);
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
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }

  .page {
    padding: var(--space-5) var(--pane-pad) var(--space-6);
  }

  .page.settling {
    transition: transform var(--motion-slow) var(--ease-spring);
  }

  h1 {
    margin: 0 0 var(--space-2);
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .count {
    margin: 0 0 var(--space-3);
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .fold {
    width: 100%;
    min-height: var(--target-min);
    border: none;
    border-top: var(--hairline) solid var(--border-subtle);
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
    text-align: start;
  }

  .state {
    display: flex;
    justify-content: center;
    padding: var(--space-6) var(--pane-pad);
  }
</style>
