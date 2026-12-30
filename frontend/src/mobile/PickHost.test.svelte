<script lang="ts">
  import { setContext } from 'svelte'
  import Select from '../components/common/Select.svelte'
  import { pickContext } from './pick'
  import type { SelectItem } from '../lib/selectnav'

  export let onChange: (value: string) => void
  export let items: SelectItem[]

  setContext(pickContext, true)
  let value = 'a'
</script>

<Select {value} {items} ariaLabel="Letter" on:change={(e) => onChange(e.detail)} />
