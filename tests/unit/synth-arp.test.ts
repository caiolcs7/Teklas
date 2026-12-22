import { describe, it, expect } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { defaultFx, defaultLayer, defaultPreset, defaultSynth, delaySecs, validatePreset } from '../../src/core/preset';
import { FACTORY } from '../../src/core/factory';
import { Va } from '../../src/audio/va';
import { VA } from '../../src/core/va-patches';
import { staticSample } from '../../src/samples/manifest';
import type { ArpCfg, Preset } from '../../src/core/types';
const SR = 48000, u = (...b: number[]) => new Uint8Array(b);
const eng = (inst: string, arp: Partial<ArpCfg> = {}, more: Partial<Preset> = {}) => { const e = new EngineCore(SR, 32, undefined, true), p: Preset = { ...defaultPreset(), layers: [{ ...defaultLayer(0), instrument: inst }], ...more }; p.arp = { ...p.arp, ...arp }; e.message({ t: 'preset', p }); return { e, p }; };
const run = (e: EngineCore, secs: number) => { const n = Math.round((secs * SR) / 128), o = new Float32Array(n * 128), l = new Float32Array(128), r = new Float32Array(128); for (let b = 0; b < n; b++) { e.process(l, r); o.set(l, b * 128); } return o; };
const pitch = (x: Float32Array) => { let best = 0, bv = -1; for (let lag = 40; lag < 800; lag++) { let s = 0, a = 0, b = 0; for (let i = 0; i < 4000; i++) { s += x[i] * x[i + lag]; a += x[i] ** 2; b += x[i + lag] ** 2; } const v = s / Math.sqrt(a * b + 1e-12); if (v > bv + 0.02) { bv = v; best = lag; } } return SR / best; };
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe('Sintetizador', () => {
  for (const id of Object.keys(VA)) it(`${id}: soa, sem estourar nem deixar nota presa`, () => {
    const { e } = eng(id); e.message({ t: 'midi', d: u(0x90, 60, 110) }); const x = run(e, 1.2); expect(rms(x)).toBeGreaterThan(0.005); expect(Math.max(...x.map(Math.abs))).toBeLessThan(2.5); e.message({ t: 'midi', d: u(0x80, 60, 0) }); run(e, 9); expect(e.activeVoices()).toBe(0);
  });
  it('sem aliasing audível numa nota aguda', () => {
    const { e } = eng('lead-rock'); e.message({ t: 'midi', d: u(0x90, 93, 127) }); run(e, 0.3); const x = run(e, 0.7); const p = (f: number) => { let a = 0, b = 0; for (let i = 0; i < 24000; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 24000); a += x[i] * w * Math.cos((2 * Math.PI * f * i) / SR); b += x[i] * w * Math.sin((2 * Math.PI * f * i) / SR); } return a * a + b * b; };
    expect(10 * Math.log10(p(700) / Math.max(p(1760), p(1764), p(1770), p(1755)))).toBeLessThan(-45);
  });
  it('solo é mono, com legato: a segunda nota desliza e soltar volta à primeira', () => {
    VA['lead-rock'].sub = 0; // sem a oitava de baixo, que confunde o medidor de altura
    const { e } = eng('lead-rock'); e.message({ t: 'midi', d: u(0x90, 57, 100) }); run(e, 0.4); e.message({ t: 'midi', d: u(0x90, 69, 100) }); expect(e.activeVoices()).toBe(1);
    const mid = pitch(run(e, 0.1)); expect(mid).toBeGreaterThan(215); run(e, 0.8); expect(pitch(run(e, 0.1)) / 440).toBeCloseTo(1, 1); e.message({ t: 'midi', d: u(0x80, 69, 0) }); run(e, 0.8); expect(pitch(run(e, 0.1)) / 220).toBeCloseTo(1, 1); e.message({ t: 'midi', d: u(0x80, 57, 0) }); run(e, 3); expect(e.activeVoices()).toBe(0);
  });
  it('CUTOFF muda o brilho com a nota soando', () => {
    const { e, p } = eng('pad-analogico'); e.message({ t: 'midi', d: u(0x90, 60, 100) }); run(e, 2); const hf = (x: Float32Array) => { let s = 0; for (let i = 1; i < x.length; i++) s += (x[i] - x[i - 1]) ** 2; return s / rms(x) ** 2; }; const a = hf(run(e, 0.5)); e.message({ t: 'preset', p: { ...p, layers: [{ ...p.layers[0], synth: { ...defaultSynth(), cutoff: 0.6 } }] } }); run(e, 0.1); expect(hf(run(e, 0.5))).toBeGreaterThan(a * 1.6);
  });
});

