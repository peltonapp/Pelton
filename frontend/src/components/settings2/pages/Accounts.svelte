<script lang="ts">
  // the Accounts page: every login Pelton holds, in one place. Mail accounts,
  // the CalDAV logins calendars sync through, the CardDAV address books and
  // the Matrix account for chat.
  import { onMount } from 'svelte'
  import '../../../theme/settings2-sections.css'
  import Card from '../ui/Card.svelte'
  import Row from '../ui/Row.svelte'
  import Select from '../../common/Select.svelte'
  import MailboxesSection from '../../settings/MailboxesSection.svelte'
  import ContactsSection from '../../settings/ContactsSection.svelte'
  import CalDavAccounts from '../../calendar/CalDavAccounts.svelte'
  import ChatAccount from '../../chat/ChatAccount.svelte'
  import { calendarSettings, loadCalendarSettings, saveCalendarSettings } from '../../../stores/calendar'
  import { t } from '../../../lib/i18n'

  onMount(() => void loadCalendarSettings())

  $: syncItems = [
    { value: '0', label: $t('calendarSettings.sync.manual') },
    ...[5, 15, 30, 60].map((m) => ({ value: String(m), label: $t('calendarSettings.sync.every').replace('{n}', String(m)) })),
  ]
</script>

<Card title={$t('accountsHub.mail')} description={$t('accountsHub.mail.hint')} bare>
  <div class="s2-section" data-setting="mailboxes">
    <MailboxesSection detailed />
  </div>
</Card>

<Card title={$t('accountsHub.calendars')} description={$t('accountsHub.calendars.hint')}>
  <div data-setting="calendar-accounts">
    <CalDavAccounts />
  </div>
  <Row id="calendar-sync" label={$t('calendarSettings.sync')} hint={$t('calendarSettings.sync.hint')}>
    <Select
      value={String($calendarSettings.syncIntervalMinutes)}
      items={syncItems}
      ariaLabel={$t('calendarSettings.sync')}
      on:change={(e) => saveCalendarSettings({ syncIntervalMinutes: Number(e.detail) })}
    />
  </Row>
</Card>

<Card title={$t('accountsHub.contacts')} description={$t('accountsHub.contacts.hint')} bare>
  <div class="s2-section" data-setting="address-books">
    <ContactsSection />
  </div>
</Card>

<Card title={$t('accountsHub.chat')} description={$t('accountsHub.chat.hint')}>
  <ChatAccount />
</Card>
