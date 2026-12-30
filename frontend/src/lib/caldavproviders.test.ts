import { describe, expect, it } from 'vitest'
import { calDavProviders, providerForEmail, serverAddress } from './caldavproviders'

describe('providerForEmail', () => {
  it('knows the provider of a mail domain', () => {
    expect(providerForEmail('ada@icloud.com')?.key).toBe('icloud')
    expect(providerForEmail('ada@ME.com')?.key).toBe('icloud')
    expect(providerForEmail('ada@mailbox.org')?.key).toBe('mailboxorg')
    expect(providerForEmail('ada@gmail.com')?.blocked).toBe(true)
  })

  it('knows nothing about other domains', () => {
    expect(providerForEmail('ada@example.org')).toBeNull()
    expect(providerForEmail('not an address')).toBeNull()
  })
})

describe('serverAddress', () => {
  it('points a bare Nextcloud address at its calendars', () => {
    expect(serverAddress('nextcloud', 'cloud.example.com')).toBe('https://cloud.example.com/remote.php/dav')
    expect(serverAddress('nextcloud', 'https://cloud.example.com/')).toBe('https://cloud.example.com/remote.php/dav')
  })

  it('keeps a Nextcloud address that already has a path', () => {
    expect(serverAddress('nextcloud', 'https://example.com/nc/remote.php/dav')).toBe('https://example.com/nc/remote.php/dav')
  })

  it('leaves other providers as typed', () => {
    expect(serverAddress('other', ' https://dav.example.com/x ')).toBe('https://dav.example.com/x')
    expect(serverAddress('nextcloud', '')).toBe('')
  })
})

describe('calDavProviders', () => {
  it('ends with the free-form choice and serves every known address over https', () => {
    expect(calDavProviders.at(-1)?.key).toBe('other')
    for (const p of calDavProviders) {
      expect(p.url === '' || p.url.startsWith('https://')).toBe(true)
    }
  })
})
