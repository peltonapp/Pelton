<script lang="ts">
  // the mail waiting to go out, as a sheet from the bottom: the desktop's own
  // outbox list with its actions, and a line saying it goes out once the
  // phone is online again while it is not.
  import { createEventDispatcher, onDestroy } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import OutboxList from '../components/shell/OutboxList.svelte'
  import { outbox } from '../stores/outbox'
  import { online } from '../stores/network'
  import { t } from '../lib/i18n'
  import { phoneDuration } from './gesture'
  import { dragDismiss } from './drag'
  import { isEnergySaving } from './energy'

  const dispatch = createEventDispatcher<{ close: void }>()

  // scheduled sends count down against this; while saving energy it stands
  // still at the moment the sheet opened.
  let now = Date.now()
  const clock = isEnergySaving() ? undefined : setInterval(() => (now = Date.now()), 30_000)
  onDestroy(() => clearInterval(clock))
</script>

<div class="layer">
  <button type="button" class="scrim" aria-label={$t('action.close')} transition:fade={{ duration: phoneDuration(170) }} on:click={() => dispatch('close')}></button>
  <section
    class="sheet"
    aria-label={$t('mobile.outbox.title')}
    transition:fly={{ y: 400, opacity: 1, duration: phoneDuration(260) }}
    use:dragDismiss={{ direction: 'down', onDismiss: () => dispatch('close') }}
  >
    <span class="grip" aria-hidden="true"></span>
    <h2>{$t('mobile.outbox.title')}</h2>
    {#if !$online}
      <p class="note">{$t('mobile.outbox.offline')}</p>
    {/if}
    <div class="list" data-drag-scroll>
      <OutboxList rows={$outbox} {now} on:opened={() => dispatch('close')} />
    </div>
  </section>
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
    max-height: 80%;
    padding: var(--space-3) var(--pane-pad) calc(env(safe-area-inset-bottom) + var(--space-4));
    border-top: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card) var(--radius-card) 0 0;
    background: var(--surface-overlay);
    touch-action: none;
  }

  .grip {
    align-self: center;
    width: calc(var(--space-6) + var(--space-4));
    height: var(--space-2);
    margin-bottom: var(--space-3);
    border-radius: var(--space-1);
    background: var(--border-strong);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
  }

  .note {
    margin: 0 0 var(--space-4);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .list {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    touch-action: pan-y;
  }
</style>
