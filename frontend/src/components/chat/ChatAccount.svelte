<script lang="ts">
  // the Matrix account on the Accounts settings page: turning chat on, signing
  // in, and who is signed in with a way out. What the account does once it is
  // there (encryption, sessions, notifications) is on the Chat page.
  import { onMount } from 'svelte'
  import ChatSignIn from './ChatSignIn.svelte'
  import { chatSignOut } from '../../lib/api'
  import { chatError, chatSignedIn, chatStatus, refreshStatus } from '../../stores/chat'
  import { askConfirm } from '../../stores/confirm'
  import { toastError } from '../../stores/toast'
  import { prefs, setChatEnabled } from '../../stores/prefs'
  import { openSettingsAt } from '../../stores/settingsnav'
  import { t } from '../../lib/i18n'

  $: enabled = $prefs.chatEnabled
  $: s = $chatStatus
  $: signedIn = $chatSignedIn
  $: initial = (s.displayName || s.userId.replace(/^@/, '')).charAt(0).toUpperCase()
  $: stateLabel =
    s.state === 'online'
      ? $t('chatSettings.state.online')
      : s.state === 'starting' || s.state === 'syncing'
        ? $t('chatSettings.state.syncing')
        : $t('chatSettings.state.offline')

  onMount(() => {
    if (enabled) {
      void refreshStatus()
    }
  })

  async function turnOn(): Promise<void> {
    await setChatEnabled(true)
    void refreshStatus()
  }

  async function signOut(): Promise<void> {
    const ok = await askConfirm({
      title: $t('chatSettings.signOut.title'),
      body: $t('chatSettings.signOut.body'),
      confirmLabel: $t('chatSettings.signOut'),
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      await chatSignOut()
      await refreshStatus()
    } catch (err) {
      toastError(chatError(err))
    }
  }
</script>

<div class="chat-account" data-setting="chat-account">
  {#if !enabled}
    <div class="line">
      <span class="text">
        <span class="name">{$t('accountsHub.chat.off')}</span>
        <span class="meta">{$t('accountsHub.chat.offHint')}</span>
      </span>
      <button type="button" class="action" on:click={turnOn}>{$t('chatSettings.enabled')}</button>
    </div>
  {:else if !signedIn}
    <ChatSignIn on:signedin={() => void refreshStatus()} />
  {:else}
    <div class="line">
      <span class="avatar" aria-hidden="true">{initial}</span>
      <span class="text">
        <span class="name">{s.displayName || s.userId}</span>
        <span class="meta mono">{s.userId} · {s.homeserver}</span>
      </span>
      <span class="tag" class:ok={s.state === 'online'} class:warn={s.state !== 'online' && s.state !== 'starting' && s.state !== 'syncing'}>
        {stateLabel}
      </span>
      <button type="button" class="action" on:click={() => openSettingsAt('chat')}>{$t('accountsHub.chat.more')}</button>
      <button type="button" class="action" on:click={signOut}>{$t('chatSettings.signOut')}</button>
    </div>
  {/if}
</div>

<style>
  .chat-account {
    padding: var(--space-3) var(--space-4);
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }

  .avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: calc(var(--control-height) + var(--space-2));
    height: calc(var(--control-height) + var(--space-2));
    border: var(--hairline) solid var(--border-default);
    border-radius: 50%;
    background: var(--surface-sunken);
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1 1 14rem;
    min-width: 0;
  }

  .name {
    font-size: var(--fz-list);
    color: var(--text-primary);
  }

  .meta {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    overflow-wrap: anywhere;
  }

  .mono {
    font-family: var(--font-mono);
  }

  .tag {
    display: inline-flex;
    align-items: center;
    height: calc(var(--control-height) - var(--space-3));
    padding: 0 var(--space-2);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    font-size: var(--fz-meta);
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .tag.ok {
    border-color: transparent;
    background: var(--success-bg);
    color: var(--success);
  }

  .tag.warn {
    border-color: transparent;
    background: var(--warning-bg);
    color: var(--warning);
  }

  .action {
    height: var(--control-height);
    padding: 0 var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-label);
    cursor: var(--cursor-action);
  }

  .action:hover {
    background: var(--surface-hover);
  }
</style>
