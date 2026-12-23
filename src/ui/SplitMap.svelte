<script lang="ts">
  /** Mapa do teclado: uma faixa por som, na largura das teclas em que ele toca. A divisa se arrasta. */
  import { HIGH, keyRects, LOW } from './keyboard-geom';
  import { INSTRUMENTS } from '../core/instruments';
  import { cuts } from '../core/split';
  import { LAYER_COLORS } from '../core/preset';
  import type { Preset } from '../core/types';
  let { preset, noteName, onlive, onmove }: { preset: Preset; noteName: (n: number) => string; onlive: (i: number, note: number) => void; onmove: (i: number, note: number) => void } = $props();
  const W = 1000, keys = keyRects(W, 46), left = (n: number) => (n > HIGH ? W : n <= LOW ? 0 : keys.find((k) => k.note === n)!.x) / 10;
  let box: HTMLElement, held = $state<{ i: number; n: number } | null>(null);
  const at = $derived(cuts(preset).map((n, i) => (held?.i === i ? held.n : n)));
  const near = (x: number) => { const r = box.getBoundingClientRect(), p = ((x - r.left) / r.width) * 100; let best = LOW + 1; for (let n = LOW + 1; n <= HIGH; n++) if (Math.abs(left(n) - p) < Math.abs(left(best) - p)) best = n; return best; };
  const clamp = (i: number, n: number) => Math.max((i ? at[i - 1] : LOW) + 1, Math.min((at[i + 1] ?? HIGH + 1) - 1, n));
  function down(e: PointerEvent, i: number) { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); held = { i, n: at[i] }; }
  function move(e: PointerEvent, i: number) { if (held?.i !== i) return; const n = clamp(i, near(e.clientX)); if (n !== held.n) { held = { i, n }; onlive(i, n); } }
  function up(i: number) { if (held?.i !== i) return; const { n } = held; held = null; onmove(i, n); }
  /** faixa de cada som, em % */
  const spans = $derived(preset.layers.map((l) => { const zs = [...preset.zones].sort((a, b) => a.low - b.low), k = zs.findIndex((z) => z.id === l.zoneId); if (k < 0) return [0, 100]; return [k ? left(at[k - 1]) : 0, k < at.length ? left(at[k]) : 100]; }));
</script>

<div class="map" bind:this={box}>
  {#each preset.layers as l, i (l.id)}<div class="lane"><b class={{ off: !l.enabled }} style="--c:{LAYER_COLORS[i % 4]};--ct:{i % 4 < 2 ? 'var(--paper)' : 'var(--ink)'};left:{spans[i][0]}%;width:{spans[i][1] - spans[i][0]}%">{INSTRUMENTS[l.instrument]?.name}</b></div>{/each}
  <svg viewBox="0 0 {W} 46" preserveAspectRatio="none" aria-hidden="true">{#each keys as k (k.note)}<rect x={k.x + 0.8} y="0" width={k.w - 1.6} height={k.h} rx="2" class={{ bk: k.black }} />{/each}</svg>
  {#each at as n, i (i)}<div class={['cut', { on: held?.i === i }]} style="left:{left(n)}%" role="slider" tabindex="0" aria-label="Divisa do teclado" aria-valuemin={LOW + 1} aria-valuemax={HIGH} aria-valuenow={n} aria-valuetext={noteName(n)}
    onpointerdown={(e) => down(e, i)} onpointermove={(e) => move(e, i)} onpointerup={() => up(i)} onpointercancel={() => up(i)} onkeydown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onmove(i, clamp(i, n + d)); } }}><i></i><span>{noteName(n)}</span></div>{/each}
</div>

<style>
  .map { position: relative; display: grid; gap: 5px; padding-bottom: 34px; } .map:not(:has(.cut)) { padding-bottom: 0; } .lane { position: relative; height: 30px; border-radius: var(--rs); background: var(--well); }
  b { position: absolute; top: 0; bottom: 0; border-radius: var(--rs); background: var(--c); color: var(--ct); font: 600 14.5px/30px var(--f); padding: 0 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .off { opacity: .4; }
  svg { display: block; width: 100%; height: 46px; } rect { fill: var(--key); stroke: var(--edge); } .bk { fill: var(--wine); stroke: none; }
  .cut { position: absolute; top: 0; bottom: 0; width: 46px; margin-left: -23px; touch-action: none; cursor: ew-resize; } .cut i { position: absolute; left: 20px; width: 3px; margin-left: 1px; top: -3px; bottom: 28px; background: var(--ink); }
  .cut span { position: absolute; left: -4px; right: -4px; bottom: 0; height: 32px; border-radius: var(--rs); background: var(--ink); color: var(--paper); text-align: center; font: 650 15px/32px var(--fd); transition: transform .16s var(--spring); } .cut.on span { transform: scale(1.08); }
</style>
