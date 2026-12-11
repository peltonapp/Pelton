// nav.ts is the phone interface's navigation: a stack of layers over the
// message list. The list is always at the bottom and is not a layer; the
// reader, the mailbox drawer, a running search and the composer stack on top
// of it. Every layer opened also gets a browser history entry, so the system
// back gesture or button (Android) closes the top layer the same way the back
// button on screen does.

import { get, writable, type Readable } from 'svelte/store'

/** One thing stacked over the message list. */
export type Layer = 'reader' | 'drawer' | 'search' | 'compose' | 'settings' | 'settingsPage' | 'pick' | 'run'

/** pushLayer puts a layer on top. One already open moves to the top instead of opening twice. */
export function pushLayer(stack: readonly Layer[], layer: Layer): Layer[] {
  return [...stack.filter((l) => l !== layer), layer]
}

/** popLayer drops the top layer. */
export function popLayer(stack: readonly Layer[]): Layer[] {
  return stack.slice(0, -1)
}

/** withoutLayer drops one layer wherever it sits, leaving the others in order. */
export function withoutLayer(stack: readonly Layer[], layer: Layer): Layer[] {
  return stack.filter((l) => l !== layer)
}

/** topLayer is the layer on top, or null when the list is all there is. */
export function topLayer(stack: readonly Layer[]): Layer | null {
  return stack.length > 0 ? stack[stack.length - 1] : null
}

const stack = writable<Layer[]>([])

/** The open layers, bottom first. */
export const layers: Readable<Layer[]> = { subscribe: stack.subscribe }

// the history entries this module pushed and has not seen popped yet, and the
// pops it caused itself, which the popstate handler must not act on again.
let entries = 0
let ownPops = 0

/** openLayer shows a layer on top of the others. */
export function openLayer(layer: Layer): void {
  const before = get(stack)
  if (topLayer(before) === layer) {
    return
  }
  stack.set(pushLayer(before, layer))
  if (!before.includes(layer)) {
    entries++
    history.pushState({ peltonLayer: layer }, '')
  }
}

/**
 * closeLayer takes a layer away, whether it is on top or not, when something
 * other than a back gesture closed it (an archived message, a sent mail). Its
 * history entry is consumed so a later back does not land on nothing.
 */
export function closeLayer(layer: Layer): void {
  const before = get(stack)
  if (!before.includes(layer)) {
    return
  }
  stack.set(withoutLayer(before, layer))
  if (entries > 0) {
    entries--
    ownPops++
    history.back()
  }
}

/**
 * watchHistory makes the system back close the top layer. onBack is asked
 * first and may keep the layer open, for a composer that wants to confirm
 * before it closes; the history entry then comes back. Returns the cleanup.
 */
export function watchHistory(onBack: (layer: Layer) => boolean): () => void {
  const handler = (): void => {
    if (ownPops > 0) {
      ownPops--
      return
    }
    const top = topLayer(get(stack))
    if (!top) {
      return
    }
    entries = Math.max(0, entries - 1)
    if (!onBack(top)) {
      entries++
      history.pushState({ peltonLayer: top }, '')
      return
    }
    stack.set(popLayer(get(stack)))
  }
  window.addEventListener('popstate', handler)
  return () => window.removeEventListener('popstate', handler)
}

/** resetNav empties the stack, for tests. */
export function resetNav(): void {
  stack.set([])
  entries = 0
  ownPops = 0
}
