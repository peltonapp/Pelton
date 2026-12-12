import type { SettingsIndexEntry } from '../../../lib/settings2'

const entries: SettingsIndexEntry[] = [
  { page: 'accounts', id: 'mailboxes', labelKey: 'accountsHub.mail', keywords: 'accounts mailboxes mail imap smtp server password folders archive color' },
  { page: 'accounts', id: 'mailboxes', labelKey: 'mailboxes.add', keywords: 'add account mailbox gmail outlook imap login' },
  { page: 'accounts', id: 'calendar-accounts', labelKey: 'accountsHub.calendars', keywords: 'caldav account server nextcloud fastmail icloud mailbox.org google calendar add' },
  { page: 'accounts', id: 'calendar-sync', labelKey: 'calendarSettings.sync', keywords: 'calendar sync interval background caldav' },
  { page: 'accounts', id: 'address-books', labelKey: 'accountsHub.contacts', keywords: 'contacts carddav address book sync server' },
  { page: 'accounts', id: 'address-books', labelKey: 'contacts.books.add', keywords: 'add carddav nextcloud address book' },
  { page: 'accounts', id: 'address-books', labelKey: 'contacts.harvest.toggle', keywords: 'harvest learn addresses autocomplete remember' },
  { page: 'accounts', id: 'chat-account', labelKey: 'accountsHub.chat', keywords: 'chat matrix account sign in sign out login homeserver server sso' },
]

export default entries
