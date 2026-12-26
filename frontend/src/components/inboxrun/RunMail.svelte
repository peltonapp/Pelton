<script lang="ts">
  // one mail of the inbox run, shown whole: its subject, sender and date over
  // the reader's own message cards, so the body, remote content, trust notices
  // and attachments behave as they do in the reader. Nothing here marks
  // anything read. The card follows a drag of its head with the pointer, or a
  // sideways swipe on the trackpad, tilts a little and says what it will do;
  // let go past the mark it decides, short of it it snaps back.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import doneIcon from '@phosphor-icons/core/assets/duotone/check-duotone.svg?raw'
  import keepIcon from '@phosphor-icons/core/assets/duotone/skip-forward-duotone.svg?raw'
  import deleteIcon from '@phosphor-icons/core/assets/duotone/trash-duotone.svg?raw'
  import readIcon from '@phosphor-icons/core/assets/duotone/envelope-open-duotone.svg?raw'
  import Ph from '../common/Ph.svelte'
  import Avatar from '../common/Avatar.svelte'
  import Spinner from '../common/Spinner.svelte'
  import ConversationCard from '../detail/ConversationCard.svelte'
  import { cardDetails, forgetCard, loadCard, loadThread, threadMessages } from '../../stores/threads'
  import { prefs } from '../../stores/prefs'
  import { t } from '../../lib/i18n'
  import { dur } from '../../lib/motion'
  import { displayName, formatFullDate, type TimeFormat } from '../../lib/format'
  import { errorMessage } from '../../stores/toast'
  import { idleSwipe, swipeOutcome, swipeTuning, swipeWheel, swiping, type SwipeState } from '../../lib/swipe'
  import { runSwipeActions, swipeDecision, type RunDecision, type RunItem, type RunItemStatus } from '../../lib/inboxrun'
  import { trackpadHaptic } from '../../lib/trackpadhaptic'
  import type { MessageDetail, ThreadMessage } from '../../lib/types'

  /** The mail to show. */
  export let item: RunItem
  /** Whether it can be shown, or waits to come back to the inbox. */
  export let status: RunItemStatus = 'ready'

  const dispatch = createEventDispatcher<{
    decide: RunDecision
    reply: MessageDetail
    more: { message: MessageDetail; x: number; y: number }
  }>()

  $: head = item.message
  $: threadId = item.thread && item.thread.count > 1 ? item.thread.threadId : 0
  $: subject = head.subject || $t('detail.noSubject')
  $: sender = displayName(head.fromName, head.fromAddress)

  let threadError = ''
  $: void fetchThread(threadId)

  async function fetchThread(id: number): Promise<void> {
    threadError = ''
    if (id === 0) {
      return
    }
    try {
      await loadThread(id)
    } catch (err) {
      threadError = errorMessage(err)
    }
  }

  // the conversation oldest first, or the mail alone until it has loaded.
  $: members = membersOf(threadId === 0 ? undefined : $threadMessages.get(threadId))

  function membersOf(list: ThreadMessage[] | undefined): ThreadMessage[] {
    const own: ThreadMessage = { ...head, folderRole: '', fromMe: false }
    if (!list || list.length === 0) {
      return [own]
    }
    return list.some((m) => m.id === head.id) ? list : [...list, own].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  }

  // which cards are open: the newest, the one the run is on and anything
  // unread start open, the way the reader opens them.
  let openIds = new Set<number>()
  let known = new Set<number>()
  let shownFor = -1
  $: syncOpen(members, head.id)

  function syncOpen(list: ThreadMessage[], id: number): void {
    if (id !== shownFor) {
      shownFor = id
      openIds = new Set()
      known = new Set()
    }
    const newest = list[list.length - 1]
    const next = new Set(openIds)
    for (const m of list) {
      if (known.has(m.id)) {
        continue
      }
      known.add(m.id)
      if (m.id === newest.id || m.id === id || !m.seen) {
        next.add(m.id)
      }
    }
    openIds = next
  }

  function toggle(id: number): void {
    const next = new Set(openIds)
    if (!next.delete(id)) {
      next.add(id)
    }
    openIds = next
  }

  let cardErrors = new Map<number, string>()
  const fetching = new Set<number>()
  $: if (status === 'ready') {
    for (const m of members) {
      if (openIds.has(m.id) && !$cardDetails.has(m.id) && !fetching.has(m.id) && !cardErrors.has(m.id)) {
        void fetchCard(m.id)
      }
    }
  }

  async function fetchCard(id: number): Promise<void> {
    fetching.add(id)
    try {
      await loadCard(id)
    } catch (err) {
      cardErrors = new Map(cardErrors).set(id, errorMessage(err))
    } finally {
      fetching.delete(id)
    }
  }

  // a card asks again after it was unlocked or failed: its message is read anew.
  function retry(id: number): void {
    forgetCard(id)
    const next = new Map(cardErrors)
    next.delete(id)
    cardErrors = next
  }

  // --- swipe ---

  const tiltDegrees = 4
  let card: HTMLElement
  let width = 0
  let offset = 0
  let dragging = false
  let wheel: SwipeState = idleSwipe
  let wheelTimer: ReturnType<typeof setTimeout> | undefined
  let pointerId: number | null = null
  let startX = 0
  let startY = 0
  let tracking = false

  $: rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  $: still = dur(1) === 0
  $: pending = width > 0 && offset !== 0 ? swipeDecision(offset, width, rtl) : null
  $: reach = width > 0 ? Math.min(1, Math.abs(offset) / (width * swipeTuning.shortFraction)) : 0
  $: outcome = width > 0 && offset !== 0 ? swipeOutcome(offset, width, runSwipeActions, rtl) : null
  $: shown = (pending ?? outcome?.action ?? 'none') as RunDecision | 'none'
  $: transform = still || offset === 0 ? '' : `translateX(${offset}px) rotate(${(offset / Math.max(width, 1)) * tiltDegrees}deg)`

  // moves the card with the fingers, with a tap when it passes the mark in
  // either direction.
  function moveTo(next: number): void {
    if (width > 0 && swipeDecision(offset, width, rtl) !== swipeDecision(next, width, rtl)) {
      trackpadHaptic('alignment')
    }
    offset = next
  }

  const verdictIcon: Record<RunDecision, string> = { done: doneIcon, keep: keepIcon, delete: deleteIcon, read: readIcon }
  const verdictKey: Record<RunDecision, string> = { done: 'inboxRun.done', keep: 'inboxRun.keep', delete: 'inboxRun.delete', read: 'inboxRun.read' }

  function release(): void {
    const decision = width > 0 ? swipeDecision(offset, width, rtl) : null
    dragging = false
    if (decision) {
      dispatch('decide', decision)
    }
    offset = 0
  }

  function onPointerDown(event: PointerEvent): void {
    if (status !== 'ready' || event.button !== 0 || (event.target as HTMLElement).closest('button, a, input, textarea, select')) {
      return
    }
    pointerId = event.pointerId
    startX = event.clientX
    startY = event.clientY
    tracking = false
  }

  function onPointerMove(event: PointerEvent): void {
    if (pointerId !== event.pointerId) {
      return
    }
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (!tracking) {
      if (Math.hypot(dx, dy) < swipeTuning.lockDistance) {
        return
      }
      if (Math.abs(dx) < Math.abs(dy) * swipeTuning.axisRatio) {
        pointerId = null
        return
      }
      tracking = true
      dragging = true
      card.setPointerCapture(event.pointerId)
      window.getSelection()?.removeAllRanges()
    }
    moveTo(dx)
  }

  function onPointerUp(event: PointerEvent): void {
    if (pointerId !== event.pointerId) {
      return
    }
    pointerId = null
    if (tracking) {
      tracking = false
      release()
    }
  }

  function onWheel(event: WheelEvent): void {
    if (status !== 'ready') {
      return
    }
    const step = swipeWheel(wheel, { dx: event.deltaX, dy: event.deltaY, t: event.timeStamp }, width)
    wheel = step.state
    if (!step.consume) {
      return
    }
    event.preventDefault()
    dragging = swiping(wheel)
    moveTo(wheel.offset)
    clearTimeout(wheelTimer)
    wheelTimer = setTimeout(() => {
      wheel = idleSwipe
      release()
    }, swipeTuning.gapMs)
  }

  onDestroy(() => clearTimeout(wheelTimer))
