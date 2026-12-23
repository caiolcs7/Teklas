import { describe, it, expect } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { bendMsg, bendOf, pullAt, vibMsg } from '../../src/core/bend';
import { FACTORY } from '../../src/core/factory';
import { defaultFx, defaultPreset, validatePreset } from '../../src/core/preset';
import { parseMidi } from '../../src/core/router';
import { pickSample, staticSample, type SampleRef } from '../../src/samples/manifest';
import { VA } from '../../src/core/va-patches';
import type { Preset } from '../../src/core/types';

const SR = 48000, u = (...b: number[]) => new Uint8Array(b);
const sine = (hz: number, secs = 4) => Int16Array.from({ length: SR * secs }, (_, i) => 12000 * Math.sin((2 * Math.PI * hz * i) / SR));
const one = (id: string, root: number, hz: number, secs = 4): SampleRef => { const d = sine(hz, secs); return staticSample(id, root, [d, d], SR); };
const run = (e: EngineCore, n: number) => { const o: number[] = []; for (let i = 0; i < n; i++) { const l = new Float32Array(128), r = new Float32Array(128); e.process(l, r); o.push(...l); } return o; };
/** frequência pela contagem de cruzamentos por zero */
const freq = (x: number[]) => { let a = -1, b = -1, n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) { const p = i - x[i] / (x[i] - x[i - 1]); if (a < 0) a = p; else n++; b = p; } return (n * SR) / (b - a); };
const cents = (x: number[], ref: number) => 1200 * Math.log2(freq(x) / ref);
const rms = (x: number[]) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const preset = (inst: string, bend: Partial<Preset['bend']> = {}): Preset => { const p = defaultPreset(); p.layers[0].instrument = inst; p.layers[0].fx = { ...defaultFx(), reverb: 0, delay: 0 }; p.bend = { ...p.bend, ...bend }; return p; };
const mk = (inst: string, bend?: Partial<Preset['bend']>) => { const e = new EngineCore(SR, 16, undefined, true); e.message({ t: 'preset', p: preset(inst, bend) }); e.message({ t: 'samples', instrument: inst, s: [one('s', 72, 523.25)] }); return e; };
const midi = (e: EngineCore, ...b: number[]) => e.message({ t: 'midi', d: u(...b) });

describe('bend sem roda', () => {
  it('teclas graves viram comando e mudam de oitava com a bateria', () => {
    expect([36, 37, 38, 39, 40, 41].map((n) => bendOf(n, false))).toEqual([-2, 'vib', 1, 'vib', 2, null]);
    expect(bendOf(36, true)).toBeNull(); expect(bendOf(52, true)).toBe(2);
  });
  it('mensagem de bend ida e volta', () => {
    for (const x of [-1, -0.5, 0, 0.5, 1]) expect((parseMidi(bendMsg(x)) as { value: number }).value).toBeCloseTo(x, 3);
  });
  it('botões da tela: o miolo é afinado, o meio desliza sem salto e o do centro treme', () => {
    expect([0.1, 0.3, 0.5, 0.7, 0.9].map((f) => pullAt(f).x)).toEqual([-1, -0.5, 0, 0.5, 1]); expect(pullAt(0.74).x).toBe(0.5);
    expect([0.1, 0.5, 0.9].map((f) => pullAt(f).vib)).toEqual([false, true, false]); expect([pullAt(-1).x, pullAt(2).x]).toEqual([-1, 1]);
    for (let f = 0; f < 1; f += 0.005) { const d = pullAt(f + 0.005).x - pullAt(f).x; expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(0.04); }
    expect([...vibMsg(1)]).toEqual([0xb0, 1, 127]); expect(vibMsg(-1)[2]).toBe(0);
  });
  it('E1 sobe um tom, soltar devolve ao tom, e a tecla não soa', () => {
    const e = mk('cordas', { keys: true }); midi(e, 0x90, 40, 100); expect(rms(run(e, 40))).toBe(0); midi(e, 0x80, 40, 0); run(e, 60);
    midi(e, 0x90, 72, 100); run(e, 20); expect(Math.abs(cents(run(e, 60), 523.25))).toBeLessThan(3);
    midi(e, 0x90, 40, 100); run(e, 100); expect(cents(run(e, 60), 523.25)).toBeCloseTo(200, -1);
    midi(e, 0x80, 40, 0); run(e, 60); expect(Math.abs(cents(run(e, 60), 523.25))).toBeLessThan(3);
  });
  it('toque fraco sobe mais devagar que toque forte', () => {
    const at = (vel: number) => { const e = mk('cordas', { keys: true }); midi(e, 0x90, 72, 100); run(e, 20); midi(e, 0x90, 40, vel); run(e, 15); return cents(run(e, 12), 523.25); };
    expect(at(120)).toBeGreaterThan(at(15) + 80);
  });
  it('C# faz vibrato em volta do tom', () => {
    const e = mk('cordas', { keys: true }); midi(e, 0x90, 72, 100); midi(e, 0x90, 37, 100); run(e, 300);
    const c = Array.from({ length: 40 }, () => cents(run(e, 5), 523.25)); expect(Math.max(...c)).toBeGreaterThan(20); expect(Math.min(...c)).toBeLessThan(-20);
  });
  it('pedal como bend não prende notas', () => {
    const e = mk('cordas', { pedal: true }); midi(e, 0x90, 72, 100); midi(e, 0xb0, 64, 127); run(e, 100); expect(cents(run(e, 60), 523.25)).toBeCloseTo(200, -1);
    midi(e, 0x80, 72, 0); midi(e, 0xb0, 64, 0); run(e, 1600); expect(rms(run(e, 20))).toBeLessThan(1e-3);
  });
  it('piano não acompanha o bend; pânico zera o bend', () => {
    const e = mk('salamander'); midi(e, 0x90, 72, 100); midi(e, ...bendMsg(1)); run(e, 60); expect(Math.abs(cents(run(e, 60), 523.25))).toBeLessThan(3);
    const g = mk('cordas'); midi(g, ...bendMsg(1)); run(g, 40); g.message({ t: 'panic' }); run(g, 60); midi(g, 0x90, 72, 100); run(g, 20); expect(Math.abs(cents(run(g, 60), 523.25))).toBeLessThan(3);
  });
  it('lead sintetizado também sobe', () => {
    VA['lead-gospel'].sub = VA['lead-gospel'].mix2 = 0; // só o oscilador principal: a altura é medida por cruzamentos de zero
    const p = FACTORY.find((x) => x.id === 'gospel-lead')!; expect(p.bend.keys).toBe(true);
    const e = new EngineCore(SR, 16, undefined, true); e.message({ t: 'preset', p }); midi(e, 0x90, 72, 100); run(e, 200); const a = run(e, 200); midi(e, 0x90, 40, 120); run(e, 200); const b = run(e, 200); expect(rms(a)).toBeGreaterThan(0.001); expect(a.length).toBe(b.length); expect(1200 * Math.log2(freq(b) / freq(a))).toBeGreaterThan(120);
  });
  it('preset antigo sem o campo recebe bend desligado', () => { const { bend: _, ...old } = defaultPreset(); expect(validatePreset(old).bend).toEqual({ keys: false, pedal: false }); });
});

