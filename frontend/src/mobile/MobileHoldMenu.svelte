<script context="module" lang="ts">
  /** Where a choice sits around the finger. */
  export interface Spoke {
    x: number
    y: number
    angle: number
  }

  const toRad = Math.PI / 180

  /**
   * fan lays count choices on an arc around a point in a box. The arc opens
   * upward where there is room, and turns away from an edge that is too
   * close. Angles are in radians, 0 to the right and growing clockwise.
   */
  export function fan(
    count: number,
    centre: { x: number; y: number },
    box: { width: number; height: number; top: number },
    radius: number,
    size: number,
    step: number,
  ): { base: number; spokes: Spoke[]; shift: { x: number; y: number } } {
    const span = step * (count - 1)
    const pad = size / 2 + 6
    const at = (base: number): Spoke[] =>
      Array.from({ length: count }, (_, i) => {
        const angle = base - span / 2 + i * step
        return { angle, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
      })
    const fits = (spokes: Spoke[]): boolean =>
      spokes.every((s) => {
        const x = centre.x + s.x
        const y = centre.y + s.y
        return x >= pad && x <= box.width - pad && y >= box.top + pad && y <= box.height - pad
      })
    // straight up first, then a little to either side, and so on round.
    for (let turn = 0; turn <= 180; turn += 15) {
      for (const sign of turn === 0 ? [1] : [1, -1]) {
        const base = (-90 + sign * turn) * toRad
        const spokes = at(base)
        if (fits(spokes)) {
          return { base, spokes, shift: { x: 0, y: 0 } }
        }
      }
    }
    // a corner has no room for the arc at any turn: it opens toward the
    // middle of the box and moves in by as much as it would stick out.
    const base = Math.atan2(box.height / 2 - centre.y, box.width / 2 - centre.x)
    const spokes = at(base)
    const xs = spokes.map((s) => centre.x + s.x)
    const ys = spokes.map((s) => centre.y + s.y)
    const into = (low: number, high: number, min: number, max: number): number => (low < min ? min - low : high > max ? max - high : 0)
    return {
      base,
      spokes,
      shift: {
        x: into(Math.min(...xs), Math.max(...xs), pad, box.width - pad),
        y: into(Math.min(...ys), Math.max(...ys), box.top + pad, box.height - pad),
      },
    }
  }

  /** pick is the spoke a finger at dx, dy from the centre points at, or -1 near the centre, far out or between none. */
  export function pick(spokes: Spoke[], dx: number, dy: number, radius: number, step: number): number {
    const far = Math.hypot(dx, dy)
    if (far < radius * 0.34 || far > radius * 2) {
      return -1
    }
    const angle = Math.atan2(dy, dx)
    let best = -1
    let least = step * 0.7
    spokes.forEach((s, i) => {
      const off = Math.abs(Math.atan2(Math.sin(angle - s.angle), Math.cos(angle - s.angle)))
      if (off < least) {
        least = off
        best = i
      }
    })
    return best
  }
</script>

<script lang="ts">
  // the choices for a held row, fanned out around the finger that holds it.
  // The finger stays down: sliding toward a choice lights it and names it, and
  // letting go there runs it. Letting go without one asks for the plain list.
  import { createEventDispatcher, onMount } from 'svelte'
  import { fade } from 'svelte/transition'
  import Ph from '../components/common/Ph.svelte'
  import { t } from '../lib/i18n'
  import { phoneDuration } from './gesture'
  import { haptic } from './native'
  import type { SheetAction } from './MobileSheet.svelte'

  /** The choices, in the order they fan out. */
  export let actions: SheetAction[]
  /** What the menu is about, read out to assistive tech. */
  export let label: string
  /** Where the held row is on screen. */
  export let anchor: { top: number; bottom: number; left: number; right: number }
  /** Where the finger is on screen. */
  export let at: { x: number; y: number }

  const dispatch = createEventDispatcher<{ close: void; list: void }>()
  const radius = 96
  const size = 54
  const step = 39 * toRad
  // clear of the status bar and the title above the list.
  const topRoom = 56

  let layer: HTMLDivElement
  let held = true
  let active = -1
  let placed = false
  let centre = { x: 0, y: 0 }
  let spokes: Spoke[] = []
  let name = { x: 0, y: 0 }
  let ring = { top: 0, left: 0, width: 0, height: 0 }
  let origin = { x: 0, y: 0 }

  function choose(action: SheetAction): void {
    haptic(action.danger ? 'medium' : 'light')
    dispatch('close')
    action.run()
  }

  function onMove(event: PointerEvent): void {
    if (!held) {
      return
    }
    const next = pick(spokes, event.clientX - origin.x, event.clientY - origin.y, radius, step)
    if (next !== active) {
      active = next
      if (next >= 0) {
        haptic('selection')
      }
    }
  }

  function onUp(event: PointerEvent): void {
    if (!held) {
      return
    }
    held = false
    const chosen = pick(spokes, event.clientX - origin.x, event.clientY - origin.y, radius, step)
    if (chosen >= 0 && actions[chosen]) {
      choose(actions[chosen])
    } else {
      dispatch('list')
    }
  }

  function onCancel(): void {
    if (held) {
      held = false
      dispatch('list')
    }
  }

  // the list under the menu must not scroll with the finger that is choosing.
  function onTouchMove(event: TouchEvent): void {
    if (held && event.cancelable) {
      event.preventDefault()
    }
  }

  onMount(() => {
    const box = layer.getBoundingClientRect()
    origin = { x: at.x, y: at.y }
    centre = { x: at.x - box.left, y: at.y - box.top }
    ring = { top: anchor.top - box.top, left: anchor.left - box.left, width: anchor.right - anchor.left, height: anchor.bottom - anchor.top }
    const laid = fan(actions.length, centre, { width: box.width, height: box.height, top: topRoom }, radius, size, step)
    spokes = laid.spokes
    centre = { x: centre.x + laid.shift.x, y: centre.y + laid.shift.y }
    origin = { x: origin.x + laid.shift.x, y: origin.y + laid.shift.y }
    // the name of the lit choice sits beyond the arc, kept on the screen.
    const out = radius + size * 0.95
    name = {
      x: Math.min(box.width - 96, Math.max(96, centre.x + Math.cos(laid.base) * out)),
      y: Math.min(box.height - 24, Math.max(topRoom, centre.y + Math.sin(laid.base) * out)),
    }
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

<div class="layer" bind:this={layer} out:fade={{ duration: phoneDuration(120) }}>
  <button type="button" class="scrim" aria-label={$t('action.close')} in:fade={{ duration: phoneDuration(150) }} on:click={() => dispatch('close')}></button>
  <span class="ring" aria-hidden="true" style={`top:${ring.top}px;left:${ring.left}px;width:${ring.width}px;height:${ring.height}px`}></span>
  {#if placed}
    <div class="hub" role="menu" aria-label={label} style={`left:${centre.x}px;top:${centre.y}px`}>
      <span class="pulse" aria-hidden="true"></span>
      <span class="dot" class:aimed={active >= 0} aria-hidden="true"></span>
      {#each actions as action, i (action.label)}
        <button
          type="button"
          class="spoke"
          class:active={active === i}
          class:danger={action.danger}
          role="menuitem"
          aria-label={action.label}
          style={`--x:${spokes[i].x}px;--y:${spokes[i].y}px;--wait:${i * 26}ms`}
          on:click={() => choose(action)}
        >
          <Ph svg={action.icon} size={24} />
        </button>
      {/each}
    </div>
    {#if active >= 0}
      {#key active}
        <span class="name" class:danger={actions[active].danger} style={`left:${name.x}px;top:${name.y}px`}>{actions[active].label}</span>
      {/key}
    {/if}
  {/if}
</div>

<style>
  .layer {
    position: absolute;
    inset: 0;
    z-index: 40;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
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

  .hub {
    position: absolute;
    width: 0;
    height: 0;
  }

  /* one ripple from under the finger as the choices fly out. */
  .pulse {
    position: absolute;
    left: -96px;
    top: -96px;
    width: 192px;
    height: 192px;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
    opacity: 0;
    pointer-events: none;
    animation: pulse 420ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
  }

  .dot {
    position: absolute;
    left: -7px;
    top: -7px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--accent);
    opacity: 0.9;
    pointer-events: none;
    transition: scale 160ms var(--ease-out), opacity 160ms var(--ease-out);
  }

  .dot.aimed {
    scale: 0.55;
    opacity: 0.5;
  }

  .spoke {
    position: absolute;
    left: -27px;
    top: -27px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 54px;
    height: 54px;
    padding: 0;
    border: var(--hairline) solid var(--border-default);
    border-radius: 50%;
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
    color: var(--text-primary);
    transform: translate(var(--x), var(--y));
    -webkit-tap-highlight-color: transparent;
    /* each flies out from under the finger, a beat after the one before,
       and lands with a small overshoot. */
    animation: fly 340ms cubic-bezier(0.2, 1.25, 0.35, 1) var(--wait) both;
    transition:
      scale 170ms cubic-bezier(0.2, 1.6, 0.4, 1),
      background-color 110ms var(--ease-out),
      color 110ms var(--ease-out),
      border-color 110ms var(--ease-out);
  }

  .spoke.danger {
    color: var(--danger);
  }

  .spoke.active {
    scale: 1.26;
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-fg);
  }

  .spoke.danger.active {
    background: var(--danger);
    color: #ffffff;
  }

  .name {
    position: absolute;
    translate: -50% -50%;
    max-width: 180px;
    padding: var(--space-1) var(--space-4);
    overflow: hidden;
    border-radius: var(--radius-card);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
    color: var(--text-primary);
    font-size: var(--fz-list);
    font-weight: var(--fw-medium);
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    animation: name 140ms var(--ease-out) both;
  }

  .name.danger {
    color: var(--danger);
  }

  @keyframes fly {
    from {
      opacity: 0;
      transform: translate(0, 0) scale(0.2);
    }
    45% {
      opacity: 1;
    }
  }

  @keyframes pulse {
    from {
      opacity: 0.9;
      scale: 0.12;
    }
    to {
      opacity: 0;
      scale: 1.15;
    }
  }

  @keyframes name {
    from {
      opacity: 0;
      scale: 0.9;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spoke,
    .name {
      animation: none;
      transition: none;
    }

    .pulse {
      display: none;
    }
  }
</style>
