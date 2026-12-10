<script lang="ts">
  // the Accounts page: the mailboxes and the addresses collected from mail.
  import '../../../theme/settings2-sections.css'
  import phoneIcon from '@phosphor-icons/core/assets/duotone/device-mobile-duotone.svg?raw'
  import Card from '../ui/Card.svelte'
  import Ph from '../../common/Ph.svelte'
  import MailboxesSection from '../../settings/MailboxesSection.svelte'
  import AddressBookSection from '../../settings/AddressBookSection.svelte'
  import { openPhoneTransfer } from '../../../stores/phonetransfer'
  import { t } from '../../../lib/i18n'
  import { isMobile } from '../../../lib/platform'
</script>

<Card title={$t('settingsPanel.category.mailboxes')} bare>
  <!-- a phone does not hand mailboxes to a phone. -->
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
    <MailboxesSection />
  </div>
</Card>

<Card title={$t('addressBook.title')} bare>
  <div class="s2-section" data-setting="address-book">
    <AddressBookSection />
  </div>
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
