import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({
  listCalendarAccounts: vi.fn(),
  listCalendars: vi.fn(),
  discoverCalendars: vi.fn(),
  addCalendarAccount: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

import CalDavAccounts from './CalDavAccounts.svelte'
import { sidebar } from '../../stores/accounts'
import { ready } from '../../lib/async'
import type { Account } from '../../lib/types'

// jsdom has no Web Animations; a transition finishes as soon as it starts.
Element.prototype.animate = function animate() {
  const animation = { cancel(): void {}, finish(): void {}, pause(): void {}, play(): void {}, currentTime: 0 } as Animation
  let finished: Animation['onfinish'] = null
  Object.defineProperty(animation, 'onfinish', {
    get: () => finished,
    set: (fn: Animation['onfinish']) => {
      finished = fn
      setTimeout(() => fn?.call(animation, new Event('finish') as AnimationPlaybackEvent), 0)
    },
  })
  return animation
}

function mailbox(id: number, email: string): Account {
  return { id, email, name: email, local: false } as unknown as Account
}

async function openForm(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  render(CalDavAccounts)
  await user.click(await screen.findByRole('button', { name: 'Add a calendar account' }))
  return user
}

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.listCalendarAccounts.mockResolvedValue([])
  api.listCalendars.mockResolvedValue([])
  api.discoverCalendars.mockResolvedValue({ url: '', username: '', calendars: [], exists: false })
  sidebar.set(ready({ accounts: [], foldersByAccount: {}, views: [], pinned: [] }))
})

describe('CalDavAccounts', () => {
  it('asks only for the login once a known provider is picked', async () => {
    const user = await openForm()
    expect(screen.queryByLabelText('Username')).toBeNull()

    await user.click(screen.getByRole('radio', { name: 'iCloud' }))
    expect(screen.queryByLabelText('Server address')).toBeNull()
    expect(screen.getByText(/app-specific password/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Username'), 'ada@icloud.com')
    await user.type(screen.getByLabelText('Password or app password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Find calendars' }))
    expect(api.discoverCalendars).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://caldav.icloud.com', username: 'ada@icloud.com', password: 'secret', accountId: 0 }),
    )
  })

  it('completes a Nextcloud address typed without a path', async () => {
    const user = await openForm()
    await user.click(screen.getByRole('radio', { name: 'Nextcloud' }))
    await user.type(screen.getByLabelText('Server address'), 'cloud.example.com')
    await user.click(screen.getByRole('button', { name: 'Find calendars' }))
    expect(api.discoverCalendars).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://cloud.example.com/remote.php/dav' }))
  })

  it('says why Google cannot be added and offers nothing to fill in', async () => {
    const user = await openForm()
    await user.click(screen.getByRole('radio', { name: 'Google' }))
    expect(screen.getByText(/does not accept app passwords/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Username')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Find calendars' })).toBeNull()
  })

  it('starts from a mail account, with its provider where that is known', async () => {
    sidebar.set(
      ready({ accounts: [mailbox(4, 'ada@mailbox.org'), mailbox(5, 'ada@example.org')], foldersByAccount: {}, views: [], pinned: [] }),
    )
    const user = await openForm()

    await user.click(screen.getByRole('button', { name: 'ada@mailbox.org' }))
    expect(screen.getByLabelText('Username')).toHaveValue('ada@mailbox.org')
    await user.click(screen.getByRole('button', { name: 'Find calendars' }))
    expect(api.discoverCalendars).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: 'https://dav.mailbox.org/caldav/', username: 'ada@mailbox.org', accountId: 0 }),
    )

    await user.click(screen.getByRole('button', { name: 'ada@example.org' }))
    expect(screen.getByLabelText('Server address')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Find calendars' }))
    expect(api.discoverCalendars).toHaveBeenLastCalledWith(expect.objectContaining({ url: '', username: 'ada@example.org', accountId: 5 }))
  })
})
