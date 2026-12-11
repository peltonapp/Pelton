<script lang="ts">
  // the inbox run: a layer over the whole window that goes through a set of
  // mail one at a time. It starts on a sheet that picks the set, shows each
  // mail whole with a bar of decisions under it, and ends on a summary. The
  // decisions, undo and the summary live in lib/inboxrun; this is the screen
  // over it. Keys follow the app's own (see runKeys), a docked composer and
  // any dialog above keep theirs, and focus stays inside the layer.
  import { onDestroy, onMount, tick } from 'svelte'
  import { get } from 'svelte/store'
  import { fade, fly } from 'svelte/transition'
  import closeIcon from '@phosphor-icons/core/assets/regular/x.svg?raw'
  import doneIcon from '@phosphor-icons/core/assets/duotone/check-duotone.svg?raw'
  import deleteIcon from '@phosphor-icons/core/assets/duotone/trash-duotone.svg?raw'
  import keepIcon from '@phosphor-icons/core/assets/duotone/skip-forward-duotone.svg?raw'
  import readIcon from '@phosphor-icons/core/assets/duotone/envelope-open-duotone.svg?raw'
  import replyIcon from '@phosphor-icons/core/assets/duotone/arrow-bend-up-left-duotone.svg?raw'
  import flagIcon from '@phosphor-icons/core/assets/duotone/flag-duotone.svg?raw'
  import undoIcon from '@phosphor-icons/core/assets/duotone/arrow-counter-clockwise-duotone.svg?raw'
  import { IconArrowBackUpDouble, IconArrowForwardUp, IconAppWindow } from '@tabler/icons-svelte'
  import Ph from '../common/Ph.svelte'
  import Spinner from '../common/Spinner.svelte'
  import ErrorState from '../common/ErrorState.svelte'
  import RunStart from './RunStart.svelte'
  import RunMail from './RunMail.svelte'
  import RunSummary from './RunSummary.svelte'
  import { portal } from '../../lib/portal'
  import { dur, motion } from '../../lib/motion'
  import { isEditableTarget } from '../../lib/editable'
  import { isMac } from '../../lib/platform'
  import { shortcutLabel, t } from '../../lib/i18n'
  import { displayName } from '../../lib/format'
  import { openMessageWindow } from '../../lib/api'
  import {
    InboxRun,
    currentItem,
    isOver,
    itemStatus,
    lastStep,
    readLastRun,
    runCommandFor,
    runKeys,
    runProgress,
    runSets,
    runSummary,
    saveLastRun,
    upcomingItems,
    worthRemembering,
    type RunCommand,
    type RunDecision,
    type RunItem,
    type RunSet,
    type RunSetKey,
    type RunState,
  } from '../../lib/inboxrun'
  import { desktopRunActions, loadInboxMail, runByConversation, runCap } from '../../lib/inboxrunactions'
  import { closeInboxRun, runSettings } from '../../stores/inboxrun'
  import { coverTabs } from '../../stores/composeroute'
  import { composeSessions, openReply, openForward, type ComposePlacement } from '../../stores/compose'
  import { outbox } from '../../stores/outbox'
  import { bindings, menuHint, recording } from '../../stores/shortcuts'
  import { prefs } from '../../stores/prefs'
  import { loadCard, loadThread } from '../../stores/threads'
  import { openContextMenu } from '../../stores/contextmenu'
  import { errorMessage, toastError } from '../../stores/toast'
  import type { EditorMode, MessageDetail } from '../../lib/types'
  import '../../theme/controls.css'

  type Phase = 'loading' | 'error' | 'start' | 'run'

  let phase: Phase = 'loading'
  let loadError = ''
  let sets: RunSet[] = []
  let capped = 0
  let lastRun: number | null = null
  const byConversation = runByConversation()

  let run: InboxRun | null = null
  let state: RunState | null = null
  let stopRun: (() => void) | null = null

  let layer: HTMLDivElement
  let stage: HTMLDivElement | undefined
  let restoreTo: HTMLElement | null = null
  let announcement = ''

  $: keys = runKeys($bindings)
  $: hints = $prefs.showShortcutHints
  $: item = state ? currentItem(state) : null
  $: status = state && item ? itemStatus(state, state.position) : 'ready'
  $: progress = state ? runProgress(state) : null
  $: over = state !== null && isOver(state)
  $: summary = state && over ? runSummary(state, Date.now()) : null
  $: canUndo = state !== null && lastStep(state) !== null

  onMount(async () => {
    restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    coverTabs(true)
    await load()
  })

  onDestroy(() => {
    coverTabs(false)
    stopRun?.()
    if (restoreTo?.isConnected) {
      restoreTo.focus({ preventScroll: true })
    }
  })

  async function load(): Promise<void> {
    phase = 'loading'
    try {
      const [last, mail] = await Promise.all([readLastRun(runSettings).catch(() => null), loadInboxMail()])
      lastRun = last
      capped = mail.capped ? runCap : 0
      sets = runSets(mail.items, last)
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

  async function start(key: RunSetKey): Promise<void> {
    const chosen = sets.find((s) => s.key === key)
    if (!chosen || chosen.items.length === 0) {
      return
    }
    run = new InboxRun(chosen.items, desktopRunActions)
    stopRun = run.subscribe((s) => (state = s))
    phase = 'run'
    say(mailLine(run.state))
    await tick()
    stage?.focus({ preventScroll: true })
  }

  // the mail on screen and the two after it are read ahead, so moving on
  // shows the next one at once. Mail not cached yet is fetched in the
  // background and its card shows the reader's own loading state meanwhile.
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

  let leaving: RunDecision | 'undo' = 'keep'

  function act(decision: RunDecision): void {
    if (!run) {
      return
    }
    leaving = decision
    if (!run.decide(decision)) {
      return
    }
    sentOffer = null
    const s = run.state
    say(`${$t(decisionKey[decision])}. ${isOver(s) ? $t('inboxRun.announce.finished') : mailLine(s)}`)
  }

  function toggleFlag(): void {
    const flagged = run?.toggleFlag()
    if (flagged !== null && flagged !== undefined) {
      say($t(flagged ? 'inboxRun.announce.flag' : 'inboxRun.announce.unflag'))
    }
  }

  async function undo(): Promise<void> {
    if (!run) {
      return
    }
    leaving = 'undo'
    const result = await run.undo()
    if (!result) {
      return
    }
    if (!result.reversed) {
      say($t('inboxRun.announce.undoFailed'))
      return
    }
    sentOffer = null
    say(`${$t('inboxRun.announce.undo')}. ${mailLine(run.state)}`)
    await tick()
    stage?.focus({ preventScroll: true })
  }

  function leave(): void {
    if (run && !over) {
      run.leave()
      return
    }
    closeInboxRun()
  }

  // --- reply ---

  // the mail a reply was opened for, the session it opened in and the outbox
  // as it stood, so a sent reply can be told from a composer closed unsent.
  let replyFor: number | null = null
  let replyAccount = 0
  let replySession = -1
  let replyPlacement: ComposePlacement | undefined
  let outboxBefore = new Set<number>()
  let sentOffer: number | null = null

  async function reply(message?: MessageDetail): Promise<void> {
    if (!item || status !== 'ready') {
      return
    }
    let detail = message
    if (!detail) {
      try {
        detail = await loadCard(item.message.id)
      } catch (err) {
        toastError(errorMessage(err))
        return
      }
    }
    replyFor = item.message.id
    replyAccount = detail.accountId
    outboxBefore = new Set(get(outbox).map((r) => r.id))
    replyPlacement = undefined
    replySession = openReply(detail, get(prefs).defaultEditorMode as EditorMode, false)
  }

  $: trackComposer($composeSessions)

  function trackComposer(list: typeof $composeSessions): void {
    if (replySession <= 0) {
      return
    }
    const session = list.find((s) => s.id === replySession)
    if (session) {
      replyPlacement = session.placement
      return
    }
    replySession = -1
    if (replyPlacement === 'docked') {
      void tick().then(() => stage?.focus({ preventScroll: true }))
    }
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

  function openMore(message: MessageDetail, x: number, y: number): void {
    const mode = get(prefs).defaultEditorMode as EditorMode
    openContextMenu(x, y, [
      { label: $t('shortcut.replyAll'), icon: IconArrowBackUpDouble, hint: menuHint('reply-all'), action: () => openReply(message, mode, true) },
      { label: $t('action.forward'), icon: IconArrowForwardUp, hint: menuHint('forward'), action: () => openForward(message, mode) },
      'separator',
      { label: $t('messageList.menu.openInWindow'), icon: IconAppWindow, action: () => void openMessageWindow(message.id, message.subject) },
    ])
  }

  // --- keys and focus ---

  // a dialog or menu opened over the run, or the docked composer, keeps its keys.
  function elsewhere(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null
    if (el?.closest?.('.compose-layer')) {
      return true
    }
    return Array.from(document.querySelectorAll('[aria-modal="true"], [role="menu"]')).some((m) => m !== layer && !layer.contains(m))
  }

  function focusables(): HTMLElement[] {
    const found = layer.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    return [...found].filter((el) => el.offsetParent !== null)
  }

  function trapTab(event: KeyboardEvent): void {
    const items = focusables()
    if (items.length === 0) {
      return
    }
    const edge = event.shiftKey ? items[0] : items[items.length - 1]
    const current = document.activeElement as HTMLElement | null
    if (current === edge || !items.includes(current as HTMLElement)) {
      event.preventDefault()
      ;(event.shiftKey ? items[items.length - 1] : items[0]).focus()
    }
  }

  function runCommand(command: RunCommand): void {
    switch (command) {
      case 'leave':
        leave()
        break
      case 'undo':
        void undo()
        break
      case 'reply':
        void reply()
        break
      case 'flag':
        toggleFlag()
        break
      default:
        act(command)
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || $recording || elsewhere(event.target)) {
      return
    }
    if (event.key === 'Tab') {
      trapTab(event)
      return
    }
    if (isEditableTarget(event.target)) {
      return
    }
    const command = runCommandFor(event, keys)
    if (!command) {
      return
    }
    if (phase !== 'run' || over) {
      if (command === 'leave') {
        event.preventDefault()
        closeInboxRun()
      } else if (command === 'undo' && over && canUndo) {
        event.preventDefault()
        void undo()
      }
      return
    }
    event.preventDefault()
    runCommand(command)
  }

  // --- motion ---

  $: rtl = document.documentElement.dir === 'rtl'

  function cardOut(node: Element): ReturnType<typeof fly> {
    if (dur(1) === 0) {
      return fade(node, { duration: motion.base })
    }
    const side = rtl ? -1 : 1
    const x = leaving === 'done' ? 160 * side : leaving === 'read' || leaving === 'undo' ? 0 : -160 * side
    const y = leaving === 'read' ? -60 : leaving === 'undo' ? 40 : 0
    return fly(node, { x, y, duration: motion.slow, opacity: 0 })
  }

  function cardIn(node: Element): ReturnType<typeof fly> {
    if (dur(1) === 0) {
      return fade(node, { duration: motion.base })
    }
    return fly(node, { y: leaving === 'undo' ? -40 : 24, duration: motion.slow, opacity: 0 })
  }

  $: undoCombo = keys.undo[0] ?? ''

  function keyOf(list: string[]): string {
    return hints && list[0] ? shortcutLabel(list[0]) : ''
  }

  // aria-keyshortcuts names keys the way KeyboardEvent.key does.
  function ariaKeys(list: string[]): string | undefined {
    const named = (part: string): string => {
      if (part === 'mod') return isMac ? 'Meta' : 'Control'
      if (part === 'shift') return 'Shift'
      if (part === 'alt') return 'Alt'
      return part.length === 1 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)
    }
    return list.length > 0 ? list.map((combo) => combo.split('+').map(named).join('+')).join(' ') : undefined
  }
</script>

<svelte:window on:keydown={onKeydown} />

<div
  class="run-layer"
  role="dialog"
  aria-modal="true"
  aria-labelledby="inbox-run-title"
  bind:this={layer}
  use:portal
  in:fade={{ duration: dur(motion.base) }}
>
  <header class="bar">
    <h1 id="inbox-run-title">{$t('inboxRun.title')}</h1>
    {#if phase === 'run' && progress && !over}
      <span class="count">{$t('inboxRun.progress').replace('{at}', progress.at.toLocaleString()).replace('{total}', progress.total.toLocaleString())}</span>
    {/if}
    <span class="grow"></span>
    <button type="button" class="close" aria-label={$t('inboxRun.close')} title={hints ? `${$t('inboxRun.close')}  Esc` : $t('inboxRun.close')} on:click={leave}>
      <Ph svg={closeIcon} size={16} />
    </button>
    {#if phase === 'run' && progress}
      <div
        class="progress"
        role="progressbar"
        aria-label={$t('inboxRun.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={over ? progress.total : progress.at - 1}
      >
        <span style:transform={`scaleX(${progress.fraction})`}></span>
      </div>
    {/if}
  </header>

  <main class="body">
    {#if phase === 'loading'}
      <div class="center"><Spinner label={$t('inboxRun.loading')} /></div>
    {:else if phase === 'error'}
      <ErrorState message={loadError} onRetry={() => void load()} />
    {:else if phase === 'start'}
      <div class="center">
        <RunStart {sets} {lastRun} {capped} {byConversation} on:start={(e) => void start(e.detail)} on:close={closeInboxRun} />
      </div>
    {:else if summary}
      <div class="center">
        <RunSummary {summary} {canUndo} undoKey={undoCombo} on:undo={() => void undo()} on:close={closeInboxRun} />
      </div>
    {:else if item}
      <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
      <div class="stage" tabindex="0" role="region" aria-label={item.message.subject || $t('detail.noSubject')} bind:this={stage}>
        <div class="column">
          {#key item.message.id}
            <div class="slot" in:cardIn out:cardOut>
              <RunMail
                {item}
                {status}
                on:decide={(e) => act(e.detail)}
                on:reply={(e) => void reply(e.detail)}
                on:more={(e) => openMore(e.detail.message, e.detail.x, e.detail.y)}
              />
            </div>
          {/key}
        </div>
      </div>
    {/if}
  </main>

  {#if phase === 'run' && item && !over}
    <footer class="decisions">
      {#if sentOffer === item.message.id}
        <p class="offer" role="status">{$t('inboxRun.replySentDone')}</p>
      {/if}
      <div class="row main" role="group" aria-label={$t('inboxRun.decisions')}>
        <button type="button" class="decide danger" disabled={status !== 'ready'} aria-keyshortcuts={ariaKeys(keys.delete)} on:click={() => act('delete')}>
          <Ph svg={deleteIcon} size={18} />
          <span>{$t('inboxRun.delete')}</span>
          {#if keyOf(keys.delete)}<kbd>{keyOf(keys.delete)}</kbd>{/if}
        </button>
        <button type="button" class="decide" aria-keyshortcuts={ariaKeys(keys.keep)} on:click={() => act('keep')}>
          <Ph svg={keepIcon} size={18} />
          <span>{$t('inboxRun.keep')}</span>
          {#if keyOf(keys.keep)}<kbd>{keyOf(keys.keep)}</kbd>{/if}
        </button>
        <button type="button" class="decide" disabled={status !== 'ready'} aria-keyshortcuts={ariaKeys(keys.read)} on:click={() => act('read')}>
          <Ph svg={readIcon} size={18} />
          <span>{$t('inboxRun.read')}</span>
          {#if keyOf(keys.read)}<kbd>{keyOf(keys.read)}</kbd>{/if}
        </button>
        <button type="button" class="decide primary" disabled={status !== 'ready'} aria-keyshortcuts={ariaKeys(keys.done)} on:click={() => act('done')}>
          <Ph svg={doneIcon} size={18} />
          <span>{$t('inboxRun.done')}</span>
          {#if keyOf(keys.done)}<kbd>{keyOf(keys.done)}</kbd>{/if}
        </button>
      </div>
      <div class="row side" role="group" aria-label={$t('inboxRun.more')}>
        <button type="button" class="aside" disabled={status !== 'ready'} on:click={() => void reply()}>
          <Ph svg={replyIcon} size={15} />
          <span>{$t('inboxRun.reply')}</span>
          {#if keyOf(keys.reply)}<kbd>{keyOf(keys.reply)}</kbd>{/if}
        </button>
        <button type="button" class="aside" aria-pressed={item.message.flagged} disabled={status !== 'ready'} on:click={toggleFlag}>
          <Ph svg={flagIcon} size={15} />
          <span>{item.message.flagged ? $t('inboxRun.unflag') : $t('inboxRun.flag')}</span>
          {#if keyOf(keys.flag)}<kbd>{keyOf(keys.flag)}</kbd>{/if}
        </button>
        <button type="button" class="aside" disabled={!canUndo} on:click={() => void undo()}>
          <Ph svg={undoIcon} size={15} />
          <span>{$t('inboxRun.undo')}</span>
          {#if keyOf(keys.undo)}<kbd>{keyOf(keys.undo)}</kbd>{/if}
        </button>
      </div>
    </footer>
  {/if}

  <div class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
</div>

<style>
  .run-layer {
    position: fixed;
    inset: 0;
    /* under the docked composer, so a reply written from the run shows above it. */
    z-index: 85;
    display: flex;
    flex-direction: column;
    background: var(--chrome-bg);
  }

  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: calc(var(--titlebar-lights) + var(--space-3)) var(--space-5) var(--space-3);
    border-bottom: var(--hairline) solid var(--border-subtle);
    --wails-draggable: drag;
  }

  h1 {
    margin: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .count {
    font-size: var(--fz-label);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .grow {
    flex: 1;
  }

  .close {
    display: inline-flex;
    padding: var(--space-2);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    cursor: var(--cursor-action);
    --wails-draggable: no-drag;
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .close:hover {
    background: var(--surface-hover);
    color: var(--text-primary);
  }

  .close:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .progress {
    position: absolute;
    inset-inline: 0;
    bottom: calc(var(--hairline) * -1);
    height: var(--space-1);
    overflow: hidden;
  }

  .progress span {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--motion-base) var(--ease-out);
  }

  :global(:root[dir='rtl']) .progress span {
    transform-origin: right;
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .center {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    padding: var(--space-6) var(--space-5);
  }

  .stage {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: var(--space-5) var(--space-5) var(--space-6);
  }

  .stage:focus {
    outline: none;
  }

  .stage:focus-visible .column {
    outline: 2px solid var(--accent);
    outline-offset: var(--space-2);
    border-radius: var(--radius-card);
  }

  .column {
    display: grid;
    max-width: var(--reader-width-medium);
    min-height: 100%;
    margin-inline: auto;
  }

  .slot {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .decisions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-5) var(--space-5);
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .offer {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-3);
  }

  .decide,
  .aside {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-base);
    color: var(--text-primary);
    font: inherit;
    cursor: var(--cursor-action);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      border-color var(--motion-fast) var(--ease-out),
      transform var(--motion-fast) var(--ease-press);
  }

  .decide {
    min-width: calc(var(--control-height) * 4);
    height: calc(var(--control-height) + var(--space-4));
    padding: 0 var(--space-5);
    font-size: var(--fz-body);
    font-weight: var(--fw-medium);
  }

  .aside {
    height: var(--control-height);
    padding: 0 var(--space-4);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }

  .decide:hover:not(:disabled),
  .aside:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .decide:active:not(:disabled),
  .aside:active:not(:disabled) {
    transform: scale(var(--press-scale));
  }

  .decide:focus-visible,
  .aside:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .decide:disabled,
  .aside:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .decide.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
  }

  .decide.primary:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 88%, var(--text-primary));
  }

  .decide.danger:hover:not(:disabled) {
    border-color: var(--danger);
    color: var(--danger);
  }

  .aside[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--selection-bg);
    color: var(--text-primary);
  }

  kbd {
    font: inherit;
    font-size: var(--fz-meta);
    opacity: 0.7;
  }
</style>
