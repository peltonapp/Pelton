<script lang="ts">
  // the end of an inbox run, reached at its last mail or by leaving early:
  // what was decided and how long it took. Undo last stays on offer and goes
  // back into the run.
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import { locale, shortcutLabel, t } from '../../lib/i18n'
  import { prefs } from '../../stores/prefs'
  import type { RunSummary } from '../../lib/inboxrun'
  import '../../theme/controls.css'

  /** What the run did. */
  export let summary: RunSummary
  /** Whether there is a step to take back. */
  export let canUndo = false
  /** The undo key, as a combo, or ''. */
  export let undoKey = ''

  const dispatch = createEventDispatcher<{ undo: void; close: void }>()

  $: rows = [
    { key: 'done', label: $t('inboxRun.summary.done'), value: summary.done },
    { key: 'deleted', label: $t('inboxRun.summary.deleted'), value: summary.deleted },
    { key: 'kept', label: $t('inboxRun.summary.kept'), value: summary.kept },
    { key: 'read', label: $t('inboxRun.summary.read'), value: summary.read },
    { key: 'replied', label: $t('inboxRun.summary.replied'), value: summary.replied },
  ]

  $: took = elapsed(summary.elapsedMs, $locale)

  // a run under a minute is told in seconds, anything longer in minutes.
  function elapsed(ms: number, lang: string): string {
    const seconds = Math.round(ms / 1000)
    const minute = seconds >= 60
    const format = new Intl.NumberFormat(lang, { style: 'unit', unit: minute ? 'minute' : 'second', unitDisplay: 'long' })
    return format.format(minute ? Math.round(seconds / 60) : seconds)
  }

  let closeButton: HTMLButtonElement

  onMount(async () => {
    await tick()
    closeButton?.focus()
  })
</script>

<section class="summary" aria-labelledby="run-summary-title">
  <h2 id="run-summary-title">{summary.complete ? $t('inboxRun.summary.title') : $t('inboxRun.summary.left')}</h2>
  <p class="lead">
    {$t('inboxRun.summary.of').replace('{handled}', summary.handled.toLocaleString()).replace('{total}', summary.total.toLocaleString())}
    <span class="sep" aria-hidden="true">·</span>
    {$t('inboxRun.summary.time').replace('{time}', took)}
  </p>
  <dl>
    {#each rows as row (row.key)}
      <div class="row" class:zero={row.value === 0}>
        <dt>{row.label}</dt>
        <dd>{row.value.toLocaleString()}</dd>
      </div>
    {/each}
  </dl>
  <div class="actions">
    <button type="button" class="cal-btn" disabled={!canUndo} on:click={() => dispatch('undo')}>
      {$t('inboxRun.summary.undo')}
      {#if undoKey && $prefs.showShortcutHints}<kbd>{shortcutLabel(undoKey)}</kbd>{/if}
    </button>
    <button type="button" class="cal-btn primary" bind:this={closeButton} on:click={() => dispatch('close')}>
      {$t('inboxRun.summary.close')}
    </button>
  </div>
</section>

<style>
  .summary {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--run-sheet-width);
    margin: auto;
  }

  h2 {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .lead {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .sep {
    margin-inline: var(--space-2);
    color: var(--text-tertiary);
  }

  dl {
    display: flex;
    flex-direction: column;
    margin: 0;
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .row {
    display: flex;
    justify-content: space-between;
    padding: var(--space-3) 0;
    border-bottom: var(--hairline) solid var(--border-subtle);
    font-size: var(--fz-body);
  }

  dt {
    color: var(--text-secondary);
  }

  dd {
    margin: 0;
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .row.zero dd {
    font-weight: var(--fw-regular);
    color: var(--text-tertiary);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-3);
  }

  kbd {
    font: inherit;
    font-size: var(--fz-meta);
    opacity: 0.7;
  }
</style>
