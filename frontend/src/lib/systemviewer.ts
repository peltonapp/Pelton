// systemviewer.ts hands an attachment to the phone's own document viewer
// before the built-in preview is tried. A desktop never takes this path.

import { openAttachmentInSystemViewer } from './api'
import { previewKind } from './filetype'
import { isMobile } from './platform'
import type { Attachment } from './types'

const documentExts = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'pages', 'numbers', 'key']

/** systemViewable says whether the phone's viewer is the first choice for a file: a PDF or an office document. */
export function systemViewable(att: Pick<Attachment, 'contentType' | 'filename'>): boolean {
  if (previewKind(att.contentType, att.filename) === 'pdf') {
    return true
  }
  const ext = att.filename.includes('.') ? att.filename.split('.').pop()!.toLowerCase() : ''
  return documentExts.includes(ext)
}

/**
 * viewInSystem opens a file in the phone's viewer. It resolves false off the
 * phone, for a file the viewer is not meant for, or when the phone has no
 * viewer for it, and the caller then shows its own.
 */
export async function viewInSystem(messageId: number, att: Attachment): Promise<boolean> {
  if (!isMobile() || !systemViewable(att)) {
    return false
  }
  try {
    return await openAttachmentInSystemViewer(messageId, att.id)
  } catch {
    return false
  }
}
