<script lang="ts">
  // the phone's first run, in place of the desktop's setup with its window
  // previews: the legal notice while it is owed (one button is the
  // acknowledgement), language, light or dark, the first mailbox through the
  // desktop's own account wizard, then the notification permission.
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import { fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import LanguageSelect from '../components/common/LanguageSelect.svelte'
  import LiabilityNotice from '../components/common/LiabilityNotice.svelte'
  import AddMailboxWizard from '../components/wizard/AddMailboxWizard.svelte'
  import { prefs, setLanguage, setTheme } from '../stores/prefs'
  import { refreshSidebar, sidebar } from '../stores/accounts'
  import { errorMessage, toastError } from '../stores/toast'
  import { acceptLiability } from '../lib/liability'
  import { openURL } from '../lib/browser'
  import { privacyUrl } from './links'
  import { t } from '../lib/i18n'
  import type { ThemePref } from '../lib/types'
  import { onTransferProgress } from '../lib/events'
  import { countedSteps, transferFraction, transferLabel, welcomeSteps, type TransferProgress, type WelcomeMode } from './welcome'
  import { askNotifications, scanTransfer, transferAvailable } from './native'
  import { phoneDuration } from './gesture'
  import { icons } from './icons'

  /** The legal notice is owed and comes first. */
  export let legal = false
  /** Why the flow runs; see welcome.ts. */
  export let mode: WelcomeMode = 'first'
  /** The phone has not been asked about notifications yet, so the flow asks. */
  export let notifications = true

  const dispatch = createEventDispatcher<{ finish: void }>()

  const steps = welcomeSteps(legal, mode, notifications)
  const total = countedSteps(steps)
  let index = 0
  let direction = 1
  $: step = steps[index]
  $: accounts = $sidebar.data?.accounts ?? []

  let scroller: HTMLDivElement
  let busy = false
  let canScan = false
  // what the notification prompt came to, or null before it was shown.
  let notify: boolean | null = null
  let adding = false
  // a scanned transfer is being added: how far it is, and whether the
  // buttons that could start another change are held back.
  let progress: TransferProgress | null = null
  let importing = false

  onMount(async () => {
    canScan = await transferAvailable()
  })

  async function go(next: number): Promise<void> {
    direction = next > index ? 1 : -1
    index = Math.max(0, Math.min(steps.length - 1, next))
    adding = false
    await tick()
    scroller?.scrollTo({ top: 0 })
  }

  async function agree(): Promise<void> {
    busy = true
    try {
      await acceptLiability()
      if (index + 1 >= steps.length) {
        dispatch('finish')
      } else {
        void go(index + 1)
      }
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      busy = false
    }
  }

  async function allowNotifications(): Promise<void> {
    busy = true
    notify = await askNotifications()
    busy = false
  }

  // the scanned mailboxes are added one after the other; the backend reports
  // each, and everything that could start a second import is disabled until
  // the call returns.
  async function scan(): Promise<void> {
    if (importing) {
      return
    }
    progress = null
    let failures = 0
    const stop = onTransferProgress((e) => {
      progress = e
      failures = e.failed.length
      importing = !e.done
    })
    importing = true
    try {
      const added = await scanTransfer()
      if (added) {
        await refreshSidebar()
        // a mailbox that failed stays on screen until it has been read.
        if (failures === 0) {
          void go(index + 1)
        }
      }
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      stop()
      importing = false
    }
  }

  function mailboxAdded(): void {
    void refreshSidebar()
  }

  const themes: { key: ThemePref; label: string }[] = [
    { key: 'system', label: 'onboarding.theme.system' },
    { key: 'light', label: 'onboarding.theme.light' },
    { key: 'dark', label: 'onboarding.theme.dark' },
    { key: 'oled', label: 'onboarding.theme.oled' },
  ]

  $: title = {
    legal: $t('liability.title'),
    language: $t('onboarding.language'),
    theme: $t('mobile.welcome.theme.title'),
    mailbox: $t('mobile.welcome.mailbox.title'),
    notifications: $t('mobile.welcome.notify.title'),
    done: $t('mobile.welcome.done.title'),
  }[step]

  $: notifyNote = notify === null ? '' : notify ? $t('mobile.welcome.notify.granted') : $t('mobile.welcome.notify.denied')

  // the mailbox step moves on by itself once the wizard is through; until a
  // mailbox exists its button skips.
  $: primary =
    step === 'legal'
      ? { label: $t('mobile.welcome.legal.agree'), run: agree }
      : step === 'mailbox'
        ? { label: accounts.length > 0 ? $t('onboarding.continue') : $t('onboarding.skipForNow'), run: () => go(index + 1) }
        : step === 'notifications'
          ? notify === null
            ? { label: $t('mobile.welcome.notify.allow'), run: allowNotifications }
            : { label: $t('onboarding.continue'), run: () => go(index + 1) }
          : step === 'done'
            ? { label: $t('mobile.welcome.done.open'), run: () => dispatch('finish') }
            : { label: $t('onboarding.continue'), run: () => go(index + 1) }

  $: canGoBack = index > 0 && step !== 'done' && !(steps[index - 1] === 'legal')
</script>

<div class="welcome">
  <header class="bar">
    {#if canGoBack}
      <button type="button" class="back" disabled={importing} on:click={() => go(index - 1)}>
        <Ph svg={icons.back} size={22} />
        <span>{$t('onboarding.back')}</span>
      </button>
    {/if}
    <span class="grow"></span>
    {#if step !== 'done'}
      <span class="count">{$t('common.stepCounter').replace('{n}', String(index + 1)).replace('{total}', String(total))}</span>
    {/if}
  </header>

  <div class="scroll" bind:this={scroller}>
    {#key step}
      <section class="step" in:fly={{ x: 40 * direction, duration: phoneDuration(260) }}>
        {#if step === 'mailbox' && progress}
          <div class="progress">
            <div
              class="track"
              role="progressbar"
              aria-label={transferLabel($t('mobile.welcome.transfer.progress'), progress)}
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.round(transferFraction(progress) * 100)}
            >
              <span class="fill" style="width: {transferFraction(progress) * 100}%"></span>
            </div>
            <p class="progress-text">{transferLabel($t('mobile.welcome.transfer.progress'), progress)}</p>
            {#if progress.done && progress.failed.length > 0}
              <p class="progress-failed" role="alert">
                {$t('mobile.welcome.transfer.failed').replace('{mailboxes}', progress.failed.join(', '))}
              </p>
            {/if}
          </div>
        {/if}
        <h1>{title}</h1>

        {#if step === 'legal'}
          <div class="legal">
            <LiabilityNotice checkbox={false} />
            <button type="button" class="link" on:click={() => openURL(privacyUrl)}>{$t('mobile.legal.privacy')}</button>
          </div>
        {:else if step === 'language'}
          <LanguageSelect value={$prefs.language} onSelect={setLanguage} />
        {:else if step === 'theme'}
          <p class="lede">{$t('mobile.welcome.theme.lede')}</p>
          <div class="choices" role="radiogroup" aria-label={$t('settingsPanel.label.theme')}>
            {#each themes as option (option.key)}
              <button
                type="button"
                class="choice"
                role="radio"
                aria-checked={$prefs.theme === option.key}
                class:on={$prefs.theme === option.key}
                on:click={() => setTheme(option.key)}
              >
                <span class="swatch {option.key}" aria-hidden="true"></span>
                <span>{$t(option.label)}</span>
              </button>
            {/each}
          </div>
        {:else if step === 'mailbox'}
          {#if accounts.length > 0 && !adding}
            <ul class="existing">
              {#each accounts as a (a.id)}
                <li>{a.email}</li>
              {/each}
            </ul>
            <button type="button" class="plain" disabled={importing} on:click={() => (adding = true)}>{$t('setup.mailbox.another')}</button>
          {:else}
            {#if canScan}
              <button type="button" class="scan" disabled={importing} on:click={scan}>
                <Ph svg={icons.qrCode} size={22} />
                <span>{$t('mobile.welcome.mailbox.scan')}</span>
              </button>
              <p class="scan-hint">{$t('mobile.welcome.mailbox.scanHint')}</p>
            {/if}
            <div class="wizard" class:locked={importing} inert={importing}>
              <AddMailboxWizard embedded offerImport={false} on:added={mailboxAdded} on:done={() => go(index + 1)} />
            </div>
          {/if}
        {:else if step === 'notifications'}
          <p class="lede">{$t('mobile.welcome.notify.lede')}</p>
          {#if notifyNote}
            <p class="note" role="status">{notifyNote}</p>
          {/if}
        {:else}
          <p class="lede">{$t('mobile.welcome.done.lede')}</p>
        {/if}
      </section>
    {/key}
  </div>

  <footer class="foot">
    {#if step === 'notifications' && notify === null}
      <button type="button" class="plain" on:click={() => go(index + 1)}>{$t('onboarding.skipForNow')}</button>
    {/if}
    <button type="button" class="primary" disabled={busy || importing} on:click={primary.run}>{primary.label}</button>
  </footer>
</div>

<style>
  .welcome {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--surface-base);
  }

  .bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) max(var(--pane-pad), env(safe-area-inset-right)) 0 max(var(--space-2), env(safe-area-inset-left));
  }

  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--target-min);
    padding: 0 var(--space-2) 0 0;
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
  }

  .grow {
    flex: 1;
  }

  .count {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding: 0 max(var(--pane-pad), env(safe-area-inset-right)) var(--space-6) max(var(--pane-pad), env(safe-area-inset-left));
  }

  h1 {
    margin: var(--space-3) 0 var(--space-5);
    font-size: var(--fz-title);
    font-weight: var(--fw-bold);
    line-height: 1.15;
  }

  .lede,
  .note {
    margin: 0 0 var(--space-5);
    font-size: var(--fz-body);
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .note {
    color: var(--text-primary);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-height: calc(var(--target-min) + var(--space-3));
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-list);
    text-align: start;
  }

  .choice.on {
    border-color: var(--accent);
    background: var(--selection-bg);
  }

  .choice:active {
    background: var(--surface-hover);
  }

  /* a small sample of each surface: half light, half dark for the system. */
  .swatch {
    width: var(--space-6);
    height: var(--space-6);
    border: var(--hairline) solid var(--border-strong);
    border-radius: 50%;
  }

  .swatch.light {
    background: var(--text-inverse);
  }

  .swatch.dark {
    background: var(--text-primary);
  }

  :global([data-theme="dark"]) .swatch.light {
    background: var(--text-primary);
  }

  :global([data-theme="dark"]) .swatch.dark {
    background: var(--surface-base);
  }

  .swatch.system {
    position: relative;
    overflow: hidden;
    background: var(--text-inverse);
  }

  .swatch.system::after {
    content: '';
    position: absolute;
    inset: 0 0 0 50%;
    background: var(--text-primary);
  }

  :global([data-theme="dark"]) .swatch.system::after {
    background: var(--surface-base);
  }

  .existing {
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
    font-size: var(--fz-list);
  }

  .existing li {
    padding: var(--space-3) 0;
    border-bottom: var(--hairline) solid var(--border-default);
    overflow-wrap: anywhere;
  }

  .scan {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    min-height: calc(var(--target-min) + var(--space-3));
    margin-bottom: var(--space-2);
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-list);
    text-align: start;
  }

  .scan-hint {
    margin: 0 0 var(--space-5);
    font-size: var(--fz-label);
    line-height: 1.4;
    color: var(--text-tertiary);
  }

  .wizard {
    min-width: 0;
  }

  .wizard.locked {
    opacity: 0.5;
  }

  .scan:disabled,
  .back:disabled,
  .plain:disabled {
    opacity: 0.5;
  }

  .progress {
    margin-bottom: var(--space-4);
  }

  .track {
    height: 6px;
    border-radius: 999px;
    background: var(--surface-sunken);
    overflow: hidden;
  }

  .fill {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
    transition: width 0.2s ease-out;
  }

  .progress-text {
    margin: var(--space-2) 0 0;
    font-size: var(--fz-label);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .progress-failed {
    margin: var(--space-2) 0 0;
    font-size: var(--fz-label);
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  .foot {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) max(var(--pane-pad), env(safe-area-inset-right)) calc(env(safe-area-inset-bottom) + var(--space-4)) max(var(--pane-pad), env(safe-area-inset-left));
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .primary {
    min-height: calc(var(--target-min) + var(--space-2));
    border: none;
    border-radius: var(--radius-card);
    background: var(--accent);
    color: var(--accent-fg);
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
  }

  .primary:active {
    filter: brightness(0.92);
  }

  .primary:disabled {
    opacity: 0.6;
  }

  .link {
    display: block;
    min-height: var(--target-min);
    margin-top: var(--space-2);
    padding: 0;
    border: none;
    background: transparent;
    color: var(--link);
    font-size: var(--fz-body);
    text-align: start;
  }

  .plain {
    min-height: var(--target-min);
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-list);
  }
</style>
