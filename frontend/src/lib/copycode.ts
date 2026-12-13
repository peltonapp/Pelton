// copying the one-time code a mail carries, from the list row or the reader.
import { get } from 'svelte/store'
import { t } from './i18n'
import { toastError, toastSuccess } from '../stores/toast'

/** How long a copy button shows that it copied, in ms. */
export const copiedFlashMs = 1500

/** Writes a code to the clipboard and says so in a toast; false when the write failed. */
export async function copyCode(code: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code)
  } catch {
    toastError(get(t)('detail.infoModal.copyFailed'))
    return false
  }
  toastSuccess(get(t)('detail.code.copiedToast'))
  return true
}

/**
 * Splits a code into groups so it reads at a glance: "123 456", "1234 5678".
 * Short codes and codes with their own separators are left as they are.
 */
export function groupCode(code: string): string {
  if (code.length < 6 || !/^[0-9A-Za-z]+$/.test(code)) {
    return code
  }
  let size = Math.ceil(code.length / 2)
  if (code.length % 3 === 0) {
    size = 3
  } else if (code.length % 4 === 0) {
    size = 4
  }
  const groups: string[] = []
  for (let i = 0; i < code.length; i += size) {
    groups.push(code.slice(i, i + size))
  }
  return groups.join(' ')
}
