<script lang="ts">
  // the rows of a run list: when, what started it, how it ended, what it
  // changed and how long it took. a run opens to its steps, and one whose mail
  // changes can still be undone offers that.
  import RunSteps from './RunSteps.svelte'
  import { t } from '../../lib/i18n'
  import { formatRelative } from '../../lib/format'
  import { entryLabel, type ScriptRun } from '../../lib/scripting'
  import { undoScriptRun } from '../../lib/api'
  import { catalog, errorPlace, runLog } from '../../stores/scripts'
  import { errorMessage, toastError, toastInfo } from '../../stores/toast'
  import '../../theme/controls.css'

  /** The runs to list, newest first. */
  export let runs: ScriptRun[]
  /** Names the script of each run instead of what started it. */
  export let byScript = false

  let open: number | null = null
  const undone = new Set<number>()

  function triggerName(id: string): string {
    const def = $catalog?.triggers.find((tr) => tr.id === id)
    return def ? entryLabel($t, def) : id
  }

  async function undo(run: ScriptRun): Promise<void> {
    try {
      await undoScriptRun(run.id)
      undone.add(run.id)
      runLog.update((list) => [...list])
      toastInfo($t('scripts.log.undone'))
    } catch (err) {
      toastError(errorMessage(err))
    }
  }
</script>

<ul class="runs">
  {#each runs as run (run.id)}
    <li class="run {run.status}">
      <button type="button" class="head" aria-expanded={open === run.id} on:click={() => (open = open === run.id ? null : run.id)}>
        <span class="status">{$t(`scripts.status.${run.status}`)}</span>
        <span class="name">{byScript ? run.scriptName : triggerName(run.trigger)}</span>
        <span class="when">{run.started ? formatRelative(Date.parse(run.started), $t) : ''}</span>
      </button>
      <p class="facts">
        {$t('scripts.log.facts').replace('{n}', String(run.changes)).replace('{ms}', String(run.durationMs))}
        {#if run.depth > 0}{$t('scripts.log.depth').replace('{n}', String(run.depth))}{/if}
      </p>
      {#if run.error}<p class="error">{#if errorPlace(run, $t)}<span class="where">{errorPlace(run, $t)}</span>{/if}{run.error}</p>{/if}
      {#if open === run.id}
        <RunSteps steps={run.steps} />
        {#if run.undoable && !undone.has(run.id)}
          <button type="button" class="cal-btn undo" on:click={() => void undo(run)}>{$t('scripts.log.undo')}</button>
        {/if}
      {/if}
    </li>
  {/each}
</ul>

<style>
  .runs {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .run {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--row-pad-y) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: var(--space-2);
    align-items: baseline;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--fz-label);
    text-align: start;
    cursor: pointer;
  }

  .head:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .status {
    color: var(--success);
  }

  .run.error .status,
  .run.denied .status,
  .run.timeout .status,
  .run.limit .status {
    color: var(--danger);
  }

  .run.skipped .status,
  .run.stopped .status {
    color: var(--text-tertiary);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .when,
  .facts {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .facts,
  .error {
    margin: 0;
  }

  .error {
    font-size: var(--fz-meta);
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  .where {
    margin-inline-end: var(--space-1);
    font-family: var(--font-mono);
    font-weight: var(--fw-semibold);
  }

  .undo {
    align-self: flex-start;
  }
</style>
