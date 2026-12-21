<script lang="ts">
  import { keyRects, type KeyRect } from './keyboard-geom';
  import type { Preset } from '../core/types';
  import { LAYER_COLORS } from '../core/preset';

  let { notes, preset }: { notes: number[]; preset: Preset } = $props();
  let canvas: HTMLCanvasElement;
  let rects: KeyRect[] = [];
  let w = 0, h = 0, dpr = 1, raf = 0;

  /** cor de cada nota: a da camada da zona onde ela cai */
  function zoneColor(n: number): string | null {
    for (const z of preset.zones) {
      if (n < z.low || n > z.high) continue;
      const i = preset.layers.findIndex((l) => l.zoneId === z.id);
      return LAYER_COLORS[Math.max(0, i) % 4];
    }
    return null;
  }

  function draw() {
    raf = 0;
    const c = canvas?.getContext('2d');
    if (!c || !w) return;
    const on = new Set(notes);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const band = 6, kh = h - band;
    for (const k of rects) {
      const col = zoneColor(k.note) ?? LAYER_COLORS[0];
      const lit = on.has(k.note);
      if (!k.black) {
        c.globalAlpha = preset.zones.length ? 1 : 0.35;
        c.fillStyle = col; c.fillRect(k.x, 0, k.w, band - 2); c.globalAlpha = 1;
        const y = band + (lit ? 2 : 0), hh = kh - 1 - (lit ? 2 : 0);
        if (lit) {
          const g = c.createLinearGradient(0, y, 0, y + hh);
          g.addColorStop(0, '#fff6f3'); g.addColorStop(1, col);
          c.fillStyle = g;
        } else c.fillStyle = '#f6e6e1';
        roundRect(c, k.x + 1, y, k.w - 2, hh, 5);
      } else {
        const hh = k.h - band - (lit ? 2 : 0);
        c.fillStyle = lit ? col : '#140609';
        roundRect(c, k.x, band, k.w, hh, 4);
        if (!lit) { c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(k.x + 3, band + 2, k.w - 6, hh * 0.7); }
      }
    }
  }
  function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    c.beginPath(); c.roundRect(x, y, w, h, [0, 0, r, r]); c.fill();
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };

  $effect(() => {
    const ro = new ResizeObserver(([e]) => {
      w = e.contentRect.width; h = e.contentRect.height; dpr = devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      rects = keyRects(w, h - 6).map((r) => ({ ...r, h: r.h + 6 }));
      rects.sort((a, b) => Number(a.black) - Number(b.black));
      schedule();
    });
    ro.observe(canvas);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  });
  $effect(() => { void notes; void preset; schedule(); });
</script>

<canvas bind:this={canvas} class="kb" data-testid="keyboard" aria-label="Teclado virtual"></canvas>

<style>
  .kb { display: block; width: 100%; height: 100%; touch-action: none; }
</style>
