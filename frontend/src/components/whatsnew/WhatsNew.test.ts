import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'

import WhatsNew from './WhatsNew.svelte'
import { whatsNewRelease } from '../../stores/whatsnew'
import { space } from '../../stores/space'
import { settingsRequest } from '../../stores/settingsnav'
import { historyOpen } from '../../stores/undohistory'
import { calendarView } from '../../stores/calendar'
import { releases } from '../../lib/whatsnew'
import { prefs } from '../../stores/prefs'

beforeEach(() => {
  prefs.update((p) => ({ ...p, reduceMotion: true }))
  whatsNewRelease.set(releases[0])
  space.set('mail')
  settingsRequest.set(null)
  historyOpen.set(false)
  calendarView.set('week')
})

describe("what's new", () => {
  it('shows the version, the count, the highlights and the groups', () => {
    render(WhatsNew)
    const entries = releases[0].entries
    expect(screen.getByRole('heading', { name: "What's new" })).toBeInTheDocument()
    expect(screen.getByText(releases[0].line)).toBeInTheDocument()
    expect(screen.getByText(`${entries.length} additions`)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Highlights' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Projects' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Privacy and security' })).toBeInTheDocument()
    const featured = entries.filter((e) => e.featured).length
    expect(screen.getAllByRole('button', { name: /^Show me: / })).toHaveLength(featured)
    expect(screen.getByRole('button', { name: 'Undo history' })).toHaveAccessibleDescription(
      'Recent actions listed in the top bar, each one undoable, not only the last.',
    )
  })

  it('lists every addition once, highlights first, in reading order', () => {
    render(WhatsNew)
    const buttons = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Close')
    expect(buttons).toHaveLength(releases[0].entries.length)
    expect(buttons[0]).toHaveAccessibleName('Show me: Projects')
  })

  it('opens a space and closes', async () => {
    const close = vi.fn()
    render(WhatsNew, { events: { close } })
    await userEvent.click(screen.getByRole('button', { name: 'Show me: Projects' }))
    expect(get(space)).toBe('projects')
    expect(close).toHaveBeenCalled()
  })

  it('opens the undo history, a settings row and the year view from a card', async () => {
    render(WhatsNew)
    await userEvent.click(screen.getByRole('button', { name: 'Undo history' }))
    expect(get(historyOpen)).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Hide and reorder spaces' }))
    expect(get(settingsRequest)).toBe('layout#spaces')
    await userEvent.click(screen.getByRole('button', { name: 'Year planner' }))
    expect(get(calendarView)).toBe('year')
    expect(get(space)).toBe('calendar')
  })

  it('shows an entry without a target as a plain card', () => {
    whatsNewRelease.set({ line: '2027.1', entries: [{ id: 'x', titleKey: 'whatsnew.year.title', bodyKey: 'whatsnew.year.body', group: 'calendar' }] })
    render(WhatsNew)
    expect(screen.getByText('Year planner')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Year planner' })).toBeNull()
  })

  it('says so when the version has no notes', () => {
    whatsNewRelease.set(null)
    render(WhatsNew)
    expect(screen.getByText('Nothing new to show for this version.')).toBeInTheDocument()
  })
})
