<script lang="ts">
  // shows its content only once it has been mounted for delay milliseconds, so
  // a wait that ends quickly shows nothing instead of a flash of loader.
  import { onDestroy, onMount } from 'svelte'

  /** How long to wait before the content shows, in milliseconds. */
  export let delay = 500

  let shown = false
  let timer: ReturnType<typeof setTimeout> | undefined

  onMount(() => {
    timer = setTimeout(() => (shown = true), delay)
  })
  onDestroy(() => clearTimeout(timer))
</script>

{#if shown}
  <slot />
{/if}
