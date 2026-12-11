<script lang="ts">
  // a mail that carries a one-time code shows it above the body, large enough
  // to read, with a button that copies it.
  import { onDestroy } from 'svelte'
  import keyIcon from '@phosphor-icons/core/assets/duotone/password-duotone.svg?raw'
  import copyIcon from '@phosphor-icons/core/assets/duotone/copy-duotone.svg?raw'
  import checkIcon from '@phosphor-icons/core/assets/duotone/check-duotone.svg?raw'
  import Ph from '../common/Ph.svelte'
  import { copiedFlashMs, copyCode, groupCode } from '../../lib/copycode'
  import { t } from '../../lib/i18n'

  /** The code without spaces, as copied. */
  export let code: string

  let copied = false
  let timer: ReturnType<typeof setTimeout> | undefined

  async function onCopy(): Promise<void> {
    if (!(await copyCode(code))) {
      return
    }
    copied = true
    clearTimeout(timer)
    timer = setTimeout(() => (copied = false), copiedFlashMs)
  }

  onDestroy(() => clearTimeout(timer))
</script>

<div class="notice" role="group" aria-label={$t('detail.code.title')}>
  <span class="icon"><Ph svg={keyIcon} size={14} /></span>
  <span class="label">{$t('detail.code.title')}</span>
  <span class="value selectable">{groupCode(code)}</span>
  <button
    type="button"
    class="cal-btn copy"
    class:copied
    aria-label={$t('detail.code.copyLabel').replace('{code}', code)}
    on:click={onCopy}
  >
    <Ph svg={copied ? checkIcon : copyIcon} size={14} />
    <span>{copied ? $t('detail.code.copied') : $t('detail.code.copy')}</span>
  </button>
</div>

<style>
  .notice {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    margin: 0 0 var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-sunken);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .icon {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--text-tertiary);
  }

  .label {
    flex-shrink: 0;
  }

  .value {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .copy {
    flex-shrink: 0;
  }

  .copy.copied {
    border-color: var(--success);
    color: var(--success);
  }
</style>
