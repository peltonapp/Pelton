<script lang="ts" context="module">
  import { listSystemFonts } from '../../lib/api'

  // the installed fonts are read once for every font menu.
  let installed: Promise<string[]> | null = null

  function installedFonts(): Promise<string[]> {
    installed ??= listSystemFonts().catch(() => [])
    return installed
  }
</script>

<script lang="ts">
  // the fonts mail can be written in: none of its own, the ones nearly every
  // recipient has, then the ones installed on this computer.
  import { createEventDispatcher, onMount } from 'svelte'
  import Select from '../common/Select.svelte'
  import { composeFonts } from '../../lib/fonts'
  import { t } from '../../lib/i18n'
  import type { SelectItem } from '../../lib/selectnav'

  /** The chosen font key: '' for none, a composeFonts key or 'sys:<family>'. */
  export let value = ''
  export let ariaLabel: string
  let extraClass = ''
  export { extraClass as class }

  const dispatch = createEventDispatcher<{ change: string }>()

  let systemFonts: string[] = []
  onMount(() => {
    void installedFonts().then((fonts) => (systemFonts = fonts))
  })

  // a font named by the text but not installed here still has to be listed,
  // or the menu would show nothing as chosen.
  $: foreign = value.startsWith('sys:') && !systemFonts.includes(value.slice(4)) ? [value.slice(4)] : []

  $: items = [
    { value: '', label: $t('compose.font.default') },
    {
      label: $t('compose.font.groupCommon'),
      options: composeFonts.map((f) => ({ value: f.key, label: f.label ?? $t(f.labelKey ?? '') })),
    },
    ...(systemFonts.length + foreign.length > 0
      ? [
          {
            label: $t('settingsPanel.bodyFont.groupSystem'),
            options: [...foreign, ...systemFonts].map((family) => ({ value: `sys:${family}`, label: family })),
          },
        ]
      : []),
  ] as SelectItem[]
</script>

<Select {value} {items} {ariaLabel} class={extraClass} on:change={(e) => dispatch('change', e.detail)} />
