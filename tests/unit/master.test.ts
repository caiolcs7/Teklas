import { describe, it, expect } from 'vitest';
import { Master, type MasterCfg } from '../../src/audio/master';
import { Reverb } from '../../src/audio/reverb';
import { Strip } from '../../src/audio/strip';
import { defaultFx, defaultLayer, defaultPreset, SPACES } from '../../src/core/preset';
import type { LayerFx } from '../../src/core/types';

const SR = 48000, Z = () => new Float32Array(128);
const cfg = (o: Partial<MasterCfg> = {}): MasterCfg => ({ ...defaultPreset(), ...o });
/** passa um seno pelo canal; devolve ganho (dB) e a saída */
function strip(f: number, fx: Partial<LayerFx> = {}, a = 0.05, change?: Partial<LayerFx>) {
  const c = new Strip(SR, { ...defaultLayer(0), instrument: 'orgao-louvor', fx: { ...defaultFx(), ...fx } }); const L: number[] = [], R: number[] = [];
  for (let b = 0; b < 500; b++) { if (change && b === 250) c.set({ ...defaultFx(), ...fx, ...change }); for (let i = 0; i < 128; i++) c.L[i] = c.R[i] = a * Math.sin((2 * Math.PI * f * (b * 128 + i)) / SR); c.process(true, false); L.push(...c.L); R.push(...c.R); }
  const e = (x: number[]) => { let s = 0; for (let i = 32000; i < x.length; i++) s += x[i] ** 2; return s / (x.length - 32000); }; return { db: 10 * Math.log10((2 * e(L)) / (a * a)), L, R };
}
const curve = (x: number[], a: number, b: number) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); return m; };

describe('Canal da camada', () => {
  it('brilho e corpo agem só na sua região', () => {
    expect(strip(9000, { bright: 1 }).db - strip(9000).db).toBeGreaterThan(4); expect(Math.abs(strip(200, { bright: 1 }).db - strip(200).db)).toBeLessThan(0.5);
    expect(strip(110, { body: 1 }).db - strip(110).db).toBeGreaterThan(2); expect(Math.abs(strip(5000, { body: 1 }).db - strip(5000).db)).toBeLessThan(0.5);
  });
  it('drive engrossa sem disparar o volume', () => { for (const a of [0.05, 0.3]) expect(Math.abs(strip(300, { drive: 1 }, a).db)).toBeLessThan(9); });
  for (const mod of ['chorus', 'phaser', 'tremolo', 'rotary'] as const) it(`${mod}: volume estável, som em movimento, troca sem estalo`, () => {
    const x = strip(440, { mod, depth: 0.7, rate: 0.6 }, 0.2); expect(Math.abs(x.db)).toBeLessThan(5); expect(x.L.every(Number.isFinite)).toBe(true);
    const y = strip(440, {}, 0.2, { mod, depth: 0.7 }); expect(curve(y.L, 32000, 64000)).toBeLessThan(curve(y.L, 10000, 31000) * 6);
  });
});

