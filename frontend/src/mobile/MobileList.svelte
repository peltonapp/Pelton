<script lang="ts">
  // the phone's message list: the selected mailbox (the unified inbox unless
  // another was picked) or a search over it. It runs on the same stores as the
  // desktop list: the selection says what to list, the messages store loads
  // and pages it, and the search store says what is being searched for.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import { slide } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import PieProgress from '../components/common/PieProgress.svelte'
  import EmptyState from '../components/common/EmptyState.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import MobileRow from './MobileRow.svelte'
  import { selection, openMessageId } from '../stores/selection'
  import { messageList, loadList, loadMore, runSearch } from '../stores/messages'
  import { activeSearch, clearSearch, setDraftText, submitSearch, searchOpenedId, type SearchState } from '../stores/search'
  import { sidebar, refreshSidebar } from '../stores/accounts'
  import { syncing, lastSynced, outbox } from '../stores/outbox'
  import { online } from '../stores/network'
  import { prefs } from '../stores/prefs'
  import { openDraftSession } from '../stores/compose'
  import { errorMessage, toastError } from '../stores/toast'
  import { archive, markFlagged, markSeen, trashMessage } from '../lib/messageactions'
  import { openMove } from '../stores/move'
  import MobileSheet, { type SheetAction } from './MobileSheet.svelte'
  import { buildFilter } from '../lib/searchquery'
  import { openDraft, triggerSync } from '../lib/api'
  import { openAndMark } from './open'
  import { formatClockTime, type TimeFormat } from '../lib/format'
  import { t } from '../lib/i18n'
  import type { MessageSummary, Selection } from '../lib/types'
  import { listAction, selectionKey, uniqueById, type ListShown } from './mail'
  import { backDragDone, dragAxis, phoneDuration, pullCommit, pullOffset, pullProgress } from './gesture'
  import { onSyncProgress, type SyncProgressEvent } from '../lib/events'
  import { edgeWidth } from './edgeback'
  import { haptic } from './native'
  import { icons } from './icons'

  /** Marks the open message's row, for a reader shown beside the list. */
  export let showSelection = false
  /** Offers the mailboxes as a drawer; off where they stay beside the list. */
  export let drawer = true

  const dispatch = createEventDispatcher<{ mailboxes: void; compose: void; outbox: void; peek: number; peekEnd: boolean }>()

  // --- what the list shows ---

  let shown: ListShown | null = null
  $: syncList($selection, $activeSearch)

  function syncList(sel: Selection, search: SearchState | null): void {
    const key = selectionKey(sel)
    const action = listAction(shown, key, search)
    const moved = shown !== null && shown.key !== key
    shown = { key, search: moved ? null : search }
    if (action === 'none') {
      return
    }
    scroller?.scrollTo({ top: 0 })
    if (moved && search) {
      clearSearch()
      void loadList(sel)
      return
    }
    if (action === 'search' && search) {
      void runSearch(search.text, buildFilter(search.chips))
      return
    }
    void loadList(sel)
  }

  // rows are keyed by id, so a repeated id would draw a row more than once.
  $: items = uniqueById($messageList.data?.items ?? [])

  // a row or two archived or deleted folds away; a whole list replaced by
  // another mailbox or a search just changes.
  let shownIds = new Set<number>()
  let rowsLeaving = false
  $: {
    const ids = new Set(items.map((m) => m.id))
    const gone = [...shownIds].filter((id) => !ids.has(id)).length
    rowsLeaving = gone > 0 && gone <= 3 && ids.size >= shownIds.size - 3
    shownIds = ids
  }
  $: threads = $messageList.data?.threads
  $: searching = $messageList.data?.searching ?? false
  $: hasMore = searching
    ? !($messageList.data?.exhausted ?? false) && ($messageList.data?.loadedHits ?? items.length) < ($messageList.data?.total ?? 0)
    : items.length < ($messageList.data?.total ?? 0)
  $: canLoadOlder = !hasMore && !searching && ($messageList.data?.hasOlder ?? false) && $prefs.syncAutoBackfill
  $: backfilling = $messageList.data?.backfilling ?? false
  $: busy = $messageList.status === 'loading'
  $: firstLoad = busy && $messageList.data === null

  $: title = $activeSearch ? $t('search.results.title') : $selection.label
  $: unread = unreadFor($selection, $sidebar.data)

  function unreadFor(sel: Selection, data: typeof $sidebar.data): number {
    if (!data) {
      return 0
    }
    if (sel.kind === 'view') {
      return data.views.find((v) => v.key === sel.view)?.unreadCount ?? 0
    }
    if (sel.kind === 'folder') {
      return data.foldersByAccount[sel.accountId]?.find((f) => f.id === sel.folderId)?.unreadCount ?? 0
    }
    return 0
  }

  // the bottom line: offline first, then what is waiting to go out, then
  // whether mail is coming in.
  $: waiting = $outbox.filter((row) => row.state !== 'sent').length
  $: status = !$online
    ? $t('mobile.offline')
    : $syncing
      ? $t('common.statusBar.syncing')
      : $lastSynced
        ? $t('mobile.updatedAt').replace('{time}', formatClockTime(new Date($lastSynced), $prefs.timeFormat as TimeFormat))
        : ''
  $: waitingText = waiting > 0 ? $t('mobile.outbox.waiting').replace('{count}', String(waiting)) : ''

  // --- opening and swiping rows ---

  async function open(item: MessageSummary): Promise<void> {
    const folder = $sidebar.data?.foldersByAccount[item.accountId]?.find((f) => f.id === item.folderId)
    if (folder?.role === 'drafts') {
      try {
        const draft = await openDraft(item.id)
        if (draft.id !== 0) {
          openDraftSession(draft)
          return
        }
      } catch (err) {
        toastError(errorMessage(err))
      }
    }
    searchOpenedId.set(searching ? item.id : null)
    await openAndMark(item)
  }

  // the actions a held row offers, in a sheet.
  let actionsFor: MessageSummary | null = null

  function rowActions(item: MessageSummary): SheetAction[] {
    return [
      { label: item.seen ? $t('shortcut.markUnread') : $t('shortcut.markRead'), icon: item.seen ? icons.markUnread : icons.markRead, run: () => void markSeen(item, !item.seen) },
      { label: item.flagged ? $t('messageList.unflag') : $t('messageList.flag'), icon: item.flagged ? icons.flagFilled : icons.flag, run: () => void markFlagged(item, !item.flagged) },
      { label: $t('detail.moveDialog.title'), icon: icons.move, run: () => openMove(item) },
      { label: $t('action.archive'), icon: icons.archive, run: () => void archive(item) },
      { label: $t('action.delete'), icon: icons.trash, danger: true, run: () => void trashMessage(item) },
    ]
  }

  // --- search ---

  let query = $activeSearch?.text ?? ''
  let searchFocused = false
  let searchInput: HTMLInputElement
  $: searchOpen = searchFocused || $activeSearch !== null

  function onSearchSubmit(): void {
    setDraftText(query)
    submitSearch()
    searchInput?.blur()
  }

  function cancelSearch(): void {
    query = ''
    clearSearch()
    searchInput?.blur()
  }

  // the field follows a search started or ended elsewhere (the back gesture)
  // while it is not being typed in.
  $: if (!searchFocused) {
    query = $activeSearch?.text ?? ''
  }

  // --- scrolling, paging and pull to refresh ---

  let scroller: HTMLDivElement
  let sentinel: HTMLDivElement
  let scrolled = false
  let observer: IntersectionObserver | null = null

  // how far the large title has gone under the bar, 0 to 1; the bar's title follows it.
  let dock = 0
  let titleEl: HTMLHeadingElement

  function onScroll(): void {
    const top = scroller.scrollTop
    const span = titleEl?.offsetHeight || 40
    // the swap starts once half the large title is under the bar and ends as its last line goes.
    const start = (titleEl?.offsetTop ?? 0) + span * 0.5
    const eased = Math.min(1, Math.max(0, (top - start) / (span * 0.6)))
    dock = eased * eased * (3 - 2 * eased)
    scrolled = dock >= 1 || top > start + span
  }

  onMount(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return
    }
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          nearEnd()
        }
      },
      { root: scroller, rootMargin: '0px 0px 600px 0px' },
    )
    observer.observe(sentinel)
  })

  onDestroy(() => observer?.disconnect())

  // what the running sync is working on, shown small while a pull refreshes.
  let progress: SyncProgressEvent | null = null
  onDestroy(
    onSyncProgress((e) => {
      progress = e.folder === '' ? null : e
      if (e.folder === '') {
        finished = new Set(finished).add(e.accountId)
        partial.delete(e.accountId)
      } else {
        partial.set(e.accountId, e.total > 0 ? Math.min(1, e.done / e.total) : 0)
      }
      partial = partial
    }),
  )
  // how much of the refresh is done: each mailbox that finished counts whole,
  // one still running by the share of its messages fetched.
  let finished = new Set<number>()
  let partial = new Map<number, number>()
  $: mailboxCount = $sidebar.data?.accounts.length ?? 0
  $: syncShare = mailboxCount > 0 ? Math.min(1, (finished.size + [...partial.values()].reduce((a, b) => a + b, 0)) / mailboxCount) : 0
  // the last step stays up between two steps, so the lines do not blink empty.
  let shownSync: SyncProgressEvent | null = null
  $: if (progress) {
    shownSync = progress
  } else if (!refreshing) {
    shownSync = null
  }
  $: shownDetail = shownSync ? [shownSync.folder, shownSync.total > 0 ? `${shownSync.done}/${shownSync.total}` : ''].filter(Boolean).join(' · ') : ''

  function nearEnd(): void {
    if (!busy && !backfilling && (hasMore || canLoadOlder)) {
      void loadMore()
    }
  }

  // a page that landed without filling the screen leaves the sentinel in view,
  // which the observer does not report again; ask once more after each page.
  $: if (!busy && items.length > 0 && sentinel && scroller) {
    queueMicrotask(() => {
      if (sentinel.getBoundingClientRect().top < scroller.getBoundingClientRect().bottom + 600) {
        nearEnd()
      }
    })
  }

  let pull = 0
  let pullStart: number | null = null
  let refreshing = false

  function onTouchStart(event: TouchEvent): void {
    pullStart = scroller.scrollTop <= 0 && !refreshing ? event.touches[0].clientY : null
  }

  function onTouchMove(event: TouchEvent): void {
    if (pullStart === null) {
      return
    }
    const dy = event.touches[0].clientY - pullStart
    if (dy <= 0 || scroller.scrollTop > 0) {
      pull = 0
      return
    }
    pull = pullOffset(dy)
    pullShown = pullProgress(dy)
    if (event.cancelable) {
      event.preventDefault()
    }
    // one tap is felt the moment letting go would refresh.
    const armed = pull >= pullCommit
    if (armed && !pullArmed) {
      haptic('light')
    }
    pullArmed = armed
  }

  let pullArmed = false
  // how full the indicator is: even with the finger, where the list itself slows down.
  let pullShown = 0

  // --- pulling the drawer out from the left edge ---

  let screenEl: HTMLElement
  let edge: { id: number; x: number; y: number; time: number } | null = null
  let edgeAxis: 'x' | 'y' | null = null
  let edgeDx = 0

  function onEdgeDown(event: PointerEvent): void {
    if (!drawer || event.pointerType === 'mouse' || event.clientX > edgeWidth) {
      return
    }
    edge = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
    edgeAxis = null
    edgeDx = 0
  }

  function onEdgeMove(event: PointerEvent): void {
    if (!edge || event.pointerId !== edge.id) {
      return
    }
    const dx = event.clientX - edge.x
    if (edgeAxis === null) {
      edgeAxis = dragAxis(dx, event.clientY - edge.y)
      if (edgeAxis === 'y' || (edgeAxis === 'x' && dx < 0)) {
        edge = null
        return
      }
      if (edgeAxis === 'x') {
        screenEl.setPointerCapture?.(event.pointerId)
      }
    }
    if (edgeAxis === 'x') {
      edgeDx = Math.max(0, dx)
      dispatch('peek', edgeDx)
    }
  }

  function onEdgeUp(event: PointerEvent): void {
    if (!edge || event.pointerId !== edge.id) {
      return
    }
    const started = edge
    edge = null
    if (edgeAxis !== 'x') {
      return
    }
    const velocity = edgeDx / Math.max(1, event.timeStamp - started.time)
    dispatch('peekEnd', backDragDone(edgeDx, screenEl.offsetWidth * 0.86, velocity))
  }

  function onTouchEnd(): void {
    if (pullStart === null) {
      return
    }
    pullStart = null
    pullArmed = false
    if (pull >= pullCommit) {
      void refresh()
    }
    pull = 0
    pullShown = 0
  }

  async function refresh(): Promise<void> {
    refreshing = true
    finished = new Set()
    partial = new Map()
    syncing.set(true)
    try {
      await triggerSync()
      await refreshSidebar()
      if ($activeSearch) {
        await runSearch($activeSearch.text, buildFilter($activeSearch.chips))
      } else {
        await loadList($selection)
      }
      lastSynced.set(Date.now())
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      syncing.set(false)
      refreshing = false
    }
  }
