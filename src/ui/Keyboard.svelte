<script lang="ts">
  import { keyRects, type KeyRect } from './keyboard-geom';
  import type { Preset } from '../core/types';
  import { bendOf } from '../core/bend';
  import { LAYER_COLORS } from '../core/preset';

  let { notes, preset, drums = false, onnote }: { notes: number[]; preset: Preset; drums?: boolean; onnote: (n: number, vel: number) => void } = $props();
  /** toque na tela: cada dedo segura uma tecla e escorrega para a próxima; mais embaixo na tecla, mais forte */
  const fingers = new Map<number, number>();
  function touch(e: PointerEvent, first = false) {
    const old = fingers.get(e.pointerId); if (!first && old === undefined) return;
    const x = e.offsetX, y = e.offsetY, hit = (r: KeyRect) => x >= r.x && x < r.x + r.w && y < (r.black ? r.h : h), k = rects.find((r) => r.black && hit(r)) ?? rects.find((r) => !r.black && hit(r));
    if (!k || k.note === old) return; if (old !== undefined) onnote(old, 0);
    fingers.set(e.pointerId, k.note); onnote(k.note, Math.round(48 + 72 * Math.min(1, Math.max(0, y / (k.black ? k.h : h)))));
  }
  function lift(e: PointerEvent) { const n = fingers.get(e.pointerId); if (n !== undefined) { fingers.delete(e.pointerId); onnote(n, 0); } }
  /** teclas de comando: bend em rosa, bateria em cinza vinho */
  function mark(n: number): [string, string] | null {
    if (drums && n >= 36 && n < 48) return ['#d8c9cd', ''];
    const b = preset.bend.keys ? bendOf(n, drums) : null; return b === null ? null : ['#f6c4c7', b === 'vib' ? '' : { '-2': '−1', '1': '+½', '2': '+1' }[String(b)] ?? ''];
  }
  let canvas: HTMLCanvasElement;
  let rects: KeyRect[] = [];
  let w = 0, h = 0, dpr = 1, raf = 0;
  /** brilho de cada tecla: acende na hora, apaga em 160 ms */
  const glow = new Map<number, number>(); let last = 0;

  /** cor de cada nota: a da camada da zona onde ela cai */
  function zoneColor(n: number): string | null {
    for (const z of preset.zones) {
      if (n < z.low || n > z.high) continue;
      const i = preset.layers.findIndex((l) => l.zoneId === z.id);
      return LAYER_COLORS[Math.max(0, i) % 4];
    }
    return null;
  }

  function draw(t = 0) {
    raf = 0; const dt = last ? Math.min(50, t - last) : 16;
    const c = canvas?.getContext('2d');
    if (!c || !w) return;
    const on = new Set(notes); for (const n of on) glow.set(n, 1);
    for (const [n, g] of glow) if (!on.has(n)) { if (g - dt / 160 > 0) glow.set(n, g - dt / 160); else glow.delete(n); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const band = 6, kh = h - band;
    for (const k of rects) {
      const mk = mark(k.note), col = mk ? '#d51a26' : zoneColor(k.note) ?? LAYER_COLORS[0];
      const lit = on.has(k.note), g = glow.get(k.note) ?? 0;
      const y = band + g * 3; // tecla pressionada desce
      if (!k.black) {
        c.fillStyle = preset.zones.length ? col : '#e4dcde'; c.fillRect(k.x, 0, k.w, band - 2);
        c.fillStyle = mk ? mk[0] : '#ffffff'; c.fillRect(k.x + 0.5, y, k.w - 1.5, kh - g * 3); if (g) { c.globalAlpha = g; c.fillStyle = col; c.fillRect(k.x + 0.5, y, k.w - 1.5, kh - g * 3); c.globalAlpha = 1; }
        if (mk?.[1]) { c.fillStyle = '#7d0b15'; c.font = `700 ${Math.min(17, k.w * 0.6)}px 'Archivo Variable', sans-serif`; c.textAlign = 'center'; c.fillText(mk[1], k.x + k.w / 2, h - 10); }
        if (!mk && k.note % 12 === 0 && k.w > 15) { c.fillStyle = g > 0.5 ? '#ffffff' : '#7d6c71'; c.font = `600 ${Math.min(13, k.w * 0.5)}px 'Archivo Variable', sans-serif`; c.textAlign = 'center'; c.fillText(`C${k.note / 12 - 1}`, k.x + k.w / 2, h - 12); }
        if (!lit) { c.fillStyle = mk ? '#e39da1' : '#e4dcde'; c.fillRect(k.x + 0.5, h - 4, k.w - 1.5, 4); }
      } else {
        c.fillStyle = '#1f0b10'; c.fillRect(k.x - 1, band, k.w + 2, k.h - band + 1);
        c.fillStyle = mk ? (mk[0] === '#f6c4c7' ? '#c2404a' : '#7f666d') : '#42202a'; c.fillRect(k.x, y, k.w, k.h - band - (1 - g) * 5); if (g) { c.globalAlpha = g; c.fillStyle = col; c.fillRect(k.x, y, k.w, k.h - band - (1 - g) * 5); c.globalAlpha = 1; }
      }
    }
    if (glow.size > on.size) { last = t; schedule(); } else last = 0;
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
  $effect(() => { void notes; void preset; void drums; schedule(); });
</script>

<canvas bind:this={canvas} class="kb" data-testid="keyboard" aria-label="Teclado virtual" onpointerdown={(e) => { canvas.setPointerCapture(e.pointerId); touch(e, true); }} onpointermove={touch} onpointerup={lift} onpointercancel={lift}></canvas>

<style>
  .kb { display: block; width: 100%; height: 100%; touch-action: none; border-radius: var(--rs) var(--rs) var(--rk) var(--rk); background: var(--traco); }
</style>
