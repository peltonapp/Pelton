// platform.ts says which operating system the webview runs on. it imports
// nothing, so any module can read it while the others are still loading.

// isMac drives the modifier symbol and is used by shortcut matching.
export const isMac = /mac/i.test(navigator.userAgent)

// isWindows gates the few settings only Windows has (the Mica material).
export const isWindows = /windows/i.test(navigator.userAgent)

/**
 * isMobile reports whether this page runs in the phone app (iOS or Android)
 * rather than a desktop window. `?mobile=1` forces it, so the phone interface
 * can be worked on in a desktop browser or the desktop app.
 */
export function isMobile(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  const forced = new URLSearchParams(window.location.search).get('mobile')
  if (forced !== null) {
    return forced !== '0'
  }
  return mobileUserAgent(window.navigator.userAgent, window.navigator.maxTouchPoints)
}

/**
 * mobileUserAgent decides from a user agent string. An iPad reports itself as
 * a Mac, so a "Mac" with a touch screen counts as well.
 */
export function mobileUserAgent(userAgent: string, touchPoints = 0): boolean {
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) {
    return true
  }
  return /Macintosh/i.test(userAgent) && touchPoints > 1 && /Mobile\//i.test(userAgent)
}
