import { beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({ getSetting: vi.fn(), setSetting: vi.fn() }))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  ...api,
}))

import MobilePhoneSettings from './MobilePhoneSettings.svelte'
import { loadRunButton, runButtonKey, runButtonShown, setRunButton } from './runbutton'

beforeEach(() => {
  api.getSetting.mockReset().mockResolvedValue({ found: false, value: '' })
  api.setSetting.mockReset().mockResolvedValue(undefined)
  runButtonShown.set(true)
})

describe('the inbox run button setting', () => {
  it('is on until it is turned off', async () => {
    expect(await loadRunButton()).toBe(true)
    api.getSetting.mockResolvedValue({ found: true, value: 'false' })
    expect(await loadRunButton()).toBe(false)
    expect(get(runButtonShown)).toBe(false)
  })

  it('stays on when the setting cannot be read', async () => {
    api.getSetting.mockRejectedValue(new Error('no'))
    expect(await loadRunButton()).toBe(true)
  })

  it('stores the choice under its key', () => {
    setRunButton(false)
    expect(get(runButtonShown)).toBe(false)
    expect(api.setSetting).toHaveBeenCalledWith(runButtonKey, 'false')
    expect(runButtonKey).toBe('phone_run_button')
  })

  it('has a switch on the list page', async () => {
    const user = userEvent.setup()
    render(MobilePhoneSettings, { props: { page: 'list' } })
    const toggle = screen.getByRole('switch', { name: 'Show the inbox run button' })
    expect(toggle).toBeChecked()
    await user.click(toggle)
    expect(get(runButtonShown)).toBe(false)
    expect(api.setSetting).toHaveBeenCalledWith('phone_run_button', 'false')
  })

  it('has no switch on other pages', () => {
    render(MobilePhoneSettings, { props: { page: 'general' } })
    expect(screen.queryByRole('switch', { name: 'Show the inbox run button' })).toBeNull()
  })
})
