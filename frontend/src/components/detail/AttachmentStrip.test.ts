import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'

vi.mock('../../lib/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/events')>()),
  onAttachmentProgress: () => () => {},
}))

import AttachmentStrip from './AttachmentStrip.svelte'

describe('AttachmentStrip', () => {
  it('shows a file name without the override that would turn it around', () => {
    // "invoice" + RLO + "fdp.exe" reads as "invoiceexe.pdf" with the override in place.
    const name = `invoice${String.fromCodePoint(0x202e)}fdp.exe`
    render(AttachmentStrip, {
      props: {
        messageId: 1,
        attachments: [{ id: 7, filename: name, contentType: 'application/octet-stream', sizeBytes: 2048, inline: false }],
      },
    })

    const shown = screen.getByText('invoicefdp.exe')
    expect(shown.textContent).toBe('invoicefdp.exe')
    expect(shown.getAttribute('title')).toBe('invoicefdp.exe')
    expect(screen.getByRole('button', { name: /invoicefdp\.exe/ })).toBeInTheDocument()
  })
})
