<script lang="ts">
  // "Set up on your phone": the chosen mailboxes as QR codes for the phone
  // app to scan, with the one time code it asks for shown apart from them.
  // Two steps: choosing what goes over, then the codes with what to do on the
  // phone beside them.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import Modal from '../common/Modal.svelte'
  import Avatar from '../common/Avatar.svelte'
  import ToggleSwitch from '../common/ToggleSwitch.svelte'
  import { t } from '../../lib/i18n'
  import { accountLabel } from '../../lib/format'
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
  // how long the codes work in all, for the bar that runs down.
  let total = 0
  let ticker: ReturnType<typeof setInterval> | undefined
  let cycler: ReturnType<typeof setInterval> | undefined

  $: ready = canCreate({ ids: [...chosen], confirmed, needsPassphrase, passphrase })
  $: allChosen = accounts.length > 0 && chosen.size === accounts.length
  $: codeGroups = shown ? (shown.code.match(/.{1,4}/g) ?? [shown.code]) : []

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

  function toggleAll(): void {
    chosen = allChosen ? new Set() : new Set(accounts.map((a) => a.id))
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
      total = left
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

<Modal title={$t('phoneTransfer.title')} size="medium" closable={!busy} on:close={close}>
  <div class="dialog">
    {#if shown}
      <div class="scan">
        <div class="tile">
          <img class="qr" src={shown.images[frame]} alt={$t('phoneTransfer.qrAlt')} />
          {#if shown.images.length > 1}
            <div class="frames" aria-hidden="true">
              {#each shown.images as _, i}
                <span class="dot" class:on={i === frame}></span>
              {/each}
            </div>
            <p class="meta" aria-live="polite">
              {$t('phoneTransfer.sequence').replace('{n}', String(frame + 1)).replace('{count}', String(shown.images.length))}
            </p>
          {/if}
        </div>
        <ol class="steps">
          <li>
            <span class="num" aria-hidden="true">1</span>
            <span>{$t('phoneTransfer.step.open')}</span>
          </li>
          <li>
            <span class="num" aria-hidden="true">2</span>
            <span>{$t('phoneTransfer.step.hold')}</span>
          </li>
          <li>
            <span class="num" aria-hidden="true">3</span>
            <span class="type">
              <span>{$t('phoneTransfer.codeLabel')}</span>
              <code class="code" aria-label={$t('phoneTransfer.codeLabel')}>
                {#each codeGroups as group}<span>{group}</span>{/each}
              </code>
            </span>
          </li>
        </ol>
      </div>
      <div class="timer">
        <div class="track" aria-hidden="true"><div class="fill" style:width={`${total > 0 ? (left / total) * 100 : 0}%`}></div></div>
        <p class="meta">{$t('phoneTransfer.expires').replace('{time}', clock(left))}</p>
      </div>
      {#if shown.noKeys.length > 0}
        <p class="meta">{$t('phoneTransfer.noKeys').replace('{emails}', shown.noKeys.join(', '))}</p>
      {/if}
    {:else}
      <p class="lede">{$t('phoneTransfer.lede')}</p>

      <fieldset>
        <div class="legend">
          <legend>{$t('phoneTransfer.mailboxes')}</legend>
          <span class="count">{$t('phoneTransfer.chosen').replace('{n}', String(chosen.size)).replace('{count}', String(accounts.length))}</span>
          {#if accounts.length > 1}
            <button type="button" class="link" on:click={toggleAll}>{allChosen ? $t('phoneTransfer.none') : $t('phoneTransfer.all')}</button>
          {/if}
        </div>
        <div class="list">
          {#each accounts as account (account.id)}
            <label class="box" class:picked={chosen.has(account.id)}>
              <Avatar name={account.displayName} email={account.email} size={28} />
              <span class="who">
                {#if accountLabel(account) !== account.email}<span class="name">{accountLabel(account)}</span>{/if}
                <span class="mail">{account.email}</span>
              </span>
              <input type="checkbox" checked={chosen.has(account.id)} on:change={(e) => toggle(account.id, e.currentTarget.checked)} />
            </label>
          {/each}
        </div>
      </fieldset>

      <div class="option">
        <span class="option-text">
          <span class="option-title">{$t('phoneTransfer.keysTitle')}</span>
          <span class="meta">{$t('phoneTransfer.keysHint')}</span>
        </span>
        <ToggleSwitch checked={includeKeys} label={$t('phoneTransfer.includeKeys')} on:change={(e) => (includeKeys = e.detail)} />
      </div>

      {#if needsPassphrase}
        <label class="pass" for="phone-transfer-pass">
          <span class="option-title">{$t('phoneTransfer.passphrase')}</span>
          <input id="phone-transfer-pass" class="cal-field" type="password" autocomplete="current-password" bind:value={passphrase} />
        </label>
      {/if}

      <label class="notice">
        <input type="checkbox" bind:checked={confirmed} />
        <span>
          <span class="option-title">{$t('phoneTransfer.confirm')}</span>
          <span class="meta">{$t('phoneTransfer.confirmHint')}</span>
        </span>
      </label>
    {/if}
    {#if error}
      <p class="meta warn" role="alert">{error}</p>
    {/if}
  </div>
  <svelte:fragment slot="footer">
    {#if shown}
      <button type="button" class="cal-btn primary" on:click={close}>{$t('phoneTransfer.done')}</button>
    {:else}
      <button type="button" class="cal-btn" disabled={busy} on:click={close}>{$t('settingsPanel.button.cancel')}</button>
      <button type="button" class="cal-btn primary" disabled={busy || !ready} on:click={create}>{$t('phoneTransfer.show')}</button>
    {/if}
  </svelte:fragment>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .dialog p {
    margin: 0;
  }

  .lede {
    font-size: var(--fz-body);
    line-height: 1.45;
    color: var(--text-secondary);
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: none;
    min-width: 0;
  }

  .legend {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }

  legend {
    padding: 0;
    font-size: var(--fz-label);
    font-weight: var(--fw-medium);
    color: var(--text-primary);
  }

  .count {
    flex: 1;
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .link {
    padding: 0;
    border: none;
    background: none;
    font-size: var(--fz-meta);
    color: var(--link);
    cursor: var(--cursor-action);
  }

  .link:hover {
    text-decoration: underline;
  }

  .list {
    display: flex;
    flex-direction: column;
    max-height: 15rem;
    overflow-y: auto;
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-sunken);
  }

  .box {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    cursor: var(--cursor-action);
  }

  .box + .box {
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .box:hover {
    background: var(--surface-raised);
  }

  .box:not(.picked) .who {
    opacity: 0.6;
  }

  .who {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }

  .name {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .mail {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-body);
    color: var(--text-primary);
  }

  input[type='checkbox'] {
    flex-shrink: 0;
    width: 1rem;
    height: 1rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .option,
  .notice,
  .pass {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .option-text,
  .notice > span {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    gap: var(--space-1);
  }

  .option-title {
    font-size: var(--fz-body);
    color: var(--text-primary);
  }

  .pass {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
  }

  .notice {
    align-items: flex-start;
    padding: var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-sunken);
    cursor: var(--cursor-action);
  }

  .notice input {
    margin-top: 0.2rem;
  }

  .scan {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-5);
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
    margin-inline: auto;
  }

  /* the image carries its own white quiet zone, which scanners need in
     either theme. */
  .qr {
    width: var(--qr-size);
    height: var(--qr-size);
    image-rendering: pixelated;
    border-radius: var(--radius-card);
  }

  .frames {
    display: flex;
    gap: var(--space-1);
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--border-strong);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .dot.on {
    background: var(--accent);
  }

  .steps {
    display: flex;
    flex-direction: column;
    flex: 1 1 13rem;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--fz-body);
    line-height: 1.4;
    color: var(--text-primary);
  }

  .steps li {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  .num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 50%;
    background: var(--surface-sunken);
    border: var(--hairline) solid var(--border-default);
    font-family: var(--font-mono);
    font-size: var(--fz-meta);
    color: var(--text-secondary);
  }

  .type {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
  }

  .code {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    font-family: var(--font-mono);
    font-size: var(--fz-heading);
    font-weight: var(--fw-medium);
    letter-spacing: 0.08em;
    color: var(--text-primary);
    -webkit-user-select: text;
    user-select: text;
  }

  .code span {
    padding: var(--space-1) var(--space-2);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
  }

  .timer {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .track {
    height: 3px;
    border-radius: 999px;
    background: var(--surface-sunken);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    background: var(--accent);
    transition: width 1s linear;
  }

  .meta {
    font-size: var(--fz-meta);
    line-height: 1.4;
    color: var(--text-tertiary);
  }

  .warn {
    color: var(--danger);
  }
</style>
