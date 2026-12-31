import type { SyncPhase } from './syncstatus'
import type { Selection } from './types'

/** What shouldReplaceListOnMailNew needs to know about the list on screen. */
export interface MailNewListRefreshContext {
  syncPhase: SyncPhase
  // true when the user has loaded, or is loading, beyond the first page.
  paginated: boolean
}

/**
 * Whether mail:new should replace the list with a fresh first page. Body
 * download and OnStored batches reuse existing row ids, so reloading there
 * only resets scroll. When the user has paged ahead, merging new head rows
 * preserves the loaded window.
 */
export function shouldReplaceListOnMailNew(ctx: MailNewListRefreshContext): boolean {
  if (ctx.syncPhase === 'bodies') {
    return false
  }
  if (ctx.paginated) {
    return false
  }
  return true
}

/** What refreshListOnMailNew reads and calls; App passes the real ones. */
export interface MailNewListDeps {
  selection: () => Selection
  // the sync phase of one account.
  phase: (accountId: number) => SyncPhase
  paginated: () => boolean
  loadList: (sel: Selection) => unknown
  refreshListHead: (sel: Selection) => unknown
}

/**
 * Routes one mail:new to the list: a fresh first page, or a head merge that
 * keeps the loaded window. The phase is the sending account's: another
 * account may be listing stubs while this one fills bodies.
 */
export function refreshListOnMailNew(accountId: number, deps: MailNewListDeps): void {
  refreshListForAccounts([accountId], deps)
}

// one refresh for every account that sent mail:new: a fresh first page when
// any of them calls for one, else a head merge.
function refreshListForAccounts(accountIds: number[], deps: MailNewListDeps): void {
  const sel = deps.selection()
  const paginated = deps.paginated()
  if (accountIds.some((id) => shouldReplaceListOnMailNew({ syncPhase: deps.phase(id), paginated }))) {
    void deps.loadList(sel)
  } else {
    void deps.refreshListHead(sel)
  }
}

/** How long mail:new events are gathered into one refresh. */
export const mailNewWindowMs = 1000

/** What coalesceMailNew refreshes besides the list. */
export interface MailNewDeps extends MailNewListDeps {
  refreshSidebar: () => unknown
}

/**
 * coalesceMailNew turns a run of mail:new events into few refreshes: the
 * first one refreshes at once, and those that follow within windowMs share
 * one refresh when the window ends. A sync that stores mail in many small
 * batches then reloads the sidebar and the list once a window, not once a
 * batch.
 */
export function coalesceMailNew(
  deps: MailNewDeps,
  windowMs = mailNewWindowMs,
): { push: (accountId: number) => void; stop: () => void } {
  const waiting = new Set<number>()
  let timer: ReturnType<typeof setTimeout> | undefined

  function run(accountIds: number[]): void {
    void deps.refreshSidebar()
    refreshListForAccounts(accountIds, deps)
    timer = setTimeout(flush, windowMs)
  }

  function flush(): void {
    timer = undefined
    if (waiting.size > 0) {
      const ids = [...waiting]
      waiting.clear()
      run(ids)
    }
  }

  return {
    push(accountId) {
      if (timer === undefined) {
        run([accountId])
      } else {
        waiting.add(accountId)
      }
    },
    stop() {
      clearTimeout(timer)
      timer = undefined
      waiting.clear()
    },
  }
}
