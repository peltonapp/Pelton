<script lang="ts">
  // a small line of how a count moved over time, for a tile. It carries no
  // axes: the tile's number is the reading, the line is its shape.

  /** One value per step, oldest first. */
  export let values: number[]

  const width = 100
  const height = 24

  $: max = Math.max(1, ...values)
  $: points = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * width : width / 2
      const y = height - (v / max) * (height - 2) - 1
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
</script>

{#if values.length > 1}
  <svg class="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" data-testid="sparkline">
    <polyline {points} />
  </svg>
{/if}

<style>
  .spark {
    display: block;
    width: 100%;
    height: calc(var(--space-6) - var(--space-1));
    margin-top: var(--space-2);
    color: var(--text-secondary);
  }

  polyline {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
</style>