describe('Master', () => {
  const m = (o: Partial<MasterCfg> = {}) => { const x = new Master(SR); x.set(cfg(o), true); return x; };
  it('não atrasa o som: a primeira amostra sai no mesmo frame', () => { const l = Z(), r = Z(); l[0] = r[0] = 0.5; m().process(l, r); expect(Math.abs(l[0])).toBeGreaterThan(0.3); });
  it('em mono, os dois canais saem iguais', () => { const x = m(); x.mono = true; const l = Float32Array.from({ length: 128 }, (_, i) => Math.sin(i / 5) * 0.3), r = Z(); x.process(l, r); expect([...l]).toEqual([...r]); });
  it('dorme em silêncio e acorda com som', () => {
    const x = m({ echo: { beat: '1/16', feedback: 0, level: 0 } }); const a = Z(); a[0] = 0.5; x.process(a, Z()); expect(x.asleep).toBe(false); for (let b = 0; b < 375 * 15; b++) x.process(Z(), Z()); expect(x.asleep).toBe(true);
    const l = Z(); l[0] = 0.5; x.process(l, Z()); expect(Math.abs(l[0])).toBeGreaterThan(0.3);
  });
  it('trocar o ambiente deixa a cauda anterior terminar', () => {
    const x = m({ space: { type: 'catedral', decay: 0.5, level: 1 } }); for (let b = 0; b < 200; b++) { const l = Z().fill(0), r = Z(); for (let i = 0; i < 128; i++) x.revL[i] = x.revR[i] = l[i] = r[i] = 0.2 * Math.sin((b * 128 + i) / 11); x.process(l, r); }
    x.revL.fill(0); x.revR.fill(0); const e = () => { let s = 0; for (let b = 0; b < 20; b++) { const l = Z(); l[0] = 1e-5; x.process(l, Z()); for (const v of l) s += v * v; } return s; }; const before = e(); x.set(cfg({ space: { type: 'estudio', decay: 0, level: 1 } })); expect(e()).toBeGreaterThan(before * 0.2);
  });
  it('eco repete no andamento', () => {
    const x = m({ bpm: 120, echo: { beat: '1/4', feedback: 0.5, level: 1 }, space: { type: 'sala', decay: 0, level: 0 } }); const out: number[] = [];
    for (let b = 0; b < 300; b++) { const l = Z(), r = Z(); x.echL.fill(0); x.echR.fill(0); if (!b) { l[0] = 0.01; x.echL[0] = x.echR[0] = 0.5; } x.process(l, r); out.push(...l); }
    let best = 100; for (let i = 100; i < out.length; i++) if (Math.abs(out[i]) > Math.abs(out[best])) best = i; expect(best / SR).toBeCloseTo(0.5, 2);
  });
});

describe('Ambientes', () => {
  const ir = (t: (typeof SPACES)[number], decay: number, secs: number) => { const v = new Reverb(SR, t); v.set(decay); const n = SR * secs, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < 4800; i++) v.tick(0, 0); for (let i = 0; i < n; i++) { v.tick(i ? 0 : 1, i ? 0 : 1); L[i] = v.outL; R[i] = v.outR; } return [L, R]; };
  const e = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = (a * SR) | 0; i < ((b * SR) | 0); i++) s += x[i] ** 2; return 10 * Math.log10(s / ((b - a) * SR) + 1e-24); };
  for (const t of SPACES) it(`${t}: estável, largo e sem DC`, () => {
    const [L, R] = ir(t, 1, 5); expect(e(L, 4, 5)).toBeLessThan(e(L, 0.1, 1.1) - 6); let s = 0, l = 0, r = 0, dc = 0; for (let i = 4800; i < 96000; i++) { s += L[i] * R[i]; l += L[i] ** 2; r += R[i] ** 2; dc += L[i]; } expect(Math.abs(s / Math.sqrt(l * r + 1e-30))).toBeLessThan(0.4); expect(Math.abs(dc / 91200)).toBeLessThan(1e-3);
  });
  it('são realmente diferentes: estúdio curto, catedral longa', () => { expect(e(ir('catedral', 0.5, 3)[0], 2, 3)).toBeGreaterThan(e(ir('estudio', 0.5, 3)[0], 2, 3) + 30); });
  it('decaimento segue o tempo pedido (sala, 1,15 s)', () => { const [L] = ir('sala', 0.5, 2); const t = 60 / ((e(L, 0.2, 0.4) - e(L, 0.7, 0.9)) / 0.5); expect(t).toBeGreaterThan(0.7); expect(t).toBeLessThan(1.6); });
  it('celeste com realimentação no máximo não dispara', () => { const v = new Reverb(SR, 'celeste'); v.set(1); let a = 0, b = 0; for (let i = 0; i < SR * 20; i++) { const x = i < SR * 5 ? 0.2 * Math.sin(i / 20) : 0; v.tick(x, x); const q = Math.abs(v.outL); if (i < SR * 6) a = Math.max(a, q); else if (i > SR * 15) b = Math.max(b, q); } expect(b).toBeLessThan(a * 0.5); });
});
