<script lang="ts">
  // the sender's address with the passport's verdict beside it. A verified or
  // unchecked sender is one quiet mark; a lookalike, a failed check or an
  // unverified sender keeps a coloured mark and its reason on a line of its
  // own. A tap on either opens the evidence in a sheet.
  import shieldCheckIcon from '@phosphor-icons/core/assets/duotone/shield-check-duotone.svg?raw'
  import shieldWarningIcon from '@phosphor-icons/core/assets/duotone/shield-warning-duotone.svg?raw'
  import shieldIcon from '@phosphor-icons/core/assets/duotone/shield-duotone.svg?raw'
  import Ph from '../components/common/Ph.svelte'
  import TrustPanel from '../components/detail/TrustPanel.svelte'
  import MobileInfoSheet from './MobileInfoSheet.svelte'
  import { t } from '../lib/i18n'
  import { fill, passportLine, passportTone } from '../lib/passport'
  import { linkCheck, loadTrust, passports, replyCheck, shields } from '../stores/trust'
  import { haptic } from './native'
  import { errorMessage, toastError, toastSuccess } from '../stores/toast'
  import type { MessageDetail } from '../lib/types'

  /** The open message. */
  export let detail: MessageDetail
  /** The sender's bare address. */
  export let address: string

  let loadedFor = -1
  $: if (detail.id !== loadedFor) {
    loadedFor = detail.id
    open = false
    void loadTrust(detail.id)
  }

  $: passport = $passports.get(detail.id) ?? null
  $: shield = $shields.get(detail.id) ?? null
  $: tone = passport ? passportTone(passport) : 'neutral'
  $: line = passport ? passportLine(passport, $t) : ''
  $: quiet = tone === 'good' || tone === 'neutral'
  $: icon = tone === 'good' ? shieldCheckIcon : tone === 'neutral' ? shieldIcon : shieldWarningIcon
  $: still = shield?.unsub?.stillSending ? shield.unsub : null
  $: checking = ($replyCheck !== null && $replyCheck.detail.id === detail.id) || ($linkCheck !== null && $linkCheck.messageId === detail.id)

  let open = false
  let announce = ''

  function show(): void {
    haptic('light')
    open = true
  }

  async function copyAddress(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address)
      haptic('light')
      toastSuccess($t('detail.header.addressCopied'))
    } catch (err) {
      toastError(errorMessage(err))
    }
  }
</script>

<div class="from">
  {#if passport}
    <button type="button" class="mark {tone}" aria-label={line} aria-haspopup="dialog" aria-expanded={open} on:click={show}>
      <Ph svg={icon} size={20} />
    </button>
  {/if}
  <button type="button" class="address" title={$t('detail.header.copyAddress')} on:click={copyAddress}>{address}</button>
</div>
{#if passport && !quiet}
  <button type="button" class="reason {tone}" aria-haspopup="dialog" on:click={show}>{line}</button>
{/if}
{#if still}
  <p class="still">
    {fill($t('shield.unsub.still'), { name: detail.fromName || still.sender, date: new Date(still.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) })}
  </p>
{/if}

{#if open && passport}
  <MobileInfoSheet label={$t('passport.panel')} on:close={() => (open = false)}>
    <div class="panel-host">
      <TrustPanel {detail} {passport} {shield} bare on:close={() => (open = false)} on:announce={(e) => (announce = e.detail)} />
    </div>
  </MobileInfoSheet>
{/if}
<span class="sr-only" role="status" aria-live="polite">{announce}</span>

{#if checking}
  {#await import('../components/detail/TrustChecks.svelte') then m}
    <svelte:component this={m.default} />
  {/await}
{/if}

<style>
  .from {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }

  .address {
    min-width: 0;
    min-height: var(--target-min);
    padding: 0;
    border: none;
    background: transparent;
    font: inherit;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    text-align: start;
    overflow-wrap: anywhere;
    -webkit-tap-highlight-color: transparent;
  }

  .address:active {
    color: var(--text-secondary);
  }

  .mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: var(--target-min);
    height: var(--target-min);
    margin-inline-start: calc(var(--space-2) * -1);
    padding: 0;
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    -webkit-tap-highlight-color: transparent;
  }

  .mark:active {
    background: var(--surface-hover);
  }

  .mark.caution {
    color: var(--warning);
  }

  .mark.bad {
    color: var(--danger);
  }

  .reason {
    display: block;
    width: 100%;
    min-height: var(--target-min);
    padding: 0;
    overflow: hidden;
    border: none;
    background: transparent;
    font: inherit;
    font-size: var(--fz-label);
    font-weight: var(--fw-medium);
    text-align: start;
    text-overflow: ellipsis;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
  }

  .reason.caution {
    color: var(--warning);
  }

  .reason.bad {
    color: var(--danger);
  }

  .still {
    margin: 0 0 var(--space-2);
    font-size: var(--fz-label);
    color: var(--warning);
  }

  .panel-host :global(.panel.bare) {
    width: auto;
  }
</style>
