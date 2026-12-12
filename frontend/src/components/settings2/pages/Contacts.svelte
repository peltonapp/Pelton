<script lang="ts">
  // the Contacts page: how the contacts space shows its contacts and the
  // addresses collected from mail. The CardDAV address books are logins, and
  // those are on the Accounts page.
  import '../../../theme/settings2-sections.css'
  import Card from '../ui/Card.svelte'
  import ChoiceCards from '../ui/ChoiceCards.svelte'
  import AccountsLink from '../ui/AccountsLink.svelte'
  import ContactsViewSkeleton from '../skeletons/ContactsViewSkeleton.svelte'
  import AddressBookSection from '../../settings/AddressBookSection.svelte'
  import { prefs, setContactsView } from '../../../stores/prefs'
  import { t } from '../../../lib/i18n'
  import type { ContactsView } from '../../../lib/types'

  $: classic = $prefs.design === 'classic'

  $: views = [
    { key: 'panes', label: $t('contacts.view.panes'), hint: $t('contacts.view.panes.hint') },
    { key: 'grid', label: $t('contacts.view.grid'), hint: $t('contacts.view.grid.hint') },
  ]
</script>

<Card title={$t('contacts.view.label')} description={$t('contacts.view.description')} bare>
  <div data-setting="contacts-view">
    <ChoiceCards
      label={$t('contacts.view.label')}
      value={$prefs.contactsView}
      options={views}
      minWidth={220}
      disabled={classic}
      on:change={(e) => setContactsView(e.detail as ContactsView)}
      let:option
    >
      <ContactsViewSkeleton view={option.key as ContactsView} height={120} />
    </ChoiceCards>
  </div>
</Card>

<Card title={$t('accountsHub.contacts')}>
  <AccountsLink id="address-books" label={$t('accountsHub.contacts')} hint={$t('accountsHub.contacts.moved')} />
</Card>

<Card title={$t('accountsHub.collected')} bare>
  <div class="s2-section" data-setting="address-book">
    <AddressBookSection detailed />
  </div>
</Card>
