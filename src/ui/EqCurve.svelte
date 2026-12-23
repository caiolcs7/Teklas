<script lang="ts">
  /** EQ completo: arraste os pontos na curva (de lado, a frequência; para cima, o ganho). O som que toca aparece atrás. */
  import { coefs, gainAt } from '../audio/biquad';
  import { EQ0, EQ_RANGE, eqVal, tidyEq, type EqFree } from '../core/eq';
  import type { EqCfg } from '../core/types';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';

  let { eq, name, spectrum, wake, oninput, onchange }: { eq: EqCfg; /** som em edição */ name: string; spectrum: (out: Float32Array<ArrayBuffer>) => number; wake: unknown; oninput: (e: EqCfg) => void; onchange: (e: EqCfg) => void } = $props();
  type Band = 'cut' | 'low' | 'mid' | 'high' | 'top';
  const BANDS: { id: Band; name: string; f: EqFree; g?: 'low' | 'mid' | 'high' }[] = [{ id: 'cut', name: 'Corta grave', f: 'cut' }, { id: 'low', name: 'Grave', f: 'lowF', g: 'low' }, { id: 'mid', name: 'Médio', f: 'midF', g: 'mid' }, { id: 'high', name: 'Agudo', f: 'highF', g: 'high' }, { id: 'top', name: 'Corta agudo', f: 'top' }];
  const SR = 48000, LO = 20, HI = 20000, TOP = 15;
  let sel = $state<Band>('mid'), w = $state(600), h = $state(240), held = $state<Band | null>(null), live = $state<EqCfg | null>(null);
  const e = $derived(live ?? eq), x = (f: number) => (Math.log(f / LO) / Math.log(HI / LO)) * w, y = (g: number) => (0.5 - g / (2 * TOP)) * h, hz = (px: number) => LO * (HI / LO) ** (px / w);
  const db = $derived.by(() => {
    const c = [...(eqVal(e, 'cut') > EQ0.cut ? [coefs('hp', eqVal(e, 'cut'), 0.707, 0, SR)] : []), coefs('ls', eqVal(e, 'lowF'), 0.707, e.low, SR), coefs('pk', eqVal(e, 'midF'), eqVal(e, 'q'), e.mid, SR), coefs('hs', eqVal(e, 'highF'), 0.707, e.high, SR), ...(eqVal(e, 'top') < EQ0.top ? [coefs('lp', eqVal(e, 'top'), 0.707, 0, SR)] : [])];
    return Array.from({ length: 121 }, (_, i) => { const f = LO * (HI / LO) ** (i / 120); return c.reduce((s, k) => s + gainAt(k, f, SR), 0); });
  });
  const line = $derived(db.map((g, i) => `${i ? 'L' : 'M'}${((i / 120) * w).toFixed(1)} ${Math.min(h + 4, y(g)).toFixed(1)}`).join(''));
  const band = $derived(BANDS.find((b) => b.id === sel)!);
  const fmtHz = (f: number) => (f < 1000 ? `${Math.round(f)} Hz` : `${(f / 1000).toFixed(f < 10000 ? 1 : 0).replace('.', ',')} kHz`), fmtF = (b: (typeof BANDS)[number], f: number) => (!b.g && f === EQ0[b.f] ? 'Desligado' : fmtHz(f)), dB = (g: number) => `${g > 0 ? '+' : ''}${g.toFixed(1).replace('.', ',')} dB`;
  const with_ = (o: Partial<EqCfg>): EqCfg => { const n = { ...e, ...o }; return tidyEq(n, n); };
  const pos = (k: EqFree) => { const [a, b] = EQ_RANGE[k]; return Math.log(eqVal(e, k) / a) / Math.log(b / a); }, at = (k: EqFree, p: number) => { const [a, b] = EQ_RANGE[k]; return p <= 0 ? a : p >= 1 ? b : a * (b / a) ** p; };

  let box: HTMLElement, raf = 0, x0 = 0, y0 = 0, f0 = 0, g0 = 0, last = 0, moved = false;
  function send(n: EqCfg) { live = n; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live) oninput(live); }); }
  function down(v: PointerEvent, b: (typeof BANDS)[number]) {
    if (v.button > 0 || held) return; sel = b.id;
    if (v.timeStamp - last < 300 && !moved) { last = 0; onchange(with_({ [b.f]: undefined, ...(b.g ? { [b.g]: 0 } : {}), ...(b.id === 'mid' ? { q: undefined } : {}) })); return; } // toque duplo: volta ao neutro
    last = v.timeStamp; moved = false; held = b.id; live = eq; x0 = v.clientX; y0 = v.clientY; f0 = eqVal(eq, b.f); g0 = b.g ? eq[b.g] : 0; (v.currentTarget as HTMLElement).setPointerCapture(v.pointerId);
  }
  function move(v: PointerEvent, b: (typeof BANDS)[number]) {
    if (held !== b.id) return; const dx = v.clientX - x0, dy = v.clientY - y0; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true;
    const [a, z] = EQ_RANGE[b.f]; let g = Math.max(-12, Math.min(12, g0 - (dy / h) * 2 * TOP)); if (Math.abs(g) < 0.4) g = 0;
    send(with_({ [b.f]: Math.min(z, Math.max(a, hz(x(f0) + dx))), ...(b.g ? { [b.g]: Math.round(g * 10) / 10 } : {}) }));
  }
  function up() { if (!held) return; held = null; const n = live; live = null; if (n && moved) onchange(n); }
  function key(v: KeyboardEvent, b: (typeof BANDS)[number]) {
    const s = v.key === 'ArrowRight' ? 1 : v.key === 'ArrowLeft' ? -1 : 0, g = v.key === 'ArrowUp' ? 0.5 : v.key === 'ArrowDown' ? -0.5 : 0; if (!s && !g) return; v.preventDefault(); v.stopPropagation(); sel = b.id;
    onchange(with_(s ? { [b.f]: at(b.f, pos(b.f) + s * 0.02) } : b.g ? { [b.g]: Math.max(-12, Math.min(12, e[b.g] + g)) } : {}));
  }

  // espectro do que soa, atrás da curva; o laço para sozinho no silêncio
  let cv: HTMLCanvasElement, run = 0, quiet = 0, t0 = 0; const bins = new Float32Array(2048), N = 72, lvl = new Float32Array(N);
  function paint(t: number) {
    run = requestAnimationFrame(paint); if (t - t0 < 33) return; t0 = t; const step = spectrum(bins), c = cv.getContext('2d'); if (!c) return; const r = cv.width / w; c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); c.fillStyle = '#ead9dc'; let any = 0;
    for (let i = 0; i < N; i++) { const a = LO * (HI / LO) ** (i / N), b = LO * (HI / LO) ** ((i + 1) / N); let m = -140; for (let k = Math.max(1, Math.floor(a / step)); k <= Math.max(Math.floor(a / step), Math.floor(b / step)) && k < 2048; k++) m = Math.max(m, bins[k]); const v = Math.max(0, Math.min(1, (m + 96 + i * 0.25) / 78)); lvl[i] = v > lvl[i] ? v : Math.max(v, lvl[i] - 0.03); any = Math.max(any, lvl[i]); c.fillRect((i * w) / N, h - lvl[i] * h * 0.92, w / N - 2, lvl[i] * h * 0.92); }
    quiet = any < 0.02 ? quiet + 1 : 0; if (quiet > 40) { cancelAnimationFrame(run); run = 0; quiet = 0; }
  }
  $effect(() => { void wake; if (!run) run = requestAnimationFrame(paint); });
  $effect(() => { const ro = new ResizeObserver(([o]) => { w = o.contentRect.width; h = o.contentRect.height; const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * d); cv.height = Math.round(h * d); }); ro.observe(box); return () => { ro.disconnect(); cancelAnimationFrame(run); cancelAnimationFrame(raf); run = raf = 0; }; });
