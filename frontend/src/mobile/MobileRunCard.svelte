<script lang="ts">
  // one mail of the phone's inbox run: its subject, sender and date over the
  // reader's own message cards, so the body (shrunk to fit when it is wide),
  // trust notices and attachments are the reader's. Showing it marks nothing
  // read. The whole card follows a sideways drag, tilts a little and names
  // what letting go will do; a vertical drag scrolls the mail.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import Avatar from '../components/common/Avatar.svelte'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import { cardDetails, forgetCard, loadCard, loadThread, threadMessages } from '../stores/threads'
  import { prefs } from '../stores/prefs'
  import { errorMessage } from '../stores/toast'
  import { displayName, formatFullDate, type TimeFormat } from '../lib/format'
  import { t } from '../lib/i18n'
  import { swipeTuning } from '../lib/swipe'
  import type { RunDecision, RunItem, RunItemStatus } from '../lib/inboxrun'
  import type { ThreadMessage } from '../lib/types'
  import MobileCard from './MobileCard.svelte'
  import { conversation, startsOpen } from './mail'
  import { dragAxis, phoneDuration } from './gesture'
  import { flingDirection, runSwipeDecision } from './runswipe'
  import { icons } from './icons'

  /** The mail to show. */
  export let item: RunItem
  /** Whether it can be shown, or waits to come back to the inbox. */
  export let status: RunItemStatus = 'ready'
  /** How far the card is pulled toward a decision, 0 to 1; for the card underneath. */
  export let reach = 0

  const dispatch = createEventDispatcher<{ decide: RunDecision }>()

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

  $: members = conversation(threadId === 0 ? undefined : $threadMessages.get(threadId), head)

  // which cards are open: the newest, the one the run is on and anything unread.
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
    const next = new Set(openIds)
    for (const m of list) {
      if (!known.has(m.id)) {
        known.add(m.id)
        if (startsOpen(m, list, head)) {
          next.add(m.id)
        }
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

  function retry(id: number): void {
    forgetCard(id)
    const next = new Map(cardErrors)
    next.delete(id)
    cardErrors = next
  }

  // --- swipe ---

  const tiltDegrees = 4
  let width = 0
  let offset = 0
  let dragging = false
  let flung = false
  let pointerId: number | null = null
  let startX = 0
  let startY = 0
  let last = { x: 0, t: 0 }
  let velocity = 0
  let tracking = false
  let flingTimer: ReturnType<typeof setTimeout> | undefined
  let flingMs = 0

  $: rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  $: still = phoneDuration(1) === 0
  let sentAs: RunDecision | null = null
  $: pending = dragging && width > 0 ? runSwipeDecision(offset, width, rtl, velocity) : null
  $: shown = sentAs ?? pending ?? (offset !== 0 ? (offset > 0 !== rtl ? 'done' : 'keep') : null)
  $: reach = flung ? 1 : width > 0 ? Math.min(1, Math.abs(offset) / (width * swipeTuning.shortFraction)) : 0
  $: transform = offset === 0 ? '' : `translateX(${offset}px)${still ? '' : ` rotate(${(offset / Math.max(width, 1)) * tiltDegrees}deg)`}`

  const verdictIcon: Record<RunDecision, string> = { done: icons.done, keep: icons.keep, delete: icons.trash, read: icons.markRead }
  const verdictKey: Record<RunDecision, string> = { done: 'inboxRun.done', keep: 'inboxRun.keep', delete: 'inboxRun.delete', read: 'inboxRun.read' }

  /** fling sends the card off to the side its decision belongs to, then reports the decision. */
  export function fling(decision: RunDecision): void {
    if (flung) {
      return
    }
    flung = true
    sentAs = decision
    flingMs = phoneDuration(200)
    if (flingMs === 0 || width === 0) {
      dispatch('decide', decision)
      return
    }
    dragging = false
    offset = flingDirection(decision, rtl) * width * 1.3
    flingTimer = setTimeout(() => dispatch('decide', decision), flingMs)
  }

  /** reset brings the card back, after a decision that did not take. */
  export function reset(): void {
    clearTimeout(flingTimer)
    flung = false
    sentAs = null
    dragging = false
    offset = 0
  }

  function onPointerDown(event: PointerEvent): void {
    if (status !== 'ready' || flung || event.button !== 0) {
      return
    }
    pointerId = event.pointerId
    startX = event.clientX
    startY = event.clientY
    last = { x: event.clientX, t: event.timeStamp }
    velocity = 0
    tracking = false
  }

  function onPointerMove(event: PointerEvent): void {
    if (pointerId !== event.pointerId) {
      return
    }
    const dx = event.clientX - startX
    if (!tracking) {
      const axis = dragAxis(dx, event.clientY - startY)
      if (axis === null) {
        return
      }
      if (axis === 'y') {
        pointerId = null
        return
      }
      tracking = true
      dragging = true
      ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
      window.getSelection()?.removeAllRanges()
    }
    const dt = event.timeStamp - last.t
    if (dt > 0) {
      velocity = (event.clientX - last.x) / dt
    }
    last = { x: event.clientX, t: event.timeStamp }
    offset = dx
  }

  function onPointerUp(event: PointerEvent): void {
    if (pointerId !== event.pointerId) {
      return
    }
    pointerId = null
    if (!tracking) {
      return
    }
    tracking = false
    const decision = width > 0 ? runSwipeDecision(offset, width, rtl, velocity) : null
    dragging = false
    if (decision) {
      fling(decision)
    } else {
      offset = 0
    }
  }

  function onPointerCancel(event: PointerEvent): void {
    if (pointerId !== event.pointerId) {
      return
    }
    pointerId = null
    tracking = false
    dragging = false
    offset = 0
  }

  onDestroy(() => clearTimeout(flingTimer))
</script>

<article
  class="card"
  class:dragging
  class:flung
  aria-label={subject}
  bind:clientWidth={width}
  style:transform
  style:transition-duration={flung ? `${flingMs}ms` : undefined}
  on:pointerdown={onPointerDown}
  on:pointermove={onPointerMove}
  on:pointerup={onPointerUp}
  on:pointercancel={onPointerCancel}
>
  {#if shown && offset !== 0}
    <div class="verdict" data-decision={shown} class:armed={pending !== null} style:opacity={reach} aria-hidden="true">
      <Ph svg={verdictIcon[shown]} size={20} />
      <span>{$t(verdictKey[shown])}</span>
    </div>
  {/if}

  <div class="scroll">
    <header class="head">
      <h2 class="selectable" dir="auto">{subject}</h2>
      <div class="byline">
        <Avatar name={head.fromName} email={head.fromAddress} size={20} />
        <span class="sender" dir="auto">{sender}</span>
        <time datetime={head.date}>{formatFullDate(head.date, $prefs.timeFormat as TimeFormat)}</time>
        {#if members.length > 1}
          <span class="count">{$t('thread.count').replace('{count}', String(members.length))}</span>
        {/if}
      </div>
    </header>

    {#if status === 'moving'}
      <div class="note" role="status">
        <Spinner label={$t('inboxRun.moving')} inline />
        <span>{$t('inboxRun.moving')}</span>
      </div>
    {:else if status === 'lost'}
      <p class="note" role="status">{$t('inboxRun.lost')}</p>
    {:else}
      {#if threadError}
        <p class="note">{threadError}</p>
      {/if}
      {#each members as m (m.id)}
        {#if cardErrors.has(m.id)}
          <div class="note" role="alert">
            <span>{cardErrors.get(m.id)}</span>
            <button type="button" class="link" on:click={() => retry(m.id)}>{$t('detail.bodyFetchRetry')}</button>
          </div>
        {:else}
          <MobileCard message={m} detail={$cardDetails.get(m.id) ?? null} open={openIds.has(m.id)} on:toggle={(e) => toggle(e.detail)} />
        {/if}
      {/each}
    {/if}
  </div>
</article>

<style>
  .card {
    position: absolute;
    inset: var(--space-2) var(--space-2) 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    transform-origin: 50% 100%;
    transition: transform var(--motion-base) var(--ease-spring);
    touch-action: pan-y;
  }

  .card.dragging {
    transition: none;
    box-shadow: var(--shadow-overlay);
  }

  .card.flung {
    transition-property: transform;
    transition-timing-function: ease-in;
    box-shadow: var(--shadow-overlay);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding: var(--space-4) var(--pane-pad) var(--space-5);
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  h2 {
    margin: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .byline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .sender {
    font-weight: var(--fw-medium);
    color: var(--text-primary);
  }

  .byline time,
  .count {
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .note {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0 0 var(--space-3);
    padding: var(--space-4);
    border: var(--hairline) solid var(--border-subtle);
    border-radius: var(--radius-control);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .link {
    min-height: var(--target-min);
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
  }

  .verdict {
    position: absolute;
    top: var(--space-4);
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-control);
    background: var(--surface-overlay);
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    color: var(--text-secondary);
    pointer-events: none;
  }

  .verdict[data-decision='done'] {
    inset-inline-start: var(--space-4);
  }

  .verdict:not([data-decision='done']) {
    inset-inline-end: var(--space-4);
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
