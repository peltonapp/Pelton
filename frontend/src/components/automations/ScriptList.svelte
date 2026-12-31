<script lang="ts">
  // the left pane of the Automations space: the way into the template
  // gallery, every script with its trigger, a badge for one that was imported
  // or made by an assistant, and its on/off switch, then the shared libraries.
  // switching on a script with permissions still to approve opens the
  // approval dialog instead.
  import { createEventDispatcher } from 'svelte'
  import emptyIcon from '@phosphor-icons/core/assets/duotone/lightning-duotone.svg?raw'
  import logIcon from '@phosphor-icons/core/assets/duotone/list-bullets-duotone.svg?raw'
  import galleryIcon from '@phosphor-icons/core/assets/duotone/squares-four-duotone.svg?raw'
  import EmptyState from '../common/EmptyState.svelte'
  import Ph from '../common/Ph.svelte'
  import ToggleSwitch from '../common/ToggleSwitch.svelte'
  import { t } from '../../lib/i18n'
  import { entryLabel, type Script } from '../../lib/scripting'
  import {
    catalog,
    galleryOpen,
    libraries,
    logOpen,
    openGallery,
    openRunLog,
    scripts,
    selectedLibraryId,
    selectedScriptId,
    selectLibrary,
    selectScript,
    switchScript,
  } from '../../stores/scripts'
  import '../../theme/controls.css'

  const dispatch = createEventDispatcher<{ new: void; import: void; library: void }>()

  function triggerName(s: Script): string {
    const def = $catalog?.triggers.find((tr) => tr.id === s.trigger.type)
    return def ? entryLabel($t, def) : s.trigger.type
  }

</script>

<section class="list" aria-label={$t('scripts.list')}>
  <header class="bar">
    <h2 class="title">{$t('space.automations')}</h2>
    <div class="actions">
      <button type="button" class="cal-btn" on:click={() => dispatch('import')}>{$t('scripts.import')}</button>
      <button type="button" class="cal-btn primary" data-new-automation on:click={() => dispatch('new')}>{$t('scripts.new')}</button>
    </div>
  </header>
  <div class="scroll">
    <button type="button" class="gallery" class:active={$galleryOpen} on:click={() => void openGallery()}>
      <Ph svg={galleryIcon} size={15} />{$t('scripts.gallery.open')}
    </button>
    {#if $scripts.length === 0}
      <EmptyState
        icon={emptyIcon}
        title={$t('scripts.empty.title')}
        detail={$t('scripts.empty.detail')}
        actionLabel={$t('scripts.new')}
        onAction={() => dispatch('new')}
        secondaryLabel={$t('scripts.empty.template')}
        onSecondary={() => void openGallery()}
      />
    {:else}
      <ul class="rows">
        {#each $scripts as s (s.id)}
          <li class="row" class:active={$selectedScriptId === s.id}>
            <button type="button" class="pick" aria-current={$selectedScriptId === s.id ? 'true' : undefined} on:click={() => void selectScript(s.id)}>
              <span class="name">{s.name}</span>
              <span class="meta">
                {triggerName(s)}
                {#if s.kind === 'blocks'}<span class="tag">{$t('scripts.kind.blocks')}</span>{/if}
                {#if s.origin !== 'user'}<span class="tag origin">{$t(`scripts.origin.${s.origin}`)}</span>{/if}
              </span>
            </button>
            <ToggleSwitch
              label={$t(s.enabled ? 'scripts.switchOff' : 'scripts.switchOn').replace('{name}', s.name)}
              checked={s.enabled}
              on:change={(e) => void switchScript(s, e.detail)}
            />
          </li>
        {/each}
      </ul>
    {/if}
    <div class="section-head">
      <h3 class="section">{$t('scripts.libraries')}</h3>
      <button type="button" class="cal-btn" on:click={() => dispatch('library')}>{$t('scripts.library.new')}</button>
    </div>
    {#if $libraries.length === 0}
      <p class="hint">{$t('scripts.libraries.empty')}</p>
    {:else}
      <ul class="rows" aria-label={$t('scripts.libraries')}>
        {#each $libraries as l (l.id)}
          <li class="row" class:active={$selectedLibraryId === l.id}>
            <button type="button" class="pick" aria-current={$selectedLibraryId === l.id ? 'true' : undefined} on:click={() => void selectLibrary(l.id)}>
              <span class="name mono">{l.name}</span>
              <span class="meta">
                {l.description || $t('scripts.library.kind')}
                {#if l.origin !== 'user'}<span class="tag origin">{$t(`scripts.origin.${l.origin}`)}</span>{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  <footer class="foot">
    <button type="button" class="gallery log" class:active={$logOpen} on:click={() => void openRunLog()}>
      <Ph svg={logIcon} size={15} />{$t('scripts.log.title')}
    </button>
  </footer>
</section>

<style>
  .list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-inline-end: var(--hairline) solid var(--border-default);
    background: var(--surface-base);
  }

  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: calc(var(--control-height) + 2 * var(--space-3));
    padding: var(--space-3) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-default);
  }

  .title {
    margin: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
  }

  .actions {
    display: flex;
    gap: var(--space-1);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .foot {
    border-top: var(--hairline) solid var(--border-default);
  }

  .gallery.log {
    border-style: none;
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gallery {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-2);
    border: var(--hairline) dashed var(--border-default);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: var(--fz-label);
    cursor: var(--cursor-action);
  }

  .gallery:hover,
  .gallery.active {
    background: var(--surface-hover);
    color: var(--text-primary);
  }

  .gallery:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-4) var(--space-2);
  }

  .section {
    margin: 0;
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
    color: var(--text-secondary);
  }

  .hint {
    margin: 0;
    padding: 0 var(--space-4);
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .mono {
    font-family: var(--font-mono);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--row-pad-y) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .row.active {
    background: var(--selection-bg);
  }

  .pick {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .pick:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .name {
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .tag {
    padding: 0 var(--space-1);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
  }

  .tag.origin {
    border-color: var(--warning);
    color: var(--warning);
  }
</style>
