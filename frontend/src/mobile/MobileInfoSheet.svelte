<script lang="ts">
  // a sheet of reading that rises from the bottom edge over a dimmed screen,
  // for what a tap on a mark explains. A tap outside, the close button or
  // pulling it down closes it; a long body scrolls inside it.
  import { createEventDispatcher } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import { t } from '../lib/i18n'
  import { phoneDuration } from './gesture'
  import { dragDismiss } from './drag'

  /** What the sheet is about, read out to assistive tech. */
  export let label: string

  const dispatch = createEventDispatcher<{ close: void }>()
</script>

<div class="layer">
  <button type="button" class="scrim" aria-label={$t('action.close')} transition:fade={{ duration: phoneDuration(170) }} on:click={() => dispatch('close')}></button>
  <div class="sheet" role="dialog" aria-modal="true" aria-label={label} transition:fly={{ y: 240, opacity: 1, duration: phoneDuration(260) }} use:dragDismiss={{ direction: 'down', onDismiss: () => dispatch('close') }}>
    <span class="grip" aria-hidden="true"></span>
    <div class="body selectable" data-drag-scroll>
      <slot />
    </div>
    <button type="button" class="close" on:click={() => dispatch('close')}>{$t('action.close')}</button>
  </div>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 40;
  }

  .scrim {
    position: absolute;
    inset: 0;
    border: none;
    background: var(--scrim);
  }

  .sheet {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    max-height: 80%;
    padding: var(--space-3) var(--space-4) calc(env(safe-area-inset-bottom) + var(--space-3));
    border-top: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card) var(--radius-card) 0 0;
    background: var(--surface-overlay);
    touch-action: none;
  }

  .grip {
    align-self: center;
    flex-shrink: 0;
    width: calc(var(--space-6) + var(--space-4));
    height: var(--space-2);
    margin-bottom: var(--space-3);
    border-radius: var(--space-1);
    background: var(--border-strong);
  }

  .body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    font-size: var(--fz-label);
    color: var(--text-primary);
  }

  .close {
    flex-shrink: 0;
    min-height: calc(var(--target-min) + var(--space-2));
    margin-top: var(--space-2);
    border: none;
    border-top: var(--hairline) solid var(--border-subtle);
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    -webkit-tap-highlight-color: transparent;
  }

  .close:active {
    background: var(--surface-hover);
  }
</style>
