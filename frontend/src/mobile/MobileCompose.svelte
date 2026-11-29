<script lang="ts">
  // the phone's composer: the desktop's composer in its phone layout, as a
  // sheet over everything else. It closes itself through the compose store
  // once the mail is sent, saved or discarded.
  import { fly } from 'svelte/transition'
  import { loadComposer } from '../lib/lazyload'
  import type { ComposeSession } from '../stores/compose'
  import { phoneDuration } from './gesture'
  import { haptic } from './native'

  /** The compose session the sheet edits. */
  export let session: ComposeSession
</script>

<div class="sheet" transition:fly={{ y: 600, opacity: 1, duration: phoneDuration(260) }}>
  {#await loadComposer() then m}
    {#key session.id}
      <svelte:component this={m.default} {session} layout="phone" mainWindow on:sent={() => haptic('success')} />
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
  }

  .sheet > :global(.composer) {
    flex: 1;
  }
</style>
