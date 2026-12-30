import { afterEach, describe, expect, it } from 'vitest'
import { isMobile, mobileUserAgent } from './platform'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0'

describe('mobileUserAgent', () => {
  it('knows a phone', () => {
    expect(mobileUserAgent(iphone)).toBe(true)
    expect(mobileUserAgent(android)).toBe(true)
  })

  it('counts an iPad that calls itself a Mac only by its touch screen', () => {
    expect(mobileUserAgent(ipad, 5)).toBe(true)
    expect(mobileUserAgent(ipad, 0)).toBe(false)
  })

  it('leaves desktop webviews alone', () => {
    expect(mobileUserAgent(mac, 0)).toBe(false)
    expect(mobileUserAgent(windows, 0)).toBe(false)
  })
})

describe('isMobile', () => {
  afterEach(() => history.replaceState(null, '', '/'))

  it('follows a forcing query either way', () => {
    history.replaceState(null, '', '/?mobile=1')
    expect(isMobile()).toBe(true)
    history.replaceState(null, '', '/?mobile=0')
    expect(isMobile()).toBe(false)
  })

  it('reads the user agent without one', () => {
    history.replaceState(null, '', '/')
    expect(isMobile()).toBe(mobileUserAgent(navigator.userAgent, navigator.maxTouchPoints))
  })
})
