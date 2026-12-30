<script lang="ts">
  // the phone's composer: the desktop's composer in its phone layout, as a
  // sheet over everything else. It closes itself through the compose store
  // once the mail is sent, saved or discarded.
  import { fly } from 'svelte/transition'
  import { cubicIn, cubicOut } from 'svelte/easing'
  import { loadComposer } from '../lib/lazyload'
  import type { ComposeSession } from '../stores/compose'
  import { phoneDuration } from './gesture'
  import { haptic } from './native'
  import { composeFormatShown } from './composeformat'

  /** The compose session the sheet edits. */
  export let session: ComposeSession

  let sheet: HTMLDivElement

  // the keyboard leaves as the sheet does and the screen grows under it; the
  // sheet keeps the size it had, so the composer is not laid out again on its way down.
  function freeze(): void {
    sheet.style.height = `${sheet.offsetHeight}px`
    sheet.style.bottom = 'auto'
    sheet.style.pointerEvents = 'none'
  }
</script>

<div
  class="sheet"
  bind:this={sheet}
  in:fly={{ y: '100%', opacity: 1, duration: phoneDuration(300), easing: cubicOut }}
  out:fly={{ y: '100%', opacity: 1, duration: phoneDuration(240), easing: cubicIn }}
  on:outrostart={freeze}
>
  {#await loadComposer() then m}
    {#key session.id}
      <svelte:component this={m.default} {session} layout="phone" mainWindow phoneFormat={$composeFormatShown} on:sent={() => haptic('success')} />
    {/key}
  {/await}
</div>

<style>
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    background: var(--surface-raised);
    will-change: transform;
    contain: layout paint;
  }

  .sheet > :global(.composer) {
    flex: 1;
  }
</style>
