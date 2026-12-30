<script lang="ts">
  // what the phone shows over its background while it starts: nothing for the
  // first moment, then a loader, then a note that it is slow, then a button
  // that copies the recent log lines for a bug report.
  import { onDestroy } from 'svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import { recentLogs } from '../lib/api'
  import { t } from '../lib/i18n'
  import { launching, launchStage, loaderAfterMs, logsAfterMs, slowAfterMs, type LaunchStage } from './launch'

  /** The clock, so a test can drive it. */
  export let now: () => number = () => performance.now()

  let stage: LaunchStage = 'blank'
  let copied = false
  let failed = false
  let timers: ReturnType<typeof setTimeout>[] = []

  function stop(): void {
    for (const id of timers) {
      clearTimeout(id)
    }
    timers = []
  }

  function follow(since: number | null): void {
    stop()
    copied = false
    failed = false
    if (since === null) {
      stage = 'blank'
      return
    }
    const elapsed = now() - since
    stage = launchStage(elapsed)
    for (const at of [loaderAfterMs, slowAfterMs, logsAfterMs]) {
      if (elapsed < at) {
        timers.push(setTimeout(() => (stage = launchStage(at)), at - elapsed))
      }
    }
  }

  const unsubscribe = launching.subscribe(follow)
  onDestroy(() => {
    unsubscribe()
    stop()
  })

  async function copyLogs(): Promise<void> {
    failed = false
    try {
      await navigator.clipboard.writeText(await recentLogs())
      copied = true
    } catch {
      failed = true
    }
  }
</script>

{#if $launching !== null && stage !== 'blank'}
  <div class="launch">
    <Spinner label={$t('common.spinner.loading')} />
    {#if stage === 'slow' || stage === 'logs'}
      <p class="slow">{$t('mobile.launch.slow')}</p>
    {/if}
    {#if stage === 'logs'}
      <button type="button" class="copy" on:click={copyLogs}>
        {copied ? $t('mobile.launch.copied') : failed ? $t('mobile.launch.copyFailed') : $t('mobile.launch.copyLogs')}
      </button>
    {/if}
  </div>
{/if}

<style>
  .launch {
    position: fixed;
    inset: 0;
    z-index: 900;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: var(--space-6);
    background: var(--surface-base);
    color: var(--text-secondary);
  }

  .slow {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    text-align: center;
  }

  .copy {
    margin-top: var(--space-2);
    padding: var(--space-3) var(--space-5);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-body);
  }
</style>
