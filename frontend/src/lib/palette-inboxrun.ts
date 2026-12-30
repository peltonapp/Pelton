// palette-inboxrun.ts puts the inbox run into the command palette of the new
// design.

import { get } from 'svelte/store'
import { IconCards } from '@tabler/icons-svelte'
import { registerPaletteSource } from './palettesources'
import { shortcutLabel } from './i18n'
import { bindings } from '../stores/shortcuts'
import { prefs } from '../stores/prefs'
import { openInboxRun } from '../stores/inboxrun'

registerPaletteSource('inboxrun', (t) => {
  if (get(prefs).design === 'classic') {
    return []
  }
  const combo = get(bindings)['inbox-run'] ?? ''
  return [
    {
      id: 'inboxrun:open',
      group: 'action',
      label: t('inboxRun.entry.open'),
      keywords: t('inboxRun.entry.keywords'),
      hint: combo ? shortcutLabel(combo) : '',
      icon: IconCards,
      run: () => openInboxRun(),
    },
  ]
})
