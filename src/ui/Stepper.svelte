<script lang="ts">
  let { label, value, min, max, onchange, fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`) }:
    { label: string; value: number; min: number; max: number; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
</script>

<div class="st" role="group" aria-label={label}>
  <span class="lb">{label}</span>
  <button type="button" aria-label="{label} menos" disabled={value <= min} onclick={() => onchange(value - 1)}>−</button>
  {#key value}<output class={{ pos: value > 0, neg: value < 0 }}>{fmt(value)}</output>{/key}
  <button type="button" aria-label="{label} mais" disabled={value >= max} onclick={() => onchange(value + 1)}>+</button>
</div>

<style>
  .st { display: grid; grid-template-columns: 4.6em 44px minmax(3ch, 1fr) 44px; align-items: center; }
  .lb { color: var(--mut); font-size: 15px; }
  output { height: 44px; display: grid; place-items: center; background: var(--key); font: 700 20px var(--f); font-variant-numeric: tabular-nums; }
  button { height: 44px; border: 0; background: var(--key); font: 700 22px/1 var(--f); }
  button:first-of-type { border-radius: 3px 0 0 3px; } button:last-of-type { border-radius: 0 3px 3px 0; }
  button:active { background: var(--ink); color: var(--bg); }
  button:disabled { color: var(--mut); opacity: .5; }
</style>
