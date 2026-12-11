import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import MobileRow from './MobileRow.svelte'
import { messageDetail } from '../test/fixtures'
import type { MessageSummary } from '../lib/types'

function renderRow(patch: Partial<MessageSummary> = {}, props: Record<string, unknown> = {}) {
  const events = { open: vi.fn(), delete: vi.fn(), toggleRead: vi.fn(), more: vi.fn() }
  const message = messageDetail({ subject: 'Q4 potato numbers', fromName: 'Marina Tuber', fromAddress: 'marina@example.com', snippet: 'Yields are up', ...patch })
  render(MobileRow, { props: { message, ...props }, events })
  return events
}

function drag(row: HTMLElement, dx: number): void {
  fireEvent.pointerDown(row, { pointerId: 1, clientX: 300, clientY: 50, pointerType: 'touch' })
  fireEvent.pointerMove(row, { pointerId: 1, clientX: 300 + dx / 2, clientY: 51, pointerType: 'touch' })
  fireEvent.pointerMove(row, { pointerId: 1, clientX: 300 + dx, clientY: 51, pointerType: 'touch' })
  fireEvent.pointerUp(row, { pointerId: 1, clientX: 300 + dx, clientY: 51, pointerType: 'touch' })
}

describe('MobileRow', () => {
  afterEach(() => vi.useRealTimers())

  it('shows sender, subject and snippet', () => {
    renderRow()
    expect(screen.getByText('Marina Tuber')).toBeInTheDocument()
    expect(screen.getByText('Q4 potato numbers')).toBeInTheDocument()
    expect(screen.getByText('Yields are up')).toBeInTheDocument()
  })

  it('marks unread, flagged and attachments', () => {
    renderRow({ seen: false, flagged: true, hasAttachments: true })
    expect(screen.getByText('Unread')).toBeInTheDocument()
    expect(screen.getByTitle('Flagged')).toBeInTheDocument()
    expect(screen.getByTitle('Has attachments')).toBeInTheDocument()
  })

  it('leaves the marks out of a read, plain message', () => {
    renderRow({ seen: true, flagged: false, hasAttachments: false })
    expect(screen.queryByText('Unread')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Flagged')).not.toBeInTheDocument()
  })

  it('shows the size of a conversation', () => {
    renderRow({}, { threadCount: 3 })
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('opens on a tap', async () => {
    const events = renderRow()
    await userEvent.click(screen.getByRole('button'))
    expect(events.open).toHaveBeenCalledTimes(1)
  })

  it('deletes on a swipe left, without opening', () => {
    vi.useFakeTimers()
    const events = renderRow()
    const row = screen.getByRole('button')
    drag(row, -120)
    fireEvent.click(row)
    vi.runAllTimers()
    expect(events.delete).toHaveBeenCalledTimes(1)
    expect(events.open).not.toHaveBeenCalled()
  })

  it('snaps back from a short swipe left', () => {
    vi.useFakeTimers()
    const events = renderRow()
    drag(screen.getByRole('button'), -30)
    vi.runAllTimers()
    expect(events.delete).not.toHaveBeenCalled()
  })

  it('toggles read on a swipe right and stays', () => {
    vi.useFakeTimers()
    const events = renderRow()
    drag(screen.getByRole('button'), 120)
    vi.runAllTimers()
    expect(events.toggleRead).toHaveBeenCalledTimes(1)
    expect(events.delete).not.toHaveBeenCalled()
  })

  it('asks for its actions when held, and does not open', () => {
    vi.useFakeTimers()
    const events = renderRow()
    const row = screen.getByRole('button')
    fireEvent.pointerDown(row, { pointerId: 1, clientX: 100, clientY: 50, pointerType: 'touch' })
    vi.advanceTimersByTime(600)
    fireEvent.pointerUp(row, { pointerId: 1, clientX: 100, clientY: 50, pointerType: 'touch' })
    fireEvent.click(row)
    expect(events.more).toHaveBeenCalledTimes(1)
    expect(events.open).not.toHaveBeenCalled()
  })

  it('asks once when a long press also raises a context menu', () => {
    vi.useFakeTimers()
    const events = renderRow()
    const row = screen.getByRole('button')
    fireEvent.pointerDown(row, { pointerId: 1, clientX: 100, clientY: 50, pointerType: 'touch' })
    vi.advanceTimersByTime(600)
    fireEvent.contextMenu(row)
    expect(events.more).toHaveBeenCalledTimes(1)
  })

  it('does not count a scroll as a hold', () => {
    vi.useFakeTimers()
    const events = renderRow()
    const row = screen.getByRole('button')
    fireEvent.pointerDown(row, { pointerId: 1, clientX: 100, clientY: 50, pointerType: 'touch' })
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 101, clientY: 90, pointerType: 'touch' })
    vi.advanceTimersByTime(600)
    expect(events.more).not.toHaveBeenCalled()
  })

  it('does nothing on a swipe when swiping is off', () => {
    vi.useFakeTimers()
    const events = renderRow({}, { swipeable: false })
    drag(screen.getByRole('button'), -240)
    vi.runAllTimers()
    expect(events.delete).not.toHaveBeenCalled()
  })
})
