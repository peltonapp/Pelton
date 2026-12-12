<script lang="ts">
  // the tracking report: how much mail tried to track the reader over a
  // period, day by day, which mail services were behind it and every sender by
  // how much they tried, with the state of each unsubscribe. It takes the place
  // of the message list and the reading pane like the newsletter manager;
  // Escape or the close button brings those back. Everything comes from
  // counters kept on this device.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import { get } from 'svelte/store'
  import shieldIcon from '@phosphor-icons/core/assets/duotone/shield-check-duotone.svg?raw'
  import funnelIcon from '@phosphor-icons/core/assets/duotone/funnel-simple-duotone.svg?raw'
  import sortIcon from '@phosphor-icons/core/assets/duotone/sort-ascending-duotone.svg?raw'
  import envelopeIcon from '@phosphor-icons/core/assets/duotone/envelope-simple-duotone.svg?raw'
  import usersIcon from '@phosphor-icons/core/assets/duotone/users-duotone.svg?raw'
  import receiptIcon from '@phosphor-icons/core/assets/duotone/checks-duotone.svg?raw'
  import bellSlashIcon from '@phosphor-icons/core/assets/duotone/bell-slash-duotone.svg?raw'
  import trashIcon from '@phosphor-icons/core/assets/duotone/trash-duotone.svg?raw'
  import xIcon from '@phosphor-icons/core/assets/regular/x.svg?raw'
  import Ph from '../common/Ph.svelte'
  import Avatar from '../common/Avatar.svelte'
  import Select from '../common/Select.svelte'
  import EmptyState from '../common/EmptyState.svelte'
  import ErrorState from '../common/ErrorState.svelte'
  import ToggleSwitch from '../common/ToggleSwitch.svelte'
  import CountUp from '../insights/CountUp.svelte'
  import Segmented from '../settings2/ui/Segmented.svelte'
  import { locale, t } from '../../lib/i18n'
  import { tip } from '../../lib/tip'
  import { dayKey } from '../../lib/caldate'
  import { fill } from '../../lib/passport'
  import {
    activityBars,
    activityStep,
    filterSenders,
    kindTotals,
    maxTotal,
    reportPeriods,
    reportSorts,
    senderBar,
    serviceShares,
    sortSenders,
    trackersOf,
    unknownService,
    type ActivityBar,
    type ReportPeriod,
    type ReportSort,
  } from '../../lib/privacyreport'
  import { blockUnsubscribedSender, clearPrivacyHistory, dismissStillSending, privacyReport } from '../../lib/api'
  import { onPrivacyChanged } from '../../lib/events'
  import type { NewsletterSender } from '../../lib/mailstats'
  import { popupIsOpen } from '../../lib/popups'
  import { askConfirm, confirmRequest } from '../../stores/confirm'
  import { closeMailScreen } from '../../stores/mailscreen'
  import { loadNewsletters, newsletters, unsubscribeSenders } from '../../stores/newsletters'
  import { prefs, setPrivacyCounters } from '../../stores/prefs'
  import { setDraft, submitSearch } from '../../stores/search'
  import { reportFilter } from '../../stores/trust'
  import { errorMessage, toastError } from '../../stores/toast'
  import type { PrivacyReport, PrivacySender } from '../../lib/types'

  const dispatch = createEventDispatcher<{ close: void }>()

  /** Services listed before the rest fold away. */
  const servicesShown = 6

  let period: ReportPeriod = 30
  let sort: ReportSort = 'tracking'
  let filter = get(reportFilter)
  reportFilter.set('')
  let service: string | null = null
  let allServices = false

  let report: PrivacyReport | null = null
  let error = ''
  let busy = false
  let announce = ''
  let request = 0

  async function load(): Promise<void> {
    const mine = ++request
    try {
      const r = await privacyReport(period)
      if (mine === request) {
        report = r
        error = ''
      }
    } catch (err) {
      if (mine === request) {
        error = errorMessage(err)
      }
    }
  }

  $: period, void load()

  let stop: (() => void) | undefined
  onMount(() => {
    stop = onPrivacyChanged(() => void load())
    void loadNewsletters()
  })
  onDestroy(() => stop?.())

  $: periodOptions = reportPeriods.map((d) => ({ key: String(d), label: d === 0 ? $t('privacy.report.all') : fill($t('privacy.report.days'), { n: d }) }))
  $: sortItems = reportSorts.map((s) => ({ value: s, label: $t(`privacy.report.sort.${s}`) }))
  $: sortLabel = $t(`privacy.report.sort.${sort}`)
  $: rows = report ? sortSenders(filterSenders(report.rows, filter, service), sort) : []
  $: max = report ? maxTotal(report.rows) : 0
  $: kinds = report ? kindTotals(report.rows) : { pixels: 0, receipts: 0 }
  $: services = report ? serviceShares(report.rows) : []
  $: serviceMax = services.reduce((m, s) => Math.max(m, s.count), 0)
  $: shownServices = allServices ? services : services.slice(0, servicesShown)
  $: bars = report ? activityBars(report.days, period, dayKey(new Date())) : []
  $: barMax = bars.reduce((m, b) => Math.max(m, b.trackers + b.links), 0)
  $: step = activityStep(period)
  $: periodText = period === 0 ? $t('privacy.report.allTime') : fill($t('privacy.report.inDays'), { n: period })
  $: unsubscribable = new Map($newsletters.senders.filter((n) => n.unsubscribeKind !== '' && !n.unsubscribedAt).map((n) => [n.email.toLowerCase(), n]))

  function num(n: number): string {
    return Math.round(n).toLocaleString($locale)
  }

  function dayText(day: string, opts: Intl.DateTimeFormatOptions): string {
    const [y, m, d] = day.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString($locale, opts)
  }

  function barDate(b: ActivityBar): string {
    if (step === 'week') {
      return fill($t('privacy.report.weekOf'), { date: dayText(b.start, { day: 'numeric', month: 'short', year: 'numeric' }) })
    }
    if (step === 'month') {
      return dayText(b.start, { month: 'long', year: 'numeric' })
    }
    return dayText(b.start, { weekday: 'short', day: 'numeric', month: 'short' })
  }

  function edgeDate(b: ActivityBar): string {
    return step === 'month' ? dayText(b.start, { month: 'short', year: 'numeric' }) : dayText(b.start, { day: 'numeric', month: 'short' })
  }

  function barText(b: ActivityBar): string {
    return fill($t('privacy.report.bar'), { date: barDate(b), trackers: num(b.trackers), links: num(b.links) })
  }

  function serviceName(name: string): string {
    return name === unknownService ? $t('privacy.report.unknownService') : name
  }

  function pickService(name: string): void {
    service = service === name ? null : name
  }

  function since(s: PrivacySender): string {
    const d = new Date(s.first || s.unsub?.at || '')
    return Number.isNaN(d.getTime()) ? '' : fill($t('privacy.report.since'), { date: d.toLocaleDateString($locale, { year: 'numeric', month: 'short' }) })
  }

  function nameOf(s: PrivacySender): string {
    return s.name || s.address
  }

  function pct(fraction: number): string {
    return `${Math.min(100, fraction * 100)}%`
  }

  function showMail(s: PrivacySender): void {
    closeMailScreen()
    setDraft({ text: '', chips: [{ field: 'from', value: s.address, label: nameOf(s) }] })
    submitSearch()
  }

  function unsubscribe(n: NewsletterSender): void {
    void unsubscribeSenders([n])
  }

  async function act(run: () => Promise<void>, done: string): Promise<void> {
    busy = true
    try {
      await run()
      announce = done
      await load()
    } catch (err) {
      toastError(errorMessage(err))
    } finally {
      busy = false
    }
  }

  async function clearHistory(): Promise<void> {
    const ok = await askConfirm({ title: $t('privacy.report.clear'), body: $t('privacy.report.clearConfirm'), confirmLabel: $t('privacy.report.clear'), danger: true })
    if (ok) {
      await act(clearPrivacyHistory, $t('privacy.report.clear'))
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || popupIsOpen() || get(confirmRequest) !== null) {
      return
    }
    const target = event.target as HTMLElement | null
    if (target?.closest?.('input') && filter !== '') {
      filter = ''
      return
    }
    dispatch('close')
  }
