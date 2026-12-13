<script context="module" lang="ts">
  /** One choice in an action sheet. */
  export interface SheetAction {
    /** What the choice says. */
    label: string
    /** Raw svg of its icon. */
    icon: string
    /** Draws it as destructive. */
    danger?: boolean
    /** Runs the choice; the sheet closes first. */
    run: () => void
  }
</script>

<script lang="ts">
  // a short list of choices that rises from the bottom edge, over a dimmed
  // screen. A choice, a tap outside or pulling it down closes it.
  import { createEventDispatcher } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import { t } from '../lib/i18n'
  import { phoneDuration } from './gesture'
  import { dragDismiss } from './drag'
  import { haptic } from './native'

  /** The choices, top to bottom. */
  export let actions: SheetAction[]
  /** What the sheet is about, read out to assistive tech. */
  export let label: string

  const dispatch = createEventDispatcher<{ close: void }>()

  function choose(action: SheetAction): void {
    haptic(action.danger ? 'medium' : 'light')
    dispatch('close')
    action.run()
  }
</script>

<div class="layer">
  <button type="button" class="scrim" aria-label={$t('action.close')} transition:fade={{ duration: phoneDuration(170) }} on:click={() => dispatch('close')}></button>
  <div class="sheet" role="menu" aria-label={label} transition:fly={{ y: 240, opacity: 1, duration: phoneDuration(260) }} use:dragDismiss={{ direction: 'down', onDismiss: () => dispatch('close') }}>
    <span class="grip" aria-hidden="true"></span>
    {#each actions as action (action.label)}
      <button type="button" class="choice" class:danger={action.danger} role="menuitem" on:click={() => choose(action)}>
        <Ph svg={action.icon} size={22} />
        <span>{action.label}</span>
      </button>
    {/each}
    <button type="button" class="choice cancel" on:click={() => dispatch('close')}>{$t('mobile.cancel')}</button>
  </div>
</div>

<style>
  .layer {
    position: absolute;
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
    padding: var(--space-3) var(--space-3) calc(env(safe-area-inset-bottom) + var(--space-3));
    border-top: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card) var(--radius-card) 0 0;
    background: var(--surface-overlay);
    touch-action: none;
  }

  .grip {
    align-self: center;
    width: calc(var(--space-6) + var(--space-4));
    height: var(--space-2);
    margin-bottom: var(--space-2);
    border-radius: var(--space-1);
    background: var(--border-strong);
  }

  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-height: calc(var(--target-min) + var(--space-2));
    padding: 0 var(--space-4);
    border: none;
    border-radius: var(--radius-card);
    background: transparent;
    color: var(--text-primary);
    font-size: var(--fz-list);
    text-align: start;
    -webkit-tap-highlight-color: transparent;
  }

  .choice :global(.ph) {
    color: var(--text-secondary);
  }

  .choice:active {
    background: var(--surface-hover);
  }

  .choice.danger,
  .choice.danger :global(.ph) {
    color: var(--danger);
  }

  .cancel {
    justify-content: center;
    margin-top: var(--space-2);
    border-top: var(--hairline) solid var(--border-subtle);
    border-radius: 0;
    color: var(--accent);
    font-weight: var(--fw-medium);
  }
</style>