</script>

<section
  class="screen"
  aria-label={title}
  bind:this={screenEl}
  on:pointerdown={onEdgeDown}
  on:pointermove={onEdgeMove}
  on:pointerup={onEdgeUp}
  on:pointercancel={(e) => {
    if (edge && e.pointerId === edge.id && edgeAxis === 'x') {
      dispatch('peekEnd', false)
    }
    edge = null
  }}
>
  <header class="bar" class:scrolled>
    {#if drawer}
      <button type="button" class="tool labelled" aria-label={$t('mobile.mailboxes')} on:click={() => dispatch('mailboxes')}>
        <Ph svg={icons.mailboxes} size={22} />
        <!-- one label: the button's name at the top; the list's title takes its place as the large one scrolls under the bar. -->
        <span class="swap" style:--dock={dock} aria-hidden="true">
          <span class="at-top">{$t('mobile.mailboxes')}</span>
          <span class="at-scroll">{title}</span>
        </span>
      </button>
    {:else}
      <span class="dock" style:--dock={dock} aria-hidden="true">
        <span class="bar-title">{title}</span>
      </span>
    {/if}
  </header>

  <!-- the touch handlers only watch for a pull at the top; scrolling is native. -->
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="scroll"
    bind:this={scroller}
    on:scroll={onScroll}
    on:touchstart={onTouchStart}
    on:touchmove|nonpassive={onTouchMove}
    on:touchend={onTouchEnd}
    on:touchcancel={onTouchEnd}
  >
    <div class="pull" style:opacity={refreshing ? '1' : String(Math.min(1, pull / pullCommit))} aria-live="polite">
      <!-- one fixed frame for both states: the pie and the two lines keep their places whatever the text says. -->
      {#if refreshing}
        <PieProgress value={syncShare} busy size={22} label={$t('mobile.refreshing')} />
        <span class="pull-sync">
          <span>{shownSync ? $t('common.statusBar.syncingMailbox').replace('{mailbox}', shownSync.accountEmail) : $t('mobile.refreshing')}</span>
          <span class="pull-detail">{shownDetail || ' '}</span>
        </span>
      {:else if pull > 0}
        <PieProgress value={pullShown} size={22} />
        <span class="pull-sync">
          <span>{pull >= pullCommit ? $t('mobile.release') : $t('mobile.pull')}</span>
          <span class="pull-detail">&nbsp;</span>
        </span>
      {/if}
    </div>

    <!-- the content moves down with the pull, so nothing is laid out again while the finger moves. -->
    <div class="content" class:dragging={pullStart !== null} style:transform={refreshing ? `translateY(${pullCommit}px)` : pull > 0 ? `translateY(${pull}px)` : undefined}>
    <div class="head">
      <h1 bind:this={titleEl}>{title}</h1>
      {#if unread > 0 && !$activeSearch}
        <p class="sub">{$t('list.header.unread').replace('{count}', String(unread))}</p>
      {/if}
      <form class="search" class:open={searchOpen} role="search" on:submit|preventDefault={onSearchSubmit}>
        <label class="field">
          <Ph svg={icons.search} size={18} />
          <input
            bind:this={searchInput}
            bind:value={query}
            type="search"
            enterkeyhint="search"
            inputmode="search"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            placeholder={$t('mobile.search')}
            aria-label={$t('messageList.search.placeholder')}
            on:focus={() => (searchFocused = true)}
            on:blur={() => (searchFocused = false)}
          />
        </label>
        {#if searchOpen}
          <button type="button" class="cancel" on:pointerdown|preventDefault on:click={cancelSearch}>{$t('mobile.cancel')}</button>
        {/if}
      </form>
    </div>

    {#if firstLoad}
      <div class="state">
        <Spinner label={$t('common.spinner.loading')} />
      </div>
    {:else if $messageList.status === 'error'}
      <div class="state">
        <ErrorState message={$messageList.error} onRetry={() => loadList($selection)} />
      </div>
    {:else if items.length === 0 && !busy}
      <div class="state">
        <EmptyState
          icon={$activeSearch ? icons.search : icons.mailboxes}
          title={$activeSearch ? $t('messageList.empty.noMatch') : $t('messageList.empty.noMessages')}
          detail={$activeSearch ? $t('messageList.empty.tryDifferentSearch') : $t('messageList.empty.viewEmpty')}
        />
      </div>
    {:else}
      <div class="rows" role="list">
        {#each items as item (item.id)}
          <div role="listitem" out:slide={{ duration: rowsLeaving ? phoneDuration(200) : 0 }}>
            <MobileRow
              message={item}
              threadCount={threads?.[item.id]?.count ?? 0}
              swipeable={$prefs.swipeEnabled}
              selected={showSelection && item.id === $openMessageId}
              on:open={(e) => void open(e.detail)}
              on:delete={(e) => void trashMessage(e.detail)}
              on:toggleRead={(e) => void markSeen(e.detail, !e.detail.seen)}
              on:more={(e) => {
                haptic('medium')
                actionsFor = e.detail
              }}
            />
          </div>
        {/each}
      </div>
    {/if}

    <div class="end" bind:this={sentinel}>
      {#if items.length > 0 && (busy || backfilling)}
        <Spinner inline label={$t('common.spinner.loading')} />
      {/if}
    </div>
    </div>
  </div>

  <footer class="bottom">
    <span class="tool-space" aria-hidden="true"></span>
    {#if waiting > 0}
      <button type="button" class="status tap" aria-live="polite" on:click={() => dispatch('outbox')}>
        {#if status}
          <span class="status-text">{#if !$online}<Ph svg={icons.offline} size={15} />{/if}{status}</span>
        {/if}
        <span class="waiting">{waitingText}</span>
      </button>
    {:else}
      <span class="status" aria-live="polite">
        <span class="status-text">{#if !$online}<Ph svg={icons.offline} size={15} />{/if}{status}</span>
      </span>
    {/if}
    <button type="button" class="tool" aria-label={$t('action.compose')} on:click={() => dispatch('compose')}>
      <Ph svg={icons.compose} size={24} />
    </button>
  </footer>
</section>

{#if actionsFor}
  <MobileSheet label={actionsFor.subject || $t('messageList.noSubject')} actions={rowActions(actionsFor)} on:close={() => (actionsFor = null)} />
{/if}

<style>
  .screen {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface-raised);
  }

  .bar,
  .bottom {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding-inline: max(var(--space-2), env(safe-area-inset-left)) max(var(--space-2), env(safe-area-inset-right));
    background: var(--surface-raised);
  }

  .bar {
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-top));
    padding-top: env(safe-area-inset-top);
    border-bottom: var(--hairline) solid transparent;
    transition: border-color var(--motion-fast) var(--ease-out);
  }

  .bar.scrolled {
    border-bottom-color: var(--border-default);
  }

  .bar-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding-inline-start: var(--space-2);
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    opacity: var(--dock, 0);
    transform-origin: 0 100%;
    transform: translateY(calc((1 - var(--dock, 0)) * 1.4em)) scale(calc(1.25 - 0.25 * var(--dock, 0)));
    will-change: transform, opacity;
  }

  /* the two labels share one cell and follow the scroll: the button's name
     leaves upwards as the title rises into its place. */
  .swap {
    display: grid;
    min-width: 0;
    overflow: hidden;
    text-align: start;
    line-height: 1.5;
  }

  .swap > span {
    grid-area: 1 / 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    will-change: transform, opacity;
  }

  .swap .at-top {
    opacity: calc(1 - var(--dock, 0) * 1.6);
    transform: translateY(calc(var(--dock, 0) * -100%));
  }

  .swap .at-scroll {
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
    opacity: calc(var(--dock, 0) * 1.6 - 0.6);
    transform: translateY(calc((1 - var(--dock, 0)) * 100%));
  }

  /* the window the docking title rises into; it follows the scroll, so it has no transition of its own. */
  .dock {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    overflow: hidden;
    padding-top: env(safe-area-inset-top);
    margin-top: calc(-1 * env(safe-area-inset-top));
  }

  .bottom {
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    border-top: var(--hairline) solid var(--border-default);
  }

  .tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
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

  .tool.labelled {
    flex-shrink: 1;
    min-width: 0;
    max-width: 100%;
    width: auto;
  }

  .tool.labelled :global(svg) {
    flex-shrink: 0;
  }

  .tool-space {
    flex-shrink: 0;
    width: var(--target-min);
  }

  .status {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .status-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status.tap {
    min-height: var(--target-min);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
  }

  .status.tap:active {
    background: var(--surface-hover);
  }

  .waiting {
    color: var(--text-secondary);
  }

  .scroll {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }

  /* the indicator waits above the content, uncovered as the content moves down. */
  .pull {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    height: calc(var(--target-min) + var(--space-5));
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
    pointer-events: none;
  }

  .pull-sync {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    width: min(15rem, 62vw);
    min-width: 0;
    line-height: 1.25;
  }

  .pull-sync span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pull-detail {
    font-variant-numeric: tabular-nums;
    opacity: 0.8;
  }

  .content {
    transition: transform var(--motion-slow) var(--ease-spring);
  }

  .content.dragging {
    transition: none;
  }

  .head {
    padding: var(--space-2) var(--pane-pad) var(--space-4);
  }

  h1 {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-bold);
    line-height: 1.15;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  .sub {
    margin: var(--space-1) 0 0;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .search {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }

  .field {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: calc(var(--target-min) - var(--space-2));
    padding: 0 var(--space-4);
    border-radius: var(--radius-card);
    background: var(--surface-sunken);
    color: var(--text-tertiary);
  }

  .field input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    outline: none;
    background: transparent;
    font-size: var(--fz-list);
    color: var(--text-primary);
    -webkit-appearance: none;
    appearance: none;
  }

  .field input::placeholder {
    color: var(--text-tertiary);
  }

  .field:focus-within {
    outline: 2px solid var(--selection-bg-strong);
  }

  .cancel {
    height: var(--target-min);
    padding: 0 var(--space-2);
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
  }

  .rows {
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .state {
    display: flex;
    justify-content: center;
    padding: var(--space-6) var(--pane-pad);
    min-height: 40%;
  }

  .end {
    display: flex;
    justify-content: center;
    min-height: var(--target-min);
    padding: var(--space-4) 0 var(--space-6);
  }
</style>
