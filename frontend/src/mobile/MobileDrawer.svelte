<script lang="ts">
  // the phone's mailbox drawer: the unified views, then each mailbox with its
  // folders and their unread counts. Picking one lists it and closes the
  // drawer; so does a tap on the dimmed list beside it or pushing the drawer
  // back to the left. A drag from the list's left edge pulls it out.
  import { createEventDispatcher } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import { sidebar, refreshSidebar } from '../stores/accounts'
  import { selection, selectFolder, selectView, unifiedViewLabel } from '../stores/selection'
  import { activeSearch } from '../stores/search'
  import { accountLabel } from '../lib/format'
  import { t } from '../lib/i18n'
  import type { Account, Folder, UnifiedView, ViewKey } from '../lib/types'
  import { folderCount, folderRows, viewCount } from './mail'
  import { phoneDuration } from './gesture'
  import { dragDismiss } from './drag'
  import { icons, roleIcon } from './icons'

  /** How far a drag from the list's edge has pulled the drawer out, in px, or null when no finger holds it. */
  export let peek: number | null = null
  /** The drawer came out under the finger, so it does not slide in again. */
  export let pulled = false
  /** A sidebar that stays beside the list on the widest screens rather than a drawer over it. */
  export let persistent = false

  const dispatch = createEventDispatcher<{ close: void; settings: void }>()

  function chooseView(view: UnifiedView): void {
    selectView(view.key as ViewKey, unifiedViewLabel(view.key))
    dispatch('close')
  }

  function chooseFolder(folder: Folder): void {
    selectFolder(folder)
    dispatch('close')
  }

  function accountName(account: Account): string {
    return account.local ? $t('sidebar.localFolders') : accountLabel(account)
  }

  // with several mailboxes a name alone does not say which address it is.
  $: several = ($sidebar.data?.accounts ?? []).filter((a) => !a.local).length > 1

  $: activeView =!$activeSearch && $selection.kind === 'view' ? $selection.view : null
  $: activeFolder = !$activeSearch && $selection.kind === 'folder' ? $selection.folderId : null

  // while a drag from the list's left edge pulls the drawer out, it follows
  // the finger; once let go it settles where it rests.
  let navEl: HTMLElement
  // the dimmed list beside the drawer; a push to the left there moves the drawer too.
  let scrimEl: HTMLButtonElement | null = null
  let width = 0
  $: if (navEl) follow(peek)

  function follow(pulled: number | null): void {
    width = navEl.offsetWidth || width
    if (pulled === null) {
      navEl.style.transition = `transform ${phoneDuration(260)}ms var(--ease-spring)`
      navEl.style.transform = ''
      return
    }
    navEl.style.transition = 'none'
    navEl.style.transform = `translateX(${Math.min(0, pulled - width)}px)`
  }

  $: scrimOpacity = peek === null || width === 0 ? undefined : String(Math.min(1, peek / width))
</script>

