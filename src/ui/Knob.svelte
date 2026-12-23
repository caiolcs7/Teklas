<script lang="ts">
  /** Botão giratório: arraste para cima ou para baixo; toque duplo volta ao padrão. */
  let { label, value, min = 0, max = 1, def = 0, fmt = (v: number) => `${Math.round(v * 100)}%`, oninput, onchange }:
    { label: string; value: number; min?: number; max?: number; def?: number; fmt?: (v: number) => string; oninput?: (v: number) => void; onchange: (v: number) => void } = $props();
  let live = $state<number | null>(null), y0 = 0, v0 = 0, raf = 0, last = 0;
  const shown = $derived(live ?? value), pos = $derived((shown - min) / (max - min));
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  function down(e: PointerEvent) { if (e.timeStamp - last < 300) { live = null; onchange(def); last = 0; return; } last = e.timeStamp; y0 = e.clientY; v0 = value; live = value; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
  function move(e: PointerEvent) { if (live === null) return; live = clamp(v0 + ((y0 - e.clientY) / 170) * (max - min)); if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live !== null) oninput?.(live); }); }
  function up() { if (live === null) return; const v = live; live = null; if (v !== value) onchange(v); }
  function key(e: KeyboardEvent) { const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onchange(clamp(value + d * (max - min))); } }
</script>

<div data-nodrag class={['k', { on: live !== null }]} role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={fmt(shown)}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <path d="M14.3 49.7A25 25 0 1 1 49.7 49.7" pathLength="100" class="rail" /><path d="M14.3 49.7A25 25 0 1 1 49.7 49.7" pathLength="100" class="arc" stroke-dasharray="{pos * 100} 200" />
    <circle cx="32" cy="32" r="19" /><path d="M32 14v11" class="tip" style="transform:rotate({-135 + pos * 270}deg)" />
  </svg>
  <span>{label}</span><b>{fmt(shown)}</b>
</div>

<style>
  .k { display: grid; justify-items: center; width: 74px; touch-action: none; cursor: ns-resize; line-height: 1.15; }
  svg { width: 60px; height: 56px; transition: transform .16s cubic-bezier(.3, 1.4, .6, 1); } .on svg { transform: scale(1.14); } .on b { font-weight: 800; }
  .arc { transition: stroke-dasharray .2s cubic-bezier(.2, .8, .2, 1); } .tip { transition: transform .2s cubic-bezier(.2, .8, .2, 1); } .on .arc, .on .tip { transition: none; }
  path { fill: none; stroke-width: 4; stroke-linecap: round; } .arc { stroke-width: 4.5; } .rail { stroke: var(--rail, #ffffff24); } .arc { stroke: var(--arc, currentColor); }
  circle { fill: var(--cap, #0b0407); } .tip { transform-origin: 32px 32px; stroke: var(--tipc, #fff); stroke-width: 4.5; }
  span { font: 700 13px var(--f); font-stretch: 82%; white-space: nowrap; color: var(--mut); } b { font: 600 14px var(--f); font-stretch: 82%; font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
