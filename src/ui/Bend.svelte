<script lang="ts">
  /** Dobrar a nota: cinco botões de segurar. Escorregar entre eles puxa a corda; soltar volta sozinho ao tom. */
  import { pullAt, PULLS } from '../core/bend';
  import Icon from './Icon.svelte';
  let { onbend, onvib }: { onbend: (x: number) => void; onvib: (x: number) => void } = $props();
  const TEXT = [['Desce', '1 tom'], ['Desce', '½ tom'], ['Treme', 'vibrato'], ['Sobe', '½ tom'], ['Sobe', '1 tom']];
  let el: HTMLDivElement, cord: SVGPathElement, id = -1, to = 0, now = 0, vib = false, at = 0.5, raf = 0, last = 0, t0 = 0, active = $state(-1);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** a altura corre até o alvo em uns 90 ms, como um dedo na corda; nada disso passa pelo estado da tela */
  function run(t: number) {
    const dt = last ? Math.min(50, t - last) : 12; last = t; const a = now; now += (to - now) * (1 - Math.exp(-dt / 28)); if (Math.abs(to - now) < 0.004) now = to;
    if (now !== a) { onbend(now); el.setAttribute('aria-valuenow', String(+now.toFixed(2))); }
    const shake = vib && !calm ? Math.sin((t - t0) / 26) * 14 : 0; cord.setAttribute('d', `M0 12Q${(at * 1000).toFixed(0)} ${(12 - now * 20 + shake).toFixed(1)} 1000 12`);
    if (now !== to || vib) raf = requestAnimationFrame(run); else { raf = 0; last = 0; }
  }
  function aim(x: number, v: boolean) { to = x; if (v !== vib) { vib = v; t0 = performance.now(); onvib(v ? 1 : 0); } if (!raf) { last = 0; run(performance.now()); } }
  function place(e: PointerEvent) { const r = el.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, p = pullAt(f); at = Math.max(0.06, Math.min(0.94, f)); active = Math.max(0, Math.min(4, Math.floor(f * 5))); aim(p.x, p.vib); }
  function down(e: PointerEvent) { if (id >= 0 || e.button > 0) return; id = e.pointerId; el.setPointerCapture(id); place(e); }
  function move(e: PointerEvent) { if (e.pointerId === id) place(e); }
  function up(e: PointerEvent) { if (e.pointerId === id) { id = -1; pull(0); } }
  /** usado pelas setas do computador */
  export function pull(x: number) { active = x === 0 ? -1 : PULLS.indexOf(x as 1); if (x) at = x > 0 ? 0.9 : 0.1; aim(x, false); }
  function key(e: KeyboardEvent, on: boolean) { const x = { ArrowUp: 1, ArrowRight: 0.5, ArrowDown: -1, ArrowLeft: -0.5 }[e.key]; if (!x) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) pull(on ? x : 0); }
  $effect(() => () => { cancelAnimationFrame(raf); if (to || now) onbend(0); if (vib) onvib(0); });
</script>

<div class="bend">
  <p><b>Dobrar a nota</b>Toque uma nota e segure um botão. As teclas marcadas no grave fazem o mesmo.</p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div bind:this={el} class="bd" role="slider" tabindex="0" aria-label="Dobrar a nota" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={0} data-testid="bend" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onlostpointercapture={up} onkeydown={(e) => key(e, true)} onkeyup={(e) => key(e, false)} onblur={() => pull(0)}>
    {#each TEXT as [a, b], i (i)}<span class={['tecla', { on: active === i, vb: i === 2 }]} style="--s:{Math.abs(i - 2) === 2 ? 1 : 0.72}">{#if i === 2}<svg class="v" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12q2.500-9 5 0t5 0 5 0 5 0" /></svg>{:else}<u><Icon name={i < 2 ? 'down' : 'up'} bold /></u>{/if}<em><b>{a}</b><small>{b}</small></em></span>{/each}
    <svg class="c" viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true"><path bind:this={cord} d="M0 12Q500 12 1000 12" /></svg>
  </div>
</div>

<style>
  .bend { display: grid; grid-template-columns: 190px minmax(0, 1fr); align-items: end; gap: 14px; height: 100%; } p { font-size: 14px; line-height: 1.25; color: var(--mut); } p b { display: block; font: 650 16.5px/1.2 var(--fd); color: var(--ink); }
  .bd { position: relative; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; height: 100%; padding: 22px 0 0; touch-action: none; cursor: pointer; border-radius: var(--rk-l); }
  .tecla { pointer-events: none; display: flex; align-items: center; justify-content: center; gap: 10px; border-radius: var(--rk-l); padding: 0 6px; } .tecla:not(.on) u, .tecla:not(.on) .v { color: var(--red); } .on { transform: scale(.98); }
  u { flex: none; font-size: calc(20px * var(--s)); } u :global(svg) { width: 1.4em; height: 1.4em; } .v { flex: none; width: 30px; } path { fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; }
  em { font-style: normal; display: grid; line-height: 1.1; } em b { font: 650 16.5px/1.1 var(--fd); } small { font-size: 14px; font-weight: 600; white-space: nowrap; }
  /* a corda: esticada acima dos botões, curva para onde a nota vai */
  .c { position: absolute; left: 0; right: 0; top: 0; width: 100%; height: 22px; pointer-events: none; overflow: visible; } .c path { stroke: var(--red); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
  @media (max-width: 1180px), (max-height: 520px) { .bend { grid-template-columns: minmax(0, 1fr); } p { display: none; } .bd { gap: 5px; } .tecla { flex-direction: column; gap: 2px; text-align: center; padding: 0 2px; border-radius: var(--rk); } em b { font-size: 14px; } small { font-size: 12.5px; } .v { width: 24px; height: 20px; } u :global(svg) { height: 1.1em; } }
</style>
