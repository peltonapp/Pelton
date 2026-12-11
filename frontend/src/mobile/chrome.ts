// chrome.ts paints the strips the phone keeps around the page (behind the
// status bar and the home indicator) in the colour of the screen they touch,
// so they read as part of its bars rather than as a black frame.

import { setMobileChrome } from '../lib/api'

/** An sRGB colour with 0 to 255 channels. */
export interface RGB {
  r: number
  g: number
  b: number
}

/**
 * parseColor reads a computed css colour: rgb()/rgba(), #rgb/#rrggbb, or
 * color(srgb r g b) with 0 to 1 channels, which is how browsers report a
 * color-mix(). Anything else gives null.
 */
export function parseColor(value: string): RGB | null {
  const text = value.trim().toLowerCase()
  const rgb = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  if (rgb) {
    return { r: Math.round(Number(rgb[1])), g: Math.round(Number(rgb[2])), b: Math.round(Number(rgb[3])) }
  }
  const srgb = text.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/)
  if (srgb) {
    return { r: Math.round(Number(srgb[1]) * 255), g: Math.round(Number(srgb[2]) * 255), b: Math.round(Number(srgb[3]) * 255) }
  }
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) }
  }
  return null
}

/** isDark tells a dark colour from a light one by its relative luminance. */
export function isDark({ r, g, b }: RGB): boolean {
  const lin = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.18
}

// tokenColor resolves a colour token through a probe element, so whatever the
// token is made of (a hex, a color-mix, a user theme) comes back computed.
function tokenColor(token: string): RGB | null {
  const probe = document.createElement('span')
  probe.style.color = `var(${token})`
  probe.style.display = 'none'
  document.body.appendChild(probe)
  const value = getComputedStyle(probe).color
  probe.remove()
  return parseColor(value)
}

/**
 * chromeToken names the surface of the screen on top, whose bars the strips
 * should continue: the sunken surface of settings and the drawer, the base of
 * the first run screens, the raised surface of the list, reader and composer.
 */
export function chromeToken(top: string | null, firstRun: boolean): string {
  if (top === 'settings' || top === 'settingsPage' || top === 'pick' ||top === 'drawer') {
    return '--surface-sunken'
  }
  if (firstRun && top !== 'compose') {
    return '--surface-base'
  }
  return '--surface-raised'
}

let last = ''

/**
 * paintChrome colours the strips with a surface token. A binding that is
 * missing (demo, tests, an older backend) is ignored. The same colour twice in
 * a row is sent once.
 */
export function paintChrome(token: string): void {
  const rgb = tokenColor(token)
  if (!rgb) {
    return
  }
  const dark = isDark(rgb)
  const key = `${rgb.r},${rgb.g},${rgb.b},${dark}`
  if (key === last) {
    return
  }
  last = key
  try {
    void setMobileChrome(rgb.r, rgb.g, rgb.b, dark).catch(() => {})
  } catch {
    // the binding is not there to call.
  }
}
