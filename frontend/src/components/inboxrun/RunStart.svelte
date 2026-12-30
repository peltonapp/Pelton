<script lang="ts">
  // the start of an inbox run: which mail to go through, with how many each
  // set holds. Unread mail in the inbox is picked first; the mail since the
  // last run is offered once there was one. A set with nothing in it says so
  // and points at the others.
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import trayIcon from '@phosphor-icons/core/assets/duotone/tray-duotone.svg?raw'
  import EmptyState from '../common/EmptyState.svelte'
  import { t } from '../../lib/i18n'
  import { prefs } from '../../stores/prefs'
  import { formatFullDate, type TimeFormat } from '../../lib/format'
  import type { RunSet, RunSetKey } from '../../lib/inboxrun'
  import '../../theme/controls.css'

  /** The sets to choose from, with their mail. */
  export let sets: RunSet[]
  /** When the last run began, or null. */
  export let lastRun: number | null = null
  /** The inbox held more mail than a run takes. */
  export let capped = 0
  /** Conversations count once. */
  export let byConversation = false

  const dispatch = createEventDispatcher<{ start: RunSetKey; close: void }>()

  const names: Record<RunSetKey, string> = {
    unread: 'inboxRun.start.unread',
    inbox: 'inboxRun.start.inbox',
    since: 'inboxRun.start.since',
  }
  const empties: Record<RunSetKey, string> = {
    unread: 'inboxRun.empty.unread',
    inbox: 'inboxRun.empty.inbox',
    since: 'inboxRun.empty.since',
  }

  let chosen: RunSetKey = sets.find((s) => s.items.length > 0)?.key ?? 'unread'
  $: picked = sets.find((s) => s.key === chosen)
  $: nothing = sets.every((s) => s.items.length === 0)
  $: count = picked?.items.length ?? 0

  let form: HTMLFormElement

  onMount(async () => {
    await tick()
    form?.querySelector<HTMLInputElement>('input:checked')?.focus()
  })

  function submit(): void {
    if (count > 0) {
      dispatch('start', chosen)
    }
  }
</script>

{#if nothing}
  <EmptyState
    icon={trayIcon}
    title={$t('inboxRun.empty.title')}
    detail={$t('inboxRun.empty.inbox')}
    actionLabel={$t('inboxRun.summary.close')}
    onAction={() => dispatch('close')}
  />
{:else}
  <form class="start" bind:this={form} on:submit|preventDefault={submit}>
    <fieldset>
      <legend>{$t('inboxRun.start.heading')}</legend>
      {#each sets as set (set.key)}
        <label class="option" class:empty={set.items.length === 0}>
          <input type="radio" name="run-set" value={set.key} bind:group={chosen} />
          <span class="text">
            <span class="name">{$t(names[set.key])}</span>
            {#if set.key === 'since' && lastRun !== null}
              <span class="hint">{$t('inboxRun.start.sinceHint').replace('{when}', formatFullDate(new Date(lastRun).toISOString(), $prefs.timeFormat as TimeFormat))}</span>
            {/if}
          </span>
          <span class="count">{set.items.length.toLocaleString()}</span>
        </label>
      {/each}
    </fieldset>

    {#if count === 0}
      <p class="note" role="status">{$t(empties[chosen])}</p>
    {/if}
    {#if byConversation}
      <p class="note">{$t('inboxRun.start.conversations')}</p>
    {/if}
    {#if capped > 0}
      <p class="note">{$t('inboxRun.start.capped').replace('{n}', capped.toLocaleString())}</p>
    {/if}

    <div class="actions">
      <button type="button" class="cal-btn" on:click={() => dispatch('close')}>{$t('inboxRun.summary.close')}</button>
      <button type="submit" class="cal-btn primary" disabled={count === 0}>{$t('inboxRun.start.go')}</button>
    </div>
  </form>
{/if}

<style>
  .start {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--run-sheet-width);
    margin: auto;
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: none;
  }

  legend {
    margin-bottom: var(--space-4);
    padding: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    cursor: var(--cursor-action);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      border-color var(--motion-fast) var(--ease-out);
  }

  .option:hover {
    background: var(--surface-hover);
  }

  .option:has(input:checked) {
    border-color: var(--accent);
    background: var(--selection-bg);
  }

  .option:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  input {
    margin: 0;
    accent-color: var(--accent);
  }

  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }

  .name {
    font-size: var(--fz-body);
    color: var(--text-primary);
  }

  .hint {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .count {
    font-size: var(--fz-body);
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .option.empty .count {
    color: var(--text-tertiary);
    font-weight: var(--fw-regular);
  }

  .note {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-3);
  }
</style>
