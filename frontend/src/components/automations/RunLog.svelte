<script lang="ts">
  // the run log of every script, opened from the foot of the list: the runs
  // newest first, how long they are kept and how long a script waits for an
  // answer.
  import { onMount } from 'svelte'
  import logIcon from '@phosphor-icons/core/assets/duotone/list-bullets-duotone.svg?raw'
  import EmptyState from '../common/EmptyState.svelte'
  import RunRows from './RunRows.svelte'
  import { t } from '../../lib/i18n'
  import { scriptAskSeconds, scriptLogDays, setScriptAskSeconds, setScriptLogDays } from '../../lib/api'
  import { clearRuns, runLog } from '../../stores/scripts'
  import { errorMessage, toastError } from '../../stores/toast'
  import '../../theme/controls.css'

  const askChoices = [30, 60, 120, 300, 600, 1800, 3600]

  let days = 30
  let askSeconds = 120

  $: askOptions = askChoices.includes(askSeconds) ? askChoices : [...askChoices, askSeconds].sort((x, y) => x - y)

  onMount(async () => {
    try {
      days = await scriptLogDays()
    } catch {
      days = 30
    }
    try {
      askSeconds = await scriptAskSeconds()
    } catch {
      askSeconds = 120
    }
  })

  function waitLabel(seconds: number): string {
    if (seconds < 60) {
      return $t('scripts.log.askSeconds').replace('{n}', String(seconds))
    }
    if (seconds === 3600) {
      return $t('scripts.log.askHour')
    }
    if (seconds === 60) {
      return $t('scripts.log.askMinute')
    }
    return $t('scripts.log.askMinutes').replace('{n}', String(Math.round(seconds / 6) / 10))
  }

  async function saveAsk(value: string): Promise<void> {
    const n = Number(value)
    try {
      await setScriptAskSeconds(n)
      askSeconds = n
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  async function saveDays(field: HTMLInputElement): Promise<void> {
    const n = Math.round(Number(field.value))
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      field.value = String(days)
      return
    }
    try {
      await setScriptLogDays(n)
      days = n
    } catch (err) {
      field.value = String(days)
      toastError(errorMessage(err))
    }
  }
</script>

<section class="log" aria-label={$t('scripts.log.title')}>
  <header class="bar">
    <h2 class="title">{$t('scripts.log.title')}</h2>
    {#if $runLog.length > 0}
      <button type="button" class="cal-btn" on:click={() => void clearRuns(0, '')}>{$t('scripts.log.clearAll')}</button>
    {/if}
  </header>
  <div class="scroll">
    {#if $runLog.length === 0}
      <EmptyState icon={logIcon} size="compact" title={$t('scripts.log.empty')} detail={$t('scripts.log.emptyDetail')} />
    {:else}
      <RunRows runs={$runLog} byScript />
    {/if}
  </div>
  <footer class="foot">
    <label for="script-log-days">{$t('scripts.log.keep')}</label>
    <input id="script-log-days" class="cal-field days" type="number" min="1" max="365" value={days} on:change={(e) => void saveDays(e.currentTarget)} />
  </footer>
  <div class="foot ask">
    <label for="script-ask-wait">{$t('scripts.log.askWait')}</label>
    <select id="script-ask-wait" class="cal-field" aria-describedby="script-ask-wait-hint" value={askSeconds} on:change={(e) => void saveAsk(e.currentTarget.value)}>
      {#each askOptions as s (s)}
        <option value={s}>{waitLabel(s)}</option>
      {/each}
    </select>
    <p id="script-ask-wait-hint" class="hint">{$t('scripts.log.askWaitHint')}</p>
  </div>
</section>

<style>
  .log {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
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
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border-top: var(--hairline) solid var(--border-subtle);
    font-size: var(--fz-meta);
    color: var(--text-secondary);
  }

  .days {
    width: calc(var(--control-height) * 2.5);
  }

  .ask {
    flex-wrap: wrap;
    border-top: none;
    padding-top: 0;
  }

  .ask .hint {
    flex-basis: 100%;
    margin: 0;
    color: var(--text-tertiary);
  }
</style>
