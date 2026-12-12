<script lang="ts">
  // the choices for a held row, opened right under it (or over it where there
  // is no room below). The finger that held the row can stay down: sliding it
  // onto a choice and letting go runs that choice. Letting go anywhere else
  // leaves the menu open to be tapped, and a tap outside closes it.
  import { createEventDispatcher, onMount } from 'svelte'
  import { fade } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import { t } from '../lib/i18n'
  import { phoneDuration } from './gesture'
  import { haptic } from './native'
  import type { SheetAction } from './MobileSheet.svelte'

  /** The choices, top to bottom. */
  export let actions: SheetAction[]
  /** What the menu is about, read out to assistive tech. */
  export let label: string
  /** Where the held row is on screen. */
  export let anchor: { top: number; bottom: number; left: number; right: number }
  /** Whether the finger that opened the menu is still down. */
  export let held = true

  const dispatch = createEventDispatcher<{ close: void }>()
  const gap = 6

  let layer: HTMLDivElement
  let menu: HTMLDivElement
  let active = -1
  let placed = false
  let above = false
  let top = 0
  let ring = { top: 0, left: 0, width: 0, height: 0 }

  function choose(action: SheetAction): void {
    haptic(action.danger ? 'medium' : 'light')
    dispatch('close')
    action.run()
  }

  function choiceAt(x: number, y: number): number {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-hold-choice]')
    return el && menu.contains(el) ? Number(el.dataset.holdChoice) : -1
  }

  function onMove(event: PointerEvent): void {
    if (!held) {
      return
    }
    const at = choiceAt(event.clientX, event.clientY)
    if (at !== active) {
      active = at
      if (at >= 0) {
        haptic('selection')
      }
    }
  }

  function onUp(event: PointerEvent): void {
    if (!held) {
      return
    }
    held = false
    const at = choiceAt(event.clientX, event.clientY)
    active = -1
    if (at >= 0 && actions[at]) {
      choose(actions[at])
    }
  }

  function onCancel(): void {
    held = false
    active = -1
  }

  // the list under the menu must not scroll with the finger that is choosing.
  function onTouchMove(event: TouchEvent): void {
    if (held && event.cancelable) {
      event.preventDefault()
    }
  }

  onMount(() => {
    const box = layer.getBoundingClientRect()
    ring = { top: anchor.top - box.top, left: anchor.left - box.left, width: anchor.right - anchor.left, height: anchor.bottom - anchor.top }
    const height = menu.offsetHeight
    const below = anchor.bottom - box.top + gap
    above = below + height > box.height - gap
    top = above ? Math.max(gap, anchor.top - box.top - gap - height) : below
    placed = true
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onCancel, true)
    window.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
    return () => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onCancel, true)
      window.removeEventListener('touchmove', onTouchMove, true)
    }
  })
</script>

<div class="layer" bind:this={layer}>
  <button type="button" class="scrim" aria-label={$t('action.close')} transition:fade={{ duration: phoneDuration(150) }} on:click={() => dispatch('close')}></button>
  <span class="ring" aria-hidden="true" style={`top:${ring.top}px;left:${ring.left}px;width:${ring.width}px;height:${ring.height}px`}></span>
  <div class="menu" class:placed class:above role="menu" aria-label={label} bind:this={menu} style={`top:${top}px`} out:fade={{ duration: phoneDuration(110) }}>
    {#each actions as action, i (action.label)}
      <button type="button" class="choice" class:danger={action.danger} class:active={active === i} role="menuitem" data-hold-choice={i} on:click={() => choose(action)}>
        <span>{action.label}</span>
        <Ph svg={action.icon} size={20} />
      </button>
    {/each}
  </div>
</div>

<style>
  .layer {
    position: absolute;
    inset: 0;
    z-index: 40;
    touch-action: none;
  }

  .scrim {
    position: absolute;
    inset: 0;
    border: none;
    background: var(--scrim);
  }

  /* the held row stays lit through the dimmed screen. */
  .ring {
    position: absolute;
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
    pointer-events: none;
  }

  .menu {
    position: absolute;
    inset-inline-end: var(--space-4);
    display: flex;
    flex-direction: column;
    width: min(260px, calc(100% - var(--space-4) * 2));
    padding: var(--space-1);
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
    opacity: 0;
    transform: scale(0.86);
    transform-origin: top right;
  }

  .menu.above {
    transform-origin: bottom right;
  }

  .menu.placed {
    opacity: 1;
    transform: none;
    transition:
      opacity 140ms var(--ease-out),
      transform 200ms cubic-bezier(0.2, 0.9, 0.3, 1.15);
  }

  :global(:root[data-reduce-motion='true']) .menu.placed {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .menu.placed {
      transition: none;
    }
  }

  .choice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-height: var(--target-min);
    padding: 0 var(--space-4);
    border: none;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text-primary);
    font-size: var(--fz-list);
    text-align: start;
    -webkit-tap-highlight-color: transparent;
    -webkit-user-select: none;
    user-select: none;
  }

  .choice :global(.ph) {
    color: var(--text-secondary);
  }

  .choice.active,
  .choice:active {
    background: var(--surface-hover);
  }

  .choice.danger,
  .choice.danger :global(.ph) {
    color: var(--danger);
  }
</style>
