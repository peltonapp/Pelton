<script lang="ts">
  // one message in the phone's list: sender, time, subject and snippet, with
  // the unread, flag and attachment marks. A row can be swiped: from right
  // to left to delete it, from left to right to mark it read or unread.
  // Holding it asks for the rest of its actions, archive among them.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import Avatar from '../components/common/Avatar.svelte'
  import Ph from '../components/common/Ph.svelte'
  import { formatListDate, displayName } from '../lib/format'
  import { flagColorHex } from '../theme/flagcolors'
  import { prefs } from '../stores/prefs'
  import { t } from '../lib/i18n'
  import type { TimeFormat } from '../lib/format'
  import type { MessageSummary } from '../lib/types'
  import { dragAxis, phoneDuration, swipeAction, swipeCommit, type SwipeAction } from './gesture'
  import { edgeWidth } from './edgeback'
  import { haptic } from './native'
  import { summaries, summariesOn, summarising, takeFresh, wantSummary } from './summaries'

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
  /** Several rows are being picked: a tap picks, and the row neither swipes nor asks for its actions. */
  export let picking = false
  /** Whether this row is among the picked ones. */
  export let picked = false

  // with summaries on, the row asks for its own once it is on screen and
  // shows the mail's first lines until it is there.
  let dropWant = (): void => {}
  function askSummary(on: boolean, id: number): void {
    dropWant()
    dropWant = on ? wantSummary(id) : () => {}
  }
  $: askSummary($summariesOn, message.id)
  $: summary = $summariesOn ? ($summaries.get(message.id) ?? '') : ''
  // a summary written while the row is on screen arrives with a sweep of
  // colour; one that was already there just shows.
  let arriving = false
  function noteArrival(text: string, id: number): void {
    if (text !== '' && takeFresh(id)) {
      arriving = true
    }
  }
  $: noteArrival(summary, message.id)
  onDestroy(() => dropWant())

  const dispatch = createEventDispatcher<{ open: MessageSummary; more: MessageSummary } & Record<SwipeAction, MessageSummary>>()

  // holding a row still asks for its actions, as a right click does on the
  // desktop.
  const holdMs = 480
  let holdTimer: ReturnType<typeof setTimeout> | undefined

  function hold(): void {
    holdTimer = undefined
    if (picking) {
      return
    }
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
  // the finger's speed along the swipe in px per ms, and where it was last seen.
  let velocity = 0
  let lastX = 0
  let lastTime = 0
  // which action shows under the row; it stays while the row slides back.
  let side: 'read' | 'delete' = 'delete'
  let settleTimer: ReturnType<typeof setTimeout> | undefined

  $: pending = swipeAction(dx)
  $: if (dx !== 0) {
    side = dx > 0 ? 'read' : 'delete'
  }
  // past the point of no return the cue leaves its edge and travels with the row.
  // the cue sits in the middle of the strip the row has uncovered; its word
  // shows once the strip is wide enough to hold it.
  $: cueRoom = Math.abs(dx)
  $: cueWord = cueRoom >= swipeCommit + 32

  onDestroy(() => clearTimeout(settleTimer))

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
    velocity = 0
    lastX = event.clientX
    lastTime = event.timeStamp
    clearTimeout(settleTimer)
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
      // a drag has to be clearly sideways to move the row; anything else scrolls the list.
      if (axis === 'x' && Math.abs(mx) < Math.abs(my) * 1.4) {
        axis = 'y'
      }
      if (axis !== null) {
        cancelHold()
      }
      if (axis === 'y') {
        pointer = null
        return
      }
      if (axis === 'x' && swipeable) {
        rowEl.setPointerCapture?.(event.pointerId)
      }
    }
    if (axis === 'x' && swipeable) {
      const dt = event.timeStamp - lastTime
      if (dt > 0) {
        velocity = velocity * 0.4 + ((event.clientX - lastX) / dt) * 0.6
        lastX = event.clientX
        lastTime = event.timeStamp
      }
      dx = mx
      // the point where letting go acts is felt once.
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
    // a finger that rested before lifting is not a flick.
    const action = swipeAction(dx, event.timeStamp - lastTime > 80 ? 0 : velocity)
    // a flick that acts before the row got far enough to be felt is felt now.
    if (action !== null && felt !== action) {
      haptic(action === 'delete' ? 'medium' : 'selection')
    }
    if (action === 'delete') {
      leave()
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

  // how long the row takes to slide back or out.
  const settleMs = 240

  // settle ends the slide even where no transition ran to report its end.
  function settle(then?: () => void): void {
    settling = true
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      settling = false
      then?.()
    }, phoneDuration(settleMs))
  }

  function snapBack(): void {
    if (dx === 0) {
      return
    }
    dx = 0
    settle()
  }

  // the row slides the rest of the way out before the list drops it.
  function leave(): void {
    leaving = true
    dx = -(rowEl.offsetWidth || swipeCommit * 4)
    settle(() => dispatch('delete', message))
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
  {#if dx !== 0 || settling}
    <div class="under" class:read={side === 'read'} class:delete={side === 'delete'} class:armed={pending !== null || leaving} aria-hidden="true">
      <span class="cue" class:start={side === 'read'} class:end={side === 'delete'} class:follow={settling} class:word={cueWord} style:width={`${cueRoom}px`}>
        {#if side === 'read'}
          <Ph svg={message.seen ? icons.markUnread : icons.markRead} size={24} />
          <span>{message.seen ? $t('shortcut.markUnread') : $t('shortcut.markRead')}</span>
        {:else}
          <Ph svg={icons.trash} size={24} />
          <span>{$t('action.delete')}</span>
        {/if}
      </span>
    </div>
  {/if}
  <button
    type="button"
    class="row"
    class:unread={!message.seen}
    class:selected={selected || (picking && picked)}
    aria-current={selected ? 'true' : undefined}
    aria-pressed={picking ? picked : undefined}
    class:settling
    style:transform={dx !== 0 ? `translateX(${dx}px)` : undefined}
    bind:this={rowEl}
    on:pointerdown={onPointerDown}
    on:pointermove={onPointerMove}
    on:pointerup={onPointerUp}
    on:pointercancel={onPointerCancel}
    on:contextmenu={onContextMenu}
    on:click={onClick}
  >
    <span class="dot" aria-hidden="true"></span>
    {#if picking}
      <span class="pick" class:on={picked} aria-hidden="true"><Ph svg={picked ? icons.picked : icons.unpicked} size={26} /></span>
    {:else}
      <Avatar name={message.fromName} email={message.fromAddress} size={40} />
    {/if}
    <span class="text">
      <span class="top">
        <span class="from">{sender}</span>
        <span class="marks">
          {#if $summarising.has(message.id)}
            <span class="mark writing" role="status" aria-label={$t('mobile.summary.writing')}><Ph svg={icons.sparkle} size={9} /></span>
          {/if}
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
      {#if summary}
        <span class="snippet written" class:arriving title={$t('mobile.summary.mark')} on:animationend={() => (arriving = false)}>
          <span class="spark" aria-hidden="true"><Ph svg={icons.sparkle} size={13} /></span>
          {summary}
        </span>
      {:else if message.snippet}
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
  }

  .under.read {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .under.delete {
    background: var(--danger);
    color: var(--text-inverse);
  }

  /* the cue is small and faint until letting go would act. */
  .cue {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    font-size: var(--fz-meta);
    font-weight: var(--fw-medium);
    opacity: 0.7;
    scale: 0.82;
    transition:
      opacity var(--motion-fast) var(--ease-out),
      scale var(--motion-base) var(--ease-spring);
  }

  .under.armed .cue {
    opacity: 1;
    scale: 1;
  }

  .cue > span {
    max-height: 0;
    opacity: 0;
    transition:
      max-height var(--motion-fast) var(--ease-out),
      opacity var(--motion-fast) var(--ease-out);
  }

  .cue.word > span {
    max-height: 1.5em;
    opacity: 1;
  }

  .cue.follow {
    transition:
      width var(--motion-slow) var(--ease-out),
      opacity var(--motion-fast) var(--ease-out);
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

  .pick {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--text-tertiary);
  }

  .pick.on {
    color: var(--accent);
  }

  .row:active {
    background: var(--surface-hover);
  }

  .row.selected {
    background: var(--selection-bg);
  }

  .row.settling {
    transition:
      transform var(--motion-slow) var(--ease-out),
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

  .written {
    font-style: italic;
  }

  /* a ring turns around a small sparkle while the summary is written. It
     waits a moment, so a summary that was kept does not flash it. */
  .mark.writing {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    color: var(--accent);
    opacity: 0;
    animation: writing-in 200ms ease-out 250ms forwards;
  }

  .mark.writing::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(from 0deg, transparent 0deg, #ff5f6d 90deg, #ffb648 150deg, #4cd3a5 210deg, #4aa8ff 270deg, #b072ff 340deg, transparent 360deg);
    mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
    -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
    animation: writing-turn 900ms linear infinite;
  }

  .mark.writing :global(svg) {
    animation: writing-pulse 900ms ease-in-out infinite alternate;
  }

  @keyframes writing-in {
    to {
      opacity: 1;
    }
  }

  @keyframes writing-turn {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes writing-pulse {
    from {
      transform: scale(0.75);
    }

    to {
      transform: scale(1.1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mark.writing::before,
    .mark.writing :global(svg) {
      animation: none;
    }
  }

  .spark {
    display: inline-flex;
    vertical-align: -0.1em;
    color: var(--accent);
  }

  /* the colours run once across the text as its summary arrives. */
  .written.arriving {
    background-image: linear-gradient(
      100deg,
      var(--text-tertiary) 0%,
      var(--text-tertiary) 38%,
      #ff5f6d 43%,
      #ffb648 47%,
      #4cd3a5 50%,
      #4aa8ff 53%,
      #b072ff 57%,
      var(--text-tertiary) 62%,
      var(--text-tertiary) 100%
    );
    background-size: 400% 100%;
    background-clip: text;
    -webkit-background-clip: text;
    color: transparent;
    animation: summary-arrive 1.5s ease-out both;
  }

  .written.arriving .spark {
    animation: spark-arrive 1.5s ease-out both;
  }

  @keyframes summary-arrive {
    from {
      background-position: 100% 0;
      opacity: 0.4;
    }

    25% {
      opacity: 1;
    }

    to {
      background-position: 0 0;
    }
  }

  @keyframes spark-arrive {
    from {
      transform: scale(0.4) rotate(-40deg);
    }

    45% {
      transform: scale(1.35) rotate(8deg);
    }

    to {
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .written.arriving,
    .written.arriving .spark {
      animation-duration: 1ms;
    }
  }
</style>
