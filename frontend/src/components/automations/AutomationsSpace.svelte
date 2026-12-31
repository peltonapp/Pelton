<script lang="ts">
  // the Automations space: scripts and libraries on the left, the open script,
  // library or the template gallery in the middle and the run log on the
  // right. a script file dropped on it opens the import dialog; "new"
  // (compose) makes a script.
  import { onDestroy, onMount } from 'svelte'
  import pickIcon from '@phosphor-icons/core/assets/duotone/cursor-click-duotone.svg?raw'
  import errorIcon from '@phosphor-icons/core/assets/duotone/warning-circle-duotone.svg?raw'
  import EmptyState from '../common/EmptyState.svelte'
  import Spinner from '../common/Spinner.svelte'
  import ScriptList from './ScriptList.svelte'
  import ScriptEditor from './ScriptEditor.svelte'
  import LibraryEditor from './LibraryEditor.svelte'
  import TemplateGallery from './TemplateGallery.svelte'
  import RunLog from './RunLog.svelte'
  import ApproveDialog from './ApproveDialog.svelte'
  import LibraryReviewDialog from './LibraryReviewDialog.svelte'
  import { t } from '../../lib/i18n'
  import { newInput, type ScriptKind } from '../../lib/scripting'
  import { registerSpaceActions } from '../../stores/space'
  import { openContextMenu } from '../../stores/contextmenu'
  import {
    approvalFor,
    approveAndEnable,
    catalog,
    confirmLeave,
    createLibrary,
    createScript,
    galleryOpen,
    libraries,
    libraryReview,
    loadCatalog,
    loadLibraries,
    loadRuns,
    loadScripts,
    pickImport,
    selectedLibrary,
    selectedScript,
  } from '../../stores/scripts'
  import { errorMessage, toastError } from '../../stores/toast'

  let width = 0
  let narrowAt = 0
  let failed = ''
  let stopActions: (() => void) | null = null
  let space: HTMLElement | undefined

  onMount(async () => {
    narrowAt = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--automation-narrow')) || 0
    stopActions = registerSpaceActions('automations', { compose: askNew }, { compose: 'scripts.new' })
    await load()
  })

  onDestroy(() => stopActions?.())

  async function load(): Promise<void> {
    try {
      await Promise.all([loadCatalog(), loadScripts(), loadRuns(), loadLibraries()])
      failed = ''
    } catch (err) {
      failed = errorMessage(err)
    }
  }

  // the one menu every "new" entry point opens, under the list's New button.
  function askNew(): void {
    const at = space?.querySelector('[data-new-automation]')?.getBoundingClientRect()
    openContextMenu(at?.left ?? 0, at?.bottom ?? 0, [
      { label: $t('scripts.new.blocks'), hint: $t('scripts.new.blocksHint'), action: () => void create('blocks') },
      { label: $t('scripts.new.lua'), hint: $t('scripts.new.luaHint'), action: () => void create('lua') },
    ])
  }

  async function create(kind: ScriptKind): Promise<void> {
    if (!(await confirmLeave())) {
      return
    }
    try {
      await createScript(newInput(kind, $t(kind === 'lua' ? 'scripts.untitledLua' : 'scripts.untitledBlocks')))
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  async function newLibrary(): Promise<void> {
    const taken = new Set($libraries.map((l) => l.name))
    let name = 'helpers'
    for (let n = 2; taken.has(name); n++) {
      name = `helpers_${n}`
    }
    try {
      await createLibrary({ name, description: '', source: '-- functions other scripts load with require\nlocal M = {}\n\nreturn M\n' })
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  let approving = false

  async function approve(): Promise<void> {
    const s = $approvalFor
    if (!s || approving) {
      return
    }
    approving = true
    try {
      await approveAndEnable(s)
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      approving = false
    }
  }
</script>

<section class="space" class:narrow={width > 0 && width < narrowAt} aria-label={$t('space.automations')} data-file-drop-target="automations" bind:clientWidth={width} bind:this={space}>
  {#if failed}
    <EmptyState kind="error" icon={errorIcon} title={$t('scripts.unavailable')} detail={failed} actionLabel={$t('common.errorState.retry')} onAction={() => void load()} />
  {:else if !$catalog}
    <div class="loading"><Spinner /></div>
  {:else}
    <div class="panes">
      <ScriptList on:new={askNew} on:import={() => void pickImport().catch((err) => toastError(errorMessage(err)))} on:library={() => void newLibrary()} />
      {#if $selectedScript}
        <ScriptEditor script={$selectedScript} catalog={$catalog} />
      {:else if $selectedLibrary}
        <LibraryEditor library={$selectedLibrary} catalog={$catalog} />
      {:else if $galleryOpen}
        <TemplateGallery catalog={$catalog} />
      {:else}
        <div class="placeholder">
          <EmptyState icon={pickIcon} title={$t('scripts.pick.title')} detail={$t('scripts.pick.detail')} />
        </div>
      {/if}
      <RunLog />
    </div>
    {#if $approvalFor}
      <ApproveDialog script={$approvalFor} catalog={$catalog} on:close={() => approvalFor.set(null)} on:approve={() => void approve()} />
    {:else if $libraryReview}
      <LibraryReviewDialog review={$libraryReview} catalog={$catalog} on:close={() => libraryReview.set(null)} />
    {/if}
  {/if}
</section>

<style>
  .space {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--surface-base);
    color: var(--text-primary);
  }

  .panes {
    flex: 1;
    display: grid;
    grid-template-columns: var(--automation-list-width) minmax(0, 1fr) var(--automation-log-width);
    min-height: 0;
  }

  .narrow .panes {
    grid-template-columns: var(--automation-list-width) minmax(0, 1fr);
  }

  .narrow .panes > :global(:last-child) {
    display: none;
  }

  .placeholder {
    display: flex;
    min-width: 0;
    min-height: 0;
  }

  .loading {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .space:global(.file-drop-target-active) {
    outline: 2px dashed var(--accent);
    outline-offset: calc(-1 * var(--space-2));
  }
</style>
