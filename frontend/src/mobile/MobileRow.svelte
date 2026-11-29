<script lang="ts">
  // one message in the phone's list: sender, time, subject and snippet, with
  // the unread, flag and attachment marks. A row can be swiped: left to
  // archive (further to delete), right to mark it read or unread. Holding it
  // asks for the rest of its actions.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import Avatar from '../components/common/Avatar.svelte'
  import Ph from '../components/common/Ph.svelte'
  import { formatListDate, displayName } from '../lib/format'
  import { flagColorHex } from '../theme/flagcolors'
  import { prefs } from '../stores/prefs'
  import { t } from '../lib/i18n'
  import type { TimeFormat } from '../lib/format'
  import type { MessageSummary } from '../lib/types'
  import { dragAxis, phoneDuration, swipeAction, swipeLong, type SwipeAction } from './gesture'
  import { edgeWidth } from './edgeback'
  import { haptic } from './native'

  // the swipe action last felt as a tap, so crossing a threshold is felt once.
  let felt: SwipeAction | null = null
  import { icons } from './icons'

  /** The message the row shows. */
  export let message: MessageSummary
  /** How many messages its conversation holds; above one it is shown. */
  export let threadCount = 0
  /** Whether the row can be swiped. */
  export let swipeable = true
  /** Marks the row as the one the reader beside the list shows. */
  export let selected = false

  const dispatch = createEventDispatcher<{ open: MessageSummary; more: MessageSummary } & Record<SwipeAction, MessageSummary>>()

  // holding a row still asks for its actions, as a right click does on the
  // desktop.
  const holdMs = 480
  let holdTimer: ReturnType<typeof setTimeout> | undefined

  function hold(): void {
    holdTimer = undefined
    pointer = null
    swallowClick = true
    dispatch('more', message)
  }

  function cancelHold(): void {
    clearTimeout(holdTimer)
    holdTimer = undefined
  }

  onDestroy(cancelHold)

  // Android also reports a long press as a context menu, after or before the
  // timer; whichever comes first opens the actions once.
  function onContextMenu(event: MouseEvent): void {
    event.preventDefault()
    if (swallowClick) {
      return
    }
    cancelHold()
    hold()
  }

  $: sender = displayName(message.fromName, message.fromAddress)
  $: when = formatListDate(message.date, $prefs.timeFormat as TimeFormat)
  $: flagColor = flagColorHex(message.flagColor)

  // the swipe: where the finger started, which way it is going and how far the
  // row has moved with it.
  let startX = 0
  let startY = 0
  let pointer: number | null = null
  let axis: 'x' | 'y' | null = null
  let dx = 0
  let settling = false
  let leaving = false
  let swallowClick = false
  let rowEl: HTMLButtonElement

  $: pending = swipeAction(dx)

  function onPointerDown(event: PointerEvent): void {
    // a touch at the very edge belongs to the drawer, not the row.
    if (leaving || event.clientX <= edgeWidth || (event.pointerType === 'mouse' && event.button !== 0)) {
      return
    }
    felt = null
    pointer = event.pointerId
    startX = event.clientX
    startY = event.clientY
    axis = null
    settling = false
    swallowClick = false
    cancelHold()
    holdTimer = setTimeout(hold, holdMs)
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerId !== pointer) {
      return
    }
    const mx = event.clientX - startX
    const my = event.clientY - startY
    if (axis === null) {
      axis = dragAxis(mx, my)
      if (axis !== null) {
        cancelHold()
      }
      if (axis === 'x' && swipeable) {
        rowEl.setPointerCapture?.(event.pointerId)
      }
    }
    if (axis === 'x' && swipeable) {
      dx = mx
      // each point where letting go would do something else is felt once.
      const now = swipeAction(dx)
      if (now !== felt) {
        if (now !== null) {
          haptic(now === 'delete' ? 'medium' : 'selection')
        }
        felt = now
      }
    }
  }

  function onPointerUp(event: PointerEvent): void {
    cancelHold()
    if (event.pointerId !== pointer) {
      return
    }
    pointer = null
    if (axis !== 'x' || !swipeable) {
      return
    }
    swallowClick = true
    const action = swipeAction(dx)
    if (action === 'archive' || action === 'delete') {
      leave(action)
      return
    }
    if (action === 'toggleRead') {
      dispatch('toggleRead', message)
    }
    snapBack()
  }

  function onPointerCancel(event: PointerEvent): void {
    cancelHold()
    if (event.pointerId === pointer) {
      pointer = null
      snapBack()
    }
  }

  function snapBack(): void {
    settling = true
    dx = 0
  }

  // the row slides the rest of the way out before the list drops it.
  function leave(action: 'archive' | 'delete'): void {
    leaving = true
    settling = true
    dx = -(rowEl.offsetWidth || swipeLong * 2)
    setTimeout(() => dispatch(action, message), phoneDuration(170))
  }

  function onClick(): void {
    if (swallowClick) {
      swallowClick = false
      return
    }
    dispatch('open', message)
  }
