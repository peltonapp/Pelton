<script lang="ts">
  // the page a dropdown on a settings page opens on the phone: every option as
  // a full-width row, a check mark on the chosen one, group headings, and a
  // search field above a long list.
  import { createEventDispatcher } from 'svelte'
  import { fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import { t } from '../lib/i18n'
  import { isGroup, type SelectItem, type SelectOption } from '../lib/selectnav'
  import { phoneDuration } from './gesture'
  import { edgeBack } from './edgeback'
  import { haptic } from './native'
  import { icons } from './icons'
  import type { PickRequest } from './pick'

  export let request: PickRequest
  /** Title of the settings page underneath, shown on the back button. */
  export let backLabel: string

  const dispatch = createEventDispatcher<{ back: void; picked: void }>()

  let query = ''

  function matches(option: SelectOption, needle: string): boolean {
    return needle === '' || option.label.toLowerCase().includes(needle)
  }

  interface Section {
    label: string
    options: SelectOption[]
  }

  // one section per group, and one unlabelled section for each run of options
  // outside a group. groups left with no match are dropped, headings with them.
  function sections(items: SelectItem[], text: string): Section[] {
    const needle = text.trim().toLowerCase()
    const out: Section[] = []
    for (const item of items) {
      if (isGroup(item)) {
        const options = item.options.filter((o) => matches(o, needle))
        if (options.length > 0) {
          out.push({ label: item.label, options })
        }
      } else if (matches(item, needle)) {
        const last = out[out.length - 1]
        if (last && last.label === '') {
          last.options.push(item)
        } else {
          out.push({ label: '', options: [item] })
        }
      }
    }
    return out
  }

  $: shown = sections(request.items, query)

  function choose(option: SelectOption): void {
    if (option.disabled) {
      return
    }
    haptic('selection')
    if (option.value !== request.value) {
      request.onPick(option.value)
    }
    dispatch('picked')
  }
</script>

<section class="screen" aria-label={request.title} transition:fly={{ x: 400, opacity: 1, duration: phoneDuration(260) }} use:edgeBack={{ onBack: () => dispatch('back') }}>
  <header class="bar">
    <button type="button" class="tool back" on:click={() => dispatch('back')}>
      <Ph svg={icons.back} size={22} />
      <span>{backLabel}</span>
    </button>
  </header>
  <div class="scroll">
    <h1>{request.title}</h1>
    {#if request.searchable}
      <input class="search" type="search" bind:value={query} placeholder={$t('mobile.search')} aria-label={$t('mobile.search')} autocomplete="off" autocapitalize="off" spellcheck="false" />
    {/if}
    {#each shown as section, i (i)}
      <section class="group">
        {#if section.label}
          <h2>{section.label}</h2>
        {/if}
        <ul>
          {#each section.options as option (option.value)}
            <li>
              <button type="button" class="opt" disabled={option.disabled} aria-pressed={option.value === request.value} on:click={() => choose(option)}>
                {#if option.color}<span class="dot" style:--dot={option.color} aria-hidden="true"></span>{/if}
                <span class="text">
                  <span class="name">{option.label}</span>
                  {#if option.detail}<span class="detail">{option.detail}</span>{/if}
                </span>
                <span class="tick" aria-hidden="true">
                  {#if option.value === request.value}<Ph svg={icons.check} size={20} />{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</section>

<style>
  .screen {
    position: absolute;
    inset: 0;
    z-index: 37;
    display: flex;
    flex-direction: column;
    background: var(--surface-sunken);
    border-inline-start: var(--hairline) solid var(--border-default);
    touch-action: pan-y;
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

  .search {
    box-sizing: border-box;
    width: 100%;
    min-height: var(--target-min);
    margin-bottom: var(--space-4);
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-list);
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

  .opt {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: calc(var(--target-min) + var(--space-2));
    padding: var(--space-2) var(--space-4);
    border: none;
    background: transparent;
    color: var(--text-primary);
    font-size: var(--fz-list);
    text-align: start;
  }

  .opt:active:not(:disabled) {
    background: var(--surface-hover);
  }

  .opt:disabled {
    color: var(--text-tertiary);
  }

  .dot {
    flex-shrink: 0;
    width: var(--space-3);
    height: var(--space-3);
    border-radius: 50%;
    background: var(--dot);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    overflow-wrap: anywhere;
  }

  .detail {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .tick {
    flex-shrink: 0;
    display: inline-flex;
    width: 20px;
    color: var(--accent);
  }
</style>
