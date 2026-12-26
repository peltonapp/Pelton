<script lang="ts">
  // the settings only a phone has, shown above the desktop page they belong
  // with: how mail is checked in the background on the Sync page, and whether
  // notifications show who wrote and about what on the Notifications page.
  import { onMount } from 'svelte'
  import Card from '../components/settings2/ui/Card.svelte'
  import Row from '../components/settings2/ui/Row.svelte'
  import ToggleSwitch from '../components/common/ToggleSwitch.svelte'
  import { backgroundMail, getSetting, openBatterySettings, setBackgroundCheck, setInstantNotifications, setSetting } from '../lib/api'
  import { errorMessage, toastError } from '../stores/toast'
  import { t } from '../lib/i18n'
  import { energySaving } from './energy'
  import { haptic, loadButtonHaptics, loadHaptics, setButtonHaptics, setHaptics } from './native'
  import { runButtonShown, setRunButton } from './runbutton'
  import { setSummaries, summariesAvailable, summariesOn } from './summaries'
  import { newestLast, setNewestLast } from './newestlast'
  import { composeFormatShown, setComposeFormat } from './composeformat'

  /** The key of the settings page these rows sit above. */
  export let page: string

  // the backend's setting for what a new mail notification shows.
  const showContentKey = 'notify_show_content'

  let background: { backgroundCheck: boolean; instantNotifications: boolean; instantAvailable: boolean; batteryExempt: boolean } | null = null
  let showContent = true
  let haptics = true
  let buttonHaptics = false

  onMount(async () => {
    if (page === 'motion') {
      haptics = await loadHaptics()
      buttonHaptics = await loadButtonHaptics()
    }
    if (page === 'sync') {
      background = await backgroundMail().catch(() => null)
    }
    if (page === 'notifications') {
      const stored = await getSetting(showContentKey).catch(() => ({ found: false, value: '' }))
      showContent = !stored.found || stored.value !== 'false'
    }
  })

  async function changeBackground(on: boolean): Promise<void> {
    try {
      await setBackgroundCheck(on)
      background = await backgroundMail()
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  async function changeInstant(on: boolean): Promise<void> {
    try {
      await setInstantNotifications(on)
      background = await backgroundMail()
    } catch (err) {
      toastError(errorMessage(err))
    }
  }

  function changeHaptics(on: boolean): void {
    haptics = on
    setHaptics(on)
    haptic('light')
  }

  function changeShowContent(on: boolean): void {
    showContent = on
    void setSetting(showContentKey, String(on)).catch((err) => toastError(errorMessage(err)))
  }
</script>

{#if page === 'sync' && background}
  <Card title={$t('mobile.background.title')}>
    <Row label={$t('mobile.background.check')} hint={background.instantAvailable ? '' : $t('mobile.background.systemDecides')}>
      <ToggleSwitch checked={background.backgroundCheck} label={$t('mobile.background.check')} on:change={(e) => void changeBackground(e.detail)} />
    </Row>
    {#if background.instantAvailable}
      <Row label={$t('mobile.background.instant')} hint={$t('mobile.background.instantHint')}>
        <ToggleSwitch checked={background.instantNotifications} label={$t('mobile.background.instant')} on:change={(e) => void changeInstant(e.detail)} />
      </Row>
      {#if background.instantNotifications && !background.batteryExempt}
        <Row label={$t('mobile.background.battery')} hint={$t('mobile.background.batteryHint')}>
          <button type="button" class="s2-btn" on:click={() => void openBatterySettings().catch((err) => toastError(errorMessage(err)))}>
            {$t('mobile.background.batteryOpen')}
          </button>
        </Row>
      {/if}
    {/if}
    {#if $energySaving}
      <p class="note" role="status">{$t('mobile.energy.note')}</p>
    {/if}
  </Card>
{/if}

{#if page === 'motion'}
  <Card title={$t('mobile.notify.title')}>
    <Row label={$t('mobile.haptics')} hint={$t('mobile.hapticsHint')}>
      <ToggleSwitch checked={haptics} label={$t('mobile.haptics')} on:change={(e) => changeHaptics(e.detail)} />
    </Row>
    {#if haptics}
      <Row label={$t('mobile.hapticsButtons')} hint={$t('mobile.hapticsButtonsHint')}>
        <ToggleSwitch
          checked={buttonHaptics}
          label={$t('mobile.hapticsButtons')}
          on:change={(e) => {
            buttonHaptics = e.detail
            setButtonHaptics(e.detail)
          }}
        />
      </Row>
    {/if}
  </Card>
{/if}

{#if page === 'list'}
  <Card title={$t('mobile.run.card')}>
    <Row label={$t('mobile.run.show')} hint={$t('mobile.run.showHint')}>
      <ToggleSwitch checked={$runButtonShown} label={$t('mobile.run.show')} on:change={(e) => setRunButton(e.detail)} />
    </Row>
  </Card>
  {#if $summariesAvailable}
    <Card title={$t('mobile.summary.card')}>
      <Row label={$t('mobile.summary.show')} hint={$t('mobile.summary.showHint')}>
        <ToggleSwitch checked={$summariesOn} label={$t('mobile.summary.show')} on:change={(e) => setSummaries(e.detail)} />
      </Row>
    </Card>
  {/if}
  <Card title={$t('mobile.order.card')}>
    <Row label={$t('mobile.order.newestLast')} hint={$t('mobile.order.newestLastHint')}>
      <ToggleSwitch checked={$newestLast} label={$t('mobile.order.newestLast')} on:change={(e) => setNewestLast(e.detail)} />
    </Row>
  </Card>
{/if}

{#if page === 'composing'}
  <Card title={$t('mobile.format.card')}>
    <Row label={$t('mobile.format.show')} hint={$t('mobile.format.showHint')}>
      <ToggleSwitch checked={$composeFormatShown} label={$t('mobile.format.show')} on:change={(e) => setComposeFormat(e.detail)} />
    </Row>
  </Card>
{/if}

{#if page === 'notifications'}
  <Card title={$t('mobile.notify.title')}>
    <Row label={$t('mobile.notify.showContent')} hint={$t('mobile.notify.showContentHint')}>
      <ToggleSwitch checked={showContent} label={$t('mobile.notify.showContent')} on:change={(e) => changeShowContent(e.detail)} />
    </Row>
  </Card>
{/if}

<style>
  .note {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    font-size: var(--fz-label);
    color: var(--text-secondary);
  }
</style>
