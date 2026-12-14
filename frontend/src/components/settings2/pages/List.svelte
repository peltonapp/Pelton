<script lang="ts">
  // the List page: how the message list looks and behaves. the rows at the top
  // follow every choice below, and most choices are made by picture.
  import { getContext } from 'svelte'
  import { pickContext } from '../../../mobile/pick'
  import { setSummaries, summariesAvailable, summariesOn } from '../../../mobile/summaries'
  import Card from '../ui/Card.svelte'
  import Row from '../ui/Row.svelte'
  import ChoiceCards from '../ui/ChoiceCards.svelte'
  import Segmented from '../ui/Segmented.svelte'
  import ListPreview from '../skeletons/ListPreview.svelte'
  import RowSkeleton from '../skeletons/RowSkeleton.svelte'
  import FlagSkeleton from '../skeletons/FlagSkeleton.svelte'
  import SwipeSkeleton from '../skeletons/SwipeSkeleton.svelte'
  import SelectionPreview from '../skeletons/SelectionPreview.svelte'
  import ThreadPreview from '../skeletons/ThreadPreview.svelte'
  import ToggleSwitch from '../../common/ToggleSwitch.svelte'
  import Select from '../../common/Select.svelte'
  import {
    prefs,
    setAvatarPlacement,
    setRowTemplate,
    setRowShowSnippet,
    setPreviewLines,
    setFlagHighlight,
    setToggle,
    setMultiSelectEnabled,
    setShowSelectedCount,
    setSelectAllScope,
    setSelectAllUnified,
    setSearchSort,
    searchSortPref,
    setAvatarSource,
    setAvatarStyle,
    setSwipeEnabled,
    setSwipeSlot,
    setRowActions,
    setRowActionList,
    setThreadedList,
    setAfterMove,
    setSplitInbox,
    type SwipeSlot,
  } from '../../../stores/prefs'
  import AfterMoveSkeleton from '../skeletons/AfterMoveSkeleton.svelte'
  import SplitEditor from '../../list/SplitEditor.svelte'
  import RowActionsEditor from '../../list/RowActionsEditor.svelte'
  import { rowActionIds, rowActionSettingKey, scriptRowAction } from '../../../lib/rowactions'
  import { placed } from '../../../lib/scriptplacements'

  const swipeScripts = placed('row.swipe')
  import { locale, t } from '../../../lib/i18n'
  import { onMount } from 'svelte'
  import { loadRunReminder, runReminder, setRunReminder } from '../../../stores/inboxrun'
  import { defaultReminder, type ReminderEvery } from '../../../lib/inboxrun'
  import { pfpDataUri, type PfpStyle } from '../../../lib/pfp'
  import { initials } from '../../../lib/format'
  import { searchSorts, automaticSort } from '../../../lib/searchsort'
  import type { SelectItem } from '../../../lib/selectnav'
  import type {
    AvatarPlacement,
    RowTemplate,
    SelectAllScope,
    SearchKind,
    SearchSortPref,
    AfterMove,
  } from '../../../lib/types'

  onMount(() => void loadRunReminder())
  $: reminder = $runReminder ?? defaultReminder

  $: reminderOptions = [
    { key: 'off', label: $t('inboxRun.settings.off') },
    { key: 'daily', label: $t('inboxRun.settings.daily') },
    { key: 'weekly', label: $t('inboxRun.settings.weekly') },
  ]

  // the days of the week in the interface language, Monday first. 4 January
  // 2026 was a Sunday.
  $: weekdayItems = [1, 2, 3, 4, 5, 6, 0].map((day) => ({
    value: String(day),
    label: new Date(2026, 0, 4 + day).toLocaleDateString($locale, { weekday: 'long' }),
  }))

  $: afterMoveOptions = [
    { key: 'older', label: $t('list.afterMove.older') },
    { key: 'newer', label: $t('list.afterMove.newer') },
    { key: 'list', label: $t('list.afterMove.list') },
  ]

  $: snippetCapable = $prefs.rowTemplate === 'relaxed' || $prefs.rowTemplate === 'comfortable'

  // the option under the pointer in each card group, which the preview shows
  // in place of the saved choice.
  let trialAvatar: string | null = null
  let trialTemplate: string | null = null
  let trialFlag: string | null = null
  $: multi = $prefs.multiSelectEnabled

  $: placements = [
    { key: 'column', label: $t('list.avatar.column'), hint: $t('list.avatar.column.hint') },
    { key: 'inline', label: $t('list.avatar.inline'), hint: $t('list.avatar.inline.hint') },
    { key: 'hidden', label: $t('list.avatar.hidden'), hint: $t('list.avatar.hidden.hint') },
  ]

  $: templates = [
    { key: 'relaxed', label: $t('onboarding.row.relaxed') },
    { key: 'comfortable', label: $t('onboarding.row.comfortable') },
    { key: 'compact', label: $t('onboarding.row.compact') },
    { key: 'single', label: $t('onboarding.row.single') },
  ]

  $: previewLineOptions = [
    { key: '1', label: $t('settingsPanel.previewLines.1') },
    { key: '2', label: $t('settingsPanel.previewLines.2') },
    { key: '3', label: $t('settingsPanel.previewLines.3') },
  ]

  $: flagOptions = [
    { key: 'flag', label: $t('onboarding.flagopt.icon') },
    { key: 'left', label: $t('onboarding.flagopt.left') },
    { key: 'both', label: $t('onboarding.flagopt.both') },
    { key: 'off', label: $t('onboarding.flagopt.off') },
  ]

  $: selectAllScopeItems = [
    { value: 'offer', label: $t('settingsPanel.selectAllScope.offer') },
    { value: 'all', label: $t('settingsPanel.selectAllScope.all') },
    { value: 'loaded', label: $t('settingsPanel.selectAllScope.loaded') },
  ]

  const searchSortRows: { kind: SearchKind; label: string }[] = [
    { kind: 'text', label: 'settingsPanel.searchSort.text' },
    { kind: 'dated', label: 'settingsPanel.searchSort.dated' },
    { kind: 'filtered', label: 'settingsPanel.searchSort.filtered' },
  ]

  // the phone lists every automatic search newest first.
  const onPhone = getContext(pickContext) === true

  function searchSortItems(kind: SearchKind): SelectItem[] {
    return [
      {
        value: 'auto',
        label: `${$t('settingsPanel.searchSort.auto')} (${$t(`messageList.search.sort.${onPhone ? 'newest' : automaticSort(kind)}`)})`,
      },
      ...searchSorts.map((option) => ({ value: option, label: $t(`messageList.search.sort.${option}`) })),
    ]
  }

  $: avatarSourceItems = [
    { value: 'bimi_gravatar', label: $t('settingsPanel.avatarSource.bimiGravatar') },
    { value: 'gravatar_bimi', label: $t('settingsPanel.avatarSource.gravatarBimi') },
    { value: 'bimi', label: $t('settingsPanel.avatarSource.bimiOnly') },
    { value: 'pfp', label: $t('settingsPanel.avatarSource.generated') },
  ]

  const sampleEmail = 'potato@pelton.email'
  const sampleInitials = initials('', sampleEmail)
  $: avatarStyles = [
    { key: 'initials', label: $t('onboarding.avatar.classic') },
    { key: 'mono', label: $t('onboarding.avatar.mono') },
    { key: 'pixel', label: $t('onboarding.avatar.pixel') },
    { key: 'geometric', label: $t('onboarding.avatar.geometric') },
  ]

  $: swipeActionItems = [
    { value: 'none', label: $t('swipe.off') },
    ...rowActionIds.map((id) => ({ value: id, label: $t(rowActionSettingKey(id)) })),
    ...$swipeScripts.map((s) => ({ value: scriptRowAction(s.scriptId), label: s.name })),
  ]

  const swipeSlots: { key: SwipeSlot; id: string; label: string; dir: 'left' | 'right'; long: boolean }[] = [
    { key: 'swipeLeftShort', id: 'swipe-left-short', label: 'swipe.leftShort', dir: 'left', long: false },
    { key: 'swipeLeftLong', id: 'swipe-left-long', label: 'swipe.leftLong', dir: 'left', long: true },
    { key: 'swipeRightShort', id: 'swipe-right-short', label: 'swipe.rightShort', dir: 'right', long: false },
    { key: 'swipeRightLong', id: 'swipe-right-long', label: 'swipe.rightLong', dir: 'right', long: true },
  ]

  function swipeLabel(action: string): string {
    return swipeActionItems.find((item) => item.value === action)?.label ?? ''
  }
