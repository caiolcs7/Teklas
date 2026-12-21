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
      if (!k.black) {
        c.fillStyle = col; c.globalAlpha = preset.zones.length ? 0.9 : 0.35;
        c.fillRect(k.x, 0, k.w, band); c.globalAlpha = 1;
      }
      c.fillStyle = on.has(k.note) ? col : k.black ? '#0b0b0c' : '#e9e6df';
      c.fillRect(k.x + 1, band + 1, k.w - 2, (k.black ? k.h - band : kh) - 2);
      if (on.has(k.note) && !k.black) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(k.x + 1, band + kh - 8, k.w - 2, 6); }
    }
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
