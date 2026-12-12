import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'

const api = vi.hoisted(() => ({
  chatStatus: vi.fn(),
  chatSignOut: vi.fn(),
  setSetting: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

import ChatAccount from './ChatAccount.svelte'
import { prefs } from '../../stores/prefs'
import { chatStatus, signedOutStatus } from '../../stores/chat'
import { settingsRequest } from '../../stores/settingsnav'

const signedIn = {
  ...signedOutStatus,
  state: 'online',
  userId: '@ada:example.org',
  deviceId: 'ABCDEF',
  homeserver: 'https://matrix.example.org',
  displayName: 'Ada',
}

beforeEach(() => {
  for (const fn of Object.values(api)) {
    fn.mockReset()
  }
  api.setSetting.mockResolvedValue(undefined)
  api.chatStatus.mockResolvedValue(signedOutStatus)
  chatStatus.set(signedOutStatus)
  settingsRequest.set(null)
})

describe('ChatAccount', () => {
  it('offers to turn chat on while it is off', async () => {
    const user = userEvent.setup()
    prefs.update((p) => ({ ...p, chatEnabled: false }))
    render(ChatAccount)
    await user.click(screen.getByRole('button', { name: 'Turn on chat' }))
    expect(get(prefs).chatEnabled).toBe(true)
  })

  it('shows the sign-in form when chat is on and nobody is signed in', async () => {
    prefs.update((p) => ({ ...p, chatEnabled: true }))
    render(ChatAccount)
    expect(await screen.findByLabelText('Server or Matrix ID')).toBeInTheDocument()
  })

  it('names the account that is signed in and leads to the chat settings', async () => {
    const user = userEvent.setup()
    prefs.update((p) => ({ ...p, chatEnabled: true }))
    api.chatStatus.mockResolvedValue(signedIn)
    chatStatus.set(signedIn as typeof signedOutStatus)
    render(ChatAccount)
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(screen.getByText(/@ada:example\.org/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Chat settings' }))
    expect(get(settingsRequest)).toBe('chat')
  })
})
