<script lang="ts">
  let { label, value, min, max, onchange, fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`) }:
    { label: string; value: number; min: number; max: number; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
</script>

<div class="st" role="group" aria-label={label}>
  <span class="lb">{label}</span>
  <button type="button" aria-label="{label} menos" disabled={value <= min} onclick={() => onchange(value - 1)}>−</button>
  <output>{fmt(value)}</output>
  <button type="button" aria-label="{label} mais" disabled={value >= max} onclick={() => onchange(value + 1)}>+</button>
</div>

<style>
  .st { display: grid; grid-template-columns: 1fr 44px 3.2ch 44px; align-items: center; gap: 4px; }
  .lb { color: var(--muted); font-size: 13px; }
  output { text-align: center; font-variant-numeric: tabular-nums; font-size: 17px; }
  button { height: 44px; border-radius: 8px; background: var(--key); color: var(--ink); border: 1px solid var(--line); font-size: 20px; }
  button:active { transform: translateY(1px); }
  button:disabled { opacity: .35; }
</style>
