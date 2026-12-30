import { beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from 'svelte/store'

const mocks = vi.hoisted(() => ({ open: vi.fn(), mobile: vi.fn() }))

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  openAttachmentInSystemViewer: mocks.open,
}))
vi.mock('./platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./platform')>()),
  isMobile: mocks.mobile,
}))

import { systemViewable, viewInSystem } from './systemviewer'
import { closePreview, openPreview, previewTarget } from '../stores/preview'
import type { Attachment } from './types'

function att(filename: string, contentType = ''): Attachment {
  return { id: 7, filename, contentType, sizeBytes: 10, inline: false } as Attachment
}

beforeEach(() => {
  mocks.open.mockReset()
  mocks.mobile.mockReset().mockReturnValue(true)
  closePreview()
})

describe('systemViewable', () => {
  it('covers PDFs and office documents only', () => {
    expect(systemViewable(att('a.pdf'))).toBe(true)
    expect(systemViewable(att('x', 'application/pdf'))).toBe(true)
    expect(systemViewable(att('a.DOCX'))).toBe(true)
    expect(systemViewable(att('a.png'))).toBe(false)
    expect(systemViewable(att('notes.txt'))).toBe(false)
  })
})

describe('viewInSystem', () => {
  it('asks the backend on the phone and passes its answer on', async () => {
    mocks.open.mockResolvedValue(true)
    expect(await viewInSystem(3, att('a.pdf'))).toBe(true)
    expect(mocks.open).toHaveBeenCalledWith(3, 7)
  })

  it('does not ask off the phone', async () => {
    mocks.mobile.mockReturnValue(false)
    expect(await viewInSystem(3, att('a.pdf'))).toBe(false)
    expect(mocks.open).not.toHaveBeenCalled()
  })

  it('reports false when the backend fails', async () => {
    mocks.open.mockRejectedValue(new Error('no'))
    expect(await viewInSystem(3, att('a.pdf'))).toBe(false)
  })
})

describe('openPreview on the phone', () => {
  it('leaves the built-in preview closed while the system viewer takes the PDF', async () => {
    mocks.open.mockResolvedValue(true)
    openPreview(3, att('a.pdf'))
    await vi.waitFor(() => expect(mocks.open).toHaveBeenCalled())
    await Promise.resolve()
    expect(get(previewTarget)).toBeNull()
  })

  it('falls back to the built-in preview when there is no system viewer', async () => {
    mocks.open.mockResolvedValue(false)
    openPreview(3, att('a.pdf'))
    await vi.waitFor(() => expect(get(previewTarget)).not.toBeNull())
  })

  it('opens an image in the built-in preview without asking the system', () => {
    openPreview(3, att('a.png'))
    expect(get(previewTarget)).not.toBeNull()
    expect(mocks.open).not.toHaveBeenCalled()
  })

  it('opens a PDF in the built-in preview on a desktop', () => {
    mocks.mobile.mockReturnValue(false)
    openPreview(3, att('a.pdf'))
    expect(get(previewTarget)).not.toBeNull()
    expect(mocks.open).not.toHaveBeenCalled()
  })
})
