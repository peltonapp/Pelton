// browser.ts opens links in the system browser. Components call openURL rather
// than the wails runtime directly, so tests can mock this one module.

import { Browser } from '@wailsio/runtime'
import { isMobile } from './platform'

export function openURL(url: string): void {
  if (!url) {
    return
  }
  if (isMobile()) {
    // the runtime's opener starts a desktop program, which a phone does not
    // have, so the backend hands the link to the system instead.
    void import('./api').then((api) => api.openExternalURL(url)).catch(() => {})
    return
  }
  void Browser.OpenURL(url).catch(() => {})
}
