<script lang="ts">
  // a row on a page whose logins are managed on the Accounts page: what is
  // there, and the way over.
  import Row from './Row.svelte'
  import { openSettingsAt } from '../../../stores/settingsnav'
  import { t } from '../../../lib/i18n'

  /** Anchor settings search scrolls to. */
  export let id: string
  /** What is managed over there. */
  export let label: string
  /** A line about it. */
  export let hint: string = ''
</script>

<Row {id} {label} {hint}>
  <button type="button" class="go" on:click={() => openSettingsAt('accounts')}>{$t('accountsHub.open')}</button>
</Row>

<style>
  .go {
    padding: var(--space-2) var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-primary);
    font-family: var(--font-ui);
    font-size: var(--fz-label);
    white-space: nowrap;
    cursor: var(--cursor-action);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .go:hover {
    background: var(--surface-hover);
  }

  .go:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
