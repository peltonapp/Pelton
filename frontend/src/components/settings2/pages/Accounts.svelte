<script lang="ts">
  // the Accounts page: every login Pelton holds, in one place. Mail accounts,
  // the CalDAV logins calendars sync through, the CardDAV address books and
  // the Matrix account for chat.
  import { onMount } from 'svelte'
  import '../../../theme/settings2-sections.css'
  import phoneIcon from '@phosphor-icons/core/assets/duotone/device-mobile-duotone.svg?raw'
  import Card from '../ui/Card.svelte'
  import Row from '../ui/Row.svelte'
  import Ph from '../../common/Ph.svelte'
  import Select from '../../common/Select.svelte'
  import MailboxesSection from '../../settings/MailboxesSection.svelte'
  import ContactsSection from '../../settings/ContactsSection.svelte'
  import CalDavAccounts from '../../calendar/CalDavAccounts.svelte'
  import ChatAccount from '../../chat/ChatAccount.svelte'
  import { calendarSettings, loadCalendarSettings, saveCalendarSettings } from '../../../stores/calendar'
  import { openPhoneTransfer } from '../../../stores/phonetransfer'
  import { t } from '../../../lib/i18n'
  import { isMobile } from '../../../lib/platform'

  onMount(() => void loadCalendarSettings())

  $: syncItems = [
    { value: '0', label: $t('calendarSettings.sync.manual') },
    ...[5, 15, 30, 60].map((m) => ({ value: String(m), label: $t('calendarSettings.sync.every').replace('{n}', String(m)) })),
  ]
</script>

<Card title={$t('accountsHub.mail')} description={$t('accountsHub.mail.hint')} bare>
  <!-- a phone does not hand accounts to a phone. -->
  {#if !isMobile()}
    <div class="s2-section" data-setting="phone-transfer">
      <div class="phone">
        <span class="art" aria-hidden="true"><Ph svg={phoneIcon} size={22} /></span>
        <div class="text">
          <strong>{$t('phoneTransfer.rowTitle')}</strong>
          <span>{$t('phoneTransfer.rowHint')}</span>
        </div>
        <button type="button" class="cal-btn primary" on:click={openPhoneTransfer}>{$t('phoneTransfer.open')}</button>
      </div>
    </div>
  {/if}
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

<style>
  .phone {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-4);
  }

  .phone :global(.cal-btn) {
    flex-shrink: 0;
  }

  .art {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--text-secondary);
  }

  .text {
    display: flex;
    flex-direction: column;
    flex: 1 1 16rem;
    min-width: 0;
    gap: var(--space-1);
  }

  .text strong {
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    color: var(--text-primary);
  }

  .text span {
    font-size: var(--fz-label);
    line-height: 1.4;
    color: var(--text-tertiary);
  }
</style>
