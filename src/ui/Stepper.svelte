<script lang="ts">
  let { label, value, min, max, onchange, fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`) }:
    { label: string; value: number; min: number; max: number; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
</script>

<div class="st" role="group" aria-label={label}>
  <span class="lb">{label}</span>
  <div><button type="button" data-nodrag aria-label="{label} menos" disabled={value <= min} onclick={() => onchange(value - 1)}>−</button>
  {#key value}<output>{fmt(value)}</output>{/key}
  <button type="button" data-nodrag aria-label="{label} mais" disabled={value >= max} onclick={() => onchange(value + 1)}>+</button></div>
</div>

<style>
  .st { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .lb { color: var(--mut); font-size: 15px; }
  .st div { display: grid; grid-template-columns: 42px minmax(3ch, 1fr) 42px; align-items: center; height: var(--sh, 44px); border-radius: 13px; background: #00000040; }
  output { min-width: 42px; padding: 0 4px; text-align: center; font: 700 18px/1 var(--f); font-variant-numeric: tabular-nums; }
  button { height: 100%; border-radius: 13px; font: 600 22px/1 var(--f); transition: transform .14s var(--ease), background .14s; }
  button:active:not(:disabled) { background: #ffffff2b; transform: scale(.92); } button:disabled { opacity: .35; }
</style>