<div class="layer" class:persistent>
  {#if !persistent}
    <button
      type="button"
      class="scrim"
      bind:this={scrimEl}
      aria-label={$t('action.close')}
      style:opacity={scrimOpacity}
      transition:fade={{ duration: phoneDuration(170) }}
      on:click={() => dispatch('close')}
    ></button>
  {/if}
  <nav
    class="drawer"
    aria-label={$t('mobile.mailboxes')}
    bind:this={navEl}
    in:fly={{ x: -320, opacity: 1, duration: pulled || persistent ? 0 : phoneDuration(260) }}
    out:fly={{ x: -320, opacity: 1, duration: persistent ? 0 : phoneDuration(260) }}
    use:dragDismiss={{ direction: 'left', onDismiss: () => dispatch('close'), enabled: !persistent, also: scrimEl }}
  >
    <header class="head">
      <h2>{$t('mobile.mailboxes')}</h2>
      {#if !persistent}
        <button type="button" class="close" aria-label={$t('action.close')} on:click={() => dispatch('close')}>
          <Ph svg={icons.close} size={22} />
        </button>
      {/if}
    </header>
    <div class="scroll">
      {#if $sidebar.status === 'error'}
        <ErrorState message={$sidebar.error} onRetry={() => void refreshSidebar()} />
      {:else if !$sidebar.data}
        <div class="state"><Spinner label={$t('common.spinner.loading')} /></div>
      {:else}
        <section>
          <h3>{$t('sidebar.unifiedViews.heading')}</h3>
          <ul>
            {#each $sidebar.data.views as view (view.key)}
              {@const count = viewCount(view)}
              <li>
                <button type="button" class="item" class:active={activeView === view.key} aria-current={activeView === view.key ? 'page' : undefined} on:click={() => chooseView(view)}>
                  <Ph svg={roleIcon(view.key)} size={22} />
                  <span class="name">{unifiedViewLabel(view.key)}</span>
                  {#if count > 0}<span class="count">{count}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        </section>
        {#each $sidebar.data.accounts as account (account.id)}
          <section>
            <h3>
              {accountName(account)}
              {#if several && !account.local && accountName(account) !== account.email}
                <span class="address">({account.email})</span>
              {/if}
            </h3>
            <ul>
              {#each folderRows($sidebar.data.foldersByAccount[account.id] ?? []) as row (row.folder.id)}
                {@const count = folderCount(row.folder)}
                <li>
                  <button
                    type="button"
                    class="item"
                    class:active={activeFolder === row.folder.id}
                    aria-current={activeFolder === row.folder.id ? 'page' : undefined}
                    style:padding-inline-start={row.depth > 0 ? `calc(var(--space-4) + ${row.depth} * var(--space-5))` : undefined}
                    on:click={() => chooseFolder(row.folder)}
                  >
                    <Ph svg={roleIcon(row.folder.role)} size={22} />
                    <span class="name">{row.folder.name}</span>
                    {#if count > 0}<span class="count">{count}</span>{/if}
                  </button>
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      {/if}
    </div>
    <footer class="foot">
      <button type="button" class="item" on:click={() => dispatch('settings')}>
        <Ph svg={icons.settings} size={22} />
        <span class="name">{$t('settings.title')}</span>
      </button>
    </footer>
  </nav>
</div>

<style>
  .layer {
    position: absolute;
    inset: 0;
    z-index: 30;
  }

  .layer.persistent {
    z-index: auto;
  }

  .persistent .drawer {
    width: 100%;
  }

  .scrim {
    position: absolute;
    inset: 0;
    border: none;
    background: var(--scrim);
    touch-action: none;
  }

  .drawer {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    display: flex;
    flex-direction: column;
    width: var(--mobile-drawer-width);
    padding-top: env(safe-area-inset-top);
    padding-inline-start: env(safe-area-inset-left);
    border-inline-end: var(--hairline) solid var(--border-default);
    background: var(--surface-sunken);
    touch-action: pan-y;
  }

  .head {
    display: flex;
    align-items: center;
    min-height: var(--mobile-bar-height);
    padding: 0 var(--space-2) 0 var(--pane-pad);
  }

  h3 .address {
    font-weight: var(--fw-regular);
    color: var(--text-tertiary);
    text-transform: none;
    letter-spacing: normal;
    overflow-wrap: anywhere;
  }

  h2 {
    flex: 1;
    margin: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
  }

  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--target-min);
    height: var(--target-min);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding-bottom: var(--space-5);
  }

  .foot {
    flex-shrink: 0;
    padding: var(--space-2) var(--space-3) calc(env(safe-area-inset-bottom) + var(--space-2));
    border-top: var(--hairline) solid var(--border-default);
  }

  section + section {
    margin-top: var(--space-4);
  }

  h3 {
    margin: var(--space-4) 0 var(--space-2);
    padding: 0 var(--pane-pad);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-meta);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  ul {
    margin: 0;
    padding: 0 var(--space-3);
    list-style: none;
  }

  .item {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    min-height: var(--target-min);
    padding: 0 var(--space-4);
    border: none;
    border-radius: var(--radius-card);
    background: transparent;
    color: var(--text-secondary);
    font-size: var(--fz-list);
    text-align: start;
    -webkit-tap-highlight-color: transparent;
  }

  .item:active {
    background: var(--surface-hover);
  }

  .item.active {
    background: var(--selection-bg);
    color: var(--text-primary);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .count {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .state {
    display: flex;
    justify-content: center;
    padding: var(--space-6);
  }
</style>
