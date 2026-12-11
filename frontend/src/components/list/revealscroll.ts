// revealscroll.ts works out how far a scrolling pane has to move so one row in
// it is fully in view, with some room to spare on the side it moved toward.

/**
 * revealOffset returns the scroll offset that shows the row spanning top to
 * bottom (in the pane's content coordinates) with margin to spare, moving as
 * little as it can: a row already in view keeps the current offset. The
 * margin shrinks when the row and its margins would not fit, and a row taller
 * than the pane is aligned to its top.
 */
export function revealOffset(top: number, bottom: number, scrollTop: number, viewHeight: number, margin: number): number {
  const height = bottom - top
  if (height >= viewHeight) {
    return Math.max(0, top)
  }
  const room = Math.max(0, Math.min(margin, (viewHeight - height) / 2))
  if (top - room < scrollTop) {
    return Math.max(0, top - room)
  }
  if (bottom + room > scrollTop + viewHeight) {
    return bottom + room - viewHeight
  }
  return scrollTop
}
