<script lang="ts">
  // the middle pane of the Automations space: one script's name, trigger,
  // code, permissions and run options, with saving, a test run that changes
  // nothing, running it now, export and delete. a Lua script is edited as
  // source with completion, docs, error marks, the API reference and the
  // match tester; a block script shows the block editor. a script that uses AI picks its providers here and can test asking the
  // model.
  import { onDestroy, tick } from 'svelte'
  import { IconDots } from '@tabler/icons-svelte'
  import Select from '../common/Select.svelte'
  import ToggleSwitch from '../common/ToggleSwitch.svelte'
  import BlockEditor from './blocks/BlockEditor.svelte'
  import Live from './Live.svelte'
  import LuaWorkbench from './LuaWorkbench.svelte'
  import AiAccess from '../ai/AiAccess.svelte'
  import AiScriptOptions from '../ai/AiScriptOptions.svelte'
  import AiTestToggle from '../ai/AiTestToggle.svelte'
  import ParamField from './ParamField.svelte'
  import PermissionList from './PermissionList.svelte'
  import ScriptFolder from './ScriptFolder.svelte'
  import NetHosts from './NetHosts.svelte'
  import RunRows from './RunRows.svelte'
  import RunSteps from './RunSteps.svelte'
  import SettingsForm from './SettingsForm.svelte'
  import SettingsSchemaEditor from './SettingsSchemaEditor.svelte'
  import PlacementEditor from './PlacementEditor.svelte'
  import AssistantReview from './AssistantReview.svelte'
  import LibraryNote from './LibraryNote.svelte'
  import { t } from '../../lib/i18n'
  import { checkScriptLua } from '../../lib/api'
  import { aiTarget, permCloud, permLocal, usesAI } from '../../lib/ai'
  import { settingNames, syntaxErrorLine } from './lua/assist'
  import type { LineMark } from './lua/extensions'
  import {
    entryDescription,
    entryLabel,
    inputsDiffer,
    parseTree,
    permissionMet,
    riskyFunctions,
    serializeTree,
    toInput,
    triggerTakesMessage,
    withTriggerPermission,
    type BlockTree,
    type Script,
    type ScriptCatalog,
    type ScriptInput,
  } from '../../lib/scripting'
  import {
    blockProblems,
    clearRuns,
    convertToLua,
    editorDirty,
    errorPlace,
    exportToFile,
    libraries,
    removeScript,
    runLog,
    runNow,
    runTest,
    saveScript,
    setAllowUnasked,
    switchScript,
    testRun,
  } from '../../stores/scripts'
  import { askConfirm } from '../../stores/confirm'
  import { openContextMenu } from '../../stores/contextmenu'
  import { visibleMessageId } from '../../stores/tabs'
  import { errorMessage, toastError, toastInfo, toastSuccess } from '../../stores/toast'
  import '../../theme/controls.css'

  /** The script being edited. */
  export let script: Script
  /** The registry. */
  export let catalog: ScriptCatalog

  let input: ScriptInput = toInput(script)
  let lastId = script.id
  let lastUpdated = script.updatedAt
  let busy = false
  let syntax = ''
  let blockPerms: string[] | null = null
  let testOn: 'sample' | 'open' = 'sample'
  let askModel = false
  let showAllRuns = false
  let advancedOpen = false
  const runsShown = 5
  let checkTimer: ReturnType<typeof setTimeout> | undefined

  $: if (script.id !== lastId || script.updatedAt !== lastUpdated) {
    lastId = script.id
    lastUpdated = script.updatedAt
    input = toInput(script)
    showAllRuns = false
    blockPerms = null
    syntax = ''
  }
  $: dirty = inputsDiffer(input, toInput(script))
  $: scriptRuns = $runLog.filter((r) => r.scriptId === script.id)
  $: editorDirty.set(dirty)
  $: runNowWhy = !script.enabled ? $t('scripts.runNow.off') : dirty ? $t('scripts.runNow.unsaved') : ''
  $: trigger = catalog.triggers.find((tr) => tr.id === input.trigger.type)
  $: triggerItems = groupTriggers(catalog)
  $: tree = input.kind === 'blocks' ? parseTree(input.blocks) : null
  $: if (input.kind === 'lua') {
    scheduleCheck(input.source)
  }
  $: testText = $testRun ? `${$t(`scripts.status.${$testRun.status}`)}${$testRun.error ? `: ${$testRun.error}` : ''}` : ''
  $: missing = (blockPerms ?? []).filter((p) => !permissionMet(p, input.permissions))
  $: ai = usesAI(input.permissions)
  $: assist = {
    catalog,
    trigger: input.trigger.type,
    settings: input.kind === 'lua' ? settingNames(input.source) : input.settingsSchema.map((p) => p.name),
    libraries: $libraries.map((l) => l.name),
    t: $t,
  }
  // the last run's error, a test run's or, failing that, the newest logged
  // run since the script was last saved, so its line still fits the source.
  $: lastRun = $testRun ?? $runLog.find((r) => r.scriptId === script.id && r.started >= script.updatedAt) ?? null
  $: runMark = lastRun && !lastRun.errorLibrary && lastRun.errorLine > 0 && lastRun.error ? [{ line: lastRun.errorLine, message: lastRun.error }] : []
  $: marks = [...(syntax && syntaxErrorLine(syntax) > 0 ? [{ line: syntaxErrorLine(syntax), message: syntax }] : []), ...runMark] as LineMark[]
  $: takesMessage = triggerTakesMessage(catalog, input.trigger.type)
  $: risky = riskyFunctions(catalog, script.permissions)
  $: problems = blockProblems(input)
  $: catchUpItems = (['live', 'run', 'ask'] as const).map((m) => ({ value: m, label: $t(`scripts.catchUp.${m}`) }))

  function groupTriggers(c: ScriptCatalog) {
    const groups = new Map<string, { value: string; label: string; disabled?: boolean }[]>()
    for (const tr of c.triggers) {
      const list = groups.get(tr.category) ?? []
      list.push({ value: tr.id, label: entryLabel($t, tr), disabled: !!tr.missing })
      groups.set(tr.category, list)
    }
    return [...groups.entries()].map(([category, options]) => ({ label: $t(`scripts.category.${category}`), options }))
  }

  function scheduleCheck(source: string): void {
    clearTimeout(checkTimer)
    checkTimer = setTimeout(() => {
      void checkScriptLua(source)
        .then((msg) => (syntax = msg))
        .catch(() => (syntax = ''))
    }, 400)
  }

  onDestroy(() => {
    clearTimeout(checkTimer)
    editorDirty.set(false)
  })

  function setTrigger(id: string): void {
    input = { ...input, trigger: { type: id, params: {} }, permissions: withTriggerPermission(catalog, id, input.permissions) }
  }

  function setTriggerParam(name: string, value: unknown): void {
    input = { ...input, trigger: { ...input.trigger, params: { ...input.trigger.params, [name]: value } } }
  }

  function setTree(next: BlockTree): void {
    input = { ...input, blocks: serializeTree(next) }
  }

  async function save(): Promise<void> {
    busy = true
    try {
      const wasOn = script.enabled
      const saved = await saveScript(script.id, input)
      const left = blockProblems(saved)
      if (left > 0) {
        toastInfo($t('scripts.blocks.savedDraft').replace('{n}', String(left)))
      } else if (wasOn && !saved.enabled) {
        toastInfo($t('scripts.toast.needsApproval'))
      } else {
        toastSuccess($t('scripts.toast.saved'))
      }
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      busy = false
    }
  }

  // ticking a provider makes the bare "ai" an AI block declared redundant,
  // since any provider meets it.
  function setAIPermissions(next: string[]): void {
    const targeted = next.some((p) => aiTarget(p) !== '')
    input = { ...input, permissions: targeted ? next.filter((p) => p !== permCloud && p !== permLocal) : next }
  }

  async function test(): Promise<void> {
    busy = true
    try {
      await runTest(input, testOn === 'open' ? ($visibleMessageId ?? 0) : 0, ai && askModel, script.id)
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      busy = false
    }
  }

  async function remove(): Promise<void> {
    if (busy) {
      return
    }
    busy = true
    try {
      const ok = await askConfirm({
        title: $t('scripts.delete.title').replace('{name}', script.name),
        body: $t('scripts.delete.body'),
        confirmLabel: $t('scripts.delete'),
        danger: true,
      })
      if (ok) {
        await removeScript(script.id).catch((err) => toastError(errorMessage(err)))
      }
    } finally {
      busy = false
    }
  }

  async function convert(): Promise<void> {
    const ok = await askConfirm({
      title: $t('scripts.convert.title'),
      body: $t('scripts.convert.body'),
      confirmLabel: $t('scripts.convert'),
      danger: true,
    })
    if (!ok) {
      return
    }
    try {
      if (dirty) {
        await saveScript(script.id, input)
      }
      await convertToLua(script.id)
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  function openMore(e: MouseEvent): void {
    const at = (e.currentTarget as HTMLElement).getBoundingClientRect()
    openContextMenu(at.right, at.bottom, [
      { label: $t('scripts.export'), action: () => void exportToFile(script.id).catch((err) => toastError(errorMessage(err))) },
      { label: $t('scripts.delete'), danger: true, action: () => void remove() },
    ])
  }

  async function allow(fn: string, on: boolean): Promise<void> {
    await setAllowUnasked(script.id, fn, on).catch((err) => toastError(errorMessage(err)))
  }

  // a block that reaches the web declares "net" without a host; this shows
  // the host field and puts the caret in it.
  async function addHost(): Promise<void> {
    if (!input.permissions.includes('net')) {
      input = { ...input, permissions: [...input.permissions, 'net'] }
    }
    advancedOpen = true
    await tick()
    const field = document.getElementById('net-host')
    field?.scrollIntoView({ block: 'center' })
    field?.focus()
  }
</script>

<section class="editor" aria-label={$t('scripts.editor')}>
  <header class="bar">
    <input class="cal-field name" aria-label={$t('scripts.name')} bind:value={input.name} />
    <ToggleSwitch
      label={$t(script.enabled ? 'scripts.switchOff' : 'scripts.switchOn').replace('{name}', script.name)}
      checked={script.enabled}
      on:change={(e) => void switchScript(script, e.detail)}
    />
    <div class="actions">
      {#if takesMessage}
        <Select
          ariaLabel={$t('scripts.test.on')}
          value={testOn}
          items={[
            { value: 'sample', label: $t('scripts.test.sample') },
            { value: 'open', label: $t('scripts.test.open'), disabled: $visibleMessageId === null },
          ]}
          on:change={(e) => (testOn = e.detail === 'open' ? 'open' : 'sample')}
        />
      {/if}
      {#if ai}<AiTestToggle bind:checked={askModel} />{/if}
      <button type="button" class="cal-btn" title={$t('scripts.test.hint')} disabled={busy} on:click={() => void test()}>{$t('scripts.test.run')}</button>
      {#if script.trigger.type === 'manual'}
        <span title={runNowWhy}>
          <button type="button" class="cal-btn" disabled={busy || runNowWhy !== ''} on:click={() => void runNow(script, takesMessage ? ($visibleMessageId ?? 0) : 0)}>{$t('scripts.runNow')}</button>
        </span>
      {/if}
      {#if problems > 0}<span class="draft" title={$t('scripts.blocks.draftHint')}>{$t('scripts.blocks.draft')}</span>{/if}
      {#if dirty}<span class="unsaved">{$t('scripts.unsaved')}</span>{/if}
      <button type="button" class="cal-btn primary" disabled={busy || !dirty} on:click={() => void save()}>{$t(problems > 0 ? 'scripts.saveDraft' : 'scripts.save')}</button>
      <button type="button" class="cal-icon" aria-label={$t('scripts.more')} aria-haspopup="menu" on:click={openMore}>
        <IconDots size={16} />
      </button>
    </div>
  </header>

  <div class="scroll">
    {#if script.origin === 'import'}
      <p class="notice">{$t(`scripts.origin.${script.origin}.notice`)}</p>
    {/if}
    <AssistantReview {script} />
    <LibraryNote {script} />

    <input class="cal-field" aria-label={$t('scripts.description')} placeholder={$t('scripts.description')} bind:value={input.description} />

    <fieldset class="group">
      <legend>{$t('scripts.trigger')}</legend>
      <Select ariaLabel={$t('scripts.trigger')} value={input.trigger.type} items={triggerItems} on:change={(e) => setTrigger(e.detail)} />
      {#if trigger}
        <p class="hint">{entryDescription($t, trigger)}</p>
        {#if trigger.params.length > 0}
          <div class="params">
            {#each trigger.params as p (p.name)}
              <ParamField param={p} value={input.trigger.params[p.name]} on:change={(e) => setTriggerParam(p.name, e.detail)} />
            {/each}
          </div>
        {/if}
      {/if}
    </fieldset>

    <fieldset class="group code">
      <legend>{$t(input.kind === 'lua' ? 'scripts.code' : 'scripts.blocks')}</legend>
      {#if input.kind === 'lua'}
        <LuaWorkbench label={$t('scripts.code')} content={input.source} {catalog} {assist} {marks} on:change={(e) => (input = { ...input, source: e.detail })} />
        {#if syntax}<p class="error">{syntax}</p>{/if}
        <Live text={syntax} />
      {:else if tree}
        <div class="blocks">
          <BlockEditor
            {tree}
            {catalog}
            trigger={input.trigger.type}
            settings={input.settingsSchema}
            on:change={(e) => setTree(e.detail)}
            on:permissions={(e) => (blockPerms = e.detail)}
            on:convert={() => void convert()}
            on:addhost={() => void addHost()}
            declared={input.permissions}
          />
        </div>
      {/if}
    </fieldset>

    <fieldset class="group">
      <legend>{$t('scripts.result')}</legend>
      <Live text={testText} />
      {#if $testRun}
        <p class="result {$testRun.status}">{testText}</p>
        {#if $testRun.error && errorPlace($testRun, $t)}
          <p class="error-at">{$t('scripts.error.at').replace('{place}', errorPlace($testRun, $t))}</p>
        {/if}
        <RunSteps steps={$testRun.steps} />
      {/if}
      <div class="runs-head">
        <span class="label">{$t('scripts.runs.latest')}</span>
        {#if !showAllRuns && scriptRuns.length > runsShown}
          <button type="button" class="cal-btn" on:click={() => (showAllRuns = true)}>{$t('scripts.runs.showAll').replace('{n}', String(scriptRuns.length))}</button>
        {/if}
        {#if scriptRuns.length > 0}
          <button type="button" class="cal-btn" on:click={() => void clearRuns(script.id, script.name)}>{$t('scripts.log.clearOf').replace('{name}', script.name)}</button>
        {/if}
      </div>
      {#if scriptRuns.length === 0}
        <p class="hint">{$t('scripts.log.empty')}</p>
      {:else}
        <div class="runs"><RunRows runs={showAllRuns ? scriptRuns : scriptRuns.slice(0, runsShown)} /></div>
      {/if}
    </fieldset>

    <details class="advanced" bind:open={advancedOpen}>
      <summary>
        {$t('scripts.advanced')}
        {#if missing.length > 0}<span class="draft">{$t('scripts.advanced.missing').replace('{n}', String(missing.length))}</span>{/if}
      </summary>

      <fieldset class="group">
        <legend>{$t('scripts.permissions')}</legend>
        {#if missing.length > 0}
          <p class="hint">
            {$t('scripts.perm.blocksNeed').replace('{list}', missing.join(', '))}
            <button type="button" class="cal-btn" on:click={() => (input = { ...input, permissions: [...input.permissions, ...missing] })}>{$t('scripts.perm.add')}</button>
          </p>
        {/if}
        <PermissionList {catalog} declared={input.permissions} needed={blockPerms ?? []} editable locked={trigger?.permission ?? ''} on:change={(e) => (input = { ...input, permissions: e.detail })} />
        {#if input.permissions.some((p) => p === 'net' || p.startsWith('net:'))}<NetHosts declared={input.permissions} on:change={(e) => (input = { ...input, permissions: e.detail })} />{/if}
        {#if ai}<AiAccess declared={input.permissions} on:change={(e) => setAIPermissions(e.detail)} />{/if}
        {#if ai || usesAI(script.permissions)}
          {#key script.id}<AiScriptOptions scriptId={script.id} />{/key}
        {/if}
        {#if script.permissions.some((p) => p.startsWith('files.'))}<ScriptFolder scriptId={script.id} />{/if}
      </fieldset>

      {#if risky.length > 0}
        <fieldset class="group">
          <legend>{$t('scripts.allowUnasked')}</legend>
          <ul class="unasked">
            {#each risky as fn (fn)}
              <li>
                <ToggleSwitch label={fn} checked={script.allowUnasked.includes(fn)} on:change={(e) => void allow(fn, e.detail)} />
                <code>{fn}</code>
              </li>
            {/each}
          </ul>
        </fieldset>
      {/if}

      {#if input.trigger.type === 'mail.arrived'}
        <fieldset class="group">
          <legend>{$t('scripts.catchUp')}</legend>
          <div class="params">
            <div class="field">
              <Select ariaLabel={$t('scripts.catchUp')} value={input.catchUp} items={catchUpItems} on:change={(e) => (input = { ...input, catchUp: e.detail as ScriptInput['catchUp'] })} />
            </div>
            {#if input.catchUp !== 'live'}
              <div class="field">
                <label class="label" for="catch-up-cap">{$t('scripts.catchUpCap')}</label>
                <input id="catch-up-cap" class="cal-field" type="number" min="1" max="1000" bind:value={input.catchUpCap} />
              </div>
            {/if}
          </div>
        </fieldset>
      {/if}

      <fieldset class="group">
        <legend>{$t('scripts.settings')}</legend>
        {#if input.kind === 'blocks'}
          <p class="hint">{$t('scripts.settings.declareBlocks')}</p>
          <SettingsSchemaEditor schema={input.settingsSchema} {catalog} on:change={(e) => (input = { ...input, settingsSchema: e.detail })} />
        {:else}
          <p class="hint">{$t('scripts.settings.declareLua')}</p>
        {/if}
        {#if dirty && JSON.stringify(input.settingsSchema) !== JSON.stringify(script.settingsSchema)}
          <p class="hint">{$t('scripts.settings.saveFirst')}</p>
        {:else}
          <SettingsForm {script} />
        {/if}
      </fieldset>

      <fieldset class="group">
        <legend>{$t('scripts.place')}</legend>
        <PlacementEditor {script} {catalog} />
      </fieldset>
    </details>
  </div>
</section>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--surface-base);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: calc(var(--control-height) + 2 * var(--space-3));
    padding: var(--space-3) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-default);
  }

  .name {
    flex: 1;
    min-width: 0;
    font-weight: var(--fw-medium);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-1);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--pane-pad);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: none;
  }

  legend {
    padding: 0;
    margin-bottom: var(--space-2);
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .params {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--control-height) * 6), 1fr));
    gap: var(--space-3);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .label {
    font-size: var(--fz-meta);
    color: var(--text-secondary);
  }

  .hint {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-inline-start: 2px solid var(--warning);
    background: var(--warning-bg);
    font-size: var(--fz-label);
  }

  .blocks {
    display: flex;
    flex-direction: column;
    min-height: calc(var(--control-height) * 4);
    padding: var(--space-3);
    border: var(--hairline) dashed var(--border-default);
    border-radius: var(--radius-control);
  }

  .error {
    margin: 0;
    font-size: var(--fz-meta);
    color: var(--danger);
  }

  .unasked {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .unasked li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fz-meta);
  }

  .unasked code {
    font-family: var(--font-mono);
  }

  .result {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--success);
  }

  .result.error,
  .result.denied,
  .result.timeout,
  .result.limit {
    color: var(--danger);
  }

  .result.cancelled {
    color: var(--text-secondary);
  }

  .advanced {
    padding-top: var(--space-2);
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .advanced > :global(fieldset) {
    margin-top: var(--space-4);
  }

  .advanced > summary {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
    cursor: var(--cursor-action);
  }

  .advanced > summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .runs-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .runs-head .label {
    flex: 1;
  }

  .runs {
    margin: 0 calc(-1 * var(--pane-pad));
    border-top: var(--hairline) solid var(--border-subtle);
  }

  .error-at {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fz-meta);
    color: var(--danger);
  }

  .unsaved {
    align-self: center;
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }

  .draft {
    align-self: center;
    padding: 0 var(--space-1);
    border: var(--hairline) solid var(--warning);
    border-radius: var(--radius-control);
    font-size: var(--fz-meta);
    line-height: var(--chip-height);
    color: var(--warning);
  }
</style>
