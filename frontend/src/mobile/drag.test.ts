import { describe, expect, it, vi } from 'vitest'
import { fireEvent } from '@testing-library/svelte'
import { dismissShift, dragDismiss } from './drag'

describe('dismissShift', () => {
  it('moves only the way the element leaves', () => {
    expect(dismissShift('down', 5, 40)).toBe(40)
    expect(dismissShift('down', 5, -40)).toBe(0)
    expect(dismissShift('left', -60, 3)).toBe(60)
    expect(dismissShift('left', 60, 3)).toBe(0)
  })
})

function sheet(): HTMLElement {
  const el = document.createElement('div')
  Object.defineProperty(el, 'offsetHeight', { value: 300 })
  Object.defineProperty(el, 'offsetWidth', { value: 300 })
  document.body.appendChild(el)
  return el
}

describe('dragDismiss', () => {
  it('dismisses a sheet pulled down far enough', () => {
    vi.useFakeTimers()
    const el = sheet()
    const onDismiss = vi.fn()
    const action = dragDismiss(el, { direction: 'down', onDismiss })
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100, pointerType: 'touch' })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 101, clientY: 150, pointerType: 'touch' })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 101, clientY: 260, pointerType: 'touch' })
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 101, clientY: 260, pointerType: 'touch', timeStamp: 10000 })
    vi.runAllTimers()
    expect(onDismiss).toHaveBeenCalledTimes(1)
    action.destroy()
    vi.useRealTimers()
  })

  it('springs back from a short pull and ignores sideways drags', () => {
    const el = sheet()
    const onDismiss = vi.fn()
    const action = dragDismiss(el, { direction: 'down', onDismiss })
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100, pointerType: 'touch' })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 160, clientY: 102, pointerType: 'touch' })
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 160, clientY: 102, pointerType: 'touch' })
    expect(onDismiss).not.toHaveBeenCalled()
    expect(el.style.transform).toBe('')
    action.destroy()
  })
})
