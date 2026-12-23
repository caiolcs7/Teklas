<script lang="ts">
  import Pic from './Pic.svelte';
  /** Fader: arraste em qualquer ponto, sem salto; toque duplo volta ao padrão. Na troca de preset ele corre sozinho até o novo valor. */
  let { label, pic = '', value, min = 0, max = 1, def, delay = 0, row = false, name = true, fmt = (v: number) => `${Math.round(v * 100)}`, oninput, onchange }:
    { label: string; /** controle do desenho animado */ pic?: string; value: number; min?: number; max?: number; def: number; delay?: number; /** deitado: trilho fino, com o nome em cima */ row?: boolean; /** mostra o nome */ name?: boolean; fmt?: (v: number) => string; oninput: (v: number) => void; onchange: (v: number) => void } = $props();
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

<div class={['s', { on: live !== null, row, bare: !name, pics: pic }]} style="--a:{Math.min(pos, zero)};--n:{Math.abs(pos - zero)};--v:{pos};--w:{delay}ms" role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={fmt(shown)}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
  {#if pic}<em><Pic id={pic} v={pos} /></em>{/if}<b>{fmt(shown)}</b><div class="t" bind:this={track}><i></i><u></u></div>{#if name}<span>{label}</span>{/if}
</div>

<style>
  .s { display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; justify-items: center; gap: 6px; height: 100%; touch-action: none; cursor: ns-resize; font: 600 15px/1.15 var(--f); border-radius: var(--rk); }
  em { width: 30px; height: 30px; padding: 2px; color: var(--mut); transition: color .16s; } .on em { color: var(--red); }
  em { grid-row: 1; } .t { grid-row: 2; } span { grid-row: 3; } b { grid-row: 4; }
  b { font: 700 16px/1 var(--fd); font-variant-numeric: tabular-nums; } span { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .on b { color: var(--red-2); }
  /* trilho fino com régua dos dois lados, como num console */
  .t { position: relative; width: 100%; max-width: 60px; container-type: size; background: repeating-linear-gradient(var(--edge) 0 1px, transparent 1px 10%) center 11px / 100% calc(100% - 22px) no-repeat; }
  .t::before, i { content: ''; position: absolute; top: 0; bottom: 0; left: calc(50% - 5px); width: 10px; border-radius: 5px; background: var(--well); } .t::before { box-shadow: 0 0 0 6px var(--pan); }
  i { background: var(--red); transform-origin: bottom; transform: translateY(calc(var(--a) * -100%)) scaleY(var(--n)); border-radius: 0 0 5px 5px; }
  u { position: absolute; left: 6px; right: 6px; bottom: 0; height: 26px; border-radius: 6px; background: linear-gradient(var(--red), var(--red)) center / 100% 2px no-repeat var(--key); box-shadow: 0 0 0 1px var(--edge), 0 2px 5px var(--shade-2); transform: translateY(calc(var(--v) * (26px - 100cqh))); }
  i, u { transition: transform .5s var(--w) var(--ease); } .on i, .on u { transition: none; }
  @media (orientation: landscape) and (max-height: 560px) { .s:not(.row) em { display: none; } }
  .row { grid-template: 'e n v' auto 'e t t' minmax(26px, 1fr) / auto minmax(0, 1fr) auto; justify-items: start; align-items: center; gap: 0 10px; cursor: ew-resize; } .row em { grid-area: e; width: 28px; height: 28px; } .row span { grid-area: n; } .row b { grid-area: v; font-size: 15px; }
  .row .t { grid-area: t; height: 100%; max-width: none; background: none; } .row .t::before { left: 0; right: 0; width: auto; top: calc(50% - 3px); bottom: auto; height: 6px; border-radius: 3px; box-shadow: none; }
  .row i { inset: calc(50% - 3px) 0 auto; width: auto; height: 6px; border-radius: 3px 0 0 3px; transform-origin: left; transform: translateX(calc(var(--a) * 100%)) scaleX(var(--n)); } .row u { left: 0; right: auto; bottom: auto; top: calc(50% - 11px); width: 22px; height: 22px; border-radius: 50%; background: var(--key); transform: translateX(calc(var(--v) * (100cqw - 22px))); }
  .bare { grid-template: 'e t v' minmax(26px, 1fr) / auto minmax(0, 1fr) 2.6em; } .bare b { text-align: right; justify-self: end; }
</style>
