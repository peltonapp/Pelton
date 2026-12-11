// drag.ts lets a sheet be pulled down, or the drawer pushed back to the left,
// to put it away. The element follows the finger; let go past a third of its
// size (or with a flick) and it leaves, otherwise it springs back.

import { backDragDone, dragAxis, phoneDuration } from './gesture'

/** Which way the element leaves. */
export type DismissDirection = 'down' | 'left'

/** What dragDismiss needs. */
export interface DragDismissOptions {
  direction: DismissDirection
  onDismiss: () => void
  /** Off for an element that stays, as the mailboxes beside the list on the widest screens. */
  enabled?: boolean
  /** Another element a drag may start on, as the dimmed list beside the drawer. */
  also?: HTMLElement | null
}

/** dismissShift is how far a drag of (dx, dy) moves an element that leaves the given way: never the other way. */
export function dismissShift(direction: DismissDirection, dx: number, dy: number): number {
  return direction === 'down' ? Math.max(0, dy) : Math.max(0, -dx)
}

/** dragDismiss makes an element follow a drag in its leaving direction and leave when let go far enough. */
export function dragDismiss(node: HTMLElement, options: DragDismissOptions): { update: (next: DragDismissOptions) => void; destroy: () => void } {
  let current = options
  let pointer: number | null = null
  let startX = 0
  let startY = 0
  let startTime = 0
  let engaged = false
  let shift = 0

  const place = (px: number, animate: boolean): void => {
    shift = px
    node.style.transition = animate ? `transform ${phoneDuration(260)}ms var(--ease-spring)` : 'none'
    const axis = current.direction === 'down' ? 'Y' : 'X'
    const sign = current.direction === 'down' ? 1 : -1
    node.style.transform = px > 0 ? `translate${axis}(${sign * px}px)` : ''
  }

  const down = (event: PointerEvent): void => {
    if (current.enabled === false || (event.pointerType === 'mouse' && event.button !== 0)) {
      return
    }
    // a scrolled list inside the sheet scrolls rather than pulls.
    const scroller = (event.target as HTMLElement | null)?.closest('[data-drag-scroll]')
    if (current.direction === 'down' && scroller && scroller.scrollTop > 0) {
      return
    }
    pointer = event.pointerId
    startX = event.clientX
    startY = event.clientY
    startTime = event.timeStamp
    engaged = false
  }

  const move = (event: PointerEvent): void => {
    if (event.pointerId !== pointer) {
      return
    }
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (!engaged) {
      const axis = dragAxis(dx, dy)
      if (axis === null) {
        return
      }
      const along = current.direction === 'down' ? axis === 'y' && dy > 0 : axis === 'x' && dx < 0
      if (!along) {
        pointer = null
        return
      }
      engaged = true
      ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
    }
    place(dismissShift(current.direction, dx, dy), false)
  }

  const up = (event: PointerEvent): void => {
    if (event.pointerId !== pointer) {
      return
    }
    pointer = null
    if (!engaged) {
      return
    }
    const size = current.direction === 'down' ? node.offsetHeight : node.offsetWidth
    const velocity = shift / Math.max(1, event.timeStamp - startTime)
    if (backDragDone(shift, size, velocity)) {
      place(size, true)
      setTimeout(() => current.onDismiss(), phoneDuration(170))
      return
    }
    place(0, true)
  }

  const cancel = (): void => {
    if (pointer !== null) {
      pointer = null
      place(0, true)
    }
  }

  // a drag that moved the element must not also count as a tap on what is under the finger.
  const click = (event: MouseEvent): void => {
    if (engaged) {
      engaged = false
      event.stopPropagation()
      event.preventDefault()
    }
  }

  const listen = (el: HTMLElement): void => {
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    el.addEventListener('click', click, true)
  }
  const unlisten = (el: HTMLElement): void => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', cancel)
    el.removeEventListener('click', click, true)
  }

  listen(node)
  let also = options.also ?? null
  if (also) {
    listen(also)
  }
  return {
    update(next) {
      current = next
      const wanted = next.also ?? null
      if (wanted !== also) {
        if (also) {
          unlisten(also)
        }
        also = wanted
        if (also) {
          listen(also)
        }
      }
    },
    destroy() {
      unlisten(node)
      if (also) {
        unlisten(also)
      }
    },
  }
}
