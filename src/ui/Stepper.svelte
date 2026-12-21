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
  .st { display: grid; grid-template-columns: 4.5em 44px minmax(3ch, 1fr) 44px; align-items: center; gap: 6px; }
  .lb { color: var(--dust); font-size: 14px; }
  output { text-align: center; font: 600 18px var(--ui); font-variant-numeric: tabular-nums; animation: pop .28s var(--spring); }
  output.pos { color: var(--champagne); } output.neg { color: var(--periwinkle); }
  button { height: 44px; border-radius: 12px; border: 0; background: var(--merlot-2); box-shadow: inset 0 0 0 1px var(--line);
    font-size: 22px; line-height: 1; transition: transform .12s var(--out), background .2s; }
  button:active { transform: scale(.92); background: var(--line); }
  button:disabled { opacity: .3; }
  @keyframes pop { from { transform: scale(.7); opacity: .4; } }
</style>
