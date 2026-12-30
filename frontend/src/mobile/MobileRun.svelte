<script lang="ts">
  // the phone's inbox run: a full screen pass through the inbox, one mail at a
  // time, each with a decision before the next shows. It starts on a choice
  // of set, shows the mail as a card that is swiped away (right is done, left
  // keeps) with a bar of buttons under it, and ends on a summary. The
  // decisions, undo and the summary live in lib/inboxrun and the actions in
  // lib/inboxrunactions, both shared with the desktop; this is the phone's
  // screen over them.
  import { createEventDispatcher, onDestroy, tick } from 'svelte'
  import { get } from 'svelte/store'
  import { fly } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import Spinner from '../components/common/Spinner.svelte'
  import ErrorState from '../components/common/ErrorState.svelte'
  import EmptyState from '../components/common/EmptyState.svelte'
  import { locale, t } from '../lib/i18n'
  import { displayName, formatFullDate, type TimeFormat } from '../lib/format'
  import {
    InboxRun,
    currentItem,
    isOver,
    itemStatus,
    lastStep,
    readLastRun,
    runProgress,
    runSets,
    runSummary,
    saveLastRun,
    upcomingItems,
    worthRemembering,
    type RunDecision,
    type RunItem,
    type RunSet,
    type RunSetKey,
    type RunState,
  } from '../lib/inboxrun'
  import { desktopRunActions, loadInboxMail, runByConversation, runCap } from '../lib/inboxrunactions'
  import { runSettings } from '../stores/inboxrun'
  import { openReply } from '../stores/compose'
  import { outbox } from '../stores/outbox'
  import { prefs } from '../stores/prefs'
  import { loadCard, loadThread } from '../stores/threads'
  import { errorMessage, toastError } from '../stores/toast'
  import type { EditorMode } from '../lib/types'
  import MobileRunCard from './MobileRunCard.svelte'
  import { phoneDuration } from './gesture'
  import { haptic, type HapticKind } from './native'
  import { icons } from './icons'

  const dispatch = createEventDispatcher<{ close: void }>()

  type Phase = 'loading' | 'error' | 'start' | 'run'

  let phase: Phase = 'loading'
  let loadError = ''
  let sets: RunSet[] = []
  let capped = 0
  let lastRun: number | null = null
  let chosen: RunSetKey = 'unread'
  const byConversation = runByConversation()

  let run: InboxRun | null = null
  let state: RunState | null = null
  let stopRun: (() => void) | null = null
  let cardView: MobileRunCard | undefined
  let reach = 0
  let announcement = ''

  $: item = state ? currentItem(state) : null
  $: status = state && item ? itemStatus(state, state.position) : 'ready'
  $: progress = state ? runProgress(state) : null
  $: over = state !== null && isOver(state)
  $: summary = state && over ? runSummary(state, Date.now()) : null
  $: canUndo = state !== null && lastStep(state) !== null
  $: following = state && item ? upcomingItems(state, 1)[0] : undefined
  $: ready = status === 'ready'
  $: flagged = item?.message.flagged ?? false
  $: picked = sets.find((s) => s.key === chosen)
  $: nothing = sets.every((s) => s.items.length === 0)

  void load()

  onDestroy(() => {
    stopRun?.()
    if (state && !over && worthRemembering(state)) {
      void saveLastRun(runSettings, state).catch(() => undefined)
    }
  })

  async function load(): Promise<void> {
    phase = 'loading'
    try {
      const [last, mail] = await Promise.all([readLastRun(runSettings).catch(() => null), loadInboxMail()])
      lastRun = last
      capped = mail.capped ? runCap : 0
      sets = runSets(mail.items, last)
      chosen = sets.find((s) => s.items.length > 0)?.key ?? 'unread'
      phase = 'start'
    } catch (err) {
      loadError = errorMessage(err)
      phase = 'error'
    }
  }

  function say(text: string): void {
    announcement = ''
    void tick().then(() => (announcement = text))
  }

  function mailLine(s: RunState): string {
    const next = currentItem(s)
    if (!next) {
      return ''
    }
    const p = runProgress(s)
    return $t('inboxRun.announce.mail')
      .replace('{at}', String(p.at))
      .replace('{total}', String(p.total))
      .replace('{subject}', next.message.subject || $t('detail.noSubject'))
      .replace('{sender}', displayName(next.message.fromName, next.message.fromAddress))
  }

  function start(): void {
    if (!picked || picked.items.length === 0) {
      return
    }
    haptic('selection')
    run = new InboxRun(picked.items, desktopRunActions)
    stopRun = run.subscribe((s) => (state = s))
    phase = 'run'
    say(mailLine(run.state))
  }

  // the mail on screen and the two after it are read ahead, so moving on
  // shows the next one at once.
  let warmedFor = -1
  $: if (state && state.position !== warmedFor) {
    warmedFor = state.position
    const ahead = [currentItem(state), ...upcomingItems(state, 2)].filter((i): i is RunItem => i !== null)
    for (const next of ahead) {
      if (next.thread && next.thread.count > 1) {
        void loadThread(next.thread.threadId).catch(() => undefined)
      }
      void loadCard(next.message.id).catch(() => undefined)
    }
  }

  // the run counts as the last one once it ends, if it decided anything.
  let remembered = false
  $: if (state && over && !remembered && worthRemembering(state)) {
    remembered = true
    void saveLastRun(runSettings, state).catch(() => undefined)
  }
  $: if (state && !over) {
    remembered = false
  }

  // --- decisions ---

  const decisionKey: Record<RunDecision, string> = {
    done: 'inboxRun.announce.done',
    delete: 'inboxRun.announce.delete',
    keep: 'inboxRun.announce.keep',
    read: 'inboxRun.announce.read',
  }
  const decisionHaptic: Record<RunDecision, HapticKind> = { done: 'success', delete: 'medium', keep: 'selection', read: 'selection' }

  // a button sends the card off first; a swipe has already done that.
  function choose(decision: RunDecision): void {
    if (cardView) {
      cardView.fling(decision)
    } else {
      act(decision)
    }
  }

  function act(decision: RunDecision): void {
    if (!run) {
      return
    }
    if (!run.decide(decision)) {
      cardView?.reset()
      return
    }
    haptic(decisionHaptic[decision])
    sentOffer = null
    reach = 0
    const s = run.state
    say(`${$t(decisionKey[decision])}. ${isOver(s) ? $t('inboxRun.announce.finished') : mailLine(s)}`)
  }

  function toggleFlag(): void {
    const now = run?.toggleFlag()
    if (now !== null && now !== undefined) {
      haptic('light')
      say($t(now ? 'inboxRun.announce.flag' : 'inboxRun.announce.unflag'))
    }
  }

  async function undo(): Promise<void> {
    if (!run) {
      return
    }
    const result = await run.undo()
    if (!result) {
      return
    }
    if (!result.reversed) {
      haptic('warning')
      say($t('inboxRun.announce.undoFailed'))
      return
    }
    haptic('selection')
    sentOffer = null
    reach = 0
    say(`${$t('inboxRun.announce.undo')}. ${mailLine(run.state)}`)
  }

  function leave(): void {
    if (run && !over) {
      run.leave()
      return
    }
    dispatch('close')
  }

  // --- reply ---

  // the mail a reply was opened for, the account it goes from and the outbox
  // as it stood, so a sent reply can be told from a composer closed unsent.
  let replyFor: number | null = null
  let replyAccount = 0
  let outboxBefore = new Set<number>()
  let sentOffer: number | null = null

  async function reply(): Promise<void> {
    if (!item || !ready) {
      return
    }
    let detail
    try {
      detail = await loadCard(item.message.id)
    } catch (err) {
      toastError(errorMessage(err))
      return
    }
    haptic('light')
    replyFor = item.message.id
    replyAccount = detail.accountId
    outboxBefore = new Set(get(outbox).map((r) => r.id))
    openReply(detail, get(prefs).defaultEditorMode as EditorMode, false)
  }

  $: noteSent($outbox)

  function noteSent(rows: typeof $outbox): void {
    if (replyFor === null || !run) {
      return
    }
    const fresh = rows.find((r) => !outboxBefore.has(r.id) && r.accountId === replyAccount)
    if (!fresh) {
      return
    }
    const forId = replyFor
    replyFor = null
    if (currentItem(run.state)?.message.id !== forId) {
      return
    }
    if (get(prefs).afterReplySend === 'archive') {
      run.replied(true)
      say(`${$t('inboxRun.replyArchived')} ${isOver(run.state) ? $t('inboxRun.announce.finished') : mailLine(run.state)}`)
    } else {
      run.replied(false)
      sentOffer = forId
      say($t('inboxRun.replySent'))
    }
  }

  // --- the end ---

  $: rows = summary
    ? [
        { key: 'done', label: $t('inboxRun.summary.done'), value: summary.done },
        { key: 'deleted', label: $t('inboxRun.summary.deleted'), value: summary.deleted },
        { key: 'kept', label: $t('inboxRun.summary.kept'), value: summary.kept },
        { key: 'read', label: $t('inboxRun.summary.read'), value: summary.read },
        { key: 'replied', label: $t('inboxRun.summary.replied'), value: summary.replied },
      ]
    : []

  // a run under a minute is told in seconds, anything longer in minutes.
  function elapsed(ms: number, lang: string): string {
    const seconds = Math.round(ms / 1000)
    const minute = seconds >= 60
    const format = new Intl.NumberFormat(lang, { style: 'unit', unit: minute ? 'minute' : 'second', unitDisplay: 'long' })
    return format.format(minute ? Math.round(seconds / 60) : seconds)
  }

  const names: Record<RunSetKey, string> = {
    unread: 'inboxRun.start.unread',
    inbox: 'inboxRun.start.inbox',
    since: 'inboxRun.start.since',
  }
