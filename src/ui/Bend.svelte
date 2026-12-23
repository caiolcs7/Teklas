<script lang="ts">
  /** Fita de bend: encostar e arrastar. Soltar volta ao tom, como a mola de uma roda. */
  let { onbend }: { onbend: (x: number) => void } = $props();
  let el: HTMLDivElement, x = $state(0), held = $state(false), y0 = 0;
  const set = (v: number) => { const n = Math.max(-1, Math.min(1, v)); if (n !== x) { x = n; onbend(n); } };
  // o ponto onde o dedo encosta é o zero: não há salto ao tocar
  function down(e: PointerEvent) { el.setPointerCapture(e.pointerId); held = true; y0 = e.clientY; }
  function move(e: PointerEvent) { if (held) set((y0 - e.clientY) / Math.max(40, el.clientHeight * 0.4)); }
  function up() { held = false; set(0); }
  const label = $derived(x === 0 ? 'Bend' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(2).replace('.', ',')}`);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={el} class={['bd', { held }]} role="slider" tabindex="0" aria-label="Pitch bend" aria-orientation="vertical" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={x} data-testid="bend"
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onlostpointercapture={up}
  onkeydown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (!e.repeat) set(e.key === 'ArrowUp' ? 1 : -1); } }} onkeyup={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') set(0); }} onblur={up}>
  <i class="a"></i><i class="b"></i><svg viewBox="0 0 64 200" preserveAspectRatio="none" aria-hidden="true"><path d="M32 0Q{32 + x * 26} {100 - x * 70} 32 200" /></svg><em style="transform:translateY({-x * 100}%)"></em><span>{label}</span>
</div>

<style>
  .bd { position: relative; width: 66px; height: 100%; border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); touch-action: none; cursor: ns-resize; overflow: hidden; }
  svg { position: absolute; inset: 8px 0 auto; width: 100%; height: calc(100% - 42px); } path { fill: none; stroke: var(--red); stroke-width: 4; vector-effect: non-scaling-stroke; }
  i { position: absolute; left: 20px; right: 20px; height: 1px; background: var(--line); } .a { top: 10%; } .b { bottom: 14%; }
  em { position: absolute; left: 10px; right: 10px; top: calc(50% - 13px); height: 30px; margin-top: -15px; border-radius: 15px; background: #fff; box-shadow: 0 1px 4px #0008; transition: transform .16s var(--spring); } .held em { transition: none; }
  span { position: absolute; left: 0; right: 0; bottom: 0; padding: 4px 0 10px; text-align: center; font: 700 14px var(--f); font-variant-numeric: tabular-nums; color: var(--mut); }
</style>
