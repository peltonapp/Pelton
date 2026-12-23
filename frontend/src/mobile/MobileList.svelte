<script lang="ts">
  // the phone's message list: the selected mailbox (the unified inbox unless
  // another was picked) or a search over it. It runs on the same stores as the
  // desktop list: the selection says what to list, the messages store loads
  // and pages it, and the search store says what is being searched for.
  import { afterUpdate, beforeUpdate, createEventDispatcher, onDestroy, onMount } from 'svelte'
  import { newestLast } from './newestlast'
  import { fade, slide } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import Delayed from '../components/common/Delayed.svelte'
  import PieProgress from '../components/common/PieProgress.svelte'
  import EmptyState from '../components/common/EmptyState.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import MobileRow from './MobileRow.svelte'
  import { selection, openMessageId } from '../stores/selection'
  import { messageList, loadList, loadMore, runSearch, searchSortKind } from '../stores/messages'
  import { searchSorts } from '../lib/searchsort'
  import { searchSortPref, setSearchSort } from '../stores/prefs'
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
  import MobileHoldMenu from './MobileHoldMenu.svelte'
  import { removeSummary, summaries, summariesOn, summariseNow, summarising } from './summaries'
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
  import { runButtonShown } from './runbutton'

  /** Marks the open message's row, for a reader shown beside the list. */
  export let showSelection = false
  /** Offers the mailboxes as a drawer; off where they stay beside the list. */
  export let drawer = true

  const dispatch = createEventDispatcher<{ mailboxes: void; compose: void; run: void; outbox: void; peek: number; peekEnd: boolean }>()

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
    toStart($newestLast && !search)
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

  // --- newest at the bottom ---

  // the list can read the way a chat does: the newest mail at the bottom,
  // where the list opens, and older mail above it. A search keeps its own order.
  $: reversed = $newestLast && !$activeSearch
  $: rows = reversed ? [...items].reverse() : items

  // the list is to open at its newest end once its rows are drawn.
  let pinToEnd = false

  function toStart(atEnd: boolean): void {
    pinToEnd = atEnd
    if (!atEnd) {
      scroller?.scrollTo({ top: 0 })
    }
  }
  $: toStart(reversed)

  function endGap(): number {
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
  }

  // what the list looked like before a change, to keep the reader's place
  // when older mail lands above it.
  let before = { height: 0, top: 0, atEnd: true, newest: 0 }
  beforeUpdate(() => {
    if (scroller && reversed) {
      before = { height: scroller.scrollHeight, top: scroller.scrollTop, atEnd: endGap() < 40, newest: before.newest }
    }
  })
  afterUpdate(() => {
    if (!scroller || !reversed) {
      return
    }
    const newest = rows[rows.length - 1]?.id ?? 0
    const grew = scroller.scrollHeight - before.height
    if (pinToEnd) {
      scroller.scrollTop = scroller.scrollHeight
      pinToEnd = busy || rows.length === 0
    } else if (grew !== 0 && before.atEnd) {
      scroller.scrollTop = scroller.scrollHeight
    } else if (grew !== 0 && newest === before.newest) {
      scroller.scrollTop = before.top + grew
    }
    before.newest = newest
  })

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
  $: canLoadOlder = !hasMore && ($messageList.data?.hasOlder ?? false) && (searching || $prefs.syncAutoBackfill)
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
  // syncing goes on and off between mailboxes; the line only goes back to the
  // time once it has stayed off for a moment.
  let syncingShown = false
  let syncingOff: ReturnType<typeof setTimeout> | undefined
  $: if ($syncing) {
    clearTimeout(syncingOff)
    syncingOff = undefined
    syncingShown = true
  } else if (syncingShown && syncingOff === undefined) {
    syncingOff = setTimeout(() => {
      syncingShown = false
      syncingOff = undefined
    }, 1500)
  }
  onDestroy(() => clearTimeout(syncingOff))

  $: status = !$online
    ? $t('mobile.offline')
    : syncingShown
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
  // where the held row is on screen, for the menu that opens at it.
  let actionsAt: DOMRect | null = null

  // with preview summaries on, a row's actions offer one for that mail now.
  async function summarise(item: MessageSummary): Promise<void> {
    if (!(await summariseNow(item.id))) {
      toastError($t('mobile.summary.none'))
    }
  }

  function rowActions(item: MessageSummary): SheetAction[] {
    // a mail whose summary is being written offers to stop that, and one
    // that has a summary offers its own first lines back.
    const summary: SheetAction[] = !$summariesOn
      ? []
      : $summarising.has(item.id)
        ? [{ label: $t('mobile.summary.stop'), icon: icons.sparkleOff, run: () => removeSummary(item.id) }]
        : $summaries.get(item.id)
          ? [{ label: $t('mobile.summary.remove'), icon: icons.sparkleOff, run: () => removeSummary(item.id) }]
          : [{ label: $t('mobile.summary.now'), icon: icons.sparkle, run: () => void summarise(item) }]
    return [
      ...summary,
      { label: item.seen ? $t('shortcut.markUnread') : $t('shortcut.markRead'), icon: item.seen ? icons.markUnread : icons.markRead, run: () => void markSeen(item, !item.seen) },
      { label: item.flagged ? $t('messageList.unflag') : $t('messageList.flag'), icon: item.flagged ? icons.flagFilled : icons.flag, run: () => void markFlagged(item, !item.flagged) },
      { label: $t('detail.moveDialog.title'), icon: icons.move, run: () => openMove(item) },
      { label: $t('action.archive'), icon: icons.archive, run: () => void archive(item) },
      { label: $t('action.delete'), icon: icons.trash, danger: true, run: () => void trashMessage(item) },
    ]
  }

  // --- picking several: two fingers on the list start it, and dragging them picks along ---

  let picking = false
  let picked = new Set<number>()
  // a two finger touch in progress, whether it picks or unpicks, and the last row it passed.
  let pickTouch = false
  let pickAdds = true
  let pickLast: number | null = null
  // taps right after the fingers lift belong to the gesture, not to a row.
  let pickQuietUntil = 0

  function pickAt(x: number, y: number): void {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-row-id]')
    const id = el ? Number(el.dataset.rowId) : NaN
    if (!Number.isFinite(id) || id === pickLast) {
      return
    }
    if (pickLast === null) {
      pickAdds = !picked.has(id)
    }
    pickLast = id
    const next = new Set(picked)
    if (pickAdds) {
      next.add(id)
    } else {
      next.delete(id)
    }
    picked = next
    haptic('selection')
  }

  function togglePicked(id: number): void {
    const next = new Set(picked)
    if (!next.delete(id)) {
      next.add(id)
    }
    picked = next
    haptic('selection')
  }

  function endPicking(): void {
    picking = false
    picked = new Set()
  }

  $: pickedItems = items.filter((item) => picked.has(item.id))
  $: pickedUnread = pickedItems.some((item) => !item.seen)

  async function withPicked(run: (item: MessageSummary) => Promise<unknown>): Promise<void> {
    const list = pickedItems
    endPicking()
    for (const item of list) {
      await run(item)
    }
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

  // the orders a search can be listed in; the phone lists the newest first
  // until another is picked.
  let sorting = false
  $: sortNow = $searchSortKind ? searchSortPref($prefs, $searchSortKind) : 'auto'
  $: sortShown = sortNow === 'auto' ? 'newest' : sortNow
  $: sortActions = searchSorts.map((sort): SheetAction => ({
    label: $t(`messageList.search.sort.${sort}`),
    icon: sort === sortShown ? icons.check : icons.dot,
    run: () => {
      if (!$searchSortKind || !$activeSearch) {
        return
      }
      setSearchSort($searchSortKind, sort)
      scroller?.scrollTo({ top: 0 })
      void runSearch($activeSearch.text, buildFilter($activeSearch.chips))
    },
  }))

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
    // while a refresh holds the content down, the title is that much further from the bar.
    const top = scroller.scrollTop - (refreshing && !reversed ? pullCommit : 0)
    const span = titleEl?.offsetHeight || 40
    // the swap starts once half the large title is under the bar and ends as its last line goes.
    const start = (titleEl?.offsetTop ?? 0) + span * 0.5
    const eased = Math.min(1, Math.max(0, (top - start) / (span * 0.6)))
    dock = eased * eased * (3 - 2 * eased)
    scrolled = dock >= 1 || top > start + span
    farDown = isFarDown()
  }

  // --- back to the top ---

  // this many mails down the list, the way back up is offered beside the search field.
  const farRows = 90
  let farDown = false

  function isFarDown(): boolean {
    if (items.length <= farRows || !scroller) {
      return false
    }
    // the mail this many away from the newest has gone past the edge the newest are at.
    const row = scroller.querySelector<HTMLElement>(`[data-row-id="${items[farRows].id}"]`)
    if (row === null) {
      return false
    }
    return reversed
      ? row.getBoundingClientRect().bottom > scroller.getBoundingClientRect().bottom
      : row.getBoundingClientRect().top < scroller.getBoundingClientRect().top
  }

  function toTop(): void {
    haptic('light')
    scroller?.scrollTo({ top: reversed ? scroller.scrollHeight : 0, behavior: 'smooth' })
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
      { root: scroller, rootMargin: '1800px 0px 1800px 0px' },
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
      const near = reversed
        ? sentinel.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top - 1800
        : sentinel.getBoundingClientRect().top < scroller.getBoundingClientRect().bottom + 1800
      if (near) {
        nearEnd()
      }
    })
  }

  let pull = 0
  let pullStart: number | null = null
  let refreshing = false

  function touchMiddle(event: TouchEvent): [number, number] {
    const [a, b] = [event.touches[0], event.touches[1]]
    return [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2]
  }

  // where the finger last was, for the menu that opens around it.
  let touchAt = { x: 0, y: 0 }

  function trackTouch(event: TouchEvent): void {
    const touch = event.touches[0]
    if (touch) {
      touchAt = { x: touch.clientX, y: touch.clientY }
    }
  }

  function onTouchStart(event: TouchEvent): void {
    trackTouch(event)
    if (event.touches.length === 2) {
      pullStart = null
      pull = 0
      pullShown = 0
      pickTouch = true
      pickLast = null
      if (!picking) {
        haptic('medium')
      }
      picking = true
      actionsFor = null
      pickAt(...touchMiddle(event))
      return
    }
    pullStart = atPullEdge() && !refreshing ? event.touches[0].clientY : null
    placePull()
  }

  // the edge the newest mail is at is the one a pull refreshes from: the top,
  // or the bottom when the newest are there.
  function atPullEdge(): boolean {
    return reversed ? endGap() <= 1 : scroller.scrollTop <= 0
  }

  // with the newest at the bottom the indicator waits under the last mail.
  let pullEl: HTMLDivElement
  let pullTop = 0
  function placePull(): void {
    if (reversed && scroller && pullEl) {
      pullTop = scroller.scrollHeight - pullEl.offsetHeight
    }
  }

  function onTouchMove(event: TouchEvent): void {
    if (!actionsFor) {
      trackTouch(event)
    }
    if (pickTouch) {
      if (event.cancelable) {
        event.preventDefault()
      }
      if (event.touches.length === 2) {
        pickAt(...touchMiddle(event))
      }
      return
    }
    if (pullStart === null) {
      return
    }
    const dy = reversed ? pullStart - event.touches[0].clientY : event.touches[0].clientY - pullStart
    if (dy <= 0 || !atPullEdge()) {
      pull = 0
      return
    }
    pull = pullOffset(dy)
    pullShown = pullProgress(dy)
    if (event.cancelable) {
      event.preventDefault()
    }
    // the pull is felt all the way: a soft tick for every few points the
    // finger travels, either way, and a firmer tap the moment letting go
    // would refresh.
    const armed = pull >= pullCommit
    const step = Math.floor(dy / 9)
    if (armed && !pullArmed) {
      haptic('medium')
    } else if (step !== pullStep) {
      haptic('selection')
    }
    pullStep = step
    pullArmed = armed
  }

  let pullArmed = false
  let pullStep = 0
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

  function onTouchEnd(event: TouchEvent): void {
    if (pickTouch) {
      if (event.touches.length === 0) {
        pickTouch = false
        pickQuietUntil = Date.now() + 400
      }
      return
    }
    if (pullStart === null) {
      return
    }
    pullStart = null
    pullArmed = false
    pullStep = 0
    if (pull >= pullCommit) {
      void refresh()
    }
    pull = 0
    pullShown = 0
  }

  async function refresh(): Promise<void> {
    refreshing = true
    placePull()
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
      haptic('success')
    } catch (err) {
      haptic('error')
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
    {#if picking}
      <button type="button" class="tool labelled" on:click={endPicking}>{$t('mobile.cancel')}</button>
      <span class="picked-count" aria-live="polite">{picked.size} {$t('messageList.selectedSuffix')}</span>
      <button
        type="button"
        class="tool labelled"
        on:click={() => (picked = picked.size === items.length ? new Set() : new Set(items.map((item) => item.id)))}
      >
        {$t('list.selectAll.label')}
      </button>
    {:else if drawer}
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
    <div
      class="pull"
      bind:this={pullEl}
      style:top={reversed ? `${pullTop}px` : undefined}
      style:opacity={refreshing ? '1' : String(Math.min(1, pull / pullCommit))}
      aria-live="polite"
    >
      <!-- one fixed frame for both states: the pie and the two lines keep their places whatever the text says. -->
      {#if refreshing}
        <PieProgress value={syncShare} busy size={22} label={$t('mobile.refreshing')} />
        <span class="pull-sync">
          <span>{shownSync ? $t('common.statusBar.syncingMailbox').replace('{mailbox}', shownSync.accountEmail) : $t('mobile.refreshing')}</span>
          <span class="pull-detail">{shownDetail || ' '}</span>
        </span>
      {:else if pull > 0}
        <PieProgress value={pullShown} size={22} instant />
        <span class="pull-sync">
          <span>{pull >= pullCommit ? $t('mobile.release') : $t('mobile.pull')}</span>
          <span class="pull-detail">&nbsp;</span>
        </span>
      {/if}
    </div>

    <!-- the content moves down with the pull, so nothing is laid out again while the finger moves. -->
    <div
      class="content"
      class:reversed
      class:dragging={pullStart !== null}
      style:transform={refreshing ? `translateY(${reversed ? -pullCommit : pullCommit}px)` : pull > 0 ? `translateY(${reversed ? -pull : pull}px)` : undefined}
    >
    <div class="head">
      <h1 bind:this={titleEl}>{title}</h1>
      <!-- one line under the title: what is unread, then whether mail is coming in. -->
      <p class="sub" aria-live="polite">
        {#if unread > 0 && !$activeSearch}
          <span>{$t('list.header.unread').replace('{count}', String(unread))}</span>
        {/if}
        {#if status}
          {#key status}
            <span class="status-text" in:fade={{ duration: phoneDuration(320) }}>{#if !$online}<Ph svg={icons.offline} size={15} />{/if}{status}</span>
          {/key}
        {/if}
      </p>
      {#if waiting > 0}
        <button type="button" class="waiting" on:click={() => dispatch('outbox')}>{waitingText}</button>
      {/if}
    </div>

    {#if firstLoad}
      <div class="state">
        <Delayed><Spinner label={$t('common.spinner.loading')} /></Delayed>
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
        {#each rows as item (item.id)}
          <div role="listitem" data-row-id={item.id} out:slide={{ duration: rowsLeaving ? phoneDuration(200) : 0 }}>
            <MobileRow
              message={item}
              threadCount={threads?.[item.id]?.count ?? 0}
              swipeable={$prefs.swipeEnabled && !picking}
              selected={showSelection && item.id === $openMessageId}
              {picking}
              picked={picked.has(item.id)}
              on:open={(e) => {
                if (Date.now() < pickQuietUntil) {
                  return
                }
                if (picking) {
                  togglePicked(e.detail.id)
                } else {
                  void open(e.detail)
                }
              }}
              on:delete={(e) => void trashMessage(e.detail)}
              on:toggleRead={(e) => void markSeen(e.detail, !e.detail.seen)}
              on:more={(e) => {
                haptic('medium')
                // the menu opens at the row; the list must not be pulled by the finger that picks from it.
                actionsAt = document.querySelector(`[data-row-id="${e.detail.id}"]`)?.getBoundingClientRect() ?? null
                pullStart = null
                pull = 0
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

  {#if picking}
    <footer class="bottom picks">
      <button
        type="button"
        class="tool"
        disabled={picked.size === 0}
        aria-label={pickedUnread ? $t('shortcut.markRead') : $t('shortcut.markUnread')}
        on:click={() => {
          const seen = pickedUnread
          void withPicked((item) => markSeen(item, seen))
        }}
      >
        <Ph svg={pickedUnread ? icons.markRead : icons.markUnread} size={24} />
      </button>
      <button type="button" class="tool" disabled={picked.size === 0} aria-label={$t('action.archive')} on:click={() => void withPicked((item) => archive(item))}>
        <Ph svg={icons.archive} size={24} />
      </button>
      <button type="button" class="tool danger" disabled={picked.size === 0} aria-label={$t('action.delete')} on:click={() => void withPicked((item) => trashMessage(item))}>
        <Ph svg={icons.trash} size={24} />
      </button>
    </footer>
  {:else}
  <footer class="bottom">
    {#if $runButtonShown && !searchOpen}
      <button type="button" class="tool" aria-label={$t('mobile.run.open')} on:click={() => dispatch('run')}>
        <Ph svg={icons.run} size={24} />
      </button>
    {/if}
    <!-- search sits at the bottom, under the thumb. -->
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
    </form>
    <!-- far down the list the search field gives up a little room for the way back up. -->
    <span class="to-top" class:shown={farDown && !searchOpen}>
      <button
        type="button"
        class="tool"
        tabindex={farDown && !searchOpen ? 0 : -1}
        aria-hidden={!(farDown && !searchOpen)}
        aria-label={reversed ? $t('mobile.toNewest') : $t('mobile.toTop')}
        on:click={toTop}
      >
        <Ph svg={reversed ? icons.toBottom : icons.toTop} size={24} />
      </button>
    </span>
    {#if $activeSearch !== null}
      <button type="button" class="tool" aria-label={$t('messageList.search.sortBy')} on:pointerdown|preventDefault on:click={() => (sorting = true)}>
        <Ph svg={icons.sort} size={22} />
      </button>
    {/if}
    {#if searchOpen}
      <button type="button" class="cancel" on:pointerdown|preventDefault on:click={cancelSearch}>{$t('mobile.cancel')}</button>
    {:else}
      <button type="button" class="tool" aria-label={$t('action.compose')} on:click={() => dispatch('compose')}>
        <Ph svg={icons.compose} size={24} />
      </button>
    {/if}
  </footer>
  {/if}
</section>

{#if sorting}
  <MobileSheet label={$t('messageList.search.sortBy')} actions={sortActions} on:close={() => (sorting = false)} />
{/if}

{#if actionsFor}
  {#if actionsAt}
    <MobileHoldMenu
      label={actionsFor.subject || $t('messageList.noSubject')}
      actions={rowActions(actionsFor)}
      anchor={actionsAt}
      at={touchAt}
      on:close={() => (actionsFor = null)}
    />
  {:else}
    <MobileSheet label={actionsFor.subject || $t('messageList.noSubject')} actions={rowActions(actionsFor)} on:close={() => (actionsFor = null)} />
  {/if}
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

  /* the arrow waits in its place behind the end of the search field. Far down
     the list the field draws its end back and uncovers it, and covers it
     again at the top. */
  .to-top {
    flex-shrink: 0;
    display: inline-flex;
    justify-content: center;
    width: var(--target-min);
    margin-inline-start: calc(-1 * (var(--target-min) + var(--space-2)));
    pointer-events: none;
    transition: margin var(--motion-slow) var(--ease-out);
  }

  .to-top.shown {
    margin-inline-start: 0;
    pointer-events: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    .to-top {
      transition: none;
    }
  }

  /* a pressed button's icon gives a little and springs back. */
  .tool :global(svg) {
    transition: transform var(--motion-base) var(--ease-spring);
  }

  .tool:active :global(svg) {
    transform: scale(0.86);
    transition-duration: var(--motion-fast);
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

  .status-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .picked-count {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
  }

  .bottom.picks {
    justify-content: space-around;
  }

  .tool:disabled {
    opacity: 0.35;
  }

  .tool.danger {
    color: var(--danger);
  }

  .waiting {
    display: block;
    margin-top: var(--space-2);
    padding: var(--space-2) 0;
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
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

  /* newest at the bottom: older mail loads above the rows, so the end of the
     list sits between the title and them. */
  .content.reversed {
    display: flex;
    flex-direction: column;
    min-height: 100%;
  }

  .content.reversed .end {
    order: 1;
    padding: var(--space-2) 0;
  }

  .content.reversed .rows,
  .content.reversed .state {
    order: 2;
  }

  .content.reversed .rows {
    margin-top: auto;
  }

  .to-top .tool :global(svg) {
    transition: transform var(--motion-base) var(--ease-spring);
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
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
    min-height: 1.4em;
  }

  .sub > span + span::before {
    content: '·';
    margin-inline-end: var(--space-3);
  }

  .search {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    margin: var(--space-2) var(--space-2);
    /* above the arrow that waits behind its end. */
    position: relative;
    z-index: 1;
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