</script>

<svelte:window on:keydown={onKeydown} />

<section class="report" aria-labelledby="privacy-report-title">
  <header class="head">
    <div class="title">
      <Ph svg={shieldIcon} size={18} />
      <h2 id="privacy-report-title">{$t('privacy.report.title')}</h2>
    </div>
    <button type="button" class="icon" aria-label={$t('privacy.report.close')} use:tip={{ text: $t('privacy.report.close'), shortcut: 'Esc' }} on:click={() => dispatch('close')}>
      <Ph svg={xIcon} size={15} />
    </button>
  </header>

  <div class="bar">
    <label class="filter">
      <Ph svg={funnelIcon} size={13} />
      <input type="text" autocomplete="off" spellcheck="false" placeholder={$t('privacy.report.filter')} aria-label={$t('privacy.report.filter')} bind:value={filter} />
    </label>
    <Segmented value={String(period)} options={periodOptions} label={$t('privacy.report.period')} on:change={(e) => (period = Number(e.detail) as ReportPeriod)} />
    <span class="sort">
      <Ph svg={sortIcon} size={14} />
      <Select value={sort} items={sortItems} ariaLabel={$t('privacy.report.sort')} on:change={(e) => (sort = e.detail as ReportSort)} />
    </span>
  </div>

  <div class="scroll">
    {#if error}
      <ErrorState message={error} onRetry={() => void load()} />
    {:else if !report}
      <div class="loading" aria-busy="true">
        <span class="sr">{$t('privacy.report.loading')}</span>
        <div class="skel hero-skel"></div>
        <div class="skel row-skel"></div>
        <div class="skel row-skel"></div>
        <div class="skel row-skel"></div>
      </div>
    {:else if report.rows.length === 0}
      {#if report.counting}
        <EmptyState icon={shieldIcon} title={$t('privacy.report.emptyTitle')} detail={$t('privacy.report.empty')} />
      {:else}
        <EmptyState
          kind="setup"
          icon={shieldIcon}
          title={$t('privacy.report.offTitle')}
          detail={$t('privacy.report.offDetail')}
          actionLabel={$t('privacy.report.turnOn')}
          onAction={() => setPrivacyCounters(true)}
        />
      {/if}
    {:else}
      <div class="hero">
        <div class="headline">
          <span class="big"><CountUp value={report.trackers} format={num} /></span>
          <span class="unit">{fill($t('privacy.report.blocked'), { period: periodText })}</span>
          <span class="across">{fill($t('privacy.report.across'), { senders: num(report.senders), mails: num(report.mails) })}</span>
          {#if !report.counting}
            <span class="off">{$t('privacy.report.off')}</span>
          {/if}
        </div>
        <dl class="tiles">
          <div class="tile">
            <dt><i class="swatch trackers" aria-hidden="true"></i>{$t('privacy.report.stat.pixels')}</dt>
            <dd>{num(kinds.pixels)}</dd>
          </div>
          <div class="tile">
            <dt><i class="swatch trackers" aria-hidden="true"></i>{$t('privacy.report.stat.receipts')}</dt>
            <dd>{num(kinds.receipts)}</dd>
          </div>
          <div class="tile">
            <dt><i class="swatch links" aria-hidden="true"></i>{$t('privacy.report.stat.links')}</dt>
            <dd>{num(report.links)}</dd>
          </div>
          <div class="tile">
            <dt><Ph svg={usersIcon} size={12} />{$t('privacy.report.stat.senders')}</dt>
            <dd>{num(report.senders)}</dd>
          </div>
        </dl>
      </div>

      <div class="panels">
        <section class="panel" aria-labelledby="privacy-report-activity">
          <h3 id="privacy-report-activity">{$t('privacy.report.activity')}</h3>
          {#if bars.length > 0}
            <figure class="chart">
              <svg viewBox={`0 0 ${bars.length * 10} 100`} preserveAspectRatio="none" role="img" aria-label={$t('privacy.report.chart')}>
                <line class="base" x1="0" y1="100" x2={bars.length * 10} y2="100" />
                {#each bars as b, i (b.start)}
                  {@const th = barMax > 0 ? (b.trackers / barMax) * 100 : 0}
                  {@const lh = barMax > 0 ? (b.links / barMax) * 100 : 0}
                  <g>
                    {#if b.trackers > 0}
                      <rect class="col trackers" x={i * 10 + 1.5} y={100 - th} width="7" height={th} />
                    {/if}
                    {#if b.links > 0}
                      <rect class="col links" x={i * 10 + 1.5} y={100 - th - lh} width="7" height={lh} />
                    {/if}
                    <rect class="hit" x={i * 10} y="0" width="10" height="100" use:tip={{ text: barText(b), side: 'top' }} />
                  </g>
                {/each}
              </svg>
              <div class="axis" aria-hidden="true">
                <span>{edgeDate(bars[0])}</span>
                <span>{edgeDate(bars[bars.length - 1])}</span>
              </div>
              <table class="sr">
                <caption>{$t('privacy.report.chart')}</caption>
                <tbody>
                  {#each bars as b (b.start)}
                    <tr><th scope="row">{barDate(b)}</th><td>{$t('privacy.report.stat.trackers')} {b.trackers}</td><td>{$t('privacy.report.stat.links')} {b.links}</td></tr>
                  {/each}
                </tbody>
              </table>
            </figure>
          {/if}
          <p class="legend">
            <span><i class="swatch trackers" aria-hidden="true"></i>{$t('privacy.report.stat.trackers')}</span>
            <span><i class="swatch links" aria-hidden="true"></i>{$t('privacy.report.stat.links')}</span>
          </p>
        </section>

        {#if services.length > 0}
          <section class="panel" aria-labelledby="privacy-report-services">
            <h3 id="privacy-report-services">{$t('privacy.report.services')}</h3>
            <ul class="services">
              {#each shownServices as s (s.service)}
                <li>
                  <button type="button" class="service" class:on={service === s.service} aria-pressed={service === s.service} on:click={() => pickService(s.service)}>
                    <span class="svc-name" class:unknown={s.service === unknownService}>{serviceName(s.service)}</span>
                    <span class="svc-track" aria-hidden="true"><span class="svc-fill" style:width={pct(serviceMax > 0 ? s.count / serviceMax : 0)}></span></span>
                    <span class="svc-num">{num(s.count)}</span>
                    <span class="svc-senders"><Ph svg={usersIcon} size={12} /><span class="sr">{$t('privacy.report.stat.senders')}</span>{num(s.senders)}</span>
                  </button>
                </li>
              {/each}
            </ul>
            {#if services.length > servicesShown}
              <button type="button" class="link" aria-expanded={allServices} on:click={() => (allServices = !allServices)}>
                {allServices ? $t('privacy.report.fewerServices') : fill($t('privacy.report.moreServices'), { n: services.length - servicesShown })}
              </button>
            {/if}
          </section>
        {/if}
      </div>

      {#if service !== null}
        <div class="active-filter">
          <span class="chip">{serviceName(service)}</span>
          <button type="button" class="icon small" aria-label={$t('privacy.report.allServices')} use:tip={{ text: $t('privacy.report.allServices') }} on:click={() => (service = null)}>
            <Ph svg={xIcon} size={12} />
          </button>
        </div>
      {/if}

      {#if rows.length === 0}
        <p class="nomatch">{$t('privacy.report.noMatch')}</p>
      {:else}
        <ul class="senders" aria-label={fill($t('privacy.report.list'), { sort: sortLabel })}>
          {#each rows as s, i (s.address)}
            {@const part = senderBar(s, max)}
            {@const offer = s.unsub ? undefined : unsubscribable.get(s.address.toLowerCase())}
            <li class="sender">
              <div class="line">
                <button
                  type="button"
                  class="main"
                  aria-label={fill($t('privacy.report.showMail'), { name: nameOf(s) })}
                  aria-describedby={`privacy-sender-${i}`}
                  on:click={() => showMail(s)}
                >
                  <Avatar name={s.name} email={s.address} size={28} />
                  <span class="who">
                    <span class="name-line">
                      <span class="name" dir="auto">{nameOf(s)}</span>
                      {#each s.companies as c (c)}<span class="chip">{c}</span>{/each}
                    </span>
                    {#if s.name}<span class="addr" dir="ltr">{s.address}</span>{/if}
                  </span>
                  <span class="figures" id={`privacy-sender-${i}`}>
                    <span class="share" aria-hidden="true">
                      <span class="seg trackers" style:width={pct(part.trackers)}></span>
                      <span class="seg links" style:width={pct(part.links)}></span>
                    </span>
                    <span class="stats">
                      <span class="stat"><i class="swatch trackers" aria-hidden="true"></i><span class="sr">{$t('privacy.report.stat.trackers')}</span>{num(trackersOf(s))}</span>
                      <span class="stat"><i class="swatch links" aria-hidden="true"></i><span class="sr">{$t('privacy.report.stat.links')}</span>{num(s.links)}</span>
                      <span class="stat"><Ph svg={envelopeIcon} size={12} /><span class="sr">{$t('privacy.report.stat.mails')}</span>{num(s.mails)}</span>
                      {#if s.receipts > 0}
                        <span class="stat"><Ph svg={receiptIcon} size={12} /><span class="sr">{$t('privacy.report.stat.receipts')}</span>{num(s.receipts)}</span>
                      {/if}
                      {#if since(s)}<span class="since">{since(s)}</span>{/if}
                    </span>
                  </span>
                </button>
                {#if offer}
                  <button type="button" class="act" aria-label={$t('newsletters.action.unsubscribeFrom').replace('{name}', nameOf(s))} on:click={() => unsubscribe(offer)}>
                    <Ph svg={bellSlashIcon} size={14} />{$t('newsletters.action.unsubscribe')}
                  </button>
                {/if}
              </div>
              {#if s.unsub}
                {@const u = s.unsub}
                <div class="status">
                  <span class="done">{fill($t('shield.unsub.done'), { date: new Date(u.at).toLocaleDateString($locale) })}</span>
                  {#if u.blocked !== ''}
                    <span>{$t(`shield.unsub.blocked.${u.blocked}`)}</span>
                  {/if}
                  {#if u.stillSending}
                    <span class="still">{fill($t('shield.unsub.still'), { name: nameOf(s), date: new Date(u.at).toLocaleDateString($locale, { day: 'numeric', month: 'short' }) })}</span>
                    {#if u.blocked === ''}
                      <button type="button" class="act" disabled={busy} on:click={() => act(() => blockUnsubscribedSender(u.sender, 'junk'), $t('shield.unsub.blocked.junk'))}>{$t('shield.unsub.junk')}</button>
                    {/if}
                    <button type="button" class="act" disabled={busy} on:click={() => act(() => dismissStillSending(u.sender), $t('shield.unsub.dismiss'))}>{$t('shield.unsub.dismiss')}</button>
                  {/if}
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>

  <footer class="foot">
    <ToggleSwitch checked={$prefs.privacyCounters} label={$t('privacy.counters.label')} on:change={(e) => setPrivacyCounters(e.detail)} />
    <span class="keep" aria-hidden="true">{$t('privacy.counters.label')}</span>
    <span class="grow"></span>
    <button type="button" class="act quiet danger" disabled={busy} on:click={clearHistory}>
      <Ph svg={trashIcon} size={14} />{$t('privacy.report.clear')}
    </button>
  </footer>
  <span class="sr" role="status" aria-live="polite">{announce}</span>
</section>

<style>
  .report {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    min-height: 0;
    background: var(--surface-base);
    color: var(--text-primary);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .title {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    color: var(--text-secondary);
  }

  h2 {
    margin: 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  h3 {
    margin: 0;
    font-size: var(--fz-meta);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
  }

  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-3);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    cursor: var(--cursor-action);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out);
  }

  .icon.small {
    padding: var(--space-2);
  }

  .icon:hover {
    background: var(--surface-hover);
    color: var(--text-primary);
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .filter {
    flex: 1;
    min-width: calc(var(--space-6) * 6);
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: var(--control-height);
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    color: var(--text-tertiary);
  }

  .filter:focus-within {
    border-color: var(--accent);
  }

  .filter input {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-label);
  }

  .sort {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-tertiary);
    font-size: var(--fz-label);
    white-space: nowrap;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--space-5) var(--space-5) var(--space-4);
  }

  .loading {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .skel {
    border-radius: var(--radius-card);
    background: var(--surface-sunken);
    animation: pulse calc(var(--motion-slow) * 4) var(--ease-in-out) infinite alternate;
  }

  .hero-skel {
    height: calc(var(--space-6) * 5);
  }

  .row-skel {
    height: calc(var(--space-6) * 2);
  }

  @keyframes pulse {
    to {
      opacity: 0.45;
    }
  }

  .hero {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-5) var(--space-6);
    padding-bottom: var(--space-5);
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .headline {
    flex: 1 1 calc(var(--space-6) * 10);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
  }

  .big {
    font-size: calc(var(--fz-title) * 2.4);
    font-weight: var(--fw-bold);
    line-height: 1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  .unit {
    font-size: var(--fz-body);
    font-weight: var(--fw-medium);
  }

  .across {
    font-size: var(--fz-label);
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
  }

  .off {
    font-size: var(--fz-label);
    color: var(--warning);
  }

  .tiles {
    flex: 2 1 calc(var(--space-6) * 14);
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(var(--space-6) * 5), 1fr));
    gap: var(--space-3);
    margin: 0;
  }

  .tile {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    padding: var(--space-3) var(--space-4);
    border: var(--hairline) solid var(--border-subtle);
    border-radius: var(--radius-card);
    background: var(--surface-raised);
  }

  .tile dt {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    overflow: hidden;
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .tile dd {
    margin: 0;
    font-size: var(--fz-title);
    font-weight: var(--fw-semibold);
    font-variant-numeric: tabular-nums;
  }

  .swatch {
    flex: none;
    display: inline-block;
    width: var(--space-3);
    height: var(--space-3);
    border-radius: var(--space-1);
  }

  .trackers {
    background: var(--cal-1);
    fill: var(--cal-1);
  }

  .links {
    background: var(--cal-4);
    fill: var(--cal-4);
  }

  .panels {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(var(--space-6) * 12)), 1fr));
    gap: var(--space-5) var(--space-6);
    padding: var(--space-5) 0;
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }

  .chart {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  svg {
    display: block;
    width: 100%;
    height: calc(var(--space-6) * 4);
  }

  .base {
    stroke: var(--border-default);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  .col {
    transform-box: fill-box;
    transform-origin: bottom;
    animation: grow-y var(--motion-slow) var(--ease-out) both;
  }

  .hit {
    fill: transparent;
  }

  g:hover .col {
    opacity: 0.7;
  }

  @keyframes grow-y {
    from {
      transform: scaleY(0);
    }
  }

  .axis {
    display: flex;
    justify-content: space-between;
    gap: var(--space-4);
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
    white-space: nowrap;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-5);
    margin: 0;
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
  }

  .legend span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .services {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .service {
    display: grid;
    grid-template-columns: minmax(calc(var(--space-6) * 3), 1fr) minmax(calc(var(--space-6) * 2), 2fr) auto auto;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: var(--hairline) solid transparent;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: var(--fz-label);
    text-align: start;
    cursor: var(--cursor-action);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .service:hover {
    background: var(--surface-hover);
  }

  .service.on {
    border-color: var(--accent);
    background: var(--selection-bg);
    color: var(--text-primary);
  }

  .svc-name {
    overflow: hidden;
    color: var(--text-primary);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .svc-name.unknown {
    color: var(--text-tertiary);
  }

  .svc-track {
    height: var(--space-3);
    border-radius: var(--space-1);
    background: var(--surface-sunken);
    overflow: hidden;
  }

  .svc-fill {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: color-mix(in srgb, var(--text-primary) 55%, transparent);
    transform-origin: 0 50%;
    animation: grow-x var(--motion-slow) var(--ease-out) both;
    transition: width var(--motion-base) var(--ease-out);
  }

  .svc-num,
  .svc-senders {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .svc-num {
    color: var(--text-primary);
    font-weight: var(--fw-medium);
    text-align: end;
  }

  .svc-senders {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
  }

  .link {
    align-self: flex-start;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--link);
    font: inherit;
    font-size: var(--fz-label);
    cursor: var(--cursor-action);
  }

  @keyframes grow-x {
    from {
      transform: scaleX(0);
    }
  }

  :global([dir='rtl']) .svc-fill,
  :global([dir='rtl']) .share {
    transform-origin: 100% 50%;
  }

  .active-filter {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding-top: var(--space-4);
  }

  .chip {
    flex: none;
    max-width: calc(var(--space-6) * 6);
    overflow: hidden;
    padding: 0 var(--space-3);
    border: var(--hairline) solid var(--border-subtle);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    color: var(--text-secondary);
    font-size: var(--fz-meta);
    font-weight: var(--fw-regular);
    line-height: var(--list-line-height);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .nomatch {
    margin: 0;
    padding: var(--space-6) 0;
    color: var(--text-tertiary);
    font-size: var(--fz-label);
    text-align: center;
  }

  .senders {
    margin: 0;
    padding: var(--space-3) 0 0;
    list-style: none;
  }

  .sender {
    border-bottom: var(--hairline) solid var(--border-subtle);
  }

  .sender:last-child {
    border-bottom: none;
  }

  .line {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--row-pad-y) var(--space-2);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: var(--cursor-action);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .main:hover {
    background: var(--surface-hover);
  }

  .main:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .who {
    flex: 1 1 calc(var(--space-6) * 7);
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name-line {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    overflow: hidden;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    color: var(--text-primary);
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .addr {
    overflow: hidden;
    color: var(--text-tertiary);
    font-size: var(--fz-meta);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .figures {
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--space-2);
    margin-inline-start: auto;
  }

  .share {
    display: flex;
    width: calc(var(--space-6) * 6);
    max-width: 100%;
    height: var(--space-3);
    border-radius: var(--space-1);
    background: var(--surface-sunken);
    overflow: hidden;
    transform-origin: 0 50%;
    animation: grow-x var(--motion-slow) var(--ease-out) both;
  }

  .seg {
    flex: none;
    height: 100%;
    transition: width var(--motion-base) var(--ease-out);
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    color: var(--text-secondary);
    font-size: var(--fz-meta);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .since {
    color: var(--text-tertiary);
  }

  .act {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--control-height);
    padding: 0 var(--space-4);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-control);
    background: var(--surface-base);
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fz-label);
    white-space: nowrap;
    cursor: var(--cursor-action);
  }

  .act:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .act:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .act.quiet {
    border-color: transparent;
    background: transparent;
    color: var(--text-secondary);
  }

  .act.danger:hover:not(:disabled) {
    background: var(--danger-bg);
    color: var(--danger);
  }

  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: 0 var(--space-2) var(--row-pad-y);
    padding-inline-start: calc(var(--space-6) + var(--space-5) + var(--space-2));
    color: var(--text-secondary);
    font-size: var(--fz-meta);
  }

  .done {
    color: var(--success);
  }

  .still {
    color: var(--warning);
  }

  .foot {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-top: var(--hairline) solid var(--border-subtle);
    color: var(--text-secondary);
    font-size: var(--fz-label);
  }

  .grow {
    flex: 1;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
