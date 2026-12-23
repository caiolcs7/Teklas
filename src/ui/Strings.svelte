<script lang="ts">
  /** Encordoamento atrás do nome do preset: uma corda por tecla, alinhada com o teclado, que vibra com a nota. Parado, não gasta nada. */
  import { keyRects } from './keyboard-geom';
  let { notes, light = false }: { notes: number[]; light?: boolean } = $props();
  let box: HTMLDivElement, still: HTMLCanvasElement, live: HTMLCanvasElement;
  let w = 0, h = 0, d = 1, raf = 0, last = 0, held = new Set<number>(), xs = new Map<number, number>();
  const amp = new Map<number, number>(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function frame(t: number) {
    raf = 0; const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    if (light && last && t - last < 30) { raf = requestAnimationFrame(frame); return; } // aparelho modesto: 30 quadros
    last = t; const c = live.getContext('2d'); if (!c) return;
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.strokeStyle = '#d51a26'; c.lineCap = 'butt';
    for (const [n, a0] of amp) {
      const a = a0 * Math.exp(-dt / (held.has(n) ? 2.6 : 0.22)); if (a < 0.02 && !held.has(n)) { amp.delete(n); continue; } amp.set(n, a);
      // corda grave: grossa, larga e lenta; aguda: fina e rápida
      const x = xs.get(n) ?? 0, low = 1 - (n - 36) / 60, sway = calm ? 0 : a * (4 + low * 9) * Math.sin((t / 1000) * (38 + (1 - low) * 34)), up = calm ? 0 : a * 3 * Math.sin((t / 1000) * 61 + n);
      c.lineWidth = 1.5 + low * 2 + a * 1.5; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + sway * 1.33 + up, h * 0.33, x + sway * 1.33 - up, h * 0.67, x, h); c.stroke();
    }
    if (amp.size && !(calm && [...amp.keys()].every((n) => held.has(n)))) raf = requestAnimationFrame(frame); else last = 0;
  }
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
  $effect(() => { const now = new Set(notes); for (const n of now) if (!held.has(n)) amp.set(n, 1); held = now; if (amp.size) go(); });
  $effect(() => {
    const ro = new ResizeObserver(([e]) => {
      w = e.contentRect.width; h = e.contentRect.height; d = Math.min(light ? 1 : 2, devicePixelRatio || 1); for (const k of [still, live]) { k.width = Math.round(w * d); k.height = Math.round(h * d); }
      xs = new Map(keyRects(w, 10).map((r) => [r.note, r.x + r.w / 2])); const c = still.getContext('2d'); if (!c) return;
      c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = w < 700 ? '#f7f3f4' : '#f0e9ea'; for (const [n, x] of xs) { const t = 1 + (1 - (n - 36) / 60) * 1.5; c.fillRect(x - t / 2, 0, t, h); }
    });
    ro.observe(box); return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  });
</script>

<div bind:this={box} class="st" aria-hidden="true"><canvas bind:this={still}></canvas><canvas bind:this={live}></canvas></div>

<style>
  .st { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; pointer-events: none; } canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
