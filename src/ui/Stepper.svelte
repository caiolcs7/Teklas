<script lang="ts">
  let { label, value, min, max, onchange, fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`) }:
    { label: string; value: number; min: number; max: number; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
</script>

<div class="st" role="group" aria-label={label}>
  <span class="lb">{label}</span>
  <div><button type="button" class="tecla" data-nodrag aria-label="{label} menos" disabled={value <= min} onclick={() => onchange(value - 1)}>−</button>
  {#key value}<output>{fmt(value)}</output>{/key}
  <button type="button" class="tecla" data-nodrag aria-label="{label} mais" disabled={value >= max} onclick={() => onchange(value + 1)}>+</button></div>
</div>

<style>
  .st { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .lb { font-size: 15.5px; font-weight: 600; }
  .st div { display: grid; grid-template-columns: 44px minmax(3ch, 1fr) 44px; align-items: center; height: var(--sh, 44px); }
  output { min-width: 46px; padding: 0 4px; text-align: center; font: 700 18px/1 var(--fd); font-variant-numeric: tabular-nums; }
  button { height: 100%; font: 500 22px/1 var(--f); }
</style>
