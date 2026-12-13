<script lang="ts">
  // one mailbox on the phone: who it is, the sign-in and servers it uses, all
  // editable, and removing it at the bottom behind a confirmation.
  import { createEventDispatcher, onMount } from 'svelte'
  import Avatar from '../components/common/Avatar.svelte'
  import { accountOAuthProvider, checkAccountPassword, deleteAccount, updateAccount } from '../lib/api'
  import { accountLabel } from '../lib/format'
  import { t } from '../lib/i18n'
  import { refreshSidebar } from '../stores/accounts'
  import { askConfirm } from '../stores/confirm'
  import { retrySync } from '../stores/syncfailures'
  import { errorMessage, toastError, toastInfo } from '../stores/toast'
  import type { Account, TLSMode } from '../lib/types'

  export let account: Account

  const dispatch = createEventDispatcher<{ back: void }>()

  let saved = account
  let draft = fields(account)
  let password = ''
  let busy = false
  let refused = false
  // a mailbox that signs in through its provider has no password to change.
  let oauth = false

  function fields(a: Account) {
    return {
      displayName: a.displayName,
      username: a.username,
      imapHost: a.imapHost,
      imapPort: a.imapPort,
      smtpHost: a.smtpHost,
      smtpPort: a.smtpPort,
    }
  }

  $: serverChanged =
    draft.username !== saved.username ||
    draft.imapHost !== saved.imapHost ||
    Number(draft.imapPort) !== saved.imapPort ||
    draft.smtpHost !== saved.smtpHost ||
    Number(draft.smtpPort) !== saved.smtpPort
  $: changed = serverChanged || draft.displayName !== saved.displayName || password !== ''
  $: valid = draft.imapHost.trim() !== '' && draft.smtpHost.trim() !== '' && Number(draft.imapPort) > 0 && Number(draft.smtpPort) > 0

  onMount(async () => {
    try {
      oauth = (await accountOAuthProvider(account.id)) !== ''
    } catch {
      oauth = false
    }
  })

  async function save(): Promise<void> {
    if (busy || !changed || !valid) {
      return
    }
    busy = true
    refused = false
    try {
      // the check signs in with the stored servers, so it only says something
      // while those stay as they are.
      if (password !== '' && !serverChanged) {
        const result = await checkAccountPassword(saved.id, password)
        if (result.rejected) {
          refused = true
          return
        }
      }
      const updated = await updateAccount({
        id: saved.id,
        displayName: draft.displayName.trim(),
        localLabel: saved.localLabel,
        useLocalLabel: saved.useLocalLabel,
        username: draft.username.trim(),
        imapHost: draft.imapHost.trim(),
        imapPort: Number(draft.imapPort),
        smtpHost: draft.smtpHost.trim(),
        smtpPort: Number(draft.smtpPort),
        password,
        imapTls: (serverChanged ? '' : saved.imapTls) as TLSMode,
        smtpTls: (serverChanged ? '' : saved.smtpTls) as TLSMode,
        exportOnArchive: saved.exportOnArchive,
        exportDir: saved.exportDir,
        exportSubfolders: saved.exportSubfolders,
        exportNameTemplate: saved.exportNameTemplate,
        pgpDefault: saved.pgpDefault,
        syncMaxParallel: saved.syncMaxParallel ?? null,
        proxy: { ...saved.proxy, password: '' },
      })
      const resync = password !== '' || serverChanged
      saved = { ...updated, color: saved.color }
      draft = fields(saved)
      password = ''
      await refreshSidebar()
      if (resync) {
        void retrySync(saved.id)
      }
      toastInfo($t('mobile.mailbox.saved'))
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      busy = false
    }
  }

  // removing deletes the mailbox and its mail from the phone; the server is
  // not touched.
  async function remove(): Promise<void> {
    const ok = await askConfirm({
      title: $t('mobile.removeMailbox.title').replace('{email}', saved.email),
      body: $t('mobile.removeMailbox.body'),
      confirmLabel: $t('mobile.removeMailbox.confirm'),
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await deleteAccount(saved.id)
      await refreshSidebar()
      dispatch('back')
    } catch (err) {
      toastError(errorMessage(err))
    }
  }
</script>

<div class="mailbox">
  <div class="who">
    <Avatar name={saved.displayName} email={saved.email} size={48} />
    <div class="names">
      {#if accountLabel(saved) !== saved.email}<strong>{accountLabel(saved)}</strong>{/if}
      <span>{saved.email}</span>
    </div>
  </div>

  <form on:submit|preventDefault={save}>
    <section>
      <h2>{$t('mobile.mailbox.you')}</h2>
      <div class="card">
        <label>
          <span>{$t('wizard.field.fromName')}</span>
          <input type="text" autocomplete="name" bind:value={draft.displayName} />
        </label>
      </div>
    </section>

    <section>
      <h2>{$t('mobile.mailbox.signIn')}</h2>
      <div class="card">
        <label>
          <span>{$t('wizard.field.username')}</span>
          <input type="text" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder={saved.email} bind:value={draft.username} />
        </label>
        {#if !oauth}
          <label>
            <span>{$t('wizard.field.password')}</span>
            <input
              type="password"
              autocomplete="current-password"
              placeholder={$t('mailboxes.passwordUnchanged')}
              bind:value={password}
              on:input={() => (refused = false)}
            />
          </label>
        {/if}
      </div>
      {#if refused}
        <p class="note warn" role="alert">{$t('mobile.mailbox.refused')}</p>
      {/if}
    </section>

    <section>
      <h2>{$t('mobile.mailbox.incoming')}</h2>
      <div class="card">
        <label>
          <span>{$t('wizard.field.imapHost')}</span>
          <input type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" bind:value={draft.imapHost} />
        </label>
        <label>
          <span>{$t('wizard.field.port')}</span>
          <input type="number" inputmode="numeric" min="1" max="65535" bind:value={draft.imapPort} />
        </label>
      </div>
    </section>

    <section>
      <h2>{$t('mobile.mailbox.outgoing')}</h2>
      <div class="card">
        <label>
          <span>{$t('wizard.field.smtpHost')}</span>
          <input type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" bind:value={draft.smtpHost} />
        </label>
        <label>
          <span>{$t('wizard.field.port')}</span>
          <input type="number" inputmode="numeric" min="1" max="65535" bind:value={draft.smtpPort} />
        </label>
      </div>
    </section>

    <button type="submit" class="action primary" disabled={busy || !changed || !valid}>
      {busy ? $t('mailboxes.saving') : $t('mailboxes.save')}
    </button>
  </form>

  <section class="remove">
    <button type="button" class="action danger" disabled={busy} on:click={() => void remove()}>{$t('mobile.mailbox.remove')}</button>
    <p class="note">{$t('mobile.mailbox.removeHint')}</p>
  </section>
</div>

<style>
  .mailbox,
  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .who {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .names {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: var(--space-1);
    color: var(--text-secondary);
    font-size: var(--fz-list);
    overflow-wrap: anywhere;
  }

  .names strong {
    color: var(--text-primary);
    font-weight: var(--fw-semibold);
  }

  h2 {
    margin: 0 0 var(--space-2) var(--space-4);
    font-size: var(--fz-meta);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .card {
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    overflow: hidden;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-4);
  }

  label + label {
    border-top: var(--hairline) solid var(--border-subtle);
  }

  label span {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  input {
    width: 100%;
    min-width: 0;
    padding: var(--space-1) 0;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-list);
    outline: none;
  }

  input::placeholder {
    color: var(--text-tertiary);
  }

  .action {
    width: 100%;
    min-height: calc(var(--target-min) + var(--space-1));
    border: none;
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
  }

  .action.primary {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .action.danger {
    color: var(--danger);
  }

  .action:disabled {
    opacity: 0.45;
  }

  .remove {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }

  .note {
    margin: var(--space-2) var(--space-4) 0;
    font-size: var(--fz-meta);
    line-height: 1.4;
    color: var(--text-tertiary);
  }

  .warn {
    color: var(--danger);
  }
</style>