</script>

<div class="eq">
  <div class="g" bind:this={box} data-testid="eq-curva" data-help="Curva do EQ">
    <canvas bind:this={cv} aria-hidden="true"></canvas>
    <svg viewBox="0 0 {w} {h}" aria-hidden="true">
      {#each [50, 100, 200, 500, 1000, 2000, 5000, 10000] as f (f)}<line x1={x(f)} x2={x(f)} y1="0" y2={h} />{/each}{#each [-12, -6, 6, 12] as g (g)}<line x1="0" x2={w} y1={y(g)} y2={y(g)} />{/each}
      <line class="z" x1="0" x2={w} y1={y(0)} y2={y(0)} /><path class="a" d="{line}L{w} {y(0)}L0 {y(0)}Z" /><path class="l" d={line} />
    </svg>
    <div class="r" aria-hidden="true">{#each [[50, 'Peso'], [180, 'Corpo'], [700, 'Meio'], [2600, 'Presença'], [9500, 'Brilho']] as const as [f, t] (t)}<span style="left:{(x(f) / w) * 100}%">{t}</span>{/each}</div>
    <div class="r f" aria-hidden="true">{#each [[100, '100'], [1000, '1 kHz'], [10000, '10 kHz']] as const as [f, t] (t)}<span style="left:{(x(f) / w) * 100}%">{t}</span>{/each}</div>
    {#each BANDS as b (b.id)}<button type="button" role="slider" aria-label="{b.name} de {name}" aria-valuemin={b.g ? -12 : EQ_RANGE[b.f][0]} aria-valuemax={b.g ? 12 : EQ_RANGE[b.f][1]} aria-valuenow={b.g ? e[b.g] : eqVal(e, b.f)} aria-valuetext={b.g ? `${fmtHz(eqVal(e, b.f))}, ${dB(e[b.g])}` : fmtF(b, eqVal(e, b.f))}
      class={['p', { sel: sel === b.id, held: held === b.id, corte: !b.g }]} style="transform:translate({Math.max(15, Math.min(w - 15, x(eqVal(e, b.f)))) - 24}px,{y(b.g ? e[b.g] : 0) - 24}px)" onpointerdown={(v) => down(v, b)} onpointermove={(v) => move(v, b)} onpointerup={up} onpointercancel={up} onkeydown={(v) => key(v, b)}><i></i></button>{/each}
  </div>
  <div class="c">
    <Seg label="Faixa do EQ" options={BANDS.map((b) => [b.id, b.name] as const)} value={sel} onchange={(b) => (sel = b)} />
    <div class="s">
      {#if band.g}{const g = $derived(band.g)}<Slab row label="Ganho" min={-12} max={12} def={0} value={e[g]} fmt={dB} oninput={(v) => oninput(with_({ [g]: v }))} onchange={(v) => onchange(with_({ [g]: v }))} />{/if}
      <Slab row label="Frequência" def={Math.log(EQ0[band.f] / EQ_RANGE[band.f][0]) / Math.log(EQ_RANGE[band.f][1] / EQ_RANGE[band.f][0])} value={pos(band.f)} fmt={(p) => fmtF(band, at(band.f, p))} oninput={(p) => oninput(with_({ [band.f]: at(band.f, p) }))} onchange={(p) => onchange(with_({ [band.f]: at(band.f, p) }))} />
      {#if band.id === 'mid'}<Slab row label="Largura" def={1 - Math.log(EQ0.q / 0.3) / Math.log(4 / 0.3)} value={1 - pos('q')} fmt={(p) => (p > 0.75 ? 'Larga' : p > 0.4 ? 'Média' : 'Estreita')} oninput={(p) => oninput(with_({ q: at('q', 1 - p) }))} onchange={(p) => onchange(with_({ q: at('q', 1 - p) }))} />{/if}
    </div>
  </div>
</div>

<style>
  .eq { display: grid; gap: 14px; }
  .g { position: relative; height: clamp(170px, 34dvh, 320px); border-radius: var(--rp); background: var(--key); box-shadow: inset 0 0 0 1px var(--edge); overflow: hidden; }
  canvas, svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; } line { stroke: var(--line); } .z { stroke: var(--traco); } .a { fill: var(--red); opacity: .1; } .l { fill: none; stroke: var(--red); stroke-width: 3; stroke-linejoin: round; }
  .r span { position: absolute; top: 9px; transform: translateX(-50%); white-space: nowrap; font-size: 13.5px; font-weight: 600; color: var(--mut); pointer-events: none; } .r.f span { top: auto; bottom: 7px; font-weight: 500; font-size: 12.5px; }
  .p { position: absolute; left: 0; top: 0; width: 48px; height: 48px; display: grid; place-items: center; touch-action: none; cursor: grab; border-radius: 50%; } .p i { width: 24px; height: 24px; border-radius: 50%; background: var(--key); box-shadow: inset 0 0 0 3px var(--wine), 0 2px 5px var(--shade-2); transition: transform .16s var(--ease), background-color .16s; } .corte i { border-radius: 6px; width: 18px; }
  .sel i { background: var(--wine); } .held { cursor: grabbing; } .held i { transform: scale(1.25); }
  .c { display: grid; gap: 12px; } .s { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 6px 26px; grid-auto-rows: 50px; padding: 10px 18px; border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); }
  @media (orientation: portrait) and (max-width: 700px) { .c :global(.seg) { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } }
  @media (orientation: landscape) and (max-height: 800px) { .g { height: 29dvh; } }
  @media (orientation: landscape) and (max-height: 520px) { .g { height: 150px; } .s { grid-auto-rows: 44px; } }
</style>