</script>

<section class="screen" aria-label={$t('inboxRun.title')} transition:fly={{ y: 400, opacity: 1, duration: phoneDuration(260) }}>
  <header class="bar">
    <button type="button" class="tool" aria-label={$t('inboxRun.close')} on:click={leave}>
      <Ph svg={icons.close} size={24} />
    </button>
    {#if phase === 'run' && progress && !over}
      <span class="where" aria-hidden="true">{$t('inboxRun.progress').replace('{at}', String(progress.at)).replace('{total}', String(progress.total))}</span>
    {:else}
      <h1>{$t('inboxRun.title')}</h1>
    {/if}
    <span class="tool spacer" aria-hidden="true"></span>
  </header>
  {#if phase === 'run' && progress}
    <div class="line" role="progressbar" aria-label={$t('inboxRun.progressLabel')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress.fraction * 100)}>
      <div class="fill" style:width="{progress.fraction * 100}%"></div>
    </div>
  {/if}

  <div class="live" role="status" aria-live="polite">{announcement}</div>

  {#if phase === 'loading'}
    <div class="center"><Spinner label={$t('inboxRun.loading')} /></div>
  {:else if phase === 'error'}
    <div class="center"><ErrorState message={loadError} onRetry={() => void load()} /></div>
  {:else if phase === 'start'}
    {#if nothing}
      <div class="center">
        <EmptyState
          icon={icons.run}
          title={$t('inboxRun.empty.title')}
          detail={$t('inboxRun.empty.inbox')}
          actionLabel={$t('inboxRun.summary.close')}
          onAction={() => dispatch('close')}
        />
      </div>
    {:else}
      <form class="start" on:submit|preventDefault={start}>
        <fieldset>
          <legend>{$t('inboxRun.start.heading')}</legend>
          {#each sets as set (set.key)}
            <label class="option" class:empty={set.items.length === 0}>
              <input type="radio" name="run-set" value={set.key} bind:group={chosen} />
              <span class="text">
                <span class="name">{$t(names[set.key])}</span>
                {#if set.key === 'since' && lastRun !== null}
                  <span class="hint">{$t('inboxRun.start.sinceHint').replace('{when}', formatFullDate(new Date(lastRun).toISOString(), $prefs.timeFormat as TimeFormat))}</span>
                {/if}
              </span>
              <span class="count">{set.items.length.toLocaleString()}</span>
            </label>
          {/each}
        </fieldset>
        {#if picked && picked.items.length === 0}
          <p class="note">{$t(`inboxRun.empty.${chosen}`)}</p>
        {/if}
        {#if byConversation}<p class="note">{$t('inboxRun.start.conversations')}</p>{/if}
        {#if capped > 0}<p class="note">{$t('inboxRun.start.capped').replace('{n}', capped.toLocaleString())}</p>{/if}
        <button type="submit" class="go" disabled={!picked || picked.items.length === 0}>{$t('inboxRun.start.go')}</button>
      </form>
    {/if}
  {:else if summary}
    <section class="summary" aria-labelledby="run-summary-title">
      <h2 id="run-summary-title">{summary.complete ? $t('inboxRun.summary.title') : $t('inboxRun.summary.left')}</h2>
      <p class="lead">
        {$t('inboxRun.summary.of').replace('{handled}', summary.handled.toLocaleString()).replace('{total}', summary.total.toLocaleString())}
        <span aria-hidden="true">·</span>
        {$t('inboxRun.summary.time').replace('{time}', elapsed(summary.elapsedMs, $locale))}
      </p>
      <dl>
        {#each rows as row (row.key)}
          <div class="row" class:zero={row.value === 0}>
            <dt>{row.label}</dt>
            <dd>{row.value.toLocaleString()}</dd>
          </div>
        {/each}
      </dl>
      <div class="actions">
        <button type="button" class="wide" disabled={!canUndo} on:click={() => void undo()}>{$t('inboxRun.summary.undo')}</button>
        <button type="button" class="wide primary" on:click={() => dispatch('close')}>{$t('inboxRun.summary.close')}</button>
      </div>
    </section>
  {:else if item}
    <div class="stage">
      {#if following}
        <div class="under" style:--reach={reach} aria-hidden="true">
          <strong>{following.message.subject || $t('detail.noSubject')}</strong>
          <span>{displayName(following.message.fromName, following.message.fromAddress)}</span>
        </div>
      {/if}
      {#key item.message.id}
        <MobileRunCard bind:this={cardView} bind:reach {item} {status} on:decide={(e) => act(e.detail)} />
      {/key}
    </div>

    {#if sentOffer !== null}
      <div class="offer" role="status">
        <span>{$t('inboxRun.replySentDone')}</span>
        <button type="button" class="link" on:click={() => choose('done')}>{$t('inboxRun.done')}</button>
      </div>
    {/if}

    <footer class="bottom" aria-label={$t('inboxRun.decisions')}>
      <div class="side">
        <button type="button" class="tool" disabled={!canUndo} aria-label={$t('inboxRun.undo')} on:click={() => void undo()}>
          <Ph svg={icons.undo} size={24} />
        </button>
        <button
          type="button"
          class="tool"
          class:on={flagged}
          disabled={!ready}
          aria-label={flagged ? $t('inboxRun.unflag') : $t('inboxRun.flag')}
          aria-pressed={flagged}
          on:click={toggleFlag}
        >
          <Ph svg={flagged ? icons.flagFilled : icons.flag} size={24} />
        </button>
        <button type="button" class="tool" disabled={!ready} aria-label={$t('inboxRun.reply')} on:click={() => void reply()}>
          <Ph svg={icons.reply} size={24} />
        </button>
      </div>
      <div class="decide">
        <button type="button" class="big danger" disabled={!ready} on:click={() => choose('delete')}>
          <Ph svg={icons.trash} size={24} />
          <span>{$t('inboxRun.delete')}</span>
        </button>
        <button type="button" class="big" on:click={() => choose('keep')}>
          <Ph svg={icons.keep} size={24} />
          <span>{$t('inboxRun.keep')}</span>
        </button>
        <button type="button" class="big" disabled={!ready} on:click={() => choose('read')}>
          <Ph svg={icons.markRead} size={24} />
          <span>{$t('inboxRun.read')}</span>
        </button>
        <button type="button" class="big primary" disabled={!ready} on:click={() => choose('done')}>
          <Ph svg={icons.done} size={24} />
          <span>{$t('inboxRun.done')}</span>
        </button>
      </div>
    </footer>
  {/if}
</section>

<style>
  .screen {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    background: var(--surface-base);
    touch-action: pan-y;
  }

  .bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: calc(var(--mobile-bar-height) + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) max(var(--space-2), env(safe-area-inset-right)) 0 max(var(--space-2), env(safe-area-inset-left));
    background: var(--surface-raised);
  }

  h1,
  .where {
    margin: 0;
    font-size: var(--fz-list);
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .line {
    flex-shrink: 0;
    height: 3px;
    background: var(--border-subtle);
  }

  .fill {
    height: 100%;
    background: var(--accent);
    transition: width var(--motion-base) var(--ease-spring);
  }

  .live {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--target-min);
    height: var(--target-min);
    padding: 0 var(--space-2);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--accent);
    -webkit-tap-highlight-color: transparent;
  }

  .tool:active {
    background: var(--surface-hover);
  }

  .tool:disabled {
    color: var(--text-tertiary);
  }

  .tool.on {
    color: var(--warning);
  }

  .tool.spacer {
    visibility: hidden;
  }

  .center {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--pane-pad);
  }

  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  .under {
    position: absolute;
    inset: var(--space-4) var(--space-4) 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-4) var(--pane-pad);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
    transform: scale(calc(0.96 + 0.04 * var(--reach, 0)));
    transform-origin: 50% 100%;
    opacity: calc(0.6 + 0.4 * var(--reach, 0));
    font-size: var(--fz-label);
    color: var(--text-secondary);
    overflow: hidden;
  }

  .under strong {
    font-size: var(--fz-list);
    color: var(--text-primary);
  }

  .offer {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--pane-pad);
    background: var(--surface-sunken);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .link {
    min-height: var(--target-min);
    padding: 0 var(--space-2);
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
  }

  .bottom {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-1) max(var(--space-2), env(safe-area-inset-right)) calc(var(--space-2) + env(safe-area-inset-bottom)) max(var(--space-2), env(safe-area-inset-left));
    background: var(--surface-base);
  }

  .side {
    display: flex;
    justify-content: space-around;
  }

  .decide {
    display: flex;
    gap: var(--space-2);
  }

  .big {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-height: var(--mobile-bar-height);
    padding: var(--space-2) var(--space-1);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-label);
    -webkit-tap-highlight-color: transparent;
  }

  .big:active {
    background: var(--surface-hover);
  }

  .big:disabled {
    color: var(--text-tertiary);
  }

  .big.danger:not(:disabled) {
    color: var(--danger);
  }

  .big.primary {
    flex: 1.4;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
  }

  .big.primary:disabled {
    opacity: 0.5;
  }

  .start {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5) var(--pane-pad) calc(var(--space-4) + env(safe-area-inset-bottom));
    overflow-y: auto;
  }

  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: none;
  }

  legend {
    margin-bottom: var(--space-3);
    padding: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--mobile-bar-height);
    padding: var(--space-2) var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
  }

  .option:has(input:checked) {
    border-color: var(--accent);
  }

  .option.empty {
    color: var(--text-tertiary);
  }

  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .hint {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .count {
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .note {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .go,
  .wide {
    min-height: var(--mobile-bar-height);
    padding: 0 var(--space-5);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-size: var(--fz-list);
  }

  .go {
    margin-top: auto;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
    font-weight: var(--fw-semibold);
  }

  .go:disabled,
  .wide:disabled {
    opacity: 0.5;
  }

  .wide.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
    font-weight: var(--fw-semibold);
  }

  .summary {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6) var(--pane-pad) calc(var(--space-4) + env(safe-area-inset-bottom));
    overflow-y: auto;
  }

  .summary h2 {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
  }

  .lead {
    margin: 0;
    color: var(--text-secondary);
  }

  dl {
    margin: 0;
  }

  .row {
    display: flex;
    justify-content: space-between;
    min-height: var(--target-min);
    align-items: center;
    border-bottom: var(--hairline) solid var(--border-subtle);
    font-variant-numeric: tabular-nums;
  }

  .row.zero {
    color: var(--text-tertiary);
  }

  dt,
  dd {
    margin: 0;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-top: auto;
  }
</style>
