<script lang="ts">
  // the What's new page: the notable additions of the running release. the
  // largest few sit on top as large cards, the rest in a grid grouped by area.
  // picking a card opens the feature. the notes ship with the app; nothing is
  // fetched.
  import { createEventDispatcher } from 'svelte'
  import arrowIcon from '@phosphor-icons/core/assets/regular/arrow-right.svg?raw'
  import Modal from '../common/Modal.svelte'
  import Ph from '../common/Ph.svelte'
  import '../../theme/controls.css'
  import { whatsNewRelease } from '../../stores/whatsnew'
  import { openSpace } from '../../stores/space'
  import { openSettingsAt } from '../../stores/settingsnav'
  import { historyOpen } from '../../stores/undohistory'
  import { calendarView } from '../../stores/calendar'
  import { t } from '../../lib/i18n'
  import { dur } from '../../lib/motion'
  import { layoutEntries, type WhatsNewTarget } from '../../lib/whatsnew'
  import { whatsNewIcon } from './icons'

  const dispatch = createEventDispatcher<{ close: void }>()

  const animate = dur(1) > 0

  function show(target: WhatsNewTarget): void {
    dispatch('close')
    switch (target.kind) {
      case 'space':
        openSpace(target.space)
        break
      case 'settings':
        openSettingsAt(target.anchor)
        break
      case 'history':
        openSpace('mail')
        historyOpen.set(true)
        break
      case 'calendar-view':
        calendarView.set(target.view)
        openSpace('calendar')
        break
    }
  }

  $: release = $whatsNewRelease
  $: layout = layoutEntries(release?.entries ?? [])
  $: count = release?.entries.length ?? 0
  // each card's place in reading order, which staggers its entrance.
  $: order = new Map([...layout.featured, ...layout.groups.flatMap((g) => g.entries)].map((e, i) => [e.id, i]))
</script>

