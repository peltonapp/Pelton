import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { get } from 'svelte/store'
import type { ScriptRun } from '../../lib/scripting'
import { scriptFixture } from '../../test/scriptfixtures'

const api = vi.hoisted(() => ({
  clearScriptRuns: vi.fn(),
  scriptRuns: vi.fn(),
  scriptLogDays: vi.fn(),
  setScriptLogDays: vi.fn(),
  scriptAskSeconds: vi.fn(),
  setScriptAskSeconds: vi.fn(),
}))

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  ...api,
}))

const { default: RunLog } = await import('./RunLog.svelte')
const store = await import('../../stores/scripts')
const { confirmRequest } = await import('../../stores/confirm')

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  api.scriptLogDays.mockResolvedValue(30)
  api.scriptAskSeconds.mockResolvedValue(120)
  api.setScriptAskSeconds.mockResolvedValue(undefined)
  store.runLog.set([])
})

const oneRun: ScriptRun = {
  id: 5, scriptId: 1, scriptName: 'Archive invoices', trigger: 'manual', dry: false, depth: 0, started: '2026-11-17T10:00:00Z',
  durationMs: 3, status: 'ok', error: '', steps: [], changes: 1, cancelled: false, cancelReason: '', logTruncated: false,
  undoable: false, messages: [], errorLine: 0, errorBlock: '', notReached: [],
}

describe('RunLog clearing and retention', () => {
  beforeEach(() => {
    api.clearScriptRuns.mockResolvedValue(undefined)
    api.scriptRuns.mockResolvedValue([])
    store.runLog.set([oneRun])
    store.scripts.set([scriptFixture({ id: 1, name: 'Archive invoices' })])
    store.selectedScriptId.set(null)
  })

  it('names what Clear clears and asks first', async () => {
    render(RunLog)
    await userEvent.click(screen.getByRole('button', { name: 'Clear all runs' }))
    expect(get(confirmRequest)?.title).toBe('Clear all runs?')
    get(confirmRequest)?.resolve(false)
    await Promise.resolve()
    expect(api.clearScriptRuns).not.toHaveBeenCalled()
  })

  it('clears every run once confirmed', async () => {
    render(RunLog)
    await userEvent.click(screen.getByRole('button', { name: 'Clear all runs' }))
    get(confirmRequest)?.resolve(true)
    await waitFor(() => expect(api.clearScriptRuns).toHaveBeenCalledWith(0))
  })

  it('names the automation of each run', () => {
    render(RunLog)
    expect(screen.getByText('Archive invoices')).toBeInTheDocument()
  })

  it('puts the saved number of days back when the input is invalid', async () => {
    render(RunLog)
    const field = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Keep runs for this many days' })
    await waitFor(() => expect(field.value).toBe('30'))
    await userEvent.clear(field)
    await userEvent.type(field, '999')
    await userEvent.tab()
    expect(api.setScriptLogDays).not.toHaveBeenCalled()
    expect(field.value).toBe('30')
  })
})

describe('RunLog question timeout', () => {
  it('shows the stored wait and saves a new one', async () => {
    render(RunLog)
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Wait for an answer' })
    await waitFor(() => expect(select.value).toBe('120'))
    expect(select).toHaveAccessibleDescription(/takes its default or stops/)
    await userEvent.selectOptions(select, '5 minutes')
    expect(api.setScriptAskSeconds).toHaveBeenCalledWith(300)
  })

  it('keeps a stored wait that is not one of the choices', async () => {
    api.scriptAskSeconds.mockResolvedValue(45)
    render(RunLog)
    expect(await screen.findByRole('option', { name: '45 seconds' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '1 hour' })).toBeInTheDocument()
  })
})