</script>

<article
  class="mail"
  class:dragging
  class:still
  aria-label={subject}
  bind:this={card}
  bind:clientWidth={width}
  style:transform
  on:wheel={onWheel}
  on:pointerdown={onPointerDown}
  on:pointermove={onPointerMove}
  on:pointerup={onPointerUp}
  on:pointercancel={onPointerUp}
>
  {#if shown !== 'none' && offset !== 0}
    <div class="rail" aria-hidden="true">
      <div class="verdict" data-decision={shown} class:armed={pending !== null} style:opacity={0.45 + 0.55 * reach}>
        <Ph svg={verdictIcon[shown]} size={22} />
        <span>{$t(verdictKey[shown])}</span>
      </div>
    </div>
  {/if}

  <header class="head">
    <h2 dir="auto">{subject}</h2>
    <div class="byline">
      <Avatar name={head.fromName} email={head.fromAddress} size={20} />
      <span class="sender" dir="auto">{sender}</span>
      {#if head.fromName && head.fromAddress}
        <span class="address">{head.fromAddress}</span>
      {/if}
      <time class="date" datetime={head.date}>{formatFullDate(head.date, $prefs.timeFormat as TimeFormat)}</time>
      {#if members.length > 1}
        <span class="count">{$t('reader.count').replace('{count}', String(members.length))}</span>
      {/if}
    </div>
  </header>

  {#if status === 'moving'}
    <div class="notice" role="status">
      <Spinner label={$t('inboxRun.moving')} inline />
      <span>{$t('inboxRun.moving')}</span>
    </div>
  {:else if status === 'lost'}
    <p class="notice" role="status">{$t('inboxRun.lost')}</p>
  {:else}
    {#if threadError}
      <p class="notice">{threadError}</p>
    {/if}
    <div class="cards">
      {#each members as m (m.id)}
        <ConversationCard
          message={m}
          detail={$cardDetails.get(m.id) ?? null}
          open={openIds.has(m.id)}
          closable={members.length > 1}
          fromMe={m.fromMe}
          error={cardErrors.get(m.id) ?? ''}
          roomy
          on:toggle={() => toggle(m.id)}
          on:reply={() => {
            const d = $cardDetails.get(m.id)
            if (d) dispatch('reply', d)
          }}
          on:more={(e) => {
            const d = $cardDetails.get(m.id)
            if (d) dispatch('more', { message: d, ...e.detail })
          }}
          on:reload={() => retry(m.id)}
        />
      {/each}
    </div>
  {/if}
</article>

<style>
  .mail {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-height: 100%;
    padding: var(--space-5) var(--pane-pad) var(--space-6);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-base);
    transform-origin: 50% 100%;
    transition: transform var(--motion-base) var(--ease-spring);
    touch-action: pan-y;
  }

  .mail.dragging {
    transition: none;
    box-shadow: var(--shadow-overlay);
  }

  .mail.still {
    transition: none;
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    cursor: grab;
    user-select: none;
  }

  .mail.dragging .head {
    cursor: grabbing;
  }

  h2 {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
    line-height: 1.25;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .byline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .sender {
    font-weight: var(--fw-medium);
    color: var(--text-primary);
  }

  .address,
  .date,
  .count {
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .cards {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .notice {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin: 0;
    padding: var(--space-4);
    border: var(--hairline) solid var(--border-subtle);
    border-radius: var(--radius-control);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  /* the rail keeps the verdict in view however far the mail is scrolled, and
     takes no room in the card. */
  .rail {
    position: sticky;
    top: var(--space-4);
    z-index: 2;
    height: 0;
    margin-bottom: calc(var(--space-4) * -1);
    pointer-events: none;
  }

  .verdict {
    position: absolute;
    top: 0;
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-5);
    border: 2px solid var(--border-strong);
    border-radius: var(--radius-card);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
    color: var(--text-secondary);
  }

  .verdict[data-decision='done'] {
    inset-inline-start: 0;
  }

  .verdict:not([data-decision='done']) {
    inset-inline-end: 0;
  }

  .verdict.armed[data-decision='done'] {
    border-color: var(--success);
    color: var(--success);
  }

  .verdict.armed[data-decision='delete'] {
    border-color: var(--danger);
    color: var(--danger);
  }

  .verdict.armed[data-decision='keep'],
  .verdict.armed[data-decision='read'] {
    border-color: var(--accent);
    color: var(--text-primary);
  }
</style>
