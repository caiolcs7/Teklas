<script lang="ts">
  /** Fader: arraste em qualquer ponto, sem salto; toque duplo volta ao padrão. Na troca de preset ele corre sozinho até o novo valor. */
  let { label, value, min = 0, max = 1, def, color, delay = 0, row = false, name = true, fmt = (v: number) => `${Math.round(v * 100)}`, oninput, onchange }:
    { label: string; value: number; min?: number; max?: number; def: number; color: string; delay?: number; /** deitado: trilho fino, com o nome em cima */ row?: boolean; /** mostra o nome */ name?: boolean; fmt?: (v: number) => string; oninput: (v: number) => void; onchange: (v: number) => void } = $props();
  let track: HTMLElement, live = $state<number | null>(null), raf = 0, last = 0, from = 0, v0 = 0, len = 1, tall = true, still = true;
  const shown = $derived(live ?? value), pos = $derived((shown - min) / (max - min)), zero = $derived(min < 0 ? -min / (max - min) : 0);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  function down(e: PointerEvent) {
    if (e.button > 0) return; if (e.timeStamp - last < 300 && still) { last = 0; live = null; onchange(def); return; }
    last = e.timeStamp; still = true; const r = track.getBoundingClientRect(); tall = !row && r.height > r.width; len = Math.max(90, tall ? r.height : r.width);
    from = tall ? -e.clientY : e.clientX; v0 = value; live = value; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (live === null) return; const d = (tall ? -e.clientY : e.clientX) - from; if (Math.abs(d) > 3) still = false; if (still) return;
    live = clamp(v0 + (d / len) * (max - min)); if (min < 0 && Math.abs(live) < (max - min) * 0.025) live = 0; // encosta no centro
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live !== null) oninput(live); });
  }
  function up() { if (live === null) return; const v = live; live = null; if (v !== value) onchange(v); }
  function key(e: KeyboardEvent) { const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onchange(clamp(value + d * (max - min))); } }
</script>

<div class={['s', { on: live !== null, row, bare: !name }]} style="--c:{color};--a:{Math.min(pos, zero)};--n:{Math.abs(pos - zero)};--v:{pos};--w:{delay}ms" role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={fmt(shown)}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
  <b>{fmt(shown)}</b><div class="t" bind:this={track}><i></i><u></u></div>{#if name}<span>{label}</span>{/if}
</div>

<style>
  .s { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; justify-items: center; gap: 6px; height: 100%; touch-action: none; cursor: ns-resize; font: 650 13px/1.15 var(--f); font-stretch: 80%; }
  b { font: 700 16px/1 var(--f); font-stretch: 88%; font-variant-numeric: tabular-nums; } .on b { color: var(--c); }
  span { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--mut); }
  .t { position: relative; width: 100%; max-width: 58px; overflow: hidden; border-radius: 16px; background: #0000004d; box-shadow: inset 0 0 0 1px var(--line); container-type: size; }
  i { position: absolute; inset: 0; background: var(--c); transform-origin: bottom; transform: translateY(calc(var(--a) * -100%)) scaleY(var(--n)); }
  u { position: absolute; left: 6px; right: 6px; bottom: 5px; height: 16px; border-radius: 8px; background: #fff; box-shadow: 0 1px 3px #0008; transform: translateY(calc(var(--v) * (26px - 100cqh))); }
  i, u { transition: transform .5s var(--w) var(--ease); } .on i, .on u { transition: none; }
  .row { grid-template: 'n v' auto 't t' minmax(26px, 1fr) / 1fr auto; justify-items: start; gap: 0 6px; cursor: ew-resize; } .row span { grid-area: n; color: var(--ink); font-size: 14px; font-stretch: 86%; } .row b { grid-area: v; font-size: 14px; font-weight: 600; color: var(--mut); } .row.on b { color: var(--ink); }
  .row .t { grid-area: t; max-width: none; background: none; box-shadow: none; border-radius: 0; overflow: visible; } .row .t::before { content: ''; position: absolute; left: 0; right: 0; top: calc(50% - 3px); height: 6px; border-radius: 3px; background: #ffffff2b; }
  .row i { inset: calc(50% - 3px) 0 auto; height: 6px; border-radius: 3px; transform-origin: left; transform: translateX(calc(var(--a) * 100%)) scaleX(var(--n)); } .row u { left: 0; right: auto; bottom: auto; top: calc(50% - 10px); width: 34px; height: 20px; border-radius: 10px; transform: translateX(calc(var(--v) * (100cqw - 34px))); }
  .bare { grid-template: 't v' minmax(26px, 1fr) / 1fr 2.6em; align-items: center; } .bare .t { height: 100%; } .bare b { text-align: right; justify-self: end; }
</style>
