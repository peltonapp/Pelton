import { afterEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import Select from '../components/common/Select.svelte'
import PickHost from './PickHost.test.svelte'
import MobilePick from './MobilePick.svelte'
import { closePick, pick, pickContext, type PickRequest } from './pick'
import { resetNav } from './nav'

vi.mock('./native', () => ({ haptic: vi.fn() }))

// jsdom has no web animations, which the page transition runs on.
Element.prototype.animate ??= function () {
  const animation = { onfinish: null as (() => void) | null, cancel() {}, finished: Promise.resolve() }
  queueMicrotask(() => animation.onfinish?.())
  return animation as unknown as Animation
}

const items = [
  { value: 'a', label: 'Alpha' },
  { label: 'Group', options: [{ value: 'b', label: 'Beta', detail: 'second line' }] },
]

afterEach(() => {
  closePick()
  resetNav()
})

describe('Select on the phone', () => {
  it('shows the value and opens the pick page instead of a popup', async () => {
    render(Select, { props: { value: 'a', items, ariaLabel: 'Letter' }, context: new Map([[pickContext, true]]) })

    await userEvent.click(screen.getByRole('button', { name: 'Letter' }))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(get(pick)?.title).toBe('Letter')
    expect(get(pick)?.value).toBe('a')
  })

  it('calls the change handler when the pick page chooses an option', async () => {
    const onChange = vi.fn()
    render(PickHost, { props: { onChange, items } })

    await userEvent.click(screen.getByRole('button', { name: 'Letter' }))
    const request = get(pick) as PickRequest
    request.onPick('b')

    expect(onChange).toHaveBeenCalledWith('b')
  })
})

describe('MobilePick', () => {
  it('lists options with a detail line, marks the chosen one and picks on tap', async () => {
    const onPick = vi.fn()
    const request = { title: 'Letter', items, value: 'a', searchable: false, onPick }
    render(MobilePick, { props: { request, backLabel: 'Settings' } })

    expect(screen.getByText('Group')).toBeInTheDocument()
    expect(screen.getByText('second line')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Alpha/ })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: /Beta/ }))
    expect(onPick).toHaveBeenCalledWith('b')
  })

  it('filters by the search field', async () => {
    const request = { title: 'Letter', items, value: 'a', searchable: true, onPick: vi.fn() }
    render(MobilePick, { props: { request, backLabel: 'Settings' } })

    await userEvent.type(screen.getByRole('searchbox'), 'bet')

    expect(screen.queryByRole('button', { name: /Alpha/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Beta/ })).toBeInTheDocument()
  })
})
