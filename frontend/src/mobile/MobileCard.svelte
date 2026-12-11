<script lang="ts">
  // one message of a conversation in the phone's reader. Closed it is one
  // line: who, when and how it starts. Open it shows the sender, the
  // recipients, the trust and encryption lines and the body through the
  // desktop's own MailBody, with the attachments under it.
  import { createEventDispatcher } from 'svelte'
  import Avatar from '../components/common/Avatar.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import MailBody from '../components/detail/MailBody.svelte'
  import AttachmentList from '../components/detail/AttachmentList.svelte'
  import PhishingNotice from '../components/detail/PhishingNotice.svelte'
  import ProtectedNotice from '../components/detail/ProtectedNotice.svelte'
  import { bodyLoading, loadMessage } from '../stores/message'
  import { bodyFetchFailed, retryBodyFetch } from '../stores/bodyfetch'
  import { prefs } from '../stores/prefs'
  import { displayName, formatFullDate, formatListDate, type TimeFormat } from '../lib/format'
  import { loadEncryptionIndicator, loadTrustLine } from '../lib/lazyload'
  import { t } from '../lib/i18n'
  import type { MessageDetail, ThreadMessage } from '../lib/types'

  /** The message as the conversation lists it. */
  export let message: ThreadMessage
  /** Its full message once loaded, or null. */
  export let detail: MessageDetail | null = null
  /** Shown whole rather than as one line. */
  export let open = false
  /** The message opened from the list, whose body the reader is fetching. */
  export let primary = false

  const dispatch = createEventDispatcher<{ toggle: number }>()

  $: timeFormat = $prefs.timeFormat as TimeFormat
  $: sender = message.fromMe ? $t('thread.me') : displayName(message.fromName, message.fromAddress)
</script>

<article class="card" class:open class:unread={!message.seen}>
  <button type="button" class="head" aria-expanded={open} on:click={() => dispatch('toggle', message.id)}>
    <Avatar name={message.fromName} email={message.fromAddress} size={open ? 40 : 32} />
    <span class="who">
      <span class="line">
        <span class="name">{sender}</span>
        <time datetime={message.date}>{open ? formatFullDate(message.date, timeFormat) : formatListDate(message.date, timeFormat)}</time>
      </span>
      {#if open && detail}
        {#if detail.fromName && detail.fromAddress}
          <span class="meta selectable">{detail.fromAddress}</span>
        {/if}
        {#if detail.toAddresses}<span class="meta selectable">{$t('detail.header.to')} {detail.toAddresses}</span>{/if}
        {#if detail.ccAddresses}<span class="meta selectable">{$t('detail.header.cc')} {detail.ccAddresses}</span>{/if}
      {:else if !open}
        <span class="snippet">{message.snippet}</span>
      {/if}
    </span>
  </button>

  {#if open}
    <div class="content">
      {#if !detail}
        <div class="note"><Spinner inline label={$t('detail.loadingMessage')} /></div>
      {:else}
        {#await loadTrustLine() then m}
          <div class="trust"><svelte:component this={m.default} {detail} /></div>
        {/await}
        {#if primary && $bodyLoading}
          <div class="note" aria-live="polite"><Spinner inline label={$t('detail.loadingMessage')} /></div>
        {:else if primary && $bodyFetchFailed === detail.id}
          <div class="note" role="alert">
            <span>{$t('detail.bodyFetchFailed')}</span>
            <button type="button" class="link" on:click={() => detail && void retryBodyFetch(detail.id)}>{$t('detail.bodyFetchRetry')}</button>
          </div>
        {/if}
        <div class="body selectable">
          {#if detail.phishing.level !== 'none'}
            <PhishingNotice report={detail.phishing} messageId={detail.id} />
          {/if}
          {#if detail.encryption}
            {#await loadEncryptionIndicator() then m}
              <svelte:component this={m.default} encryption={detail.encryption} messageId={detail.id} />
            {/await}
          {/if}
          {#if detail.pgpState !== '' && detail.pgpState !== 'open'}
            <ProtectedNotice state={detail.pgpState} messageId={detail.id} on:opened={() => detail && void loadMessage(detail.id)} />
          {:else}
            <MailBody {detail} collapseQuotes adaptive fit />
          {/if}
        </div>
        {#if detail.attachments.length > 0}
          <div class="attachments">
            <AttachmentList messageId={detail.id} attachments={detail.attachments} />
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</article>

<style>
  .card {
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    width: 100%;
    min-height: calc(var(--target-min) + var(--space-3));
    padding: var(--space-4) 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
    text-align: start;
    -webkit-tap-highlight-color: transparent;
  }

  .head:active {
    background: var(--surface-hover);
  }

  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
  }

  .unread .name,
  .open .name {
    font-weight: var(--fw-semibold);
  }

  time {
    flex-shrink: 0;
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .meta {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    overflow-wrap: anywhere;
  }

  .snippet {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .content {
    padding-bottom: var(--space-5);
  }

  .trust {
    margin-bottom: var(--space-4);
    min-width: 0;
  }

  .note {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .link {
    min-height: var(--target-min);
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
  }

  .body {
    min-width: 0;
  }

  .attachments {
    margin-top: var(--space-5);
  }
</style>
