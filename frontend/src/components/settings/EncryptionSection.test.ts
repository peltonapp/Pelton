import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import type { PGPKey } from '../../lib/types'

const api = vi.hoisted(() => ({
  listPGPKeys: vi.fn(),
  deletePGPKey: vi.fn(),
  getSetting: vi.fn(),
  smimeRevocationEnabled: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

const confirm = vi.hoisted(() => ({ askConfirm: vi.fn() }))
vi.mock('../../stores/confirm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../stores/confirm')>()),
  ...confirm,
}))

const toast = vi.hoisted(() => ({ toastError: vi.fn() }))
vi.mock('../../stores/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../stores/toast')>()),
  ...toast,
}))

import EncryptionSection from './EncryptionSection.svelte'

function key(over: Partial<PGPKey> = {}): PGPKey {
  return {
    fingerprint: 'ABCDEF0123456789ABCDEF0123456789ABCDEF01',
    name: 'Arne',
    email: 'arne@example.com',
    emails: ['arne@example.com'],
    created: '2026-01-01T00:00:00Z',
    expires: '',
    expired: false,
    hasPrivate: true,
    locked: false,
    unlocked: false,
    remembered: false,
    algorithm: 'EdDSA',
    bits: 0,
    ...over,
  }
}

describe('EncryptionSection key delete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listPGPKeys.mockResolvedValue([key()])
    api.getSetting.mockResolvedValue({ value: 'false' })
    api.smimeRevocationEnabled.mockResolvedValue(false)
    api.deletePGPKey.mockResolvedValue(undefined)
  })

  // the bin used to ask through window.confirm, which the desktop web views
  // answer with false without showing anything, so the key never went.
  it('asks in the app dialog, deletes the key and reloads the list', async () => {
    const native = vi.spyOn(window, 'confirm')
    confirm.askConfirm.mockResolvedValue(true)
    render(EncryptionSection)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.deletePGPKey).toHaveBeenCalledWith(key().fingerprint))
    expect(confirm.askConfirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }))
    expect(native).not.toHaveBeenCalled()
    await waitFor(() => expect(api.listPGPKeys).toHaveBeenCalledTimes(2))
  })

  it('keeps the key when the dialog is cancelled', async () => {
    confirm.askConfirm.mockResolvedValue(false)
    render(EncryptionSection)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(confirm.askConfirm).toHaveBeenCalled())
    expect(api.deletePGPKey).not.toHaveBeenCalled()
  })

  it('shows a failed delete', async () => {
    confirm.askConfirm.mockResolvedValue(true)
    api.deletePGPKey.mockRejectedValue(new Error('disk full'))
    render(EncryptionSection)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast.toastError).toHaveBeenCalledWith('disk full'))
  })
})
