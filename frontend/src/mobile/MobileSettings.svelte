<script lang="ts">
  // the phone's settings: a list of the desktop's settings pages that make
  // sense on a phone, each pushing in full screen with a back button. The
  // pages are the desktop's own components; settings.ts leaves out the ones,
  // and the single settings, that belong to a computer.
  import { createEventDispatcher, onDestroy, setContext, tick, type ComponentType } from 'svelte'
  import MobilePick from './MobilePick.svelte'
  import { pick, pickContext, closePick, forgetPick } from './pick'
  import { layers } from './nav'
  import { fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import PassphraseDialog from '../components/settings/PassphraseDialog.svelte'
  import { settingsGroups2, loadPage, type SettingsPage } from '../lib/settings2'
  import { errorMessage, toastError } from '../stores/toast'
  import { t } from '../lib/i18n'
  import { sidebar } from '../stores/accounts'
  import { accountLabel } from '../lib/format'
  import Avatar from '../components/common/Avatar.svelte'
  import MobileMailbox from './MobileMailbox.svelte'
  import { openURL } from '../lib/browser'
  import { termsUrl } from '../lib/liability'
  import { APP } from '../lib/app-info'
  import type { Account } from '../lib/types'
  import { privacyUrl, imprintUrl } from './links'
  import { phonePages, trimSettings } from './settings'
  import MobilePhoneSettings from './MobilePhoneSettings.svelte'
  import { phoneDuration } from './gesture'
  import { edgeBack } from './edgeback'
  import { icons } from './icons'

  /** The page open over the list, or null for the list; the parent keeps it so back can close it. */
  export let page: SettingsPage | null = null
  /** The mailbox open over the list, or null; kept by the parent like the page. */
  export let mailbox: Account | null = null

  const dispatch = createEventDispatcher<{ close: void; open: SettingsPage; openMailbox: Account; back: void; rerunOnboarding: void }>()

  const groups = [
    { key: '', label: '' },
    ...settingsGroups2.map((g) => ({ key: g.key, label: g.labelKey })),
  ]
    .map((g) => ({ ...g, pages: phonePages.filter((p) => p.group === g.key) }))
    .filter((g) => g.pages.length > 0)

  $: accounts = ($sidebar.data?.accounts ?? []).filter((a) => !a.local)

  const legalLinks = [
    { label: 'mobile.legal.privacy', url: () => privacyUrl },
    { label: 'mobile.legal.terms', url: termsUrl },
    { label: 'mobile.legal.imprint', url: () => imprintUrl },
    { label: 'mobile.legal.support', url: () => APP.issues },
  ]

  // every Select under this screen opens a pick page instead of a popup.
  setContext(pickContext, true)

  $: if ($pick && !$layers.includes('pick')) {
    forgetPick()
  }

  let component: ComponentType | null = null
  let loadedKey = ''
  let pageEl: HTMLDivElement | undefined
  let observer: MutationObserver | null = null

  $: void show(page)

  async function show(next: SettingsPage | null): Promise<void> {
    if (!next) {
      return
    }
    if (next.key === loadedKey) {
      return
    }
    loadedKey = next.key
    component = null
    try {
      const loaded = await loadPage(next.key)
      if (loadedKey === next.key) {
        component = loaded
        await tick()
        watch()
      }
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  // rows appear and go with other settings, so the page is trimmed again on
  // every change to it.
  function watch(): void {
    observer?.disconnect()
    if (!pageEl) {
      return
    }
    trimSettings(pageEl)
    if (typeof MutationObserver === 'undefined') {
      return
    }
    const el = pageEl
    observer = new MutationObserver(() => trimSettings(el))
    observer.observe(el, { childList: true, subtree: true })
  }

  $: if (!page) {
    observer?.disconnect()
    loadedKey = ''
    component = null
  }

  onDestroy(() => observer?.disconnect())
</script>

<section class="screen" aria-label={$t('settings.title')} transition:fly={{ x: 400, opacity: 1, duration: phoneDuration(260) }} use:edgeBack={{ onBack: () => dispatch('close') }}>
  <header class="bar">
    <button type="button" class="tool back" on:click={() => dispatch('close')}>
      <Ph svg={icons.back} size={22} />
      <span>{$t('mobile.mailboxes')}</span>
    </button>
  </header>
  <div class="scroll">
    <h1>{$t('settings.title')}</h1>
    {#each groups as group (group.key)}
      <section class="group">
        {#if group.label}
          <h2>{$t(group.label)}</h2>
        {/if}
        <ul>
          {#each group.pages as item (item.key)}
            <li>
              <button type="button" class="item" on:click={() => dispatch('open', item)}>
                <Ph svg={item.icon} size={22} />
                <span class="name">{$t(item.labelKey)}</span>
                <span class="chevron" aria-hidden="true"><Ph svg={icons.forwardChevron} size={16} /></span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}

    {#if accounts.length > 0}
      <section class="group">
        <h2>{$t('mobile.mailboxes')}</h2>
        <ul>
          {#each accounts as account (account.id)}
            <li>
              <button type="button" class="item" on:click={() => dispatch('openMailbox', account)}>
                <Avatar name={account.displayName} email={account.email} size={28} />
                <span class="name two">
                  {#if accountLabel(account) !== account.email}<span>{accountLabel(account)}</span>{/if}
                  <span class="sub">{account.email}</span>
                </span>
                <span class="chevron" aria-hidden="true"><Ph svg={icons.forwardChevron} size={16} /></span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="group">
      <h2>{$t('mobile.legal.heading')}</h2>
      <ul>
        {#each legalLinks as link (link.label)}
          <li>
            <button type="button" class="item" on:click={() => openURL(link.url())}>
              <span class="name">{$t(link.label)}</span>
              <span class="chevron" aria-hidden="true"><Ph svg={icons.forwardChevron} size={16} /></span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  </div>
</section>

{#if page}
  <section class="screen pushed" aria-label={$t(page.labelKey)} transition:fly={{ x: 400, opacity: 1, duration: phoneDuration(260) }} use:edgeBack={{ onBack: () => dispatch('back') }}>
    <header class="bar">
      <button type="button" class="tool back" on:click={() => dispatch('back')}>
        <Ph svg={icons.back} size={22} />
        <span>{$t('settings.title')}</span>
      </button>
    </header>
    <div class="scroll">
      <h1>{$t(page.labelKey)}</h1>
      <div class="page" bind:this={pageEl}>
        {#key page.key}
          <MobilePhoneSettings page={page.key} />
        {/key}
        {#if component}
          <svelte:component this={component} on:close={() => dispatch('back')} on:rerunOnboarding={() => dispatch('rerunOnboarding')} />
        {:else}
          <div class="state"><Spinner label={$t('common.spinner.loading')} /></div>
        {/if}
      </div>
    </div>
  </section>
{/if}

{#if mailbox}
  <section class="screen pushed" aria-label={mailbox.email} transition:fly={{ x: 400, opacity: 1, duration: phoneDuration(260) }} use:edgeBack={{ onBack: () => dispatch('back') }}>
    <header class="bar">
      <button type="button" class="tool back" on:click={() => dispatch('back')}>
        <Ph svg={icons.back} size={22} />
        <span>{$t('settings.title')}</span>
      </button>
    </header>
    <div class="scroll">
      {#key mailbox.id}
        <MobileMailbox account={mailbox} on:back={() => dispatch('back')} />
      {/key}
    </div>
  </section>
{/if}

{#if $pick}
  <MobilePick request={$pick} backLabel={page ? $t(page.labelKey) : $t('settings.title')} on:back={closePick} on:picked={closePick} />
{/if}

<PassphraseDialog />

<style>
  .screen {
    position: absolute;
    inset: 0;
    z-index: 35;
    display: flex;
    flex-direction: column;
    background: var(--surface-sunken);
    border-inline-start: var(--hairline) solid var(--border-default);
    touch-action: pan-y;
  }

  .screen.pushed {
    z-index: 36;
  }

  .bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) max(var(--space-2), env(safe-area-inset-right)) 0 max(var(--space-2), env(safe-area-inset-left));
    background: var(--surface-sunken);
  }

  .tool {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-width: var(--target-min);
    height: var(--target-min);
    padding: 0 var(--space-2) 0 0;
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding: 0 max(var(--pane-pad), env(safe-area-inset-right)) calc(env(safe-area-inset-bottom) + var(--space-6)) max(var(--pane-pad), env(safe-area-inset-left));
  }

  h1 {
    margin: var(--space-2) 0 var(--space-5);
    font-size: var(--fz-title);
    font-weight: var(--fw-bold);
    line-height: 1.15;
  }

  .group + .group {
    margin-top: var(--space-5);
  }

  h2 {
    margin: 0 0 var(--space-2) var(--space-4);
    font-size: var(--fz-meta);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    overflow: hidden;
  }

  li + li {
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .item {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    min-height: calc(var(--target-min) + var(--space-2));
    padding: 0 var(--space-4);
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: var(--fz-list);
    text-align: start;
  }

  .item:active {
    background: var(--surface-hover);
  }

  .name {
    flex: 1;
    min-width: 0;
    color: var(--text-primary);
  }

  .chevron {
    color: var(--text-tertiary);
  }

  .name.two {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-block: var(--space-3);
    overflow-wrap: anywhere;
  }

  .name.two span + .sub {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .state {
    display: flex;
    justify-content: center;
    padding: var(--space-6);
  }

  /* the desktop's rows put the control beside the text. A phone is tall and
     narrow: the name and its control share the first line, and the
     description runs under them at full width. A control too wide to sit
     beside the name takes a line of its own between the two. */
  .page :global(.row) {
    position: relative;
  }

  .page :global(.row:not(.stacked)) {
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    padding-block: var(--space-3);
  }

  .page :global(.row:not(.stacked) > .text) {
    display: contents;
  }

  .page :global(.row:not(.stacked) > .text > .label) {
    order: 1;
    flex: 1 1 9rem;
    min-height: var(--control-height);
  }

  .page :global(.row:not(.stacked) > .control) {
    order: 2;
    flex: 0 1 auto;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .page :global(.row:not(.stacked) > .text > .hint) {
    order: 3;
    flex: 1 0 100%;
    max-width: none;
  }

  .page :global(.row.stacked > .control) {
    max-width: 100%;
  }

  /* a choice made by picture on the desktop shows small window mock-ups; the
     phone lists the choices by name. */
  .page :global(.cards) {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .page :global(.cards .art) {
    display: none;
  }

  .page :global(.cards .card) {
    min-height: var(--target-min);
  }

  /* nothing on a settings page may be wider than the phone: flex and grid
     children shrink below their content (a long address or server name
     ellipsises or wraps instead of pushing the page sideways), and segmented
     choices share the width and wrap their labels. */
  .page :global(*) {
    min-width: 0;
  }

  .page :global(.row),
  .page :global(.group),
  .page :global(.box),
  .page :global(.row > .control > *) {
    max-width: 100%;
  }

  .page :global(.label),
  .page :global(.hint),
  .page :global(code),
  .page :global(pre) {
    overflow-wrap: anywhere;
  }

  .page :global(pre) {
    white-space: pre-wrap;
  }

  .page :global(.segmented) {
    display: grid;
    width: 100%;
  }

  .page :global(.segmented button) {
    height: auto;
    min-height: calc(var(--control-height) - var(--space-2));
    padding-block: var(--space-2);
    line-height: 1.2;
    white-space: normal;
  }

  .page :global([hidden]) {
    display: none !important;
  }

  .page :global(select),
  .page :global(input),
  .page :global(textarea) {
    max-width: 100%;
  }
</style>
