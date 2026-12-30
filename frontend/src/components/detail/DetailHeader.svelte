<script lang="ts">
  // the header block of the reading pane: subject, sender with avatar, recipients,
  // full date, the technical-info badges the list rows show, and the
  // unsubscribe button when the message advertises a mechanism (or, failing
  // that, contains an unsubscribe link in its body).
  import { IconMailOff, IconCheck, IconStar, IconStarFilled } from '@tabler/icons-svelte'
  import copyIcon from '@phosphor-icons/core/assets/duotone/copy-duotone.svg?raw'
  import Avatar from '../common/Avatar.svelte'
  import Ph from '../common/Ph.svelte'
  import TechBadges from '../common/TechBadges.svelte'
  import { prefs } from '../../stores/prefs'
  import { formatFullDate, displayName, senderParts, type TimeFormat } from '../../lib/format'
  import { plainText } from '../../lib/hiddentext'
  import { tip } from '../../lib/tip'
  import { unsubscribeMessage, checkSMIMERevocation, noteUnsubscribeLink } from '../../lib/api'
  import { openURL } from '../../lib/browser'
  import { errorMessage, toastError, toastSuccess } from '../../stores/toast'
  import { askConfirm } from '../../stores/confirm'
  import { t } from '../../lib/i18n'
  import { loadTrustLine } from '../../lib/lazyload'
  import { vipSenders, bareAddress, addVIP, removeVIP } from '../../stores/vip'
  import { openComposeWith } from '../../stores/compose'
  import type { EditorMode, MessageDetail, UnsubscribeInfo, SMIMERevocation } from '../../lib/types'

  export let detail: MessageDetail
  /** Drops the subject and sets sender, recipients and date on one address line, for a conversation card. */
  export let compact: boolean = false
  /** How long the message takes to read, shown beside the date; empty shows nothing. */
  export let readingTime: string = ''

  $: avatarPlacement = $prefs.design === 'classic' ? 'column' : $prefs.avatarPlacement

  // the new design shows the sender as name and bare address, with the
  // characters that could disguise either taken out, and the address whole on
  // a click when the line has no room for it.
  $: newDesign = $prefs.design === 'new'
  $: sender = senderParts(detail.fromName, detail.fromAddress)
  $: shownAddress = plainText(sender.address)
  $: hasName = sender.name !== sender.address
  $: addressText = hasName ? `<${shownAddress}>` : shownAddress
  let wholeAddress = false
  // a conversation card names the sender on its first line and puts the
  // whole address on the line under it, where it has the room.
  $: below = compact && newDesign && hasName
  $: recipients = [detail.toAddresses, detail.ccAddresses].filter(Boolean).join(', ')

  function writeTo(event: MouseEvent): void {
    event.preventDefault()
    event.stopPropagation()
    openComposeWith(detail.accountId, $prefs.defaultEditorMode as EditorMode, { to: sender.address, cc: '', bcc: '', subject: '', body: '' })
  }

  async function copyAddress(): Promise<void> {
    try {
      await navigator.clipboard.writeText(sender.address)
      toastSuccess($t('detail.header.addressCopied'))
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  // what the signing certificate's authority says about it now. The check runs
  // when a signed message is opened rather than at sync: a certificate valid
  // when the mail arrived can be withdrawn afterwards, which is the case worth
  // catching. The backend answers with an empty status when the setting is off,
  // so asking unconditionally costs nothing.
  let revocation: SMIMERevocation | undefined
  let checkedId = 0

  $: if (detail.id !== checkedId) {
    checkedId = detail.id
    revocation = undefined
    if (detail.smime.status !== '') {
      void loadRevocation(detail.id)
    }
  }

  // a failed check is not a verdict, so a rejection leaves the badge as the
  // signature verdict alone rather than raising anything at the reader.
  async function loadRevocation(id: number): Promise<void> {
    try {
      const result = await checkSMIMERevocation(id)
      if (id === checkedId) {
        revocation = result
      }
    } catch {
      // offline, or the store could not be read. Either way, say nothing.
    }
  }

  // the vip store (loaded at startup, updated on every toggle) is the single
  // source of truth, so un-starring reflects immediately. The backend
  // senderVip flag only seeds the store, it must not be OR'd in here or a
  // removed sender would stay lit.
  $: isVip = $vipSenders.has(bareAddress(detail.fromAddress))

  // pop plays the star's grow and settle once, as the sender is starred.
  let pop = false

  // toggleVip stars or unstars the sender; failures surface as a toast and the
  // store reverts via the reload path.
  async function toggleVip(): Promise<void> {
    try {
      if (isVip) {
        await removeVIP(detail.fromAddress)
        toastSuccess($t('vip.removed').replace('{who}', displayName(detail.fromName, detail.fromAddress)))
      } else {
        pop = compact
        await addVIP(detail.fromAddress)
        toastSuccess($t('vip.added').replace('{who}', displayName(detail.fromName, detail.fromAddress)))
      }
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  // unsub resolves the mechanism: the stored List-Unsubscribe headers first,
  // otherwise an unsubscribe-looking link scraped from the (already
  // sanitized) body as a browser-link fallback.
  $: unsub = detail.unsubscribe ?? bodyUnsubscribeLink(detail.bodyHtmlSafe)
  // doneHere remembers an unsubscribe carried out on this message, since the
  // message record itself is not updated until the next load and any other
  // change to it (a flag, loaded images) would otherwise bring the button back.
  let doneHere = false
  $: done = doneHere || (detail.unsubscribe?.done ?? false)

  // a mis-click must not silently POST anywhere: the new design asks in the
  // confirm dialog, the classic one arms the button on the first click and
  // carries it out on a second within the window.
  let confirming = false
  let confirmTimer = 0
  let working = false

  // reset the confirm state when another message opens, and only then: the
  // same message re-rendering mid-request must not clear a running one.
  let confirmFor = -1
  $: if (detail.id !== confirmFor) {
    confirmFor = detail.id
    confirming = false
    working = false
    doneHere = false
    wholeAddress = false
  }

  const unsubWords = /unsubscrib|abmelden|abbestellen|d[eé]sabonn|desuscrib|afmeld/i

  function bodyUnsubscribeLink(html: string): UnsubscribeInfo | null {
    if (!html) {
      return null
    }
    const doc = new DOMParser().parseFromString(html, 'text/html')
    for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href') ?? ''
      if (!/^https?:/i.test(href)) {
        continue
      }
      if (unsubWords.test(href) || unsubWords.test(a.textContent ?? '')) {
        return { kind: 'link', target: href, done: false }
      }
    }
    return null
  }

  $: unsubQuestion = !unsub
    ? ''
    : unsub.unverified
      ? $t('detail.unsubscribe.unverified')
      : unsub.kind === 'link'
        ? $t('detail.unsubscribe.confirmOpen')
        : $t('detail.unsubscribe.confirm')

  async function onUnsubscribe(): Promise<void> {
    if (!unsub || working || done) {
      return
    }
    const target = unsub
    if ($prefs.design !== 'classic') {
      const asked = detail.id
      const ok = await askConfirm({ title: unsubQuestion, confirmLabel: $t('detail.unsubscribe.button') })
      if (ok && detail.id === asked) {
        await carryOutUnsubscribe(target)
      }
      return
    }
    if (!confirming) {
      confirming = true
      clearTimeout(confirmTimer)
      confirmTimer = window.setTimeout(() => (confirming = false), 5000)
      return
    }
    clearTimeout(confirmTimer)
    confirming = false
    await carryOutUnsubscribe(target)
  }

  async function carryOutUnsubscribe(target: UnsubscribeInfo): Promise<void> {
    if (target.kind === 'link') {
      openURL(target.target)
      if ($prefs.design === 'new' && detail.unsubscribe) {
        void noteUnsubscribeLink(detail.id)
      }
      return
    }
    working = true
    try {
      await unsubscribeMessage(detail.id)
      doneHere = true
      toastSuccess($t('detail.unsubscribe.done'))
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      working = false
    }
  }
</script>

<header class="head" class:compact>
  <!-- the subject is the sender's words, so it reads in its own direction
       whatever the interface is set to (#356). -->
  {#if !compact}
    <h1 dir="auto" class="subject">{(newDesign ? plainText(detail.subject) : detail.subject) || $t('detail.noSubject')}</h1>
  {/if}

  <div class="from-row">
    {#if avatarPlacement === 'column'}
      <Avatar name={detail.fromName} email={detail.fromAddress} size={36} />
    {/if}
    <div class="from-info">
      <div class="from-line" class:expanded={wholeAddress}>
        {#if avatarPlacement === 'inline'}
          <Avatar name={detail.fromName} email={detail.fromAddress} size={18} />
        {/if}
        <button
          type="button"
          class="vip-toggle"
          class:active={isVip}
          class:pop
          on:click={toggleVip}
          on:animationend={() => (pop = false)}
          title={isVip ? $t('vip.unmark') : $t('vip.mark')}
          aria-pressed={isVip}
        >
          {#if isVip}
            <IconStarFilled size={15} />
          {:else}
            <IconStar size={15} stroke={1.6} />
          {/if}
        </button>
        {#if newDesign}
          {#if hasName}
            <span dir="auto" class="from-name">{plainText(sender.name)}</span>
          {/if}
          {#if compact}<span class="name-end" data-name-end></span>{/if}
          {#if below}
            <!-- the address is on the line under the name -->
          {:else if wholeAddress}
            <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
            <span class="from-addr whole" class:solo={!hasName} on:click|stopPropagation on:contextmenu={writeTo}>{addressText}</span>
            <button
              type="button"
              class="addr-copy"
              aria-label={$t('detail.header.copyAddress')}
              use:tip={{ text: $t('detail.header.copyOrWrite') }}
              on:click={copyAddress}
              on:contextmenu={writeTo}
            >
              <Ph svg={copyIcon} size={13} />
            </button>
          {:else}
            <button
              type="button"
              class="from-addr addr-toggle"
              class:solo={!hasName}
              use:tip={{ text: shownAddress }}
              on:contextmenu={writeTo}
              on:click={() => (wholeAddress = true)}>{addressText}</button
            >
          {/if}
        {:else}
          <span dir="auto" class="from-name">{displayName(detail.fromName, detail.fromAddress)}</span>
          {#if detail.fromName}
            <span class="from-addr">&lt;{detail.fromAddress}&gt;</span>
          {/if}
        {/if}
      </div>
      {#if !compact}
      <div class="recipients">
        {#if detail.toAddresses}<span>{$t('detail.header.to')} {detail.toAddresses}</span>{/if}
        {#if detail.ccAddresses}<span class="cc">{$t('detail.header.cc')} {detail.ccAddresses}</span>{/if}
      </div>
      {/if}
    </div>
    {#if $prefs.showDateTime}
      <time class="date">{formatFullDate(detail.date, $prefs.timeFormat as TimeFormat)}</time>
    {/if}
    <slot name="actions" />
  </div>

  {#if compact && (below || recipients || readingTime)}
    <div class="sub-line">
      {#if below}
        <button
          type="button"
          class="from-addr addr-below"
          use:tip={{ text: $t('detail.header.copyOrWrite') }}
          on:click={copyAddress}
          on:contextmenu={writeTo}>{shownAddress}</button
        >
      {/if}
      {#if recipients}
        <span class="to-line" use:tip={{ text: recipients }}>{$t('detail.header.to')} {recipients}</span>
      {/if}
      {#if readingTime}
        <span class="reading-time">{readingTime}</span>
      {/if}
    </div>
  {/if}

  <div class="badges-row">
    <TechBadges
      accountEmail={detail.accountEmail}
      folderName={detail.folderName}
      pgp={detail.pgp}
      auth={detail.auth}
      smime={detail.smime}
      revocation={revocation}
      charsetGuess={detail.charsetGuess}
    />
    {#if $prefs.design === 'new'}
      {#await loadTrustLine() then m}
        <svelte:component this={m.default} {detail} />
      {/await}
    {/if}
    {#if unsub}
      <button
        type="button"
        class="unsub"
        class:confirming
        disabled={done || working}
        title={unsub.unverified ? $t('detail.unsubscribe.unverified') : undefined}
        on:click={onUnsubscribe}
      >
        {#if done}
          <IconCheck size={13} stroke={2} />
          {$t('detail.unsubscribe.doneLabel')}
        {:else if confirming}
          {unsubQuestion}
        {:else}
          <IconMailOff size={13} stroke={1.8} />
          {$t('detail.unsubscribe.button')}
        {/if}
      </button>
    {/if}
    {#if compact}<span class="head-end" data-head-end></span>{/if}
  </div>
</header>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-bottom: var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .subject {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
    line-height: 1.3;
    user-select: text;
  }

  .from-row {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  .from-info {
    flex: 1;
    min-width: 0;
  }

  .from-line {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .vip-toggle {
    align-self: center;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border: none;
    background: none;
    border-radius: var(--radius-sm);
    color: var(--text-tertiary);
    cursor: var(--cursor-action);
  }

  .vip-toggle:hover {
    background: var(--surface-hover);
    color: var(--text-secondary);
  }

  .vip-toggle.active {
    color: var(--warning);
  }

  .from-name {
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .from-addr {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .addr-toggle {
    min-width: 0;
    max-width: 100%;
    padding: 0;
    border: none;
    border-radius: var(--radius-control);
    background: none;
    font-family: inherit;
    line-height: inherit;
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: var(--cursor-action);
  }

  .addr-toggle:hover {
    color: var(--text-secondary);
  }

  .from-addr.solo {
    font-size: inherit;
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .from-addr.whole {
    min-width: 0;
    overflow-wrap: anywhere;
    user-select: text;
  }

  .addr-copy {
    align-self: center;
    display: inline-flex;
    flex-shrink: 0;
    padding: 2px;
    border: none;
    border-radius: var(--radius-control);
    background: none;
    color: var(--text-tertiary);
    cursor: var(--cursor-action);
  }

  .addr-copy:hover {
    background: var(--surface-hover);
    color: var(--text-secondary);
  }

  .addr-toggle:focus-visible,
  .addr-copy:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .recipients {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-top: var(--space-1);
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .recipients span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 48ch;
  }

  .badges-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
  }

  .unsub {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 2px var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    font-size: var(--fz-meta);
    cursor: var(--cursor-action);
  }

  .unsub:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--text-primary);
  }

  .unsub.confirming {
    border-color: var(--warning);
    color: var(--warning);
  }

  .unsub:disabled {
    color: var(--text-tertiary);
    cursor: default;
  }

  .date {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    flex-shrink: 0;
    white-space: nowrap;
  }

  .reading-time {
    flex-shrink: 0;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  /* the conversation card's head: the sender's name with the date and the
     card's actions after it, and on a quieter line across the card below
     the whole address, who it went to and the reading time. That line wraps
     before it cuts. */
  .sub-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-3);
    min-width: 0;
    margin-top: calc(var(--space-1) * -1);
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  /* what the mail's body adds to the head, at the end of the badges. */
  .head-end {
    display: inline-flex;
    margin-inline-start: auto;
  }

  .head-end:empty {
    display: none;
  }

  .addr-below {
    min-width: 0;
    padding: 0;
    border: none;
    border-radius: var(--radius-control);
    background: none;
    font-family: inherit;
    font-size: inherit;
    line-height: inherit;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: var(--cursor-action);
  }

  .addr-below:hover {
    color: var(--text-secondary);
  }

  .addr-below:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .head.compact {
    gap: var(--space-2);
    padding-bottom: 0;
    border-bottom: none;
  }

  .compact .from-row {
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    row-gap: var(--space-1);
  }

  .compact .from-info {
    flex-basis: calc(var(--control-height) * 5);
  }

  .compact .badges-row {
    gap: var(--space-2);
  }

  .compact .from-line {
    flex-wrap: nowrap;
    align-items: center;
    min-width: 0;
  }

  .compact .from-name,
  .compact .from-addr {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .compact .from-name {
    flex-shrink: 0;
    max-width: 50%;
  }

  .compact .from-name:has(+ .name-end) {
    flex-shrink: 1;
    max-width: 100%;
  }

  .name-end {
    display: inline-flex;
    flex-shrink: 0;
  }

  .name-end:empty {
    display: none;
  }

  .compact .addr-below {
    white-space: normal;
    overflow: visible;
  }

  .compact .from-line.expanded {
    flex-wrap: wrap;
  }

  .compact .from-addr.whole {
    white-space: normal;
    overflow: visible;
  }

  .to-line {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .compact .vip-toggle.pop :global(svg) {
    animation: star-pop var(--motion-slow) var(--ease-out);
  }

  @keyframes star-pop {
    40% {
      transform: scale(1.3);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .compact .vip-toggle.pop :global(svg) {
      animation: none;
    }
  }
</style>