</script>

<Card title={$t('list.card.layout')}>
  <Row id="avatar-placement" label={$t('list.avatarPlacement.label')} hint={$t('list.avatarPlacement.hint')} stacked>
    <ListPreview slot="preview" trial={{ avatar: trialAvatar ?? undefined }} />
    <div class="fill">
      <ChoiceCards
        on:hover={(e) => (trialAvatar = e.detail)}
        label={$t('list.avatarPlacement.label')}
        value={$prefs.avatarPlacement}
        options={placements}
        on:change={(e) => setAvatarPlacement(e.detail as AvatarPlacement)}
        let:option
      >
        <RowSkeleton avatar={option.key as AvatarPlacement} template={$prefs.rowTemplate as RowTemplate} />
      </ChoiceCards>
    </div>
    {#if $prefs.rowTemplate === 'single' && $prefs.avatarPlacement === 'column'}
      <p class="note">{$t('settingsPanel.hint.avatarHiddenSingleLine')}</p>
    {/if}
  </Row>
  <Row id="row-template" label={$t('settingsPanel.label.rowLayout')} stacked>
    <ListPreview slot="preview" trial={{ template: trialTemplate ?? undefined }} />
    <div class="fill">
      <ChoiceCards
        on:hover={(e) => (trialTemplate = e.detail)}
        label={$t('settingsPanel.label.rowLayout')}
        value={$prefs.rowTemplate}
        options={templates}
        minWidth={120}
        on:change={(e) => setRowTemplate(e.detail)}
        let:option
      >
        <RowSkeleton avatar={$prefs.avatarPlacement} template={option.key as RowTemplate} height={84} />
      </ChoiceCards>
    </div>
  </Row>
  <Row id="snippet" label={$t('settingsPanel.toggle.showMessagePreview')} hint={$t('settingsPanel.hint.previewShowsOn')} disabled={!snippetCapable}>
    <ListPreview slot="preview" />
    <ToggleSwitch
      checked={$prefs.rowShowSnippet}
      disabled={!snippetCapable}
      label={$t('settingsPanel.toggle.showMessagePreview')}
      on:change={(e) => setRowShowSnippet(e.detail)}
    />
  </Row>
  {#if $summariesAvailable}
    <Row id="preview-summaries" label={$t('mobile.summary.show')} hint={$t('list.summary.hint')} disabled={!snippetCapable || !$prefs.rowShowSnippet}>
      <ToggleSwitch
        checked={$summariesOn}
        disabled={!snippetCapable || !$prefs.rowShowSnippet}
        label={$t('mobile.summary.show')}
        on:change={(e) => setSummaries(e.detail)}
      />
    </Row>
  {/if}
  <Row id="preview-lines" label={$t('settingsPanel.label.previewLines')} disabled={!snippetCapable || !$prefs.rowShowSnippet}>
    <ListPreview slot="preview" />
    <Segmented
      label={$t('settingsPanel.label.previewLines')}
      value={String($prefs.previewLines)}
      options={previewLineOptions}
      on:change={(e) => setPreviewLines(Number(e.detail))}
    />
  </Row>
  <Row id="flag-highlight" label={$t('settingsPanel.label.flaggedHighlight')} hint={$t('settingsPanel.hint.barIconFlag')} stacked>
    <ListPreview slot="preview" trial={{ flag: trialFlag ?? undefined }} />
    <ChoiceCards
      on:hover={(e) => (trialFlag = e.detail)}
      label={$t('settingsPanel.label.flaggedHighlight')}
      value={$prefs.flagHighlight}
      options={flagOptions}
      minWidth={120}
      on:change={(e) => setFlagHighlight(e.detail)}
      let:option
    >
      <FlagSkeleton mode={option.key as 'flag' | 'left' | 'both' | 'off'} />
    </ChoiceCards>
  </Row>
</Card>

<Card title={$t('list.card.conversations')}>
  <Row id="threaded-list" label={$t('list.threaded.label')} hint={$t('list.threaded.hint')}>
    <ThreadPreview slot="preview" threaded={$prefs.threadedList} />
    <ToggleSwitch
      checked={$prefs.threadedList}
      label={$t('list.threaded.label')}
      on:change={(e) => setThreadedList(e.detail)}
    />
  </Row>
  <Row id="after-move" label={$t('list.afterMove.label')} hint={$t('list.afterMove.hint')}>
    <AfterMoveSkeleton slot="preview" mode={$prefs.afterMove} />
    <Segmented
      label={$t('list.afterMove.label')}
      value={$prefs.afterMove}
      options={afterMoveOptions}
      on:change={(e) => setAfterMove(e.detail as AfterMove)}
    />
  </Row>
</Card>

<Card title={$t('inboxRun.settings.card')}>
  <Row id="inbox-run-reminder" label={$t('inboxRun.settings.reminder')} hint={$t('inboxRun.settings.reminderHint')}>
    <Segmented
      label={$t('inboxRun.settings.reminder')}
      value={reminder.every}
      options={reminderOptions}
      on:change={(e) => void setRunReminder({ every: e.detail as ReminderEvery })}
    />
  </Row>
  <Row id="inbox-run-time" label={$t('inboxRun.settings.when')} disabled={reminder.every === 'off'}>
    <div class="when">
      {#if reminder.every === 'weekly'}
        <Select
          value={String(reminder.weekday)}
          ariaLabel={$t('inboxRun.settings.day')}
          items={weekdayItems}
          on:change={(e) => void setRunReminder({ weekday: Number(e.detail) })}
        />
      {/if}
      <input
        class="time"
        type="time"
        aria-label={$t('inboxRun.settings.time')}
        value={reminder.time}
        disabled={reminder.every === 'off'}
        on:change={(e) => e.currentTarget.value && void setRunReminder({ time: e.currentTarget.value })}
      />
    </div>
  </Row>
</Card>

<Card title={$t('settings.list.splitInbox')}>
  <Row id="split-inbox" label={$t('settings.list.splitInbox')} hint={$t('settings.list.splitInboxHint')}>
    <ToggleSwitch
      checked={$prefs.splitInbox}
      label={$t('settings.list.splitInbox')}
      on:change={(e) => setSplitInbox(e.detail)}
    />
  </Row>
  <Row id="split-tabs" label={$t('settings.list.splitTabs')} hint={$t('settings.list.splitTabsHint')} stacked disabled={!$prefs.splitInbox}>
    <SplitEditor />
  </Row>
</Card>

<Card title={$t('list.card.dateTime')}>
  <Row id="date-time" label={$t('settingsPanel.dateTime')} hint={$t('settingsPanel.dateTimeNote')}>
    <ListPreview slot="preview" />
    <ToggleSwitch
      checked={$prefs.showDateTime}
      label={$t('settingsPanel.dateTime')}
      on:change={(e) => setToggle('showDateTime', e.detail)}
    />
  </Row>
</Card>

<Card title={$t('list.card.selection')}>
  <Row id="multi-select" label={$t('settingsPanel.toggle.multiSelect')} hint={$t('settingsPanel.hint.multiSelect')}>
    <SelectionPreview slot="preview" enabled={$prefs.multiSelectEnabled} showCount={$prefs.showSelectedCount} />
    <ToggleSwitch
      checked={$prefs.multiSelectEnabled}
      label={$t('settingsPanel.toggle.multiSelect')}
      on:change={(e) => setMultiSelectEnabled(e.detail)}
    />
  </Row>
  <Row id="selected-count" label={$t('settingsPanel.toggle.showSelectedCount')} disabled={!multi}>
    <SelectionPreview slot="preview" showCount={$prefs.showSelectedCount} />
    <ToggleSwitch
      checked={$prefs.showSelectedCount}
      disabled={!multi}
      label={$t('settingsPanel.toggle.showSelectedCountAria')}
      on:change={(e) => setShowSelectedCount(e.detail)}
    />
  </Row>
  <Row id="select-all-scope" label={$t('settingsPanel.label.selectAllScope')} hint={$t('settingsPanel.hint.selectAllScope')} disabled={!multi}>
    <SelectionPreview slot="preview" showCount scope={$prefs.selectAllScope as 'offer' | 'all' | 'loaded'} />
    <Select
      value={$prefs.selectAllScope}
      disabled={!multi}
      ariaLabel={$t('settingsPanel.label.selectAllScope')}
      items={selectAllScopeItems}
      on:change={(e) => setSelectAllScope(e.detail as SelectAllScope)}
    />
  </Row>
  <Row id="select-all-unified" label={$t('settingsPanel.toggle.selectAllUnified')} hint={$t('settingsPanel.hint.selectAllUnified')} disabled={!multi}>
    <ToggleSwitch
      checked={$prefs.selectAllUnified}
      disabled={!multi}
      label={$t('settingsPanel.toggle.selectAllUnified')}
      on:change={(e) => setSelectAllUnified(e.detail)}
    />
  </Row>
</Card>

<Card title={$t('settingsPanel.subhead.searchSort')} description={$t('settingsPanel.hint.searchSort')}>
  {#each searchSortRows as row (row.kind)}
    <Row id={`search-sort-${row.kind}`} label={$t(row.label)}>
      <Select
        value={searchSortPref($prefs, row.kind)}
        ariaLabel={$t(row.label)}
        items={searchSortItems(row.kind)}
        on:change={(e) => setSearchSort(row.kind, e.detail as SearchSortPref)}
      />
    </Row>
  {/each}
</Card>

<Card title={$t('settingsPanel.category.avatars')}>
  <Row id="avatar-source" label={$t('settingsPanel.label.senderPhotos')} hint={$t('settingsPanel.hint.avatarSource')}>
    <Select
      value={$prefs.avatarSource}
      ariaLabel={$t('settingsPanel.label.senderPhotos')}
      items={avatarSourceItems}
      on:change={(e) => setAvatarSource(e.detail)}
    />
  </Row>
  <Row
    id="avatar-style"
    label={$t('settingsPanel.label.generatedStyle')}
    hint={`${$t('settingsPanel.hint.previewSender')} ${sampleEmail}`}
    stacked
  >
    <div class="fill">
      <ChoiceCards
        label={$t('settingsPanel.label.generatedStyle')}
        value={$prefs.avatarStyle}
        options={avatarStyles}
        minWidth={110}
        on:change={(e) => setAvatarStyle(e.detail as PfpStyle)}
        let:option
      >
        <span class="sample">
          <img
            src={pfpDataUri(option.key as PfpStyle, sampleEmail, sampleInitials)}
            alt=""
            aria-hidden="true"
            width="48"
            height="48"
          />
        </span>
      </ChoiceCards>
    </div>
  </Row>
</Card>

<Card title={$t('rowActions.card')}>
  <Row id="row-actions" label={$t('rowActions.toggle')} hint={$t('rowActions.toggleHint')}>
    <ToggleSwitch checked={$prefs.rowActions} label={$t('rowActions.toggle')} on:change={(e) => setRowActions(e.detail)} />
  </Row>
  <Row id="row-action-list" label={$t('rowActions.choose')} hint={$t('rowActions.chooseHint')} stacked disabled={!$prefs.rowActions}>
    <RowActionsEditor value={$prefs.rowActionList} disabled={!$prefs.rowActions} on:change={(e) => setRowActionList(e.detail)} />
  </Row>
</Card>

<Card title={$t('swipe.card')} description={$t('swipe.cardHint')}>
  <Row id="swipe-enabled" label={$t('settingsPanel.toggle.swipeEnabled')} hint={$t('settingsPanel.hint.swipeEnable')}>
    <span slot="preview">
      <SwipeSkeleton direction="left" action={$prefs.swipeLeftShort} label={swipeLabel($prefs.swipeLeftShort)} />
    </span>
    <ToggleSwitch
      checked={$prefs.swipeEnabled}
      label={$t('settingsPanel.toggle.swipeEnabled')}
      on:change={(e) => setSwipeEnabled(e.detail)}
    />
  </Row>
  {#each swipeSlots as slot (slot.key)}
    <Row id={slot.id} label={$t(slot.label)} hint={slot.long ? $t('swipe.longHint') : ''} disabled={!$prefs.swipeEnabled}>
      <span slot="preview">
        <SwipeSkeleton
          direction={slot.dir}
          action={$prefs[slot.key]}
          label={swipeLabel($prefs[slot.key])}
          reach={slot.long ? 0.68 : 0.34}
        />
      </span>
      <Select
        disabled={!$prefs.swipeEnabled}
        value={$prefs[slot.key]}
        ariaLabel={$t(slot.label)}
        items={swipeActionItems}
        on:change={(e) => setSwipeSlot(slot.key, e.detail)}
      />
    </Row>
  {/each}
</Card>

<style>
  .fill {
    flex: 1;
    min-width: 0;
  }

  .when {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
  }

  .time {
    min-height: var(--control-height);
    padding: 0 var(--space-3);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-base);
    font-family: inherit;
    font-size: var(--fz-label);
    color: var(--text-primary);
  }

  .time:disabled {
    opacity: 0.5;
  }

  .note {
    margin: 0;
    font-size: var(--fz-label);
    color: var(--text-tertiary);
  }

  .sample {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 72px;
    background: var(--surface-sunken);
  }

  .sample img {
    border-radius: 50%;
  }

</style>