describe('Arpejador', () => {
  /** toques por segundo: conta as mudanças das notas soando */
  const steps = (e: EngineCore, secs: number) => { const seq: number[] = []; let last = ''; const l = new Float32Array(128), r = new Float32Array(128); for (let b = 0; b < (secs * SR) / 128; b++) { e.process(l, r); const n = e.arpNotes(), k = n.join(); if (k && k !== last) seq.push(n[0]); last = k; } return seq; };
  it('sobe na ordem, no andamento, por oitavas', () => { const { e } = eng('pluck', { on: true, mode: 'up', rate: '1/8', octaves: 2, gate: 0.5 }, { bpm: 120 }); for (const n of [64, 60, 67]) e.message({ t: 'midi', d: u(0x90, n, 100) }); expect(steps(e, 2)).toEqual([60, 64, 67, 72, 76, 79, 60, 64]); });
  it('soltar as teclas para; com HOLD continua', () => {
    for (const hold of [false, true]) { const { e } = eng('pluck', { on: true, rate: '1/16', hold }, { bpm: 120 }); e.message({ t: 'midi', d: u(0x90, 60, 100) }); steps(e, 0.5); e.message({ t: 'midi', d: u(0x80, 60, 0) }); steps(e, 0.3); expect(steps(e, 1).length > 0).toBe(hold); }
  });
  it('desligar com HOLD, pânico e troca de preset silenciam', () => {
    for (const k of ['off', 'panic', 'preset']) { const { e, p } = eng('pluck', { on: true, hold: true }); e.message({ t: 'midi', d: u(0x90, 60, 100) }); e.message({ t: 'midi', d: u(0x80, 60, 0) }); steps(e, 0.4); if (k === 'off') e.message({ t: 'preset', p: { ...p, arp: { ...p.arp, on: false } } }); else if (k === 'panic') e.message({ t: 'panic' }); else e.message({ t: 'preset', p: { ...p, id: 'z' } }); run(e, 5); expect(e.activeVoices()).toBe(0); }
  });
  it('camada fora do arpejador toca normal', () => { const { e } = eng('pluck', { on: true, rate: '1/4' }, { layers: [{ ...defaultLayer(0), instrument: 'pluck' }, { ...defaultLayer(1), instrument: 'pad-analogico', arp: false }] }); e.message({ t: 'midi', d: u(0x90, 60, 100) }); run(e, 0.05); expect(e.activeVoices()).toBe(2); });
});

describe('Pad contínuo', () => {
  const mk = () => { const { e } = eng('pluck'); const s = (id: string, a: number) => { const d = new Int16Array(SR).fill(a); return { ...staticSample(id, 60, [d, d], SR), loop: [1000, 40000] as [number, number] }; }; e.message({ t: 'samples', instrument: 'drone', s: [s('drone:x:0', 8000), s('drone:x:5', 8000)], append: true }); return e; };
  const go = (e: EngineCore, id: string | null) => e.message({ t: 'drone', id, vol: 0.8, fx: defaultFx(), fade: 1 });
  it('entra aos poucos, troca de tom sem buraco e para', () => {
    const e = mk(); go(e, 'drone:x:0'); const a = run(e, 0.1); expect(Math.abs(a[a.length - 1])).toBeLessThan(0.05); run(e, 1.2); const full = Math.abs(run(e, 0.1)[0]); expect(full).toBeGreaterThan(0.05); go(e, 'drone:x:5'); let min = 9; for (let i = 0; i < 12; i++) min = Math.min(min, Math.abs(run(e, 0.1)[100])); expect(min).toBeGreaterThan(full * 0.55); go(e, null); run(e, 1.5); expect(Math.abs(run(e, 0.1)[100])).toBeLessThan(1e-3);
  });
  it('segue tocando na troca de preset, espera a gravação chegar e obedece ao pânico', () => {
    const e = mk(); go(e, 'drone:x:7'); run(e, 0.2); const d = new Int16Array(SR).fill(8000); e.message({ t: 'samples', instrument: 'drone', s: [{ ...staticSample('drone:x:7', 60, [d, d], SR), loop: [1000, 40000] }], append: true }); run(e, 1.3); e.message({ t: 'preset', p: { ...defaultPreset(), id: 'outro' } }); expect(Math.abs(run(e, 0.2)[5000])).toBeGreaterThan(0.05); e.message({ t: 'panic' }); run(e, 0.4); expect(Math.abs(run(e, 0.1)[100])).toBeLessThan(1e-3);
  });
});

describe('solos expressivos, caixa e slap', () => {
  const hzAt = (x: Float32Array, a: number, n: number) => { let best = 0, bv = -1; for (let f = 380; f <= 480; f += 1) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); re += x[a + i] * w * Math.cos((2 * Math.PI * f * i) / 48000); im += x[a + i] * w * Math.sin((2 * Math.PI * f * i) / 48000); } if (re * re + im * im > bv) { bv = re * re + im * im; best = f; } } return best; };
  it('a nota entra por baixo e assenta no tom', () => {
    const v = new Va(48000), l = new Float32Array(48000), r = new Float32Array(48000); v.start(VA['lead-gospel'], defaultSynth(), 69, 1, 1, null); v.render(l, r, 0, 48000);
    expect(hzAt(l, 200, 2400)).toBeLessThan(432); expect(Math.abs(hzAt(l, 12000, 4800) - 440)).toBeLessThan(3);
  });
  it.each(['lead-gospel', 'lead-fusion', 'lead-talk'])('%s fica finito e audível com os botões no extremo', (id) => {
    const v = new Va(48000), l = new Float32Array(48000), r = new Float32Array(48000); v.start(VA[id], { ...defaultSynth(), cutoff: 1, reso: 1 }, 96, 1, 1, null); v.render(l, r, 0, 48000);
    let pk = 0; for (const x of l) { if (!Number.isFinite(x)) throw new Error('NaN'); pk = Math.max(pk, Math.abs(x)); } expect(pk).toBeGreaterThan(0.02); expect(pk).toBeLessThan(6);
  });
  it('slap é fixo, sem depender do BPM, e sobrevive à validação', () => {
    expect(delaySecs('slap', 60)).toBe(delaySecs('slap', 180)); const p = FACTORY.find((x) => x.id === 'guitar')!; expect(validatePreset(p).delay.time).toBe('slap');
  });
});