describe('bateria', () => {
  const kit = () => Array.from({ length: 12 }, (_, i) => one(`k${i}`, 36 + i, 200 + i * 100, i === 8 ? 3 : 0.2));
  const drum = (keys = false) => { const e = mk('cordas'); e.message({ t: 'samples', instrument: 'bateria-louvor', s: kit(), append: true }); e.message({ t: 'drums', inst: 'bateria-louvor', vol: 0.8, fx: { ...defaultFx(), reverb: 0, delay: 0 }, keys }); return e; };
  it('peça tocada na tela soa na afinação original e termina', () => {
    const e = drum(); e.message({ t: 'hit', pad: 5, vel: 110 }); run(e, 4); const x = run(e, 30); expect(rms(x)).toBeGreaterThan(0.01); expect(Math.abs(cents(x, 700))).toBeLessThan(5); run(e, 80); expect(rms(run(e, 10))).toBeLessThan(1e-4);
  });
  it('o volume de cada peça vale só para ela', () => {
    const peak = (pad: number, levels?: number[]) => { const e = drum(); e.message({ t: 'drums', inst: 'bateria-louvor', vol: 0.8, fx: { ...defaultFx(), reverb: 0, delay: 0 }, keys: false, levels }); run(e, 20); e.message({ t: 'hit', pad, vel: 110 }); run(e, 4); return rms(run(e, 30)); };
    const lv = Array(12).fill(1); lv[5] = 0.25; expect(peak(5, lv) / peak(5)).toBeCloseTo(0.25, 1); expect(peak(4, lv) / peak(4)).toBeCloseTo(1, 1);
  });
  it('prato fechado abafa o aberto', () => { const e = drum(); e.message({ t: 'hit', pad: 8, vel: 110 }); run(e, 40); e.message({ t: 'hit', pad: 7, vel: 60 }); run(e, 400); expect(rms(run(e, 20))).toBeLessThan(1e-3); });
  it('oitava grave toca a bateria e o resto segue no preset', () => { const e = drum(true); midi(e, 0x90, 38, 110); run(e, 4); expect(Math.abs(cents(run(e, 30), 400))).toBeLessThan(5); run(e, 80); midi(e, 0x90, 72, 100); run(e, 20); expect(Math.abs(cents(run(e, 40), 523.25))).toBeLessThan(5); });
  it('pânico cala a bateria', () => { const e = drum(); e.message({ t: 'hit', pad: 8, vel: 110 }); run(e, 20); e.message({ t: 'panic' }); run(e, 40); expect(rms(run(e, 10))).toBe(0); });
  it('muitas batidas seguidas não estouram as vozes', () => { const e = drum(); for (let i = 0; i < 200; i++) { e.message({ t: 'hit', pad: i % 12, vel: 100 }); const x = run(e, 1); expect(x.every(Number.isFinite)).toBe(true); } });
});

describe('guitarra', () => {
  it('acorde sai palhetado: a primeira nota é imediata e as outras vêm depois', () => {
    const e = new EngineCore(SR, 16, undefined, true); e.message({ t: 'preset', p: preset('guitarra') }); e.message({ t: 'samples', instrument: 'guitarra', s: [one('a', 72, 523.25)] }); const n = () => { let c = 0; for (const v of (e as unknown as { voices: { active: boolean; wait: number }[] }).voices) if (v.active && v.wait <= 0) c++; return c; };
    for (const k of [60, 64, 67]) midi(e, 0x90, k, 100); run(e, 1); expect(n()).toBe(1); run(e, 4); expect(n()).toBe(2); run(e, 4); expect(n()).toBe(3);
  });
  it('variações da mesma nota se alternam', () => { const s = [one('a', 60, 261, 0.1), one('b', 60, 261, 0.1), one('c', 64, 330, 0.1)]; expect(new Set([1, 2, 3, 4].map((k) => pickSample(s, 60, 90, k).id))).toEqual(new Set(['a', 'b'])); expect(pickSample(s, 64, 90, 3).id).toBe('c'); });
});
