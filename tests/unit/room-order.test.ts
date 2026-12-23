import { describe, it, expect } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { Strip } from '../../src/audio/strip';
import { CHAIN, defaultFx, defaultLayer, defaultPreset, defaultSynth, reorder, validatePreset } from '../../src/core/preset';
import { cuts, moveCut, splitHands } from '../../src/core/split';
import { staticSample } from '../../src/samples/manifest';
import type { LayerFx, Preset } from '../../src/core/types';

const SR = 48000;
const rms = (x: number[]) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const run = (e: EngineCore, n: number) => { const o: number[] = []; for (let i = 0; i < n; i++) { const l = new Float32Array(128); e.process(l, new Float32Array(128)); o.push(...l); } return o; };
const click = () => { const d = Int16Array.from({ length: 4800 }, (_, i) => 16000 * Math.sin(i * 0.05) * (1 - i / 4800)); return staticSample('0', 0, [d, d], SR); };

describe('sala própria de pads e bateria', () => {
  /** cauda da bateria 0,3 s depois da batida */
  const tail = (send: number, change: (p: Preset) => void) => {
    const p = defaultPreset(); p.layers[0].instrument = 'cordas'; change(p); const e = new EngineCore(SR, 16); e.message({ t: 'preset', p });
    e.message({ t: 'samples', instrument: 'bateria-louvor', s: [click()], append: true }); e.message({ t: 'drums', inst: 'bateria-louvor', vol: 0.8, fx: { ...defaultFx(), reverb: send, delay: 0 }, keys: false });
    run(e, 40); e.message({ t: 'hit', pad: 0, vel: 110 }); run(e, 112); return rms(run(e, 60));
  };
  it('tirar o reverb do preset não muda o reverb da bateria', () => {
    const on = tail(0.5, () => {}); expect(on).toBeGreaterThan(1e-4);
    for (const f of [(p: Preset) => { p.reverb.on = false; }, (p: Preset) => { p.reverb.mix = 0; }, (p: Preset) => { p.reverb.type = 'cathedral'; }]) expect(Math.abs(20 * Math.log10(tail(0.5, f) / on))).toBeLessThan(0.5);
  });
  it('REVERB da bateria em zero fica seco', () => expect(tail(0, () => {})).toBeLessThan(1e-6));
  it('a sala termina e o motor volta a descansar', () => {
    const p = defaultPreset(), e = new EngineCore(SR, 16); e.message({ t: 'preset', p }); e.message({ t: 'samples', instrument: 'bateria-louvor', s: [click()], append: true }); e.message({ t: 'drums', inst: 'bateria-louvor', vol: 0.8, fx: { ...defaultFx(), reverb: 0.5, delay: 0 }, keys: false });
    run(e, 10); e.message({ t: 'hit', pad: 0, vel: 110 }); run(e, 10); expect(e.idle).toBe(false); run(e, (SR * 12) / 128); expect(e.idle).toBe(true);
  });
});

describe('ordem dos efeitos', () => {
  const D = defaultFx(), base: LayerFx = { ...D, drive: { on: true, drive: 0.8, tone: 0.5, mix: 1 }, tremolo: { on: true, rate: 0.7, depth: 1, spread: 0 } };
  const play = (fx: LayerFx, later?: LayerFx) => { const c = new Strip(SR, { ...defaultLayer(0), instrument: 'x', fx }), o: number[] = []; for (let b = 0; b < 600; b++) { if (later && b === 300) c.set(later, defaultSynth()); for (let i = 0; i < 128; i++) c.L[i] = c.R[i] = 0.2 * Math.sin((2 * Math.PI * 220 * (b * 128 + i)) / SR); c.process(true, false); o.push(...c.L); } return o; };
  const swapped = { ...base, order: reorder(CHAIN, 'tremolo', 'drive') };
  it('leva o efeito para o lugar do outro, nos dois sentidos', () => {
    expect(reorder(CHAIN, 'tremolo', 'drive').slice(0, 4)).toEqual(['comp', 'wah', 'tremolo', 'drive']); expect(reorder(CHAIN, 'comp', 'pump').at(-1)).toBe('comp'); expect(reorder(CHAIN, 'comp', 'comp')).toEqual(CHAIN);
  });
  it('a ordem muda o som de verdade', () => { const a = play(base), b = play(swapped); expect(rms(a.map((v, i) => v - b[i]))).toBeGreaterThan(0.01); });
  it('trocar a ordem com som não estala', () => {
    const jump = (x: number[], a: number, b: number) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
    const x = play(base, swapped), at = 300 * 128; expect(jump(x, at - 64, at + 1024)).toBeLessThan(1.5 * Math.max(jump(x, 20000, at - 200), jump(x, at + 9600, at + 30000)));
  });
  it('validar guarda só ordem completa e diferente da de fábrica', () => {
    const p = defaultPreset(), v = (order: unknown) => { const q = structuredClone(p); (q.layers[0].fx as { order: unknown }).order = order; return validatePreset(q).layers[0].fx.order; };
    expect(v(swapped.order)).toEqual(swapped.order); expect(v([...CHAIN])).toBeUndefined(); expect(v(['comp'])).toBeUndefined(); expect(v([...CHAIN.slice(1), 'wah'])).toBeUndefined(); expect(v('x')).toBeUndefined();
  });
});

describe('divisão por arrasto', () => {
  const two = () => { const p = defaultPreset(); p.layers = [defaultLayer(0), { ...defaultLayer(1), instrument: 'cordas' }]; return splitHands(p); };
  it('um som em cada mão, e a divisa anda dentro dos limites', () => {
    const p = two(); expect(p.layers.map((l) => l.zoneId)).toEqual([1, 0]); expect(cuts(p)).toEqual([60]);
    expect(cuts(moveCut(p, 0, 55))).toEqual([55]); expect(moveCut(p, 0, 55).zones.map((z) => [z.low, z.high])).toEqual([[36, 54], [55, 96]]);
    expect(cuts(moveCut(p, 0, 0))).toEqual([37]); expect(cuts(moveCut(p, 0, 200))).toEqual([96]); expect(moveCut(p, 3, 50)).toEqual(p);
  });
});
