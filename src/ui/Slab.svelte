<script lang="ts">
  /** Fader largo do console: arraste em qualquer ponto, sem salto; toque duplo volta ao padrão. Na troca de preset ele corre sozinho até o novo valor. */
  let { label, value, min = 0, max = 1, def, color, delay = 0, row = false, fmt = (v: number) => `${Math.round(v * 100)}`, oninput, onchange }:
    { label: string; value: number; min?: number; max?: number; def: number; color: string; delay?: number; /** sempre deitado, com o nome em cima */ row?: boolean; fmt?: (v: number) => string; oninput: (v: number) => void; onchange: (v: number) => void } = $props();
  let track: HTMLElement, live = $state<number | null>(null), raf = 0, last = 0, from = 0, v0 = 0, len = 1, tall = true;
  const shown = $derived(live ?? value), pos = $derived((shown - min) / (max - min)), zero = $derived(min < 0 ? -min / (max - min) : 0);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  function down(e: PointerEvent) {
    if (e.timeStamp - last < 300) { last = 0; live = null; onchange(def); return; }
    last = e.timeStamp; const r = track.getBoundingClientRect(); tall = r.height > r.width; len = Math.max(90, tall ? r.height : r.width);
    from = tall ? -e.clientY : e.clientX; v0 = value; live = value; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (live === null) return; live = clamp(v0 + (((tall ? -e.clientY : e.clientX) - from) / len) * (max - min));
    if (min < 0 && Math.abs(live) < (max - min) * 0.025) live = 0; // encosta no centro
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live !== null) oninput(live); });
  }
  function up() { if (live === null) return; const v = live; live = null; if (v !== value) onchange(v); }
  function key(e: KeyboardEvent) { const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onchange(clamp(value + d * (max - min))); } }
</script>

<div class={['s', { on: live !== null, row }]} style="--c:{color};--a:{Math.min(pos, zero)};--n:{Math.abs(pos - zero)};--v:{pos};--w:{delay}ms" role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={fmt(shown)}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
  <b>{fmt(shown)}</b><div class="t" bind:this={track}><i></i><u></u></div><span>{label}</span>
</div>

<style>
  .s { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; justify-items: center; gap: 5px; height: 100%; touch-action: none; cursor: ns-resize; font: 700 14px/1.1 var(--f); font-stretch: 74%; }
  b { font: 700 17px/1 var(--f); font-stretch: 85%; font-variant-numeric: tabular-nums; } .on b { color: var(--c); }
  .t { position: relative; width: 100%; overflow: hidden; background: var(--key); container-type: size; }
  i { position: absolute; inset: 0; background: var(--c); transform-origin: bottom; transform: translateY(calc(var(--a) * -100%)) scaleY(var(--n)); }
  u { position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: var(--ink); transform: translateY(calc(var(--v) * (12px - 100cqh))); }
  i, u { transition: transform .5s var(--w) cubic-bezier(.3, 1.25, .5, 1); } .on i, .on u { transition: none; }
  .row { grid-template: 'n v' auto 't t' minmax(0, 1fr) / 1fr auto; justify-items: start; gap: 4px 6px; cursor: ew-resize; font-size: 14px; } .row span { grid-area: n; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; } .row b { grid-area: v; font-size: 14px; } .row .t { grid-area: t; }
  .row i { transform-origin: left; transform: translateX(calc(var(--a) * 100%)) scaleX(var(--n)); } .row u { top: 0; right: auto; width: 10px; height: auto; transform: translateX(calc(var(--v) * (100cqw - 10px))); }
  @media (max-width: 860px) and (min-height: 521px), (max-width: 860px) and (orientation: portrait) {
    .s { grid-template: 'n v' auto 't t' minmax(0, 1fr) / 1fr auto; justify-items: start; gap: 3px 4px; cursor: ew-resize; font-size: 13px; } span { grid-area: n; } b { grid-area: v; font-size: 14px; } .t { grid-area: t; }
    i { transform-origin: left; transform: translateX(calc(var(--a) * 100%)) scaleX(var(--n)); } u { top: 0; right: auto; width: 8px; height: auto; transform: translateX(calc(var(--v) * (100cqw - 8px))); }
  }
</style>
