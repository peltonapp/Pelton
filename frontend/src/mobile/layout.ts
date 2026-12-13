// layout.ts picks how the phone interface lays out for the screen it has: one
// screen at a time on a phone, the list and the reader side by side on a
// tablet or a phone wide enough in landscape, and the mailboxes as a sidebar
// beside them on the widest screens. The components are the same in each.

import { readable, type Readable } from 'svelte/store'

/** The three layouts: one screen, list and reader, mailboxes and list and reader. */
export type PhoneLayout = 'stack' | 'split' | 'full'

/** From this width the list and the reader share the screen, in CSS px. */
export const splitFrom = 768

/** From this width the mailboxes stay beside them, in CSS px. */
export const fullFrom = 1100

/** layoutFor is the layout for a screen width. */
export function layoutFor(width: number): PhoneLayout {
  if (width >= fullFrom) {
    return 'full'
  }
  return width >= splitFrom ? 'split' : 'stack'
}

/** The layout for the window as it is now, following rotation and resizing. */
export const phoneLayout: Readable<PhoneLayout> = readable<PhoneLayout>('stack', (set) => {
  if (typeof window === 'undefined') {
    return
  }
  const update = (): void => set(layoutFor(window.innerWidth))
  update()
  window.addEventListener('resize', update)
  return () => window.removeEventListener('resize', update)
})
