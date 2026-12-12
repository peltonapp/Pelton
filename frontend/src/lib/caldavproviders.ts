// caldavproviders.ts knows where the calendars of the common providers live,
// so adding one asks for a login instead of a server address.

/** One provider offered when a CalDAV account is added. */
export interface CalDavProvider {
  key: string
  /** The provider's own name; not translated. */
  name: string
  /** The address its calendars are served from, or '' where the user has one of their own. */
  url: string
  /** Mail domains whose calendars it serves. */
  domains: string[]
  /** Localization key of a line about which password it wants, or ''. */
  noteKey: string
  /** Set where the provider cannot be added at all; noteKey then says why. */
  blocked?: boolean
}

/** The providers, in the order they are offered. 'other' is always last. */
export const calDavProviders: CalDavProvider[] = [
  {
    key: 'icloud',
    name: 'iCloud',
    url: 'https://caldav.icloud.com',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    noteKey: 'caldav.provider.icloud',
  },
  {
    key: 'fastmail',
    name: 'Fastmail',
    url: 'https://caldav.fastmail.com/dav/calendars/',
    domains: ['fastmail.com', 'fastmail.fm'],
    noteKey: 'caldav.provider.fastmail',
  },
  {
    key: 'mailboxorg',
    name: 'mailbox.org',
    url: 'https://dav.mailbox.org/caldav/',
    domains: ['mailbox.org'],
    noteKey: 'caldav.provider.mailboxorg',
  },
  {
    key: 'nextcloud',
    name: 'Nextcloud',
    url: '',
    domains: [],
    noteKey: 'caldav.provider.nextcloud',
  },
  {
    key: 'google',
    name: 'Google',
    url: '',
    domains: ['gmail.com', 'googlemail.com'],
    noteKey: 'caldav.provider.google',
    blocked: true,
  },
  { key: 'other', name: '', url: '', domains: [], noteKey: '' },
]

/** The provider serving the calendars of an email address, or null when its domain is not a known one. */
export function providerForEmail(email: string): CalDavProvider | null {
  const domain = email.split('@')[1]?.trim().toLowerCase() ?? ''
  if (domain === '') {
    return null
  }
  return calDavProviders.find((p) => p.domains.includes(domain)) ?? null
}

/**
 * serverAddress is the address to ask for a provider given what was typed. A
 * Nextcloud address without a path gets the path its calendars are under, and
 * one typed without a scheme gets https.
 */
export function serverAddress(provider: string, typed: string): string {
  const text = typed.trim()
  if (provider !== 'nextcloud' || text === '') {
    return text
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(withScheme)
    if (url.pathname === '' || url.pathname === '/') {
      url.pathname = '/remote.php/dav'
    }
    return url.toString()
  } catch {
    return text
  }
}
