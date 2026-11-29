<script lang="ts">
  // "Set up on your phone": the chosen mailboxes as QR codes for the phone
  // app to scan, with the one time code it asks for shown apart from them.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import Modal from '../common/Modal.svelte'
  import { t } from '../../lib/i18n'
  import { createAccountTransfer, getLockState, listAccounts, type AccountTransfer } from '../../lib/api'
  import type { Account } from '../../lib/types'
  import { canCreate, clock, frameMs, nextFrame, secondsLeft, transferable } from './phoneTransfer'

  const dispatch = createEventDispatcher<{ close: void }>()

  let accounts: Account[] = []
  let chosen = new Set<number>()
  let includeKeys = false
  let confirmed = false
  let needsPassphrase = false
  let passphrase = ''
  let busy = false
  let error = ''
  let shown: AccountTransfer | null = null
  let frame = 0
  let left = 0
  let ticker: ReturnType<typeof setInterval> | undefined
  let cycler: ReturnType<typeof setInterval> | undefined

  $: ready = canCreate({ ids: [...chosen], confirmed, needsPassphrase, passphrase })

  onMount(async () => {
    try {
      accounts = transferable(await listAccounts())
      chosen = new Set(accounts.map((a) => a.id))
      const lock = await getLockState()
      needsPassphrase = lock.enabled && lock.method === 'passphrase'
    } catch (e) {
      error = String(e)
    }
  })

  onDestroy(stop)

  function stop(): void {
    clearInterval(ticker)
    clearInterval(cycler)
    shown = null
  }

  function toggle(id: number, on: boolean): void {
    const next = new Set(chosen)
    if (on) {
      next.add(id)
    } else {
      next.delete(id)
    }
    chosen = next
  }

  async function create(): Promise<void> {
    busy = true
    error = ''
    try {
      const out = await createAccountTransfer({
        accountIds: [...chosen],
        includeKeys,
        confirmed,
        passphrase,
        reason: $t('phoneTransfer.reason'),
      })
      passphrase = ''
      if (!out.auth.ok) {
        error = $t('phoneTransfer.authFailed')
        return
      }
      shown = out
      frame = 0
      left = secondsLeft(out.expiresAt, Date.now())
      ticker = setInterval(() => {
        left = shown ? secondsLeft(shown.expiresAt, Date.now()) : 0
        if (left === 0) {
          stop()
          error = $t('phoneTransfer.expired')
        }
      }, 1000)
      cycler = setInterval(() => {
        frame = nextFrame(frame, shown?.images.length ?? 0)
      }, frameMs)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
    }
  }

  function close(): void {
    stop()
    dispatch('close')
  }
</script>

<Modal title={$t('phoneTransfer.title')} size="small" closable={!busy} on:close={close}>
  <div class="dialog">
    {#if shown}
      <p>{$t('phoneTransfer.scan')}</p>
      <img class="qr" src={shown.images[frame]} alt={$t('phoneTransfer.qrAlt')} />
      {#if shown.images.length > 1}
        <p class="meta" aria-live="polite">
          {$t('phoneTransfer.sequence').replace('{n}', String(frame + 1)).replace('{count}', String(shown.images.length))}
        </p>
      {/if}
      <p class="meta">{$t('phoneTransfer.codeLabel')}</p>
      <code class="code" aria-label={$t('phoneTransfer.codeLabel')}>{shown.code}</code>
      <p class="meta">{$t('phoneTransfer.expires').replace('{time}', clock(left))}</p>
      {#if shown.noKeys.length > 0}
        <p class="meta">{$t('phoneTransfer.noKeys').replace('{emails}', shown.noKeys.join(', '))}</p>
      {/if}
    {:else}
      <p>{$t('phoneTransfer.text')}</p>
      <fieldset>
        <legend class="meta">{$t('phoneTransfer.mailboxes')}</legend>
        {#each accounts as account (account.id)}
          <label class="row">
            <input type="checkbox" checked={chosen.has(account.id)} on:change={(e) => toggle(account.id, e.currentTarget.checked)} />
            {account.email}
          </label>
        {/each}
      </fieldset>
      <label class="row">
        <input type="checkbox" bind:checked={includeKeys} />
        {$t('phoneTransfer.includeKeys')}
      </label>
      <label class="row">
        <input type="checkbox" bind:checked={confirmed} />
        {$t('phoneTransfer.confirm')}
      </label>
      {#if needsPassphrase}
        <label for="phone-transfer-pass">{$t('phoneTransfer.passphrase')}</label>
        <input id="phone-transfer-pass" class="cal-field" type="password" autocomplete="current-password" bind:value={passphrase} />
      {/if}
    {/if}
    {#if error}
      <p class="meta warn" role="alert">{error}</p>
    {/if}
  </div>
  <svelte:fragment slot="footer">
    {#if shown}
      <button type="button" class="cal-btn primary" on:click={close}>{$t('phoneTransfer.done')}</button>
    {:else}
      <button type="button" class="cal-btn primary" disabled={busy || !ready} on:click={create}>{$t('phoneTransfer.show')}</button>
    {/if}
  </svelte:fragment>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .dialog p {
    margin: 0;
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    border: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fz-body);
    color: var(--text-primary);
  }

  /* the image carries its own white quiet zone, which scanners need in
     either theme. */
  .qr {
    align-self: center;
    width: var(--qr-size);
    height: var(--qr-size);
    image-rendering: pixelated;
    border-radius: var(--radius-card);
  }

  .code {
    font-family: var(--font-mono);
    font-size: var(--fz-heading);
    color: var(--text-primary);
  }

  .meta {
    font-size: var(--fz-meta);
    color: var(--text-secondary);
  }

  .warn {
    color: var(--danger);
  }
</style>