<Modal title={$t('whatsnew.title')} size="large" on:close={() => dispatch('close')}>
  {#if release && count > 0}
    <div class="page" class:animate>
      <div class="hero">
        <span class="version">{release.line}</span>
        <div class="hero-text">
          <p class="count">{$t('whatsnew.count').replace('{count}', String(count))}</p>
          <p class="lead">{$t('whatsnew.lead')}</p>
        </div>
      </div>

      {#if layout.featured.length > 0}
        <section aria-labelledby="wn-highlights">
          <h3 class="label" id="wn-highlights">{$t('whatsnew.highlights')}</h3>
          <div class="features">
            {#each layout.featured as entry (entry.id)}
              <article
                class="feature card"
                class:action={!!entry.target}
                style="--i: {order.get(entry.id)}"
                aria-labelledby="wn-{entry.id}-title"
              >
                <span class="tile large"><Ph svg={whatsNewIcon(entry.id)} size={20} /></span>
                <h4 id="wn-{entry.id}-title">{$t(entry.titleKey)}</h4>
                <p class="body">{$t(entry.bodyKey)}</p>
                {#if entry.target}
                  {@const target = entry.target}
                  <button
                    type="button"
                    class="cal-btn primary go"
                    aria-label={`${$t('whatsnew.show')}: ${$t(entry.titleKey)}`}
                    on:click={() => show(target)}
                  >
                    {$t('whatsnew.show')}
                    <Ph svg={arrowIcon} size={12} />
                  </button>
                {/if}
              </article>
            {/each}
          </div>
        </section>
      {/if}

      {#each layout.groups as g (g.group)}
        <section aria-labelledby="wn-group-{g.group}">
          <h3 class="label" id="wn-group-{g.group}">{$t(`whatsnew.group.${g.group}`)}</h3>
          <div class="grid">
            {#each g.entries as entry (entry.id)}
              {#if entry.target}
                {@const target = entry.target}
                <button
                  type="button"
                  class="item card action"
                  style="--i: {order.get(entry.id)}"
                  aria-labelledby="wn-{entry.id}-title"
                  aria-describedby="wn-{entry.id}-body"
                  on:click={() => show(target)}
                >
                  <span class="tile"><Ph svg={whatsNewIcon(entry.id)} size={16} /></span>
                  <span class="text">
                    <span class="title" id="wn-{entry.id}-title">{$t(entry.titleKey)}</span>
                    <span class="body" id="wn-{entry.id}-body">{$t(entry.bodyKey)}</span>
                  </span>
                  <span class="arrow"><Ph svg={arrowIcon} size={14} /></span>
                </button>
              {:else}
                <div class="item card" style="--i: {order.get(entry.id)}">
                  <span class="tile"><Ph svg={whatsNewIcon(entry.id)} size={16} /></span>
                  <span class="text">
                    <span class="title">{$t(entry.titleKey)}</span>
                    <span class="body">{$t(entry.bodyKey)}</span>
                  </span>
                </div>
              {/if}
            {/each}
          </div>
        </section>
      {/each}

      <div class="fade" aria-hidden="true"></div>
    </div>
  {:else}
    <p class="none">{$t('whatsnew.none')}</p>
  {/if}
</Modal>

<style>
  .page {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .hero {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin: 0 calc(-1 * var(--space-4));
    padding: var(--space-1) var(--space-4) var(--space-4);
    border-bottom: var(--hairline) solid var(--border-subtle);
    background: var(--surface-overlay);
  }

  .version {
    flex-shrink: 0;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-card);
    background: var(--selection-bg);
    color: var(--accent);
    font-size: var(--fz-title);
    font-weight: var(--fw-bold);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  .hero-text {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }

  .hero-text p {
    margin: 0;
  }

  .count {
    font-size: var(--fz-body);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .lead {
    font-size: var(--fz-label);
    line-height: 1.45;
    color: var(--text-secondary);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .label {
    margin: 0;
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
  }

  .features {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-4);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }

  @container (max-width: 640px) {
    .features {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @container (max-width: 480px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .card {
    border: var(--hairline) solid var(--border-subtle);
    border-radius: var(--radius-card);
    transition:
      transform var(--motion-fast) var(--ease-out),
      box-shadow var(--motion-fast) var(--ease-out),
      border-color var(--motion-fast) var(--ease-out),
      background-color var(--motion-fast) var(--ease-out);
  }

  .card.action:hover {
    transform: translateY(-1px);
    border-color: var(--border-default);
    box-shadow: var(--shadow-overlay);
  }

  .feature {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-5);
    border-color: color-mix(in srgb, var(--accent) 22%, var(--border-subtle));
    background: color-mix(in srgb, var(--accent) 5%, var(--surface-overlay));
  }

  .feature h4 {
    margin: var(--space-2) 0 0;
    font-size: var(--fz-heading);
    font-weight: var(--fw-semibold);
    color: var(--text-primary);
  }

  .feature .body {
    flex: 1;
    margin: 0;
  }

  .go {
    margin-top: var(--space-2);
  }

  .go::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-card);
  }

  .item {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-4);
    background: var(--surface-overlay);
    color: inherit;
    font: inherit;
    text-align: start;
  }

  button.item {
    cursor: var(--cursor-action);
  }

  button.item:hover {
    background: color-mix(in srgb, var(--accent) 4%, var(--surface-overlay));
  }

  button.item:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    border-radius: var(--radius-card);
  }

  .tile {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: calc(var(--space-6) + var(--space-2));
    height: calc(var(--space-6) + var(--space-2));
    border-radius: var(--radius-control);
    background: var(--hover-tint);
    color: var(--text-secondary);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out);
  }

  button.item:hover .tile,
  button.item:focus-visible .tile {
    background: var(--selection-bg);
    color: var(--accent);
  }

  .tile.large {
    width: calc(var(--space-6) + var(--space-4));
    height: calc(var(--space-6) + var(--space-4));
    border-radius: var(--radius-card);
    background: var(--selection-bg);
    color: var(--accent);
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }

  .title {
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    color: var(--text-primary);
  }

  .body {
    font-size: var(--fz-label);
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .arrow {
    display: inline-flex;
    flex-shrink: 0;
    align-self: center;
    color: var(--text-tertiary);
    opacity: 0.6;
    transition:
      transform var(--motion-fast) var(--ease-out),
      opacity var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out);
  }

  button.item:hover .arrow,
  button.item:focus-visible .arrow {
    transform: translateX(var(--space-1));
    opacity: 1;
    color: var(--accent);
  }

  :global([dir='rtl']) .arrow,
  :global([dir='rtl']) .go :global(.ph) {
    scale: -1 1;
  }

  .fade {
    position: sticky;
    bottom: 0;
    flex-shrink: 0;
    height: var(--space-6);
    margin: calc(-1 * var(--space-5)) calc(-1 * var(--space-4)) 0;
    background: linear-gradient(to bottom, transparent, var(--surface-overlay));
    pointer-events: none;
  }

  .animate .card {
    animation: wn-rise var(--motion-slow) var(--ease-out) backwards;
    animation-delay: calc(min(var(--i, 0), 14) * 24ms);
  }

  @keyframes wn-rise {
    from {
      opacity: 0;
      transform: translateY(var(--space-2));
    }
  }

  .none {
    margin: 0;
    font-size: var(--fz-body);
    color: var(--text-secondary);
  }
</style>