</script>

<div class="swipe">
  {#if dx !== 0}
    <div
      class="under"
      class:read={dx > 0}
      class:archive={dx < 0 && pending !== 'delete'}
      class:delete={pending === 'delete'}
      class:armed={pending !== null}
      aria-hidden="true"
    >
      {#if dx > 0}
        <span class="cue start">
          <Ph svg={message.seen ? icons.markUnread : icons.markRead} size={22} />
        </span>
      {:else}
        <span class="cue end">
          <Ph svg={pending === 'delete' ? icons.trash : icons.archive} size={22} />
          <span>{pending === 'delete' ? $t('action.delete') : $t('action.archive')}</span>
        </span>
      {/if}
    </div>
  {/if}
  <button
    type="button"
    class="row"
    class:unread={!message.seen}
    class:selected
    aria-current={selected ? 'true' : undefined}
    class:settling
    style:transform={dx !== 0 ? `translateX(${dx}px)` : undefined}
    bind:this={rowEl}
    on:pointerdown={onPointerDown}
    on:pointermove={onPointerMove}
    on:pointerup={onPointerUp}
    on:pointercancel={onPointerCancel}
    on:contextmenu={onContextMenu}
    on:transitionend={() => (settling = false)}
    on:click={onClick}
  >
    <span class="dot" aria-hidden="true"></span>
    <Avatar name={message.fromName} email={message.fromAddress} size={40} />
    <span class="text">
      <span class="top">
        <span class="from">{sender}</span>
        <span class="marks">
          {#if message.hasAttachments}
            <span class="mark" title={$t('a11y.attachments')}><Ph svg={icons.paperclip} size={15} /></span>
          {/if}
          {#if message.flagged}
            <span class="mark flag" style:color={flagColor || undefined} title={$t('a11y.flagged')}>
              <Ph svg={icons.flagFilled} size={15} />
            </span>
          {/if}
        </span>
        <time datetime={message.date}>{when}</time>
      </span>
      <span class="subject">
        <span class="subject-text">{message.subject || $t('messageList.noSubject')}</span>
        {#if threadCount > 1}
          <span class="count" title={$t('mobile.thread').replace('{count}', String(threadCount))}>{threadCount}</span>
        {/if}
      </span>
      {#if message.snippet}
        <span class="snippet">{message.snippet}</span>
      {/if}
      {#if !message.seen}
        <span class="sr-only">{$t('a11y.unread')}</span>
      {/if}
    </span>
  </button>
</div>

<style>
  .swipe {
    position: relative;
    overflow: hidden;
    content-visibility: auto;
    contain-intrinsic-size: auto 104px;
  }

  .under {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    padding: 0 var(--space-6);
    background: var(--surface-sunken);
    color: var(--text-secondary);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .under.read.armed {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .under.archive.armed {
    background: var(--success);
    color: var(--text-inverse);
  }

  .under.delete {
    background: var(--danger);
    color: var(--text-inverse);
  }

  .cue {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fz-label);
    font-weight: var(--fw-medium);
  }

  .cue.end {
    margin-inline-start: auto;
  }

  .row {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    width: 100%;
    min-height: calc(var(--target-min) * 2);
    padding: var(--row-pad-y) var(--row-pad-x) var(--row-pad-y) calc(var(--row-pad-x) + var(--space-2));
    border: none;
    border-bottom: var(--hairline) solid var(--border-subtle);
    background: var(--surface-raised);
    color: var(--text-primary);
    font: inherit;
    text-align: start;
    touch-action: pan-y;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .row:active {
    background: var(--surface-hover);
  }

  .row.selected {
    background: var(--selection-bg);
  }

  .row.settling {
    transition:
      transform var(--motion-slow) var(--ease-spring),
      background-color var(--motion-fast) var(--ease-out);
  }

  .dot {
    position: absolute;
    inset-inline-start: var(--space-2);
    top: calc(var(--row-pad-y) + var(--space-4));
    width: var(--space-3);
    height: var(--space-3);
    border-radius: 50%;
    background: transparent;
  }

  .unread .dot {
    background: var(--accent);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    line-height: var(--list-line-height);
  }

  .top {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }

  .from {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-body);
    font-weight: var(--fw-medium);
  }

  .unread .from {
    font-weight: var(--fw-semibold);
  }

  .marks {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    align-self: center;
    color: var(--text-tertiary);
  }

  .mark.flag {
    color: var(--warning);
  }

  time {
    flex-shrink: 0;
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .unread time {
    color: var(--accent);
  }

  .subject {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    min-width: 0;
  }

  .subject-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-list);
    color: var(--text-primary);
  }

  .unread .subject-text {
    font-weight: var(--fw-medium);
  }

  .count {
    flex-shrink: 0;
    padding: 0 var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    font-size: var(--fz-meta);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .snippet {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: var(--fz-list);
    color: var(--text-tertiary);
  }
</style>
