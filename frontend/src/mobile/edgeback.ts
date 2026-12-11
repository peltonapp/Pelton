// edgeback.ts is the swipe from the left edge that takes a pushed screen
// (the reader, a settings page) back to the one under it, as on iOS. The
// screen follows the finger and either slides away or springs back.

import { backDragDone, dragAxis, phoneDuration } from './gesture'
import { haptic } from './native'

/** How close to the left edge a drag has to start, in px. */
export const edgeWidth = 24

/** What the action needs: what going back does. */
export interface EdgeBackOptions {
  onBack: () => void
  /** Off where the screen is not pushed over another, as the reader beside the list on a tablet. */
  enabled?: boolean
}

/** edgeBack makes a full screen element follow a drag from the left edge and go back past a third of the way. */
export function edgeBack(node: HTMLElement, options: EdgeBackOptions): { update: (next: EdgeBackOptions) => void; destroy: () => void } {
  let current = options
  let pointer: number | null = null
  let startX = 0
  let startY = 0
  let startTime = 0
  let axis: 'x' | 'y' | null = null
  let shift = 0

  const move = (px: number, animate: boolean): void => {
    shift = px
    node.style.transition = animate ? `transform ${phoneDuration(170)}ms var(--ease-out)` : 'none'
    node.style.transform = px > 0 ? `translateX(${px}px)` : ''
  }

  const down = (event: PointerEvent): void => {
    if (current.enabled === false || event.pointerType === 'mouse' || event.clientX - node.getBoundingClientRect().left > edgeWidth) {
      return
    }
    pointer = event.pointerId
    startX = event.clientX
    startY = event.clientY
    startTime = event.timeStamp
    axis = null
  }

  const moveHandler = (event: PointerEvent): void => {
    if (event.pointerId !== pointer) {
      return
    }
    const dx = event.clientX - startX
    if (axis === null) {
      axis = dragAxis(dx, event.clientY - startY)
      if (axis === 'x') {
        node.setPointerCapture?.(event.pointerId)
      } else if (axis === 'y') {
        pointer = null
        return
      }
    }
    if (axis === 'x') {
      move(Math.max(0, dx), false)
    }
  }

  const up = (event: PointerEvent): void => {
    if (event.pointerId !== pointer) {
      return
    }
    pointer = null
    if (axis !== 'x') {
      return
    }
    const velocity = shift / Math.max(1, event.timeStamp - startTime)
    if (backDragDone(shift, node.offsetWidth, velocity)) {
      // the screen's own leaving transition carries on from where the finger let go.
      node.style.transition = 'none'
      haptic('light')
      current.onBack()
      return
    }
    move(0, true)
  }

  // a screen brought back while it was still leaving is the same element, and
  // must not stay where the drag left it. Svelte marks a leaving element inert.
  const shown = new MutationObserver(() => {
    if (!node.inert && shift > 0 && pointer === null) {
      move(0, false)
    }
  })
  shown.observe(node, { attributes: true, attributeFilter: ['inert'] })

  const cancel = (): void => {
    if (pointer !== null) {
      pointer = null
      move(0, true)
    }
  }

  node.addEventListener('pointerdown', down)
  node.addEventListener('pointermove', moveHandler)
  node.addEventListener('pointerup', up)
  node.addEventListener('pointercancel', cancel)
  return {
    update(next) {
      current = next
    },
    destroy() {
      shown.disconnect()
      node.removeEventListener('pointerdown', down)
      node.removeEventListener('pointermove', moveHandler)
      node.removeEventListener('pointerup', up)
      node.removeEventListener('pointercancel', cancel)
    },
  }
}
