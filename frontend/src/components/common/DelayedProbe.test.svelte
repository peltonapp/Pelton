<script lang="ts">
  import Delayed from './Delayed.svelte'

  export let delay = 500
</script>

<Delayed {delay}><p>waiting</p></Delayed>
