import { describe, it, expect } from 'vitest';
import { Master, type MasterCfg } from '../../src/audio/master';
import { Reverb } from '../../src/audio/reverb';
import { Strip } from '../../src/audio/strip';
import { defaultFx, defaultLayer, defaultPreset, defaultSynth, SPACES } from '../../src/core/preset';
import type { LayerFx } from '../../src/core/types';

const SR = 48000, Z = () => new Float32Array(128);
const R0 = defaultPreset().reverb;
const cfg = (o: Partial<MasterCfg> = {}): MasterCfg => ({ ...defaultPreset(), ...o });
/** passa um seno pelo canal; devolve ganho (dB) e a saída */
function strip(f: number, fx: Partial<LayerFx> = {}, a = 0.05, change?: Partial<LayerFx>) {
  const c = new Strip(SR, { ...defaultLayer(0), instrument: 'x', fx: { ...defaultFx(), ...fx } }), y = defaultSynth(); const L: number[] = [], R: number[] = [];
  for (let b = 0; b < 500; b++) { if (change && b === 250) c.set({ ...defaultFx(), ...fx, ...change }, y); for (let i = 0; i < 128; i++) c.L[i] = c.R[i] = a * Math.sin((2 * Math.PI * f * (b * 128 + i)) / SR); c.process(true, false); L.push(...c.L); R.push(...c.R); }
  const e = (x: number[]) => { let s = 0; for (let i = 32000; i < x.length; i++) s += x[i] ** 2; return s / (x.length - 32000); }; return { db: 10 * Math.log10((2 * e(L)) / (a * a)), L, R };
}
const curve = (x: number[], a: number, b: number) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); return m; };
const D = defaultFx(), ON: [string, Partial<LayerFx>][] = [['chorus', { chorus: { ...D.chorus, on: true } }], ['phaser', { phaser: { ...D.phaser, on: true } }], ['tremolo', { tremolo: { ...D.tremolo, on: true } }], ['rotary', { rotary: { on: true, fast: true, mix: 1 } }], ['drive', { drive: { on: true, drive: 0.3, tone: 0.7, mix: 1 } }], ['comp', { comp: { on: true, amount: 0.6 } }], ['wah', { wah: { on: true, sens: 0.5, peak: 0.5, mix: 1 } }], ['tape', { tape: { on: true, wow: 1, age: 0.5 } }], ['pump', { pump: { on: true, amount: 0.6, rate: '1/8' } }]];

describe('Canal da camada', () => {
  it('EQ age só na sua região', () => {
    const g = (f: number, eq: Partial<LayerFx['eq']>) => strip(f, { eq: { low: 0, mid: 0, high: 0, ...eq } }).db;
    expect(g(9000, { high: 6 })).toBeGreaterThan(4); expect(Math.abs(g(200, { high: 6 }))).toBeLessThan(0.5); expect(g(80, { low: 6 })).toBeGreaterThan(4); expect(Math.abs(g(5000, { low: 6 }))).toBeLessThan(0.5); expect(g(900, { mid: -6 })).toBeLessThan(-5);
  });
  for (const [n, fx] of ON) it(`${n}: volume sob controle, liga e desliga sem estalo`, () => {
    const x = strip(440, fx, 0.2); expect(Math.abs(x.db)).toBeLessThan(7); expect(x.L.every(Number.isFinite)).toBe(true);
    const y = strip(440, {}, 0.2, fx), lim = Math.max(curve(y.L, 10000, 31000), curve(x.L, 40000, 64000)) * 2.5; expect(curve(y.L, 31900, 64000)).toBeLessThan(lim);
  });
  it('vários efeitos ao mesmo tempo', () => { const x = strip(440, Object.assign({}, ...ON.map((o) => o[1])), 0.2); expect(x.L.every((v) => Number.isFinite(v) && Math.abs(v) < 2)).toBe(true); });
  it('Auto-Wah abre com a força do toque', () => {
    const wah = { ...D.wah, on: true, mix: 1, sens: 0.6 }, g = (f: number, a: number) => strip(f, { wah }, a).db; // agudo passa no toque forte e fecha no fraco
    expect(g(1600, 0.3) - g(1600, 0.01)).toBeGreaterThan(8);
  });
  it('Tape balança a afinação, arredonda o agudo e não distorce', () => {
    const t = { on: true, wow: 1, age: 0.8 }; expect(strip(9000, { tape: t }).db).toBeLessThan(-3); expect(strip(100, { tape: t }).db).toBeGreaterThan(0.5);
    const { L } = strip(1000, { tape: { on: true, wow: 1, age: 0 } }, 0.3); const z: number[] = []; for (let i = 20000; i < L.length; i++) if (L[i - 1] < 0 && L[i] >= 0) z.push(i - L[i] / (L[i] - L[i - 1]));
    const per = z.slice(1).map((v, i) => v - z[i]), dev = 1200 * Math.log2(Math.max(...per) / Math.min(...per)); expect(dev).toBeGreaterThan(4); expect(dev).toBeLessThan(30);
  });
  it('Pump: o primeiro acorde entra inteiro e a queda vem na batida seguinte', () => {
    const y = defaultSynth(), fx = { ...defaultFx(), pump: { on: true, amount: 0.8, rate: '1/4' as const } }, c = new Strip(SR, { ...defaultLayer(0), instrument: 'x', fx }); c.set(fx, y, true, 120); c.downbeat(); const e: number[] = [];
    for (let b = 0; b < 750; b++) { c.L.fill(0); c.R.fill(0); for (let i = 0; i < 128; i++) c.L[i] = c.R[i] = 0.2 * Math.sin((b * 128 + i) / 8); c.process(true, false); e.push(Math.max(...c.L)); }
    const at = (s: number) => e[Math.round((s * SR) / 128)]; expect(at(0.05)).toBeGreaterThan(0.2); expect(at(0.52)).toBeLessThan(at(0.45) * 0.4); expect(at(0.95)).toBeGreaterThan(at(0.52) * 2); expect(at(1.02)).toBeLessThan(at(0.95) * 0.4);
  });
  it('modo Banda abre o grave dos teclados e deixa o baixo inteiro', () => {
    const lv = (inst: string, f: number, band: boolean) => { const c = new Strip(SR, { ...defaultLayer(0), instrument: inst }); c.band = band; c.set(defaultFx(), defaultSynth(), true); let s = 0; for (let b = 0; b < 300; b++) { for (let i = 0; i < 128; i++) c.L[i] = c.R[i] = 0.05 * Math.sin((2 * Math.PI * f * (b * 128 + i)) / SR); c.process(true, false); if (b > 200) for (const v of c.L) s += v * v; } return 10 * Math.log10(s); };
    expect(lv('dx', 65, true) - lv('dx', 65, false)).toBeLessThan(-5); expect(Math.abs(lv('dx', 1000, true) - lv('dx', 1000, false))).toBeLessThan(1.5); expect(Math.abs(lv('baixo', 65, true) - lv('baixo', 65, false))).toBeLessThan(0.1);
  });
  it('desligado não muda o som', () => { const x = strip(440, {}, 0.2); expect(Math.abs(x.db)).toBeLessThan(0.1); });
});

describe('Master', () => {
  const m = (o: Partial<MasterCfg> = {}) => { const x = new Master(SR); x.set(cfg(o), true); return x; };
  it('não atrasa o som: a primeira amostra sai no mesmo frame', () => { const l = Z(), r = Z(); l[0] = r[0] = 0.5; m().process(l, r); expect(Math.abs(l[0])).toBeGreaterThan(0.3); });
  it('em mono, os dois canais saem iguais', () => { const x = m(); x.mono = true; const l = Float32Array.from({ length: 128 }, (_, i) => Math.sin(i / 5) * 0.3), r = Z(); x.process(l, r); expect([...l]).toEqual([...r]); });
  it('dorme em silêncio e acorda com som', () => {
    const x = m({ delay: { time: '1/16', feedback: 0, tone: 0.5, mix: 0 } }); const a = Z(); a[0] = 0.5; x.process(a, Z()); expect(x.asleep).toBe(false); for (let b = 0; b < 375 * 20; b++) x.process(Z(), Z()); expect(x.asleep).toBe(true);
    const l = Z(); l[0] = 0.5; x.process(l, Z()); expect(Math.abs(l[0])).toBeGreaterThan(0.3);
  });
  it('chave desligada: nem repetição de delay nem cauda de reverb', () => {
    const tail = (on: boolean) => { const x = m({ delay: { time: '1/16', feedback: 0.5, tone: 0.5, mix: 1, on }, reverb: { ...R0, mix: 1, on } }); let s = 0; for (let b = 0; b < 400; b++) { const l = Z(), r = Z(); if (!b) l[0] = r[0] = x.revL[0] = x.revR[0] = x.echL[0] = x.echR[0] = 0.5; else { x.revL.fill(0); x.revR.fill(0); x.echL.fill(0); x.echR.fill(0); } x.process(l, r); if (b > 20) for (const v of l) s += v * v; } return s; };
    expect(tail(true)).toBeGreaterThan(1e-5); expect(tail(false)).toBeLessThan(1e-9);
  });
  it('trocar o ambiente deixa a cauda anterior terminar', () => {
    const x = m({ reverb: { ...R0, type: 'cathedral', decay: 0.5, mix: 1 } }); for (let b = 0; b < 200; b++) { const l = Z().fill(0), r = Z(); for (let i = 0; i < 128; i++) x.revL[i] = x.revR[i] = l[i] = r[i] = 0.2 * Math.sin((b * 128 + i) / 11); x.process(l, r); }
    x.revL.fill(0); x.revR.fill(0); const e = () => { let s = 0; for (let b = 0; b < 20; b++) { const l = Z(); l[0] = 1e-5; x.process(l, Z()); for (const v of l) s += v * v; } return s; }; const before = e(); x.set(cfg({ reverb: { ...R0, type: 'room', decay: 0, mix: 1 } })); expect(e()).toBeGreaterThan(before * 0.2);
  });
  it('Freeze segura o acorde por minutos, limpo, e solta sem corte', () => {
    const x = m({ reverb: { ...R0, type: 'hall', mix: 0.5 } }); const run = (secs: number, amp: number) => { let s = 0, pk = 0, n = 0; for (let b = 0; b < (secs * SR) / 128; b++) { const l = Z(), r = Z(); for (let i = 0; i < 128; i++) x.revL[i] = x.revR[i] = l[i] = r[i] = amp * (Math.sin((b * 128 + i) / 30) + Math.sin((b * 128 + i) / 24)); x.process(l, r); for (const v of l) { s += v * v; n++; pk = Math.max(pk, Math.abs(v)); } } return [10 * Math.log10(s / n + 1e-20), pk]; };
    run(1.5, 0.1); x.freeze(true); expect(x.frozen).toBe(true); run(3, 0); const [a] = run(1, 0); run(60, 0); const [b, pk] = run(1, 0); expect(a).toBeGreaterThan(-45); expect(Math.abs(b - a)).toBeLessThan(3); expect(pk).toBeLessThan(0.7);
    x.freeze(false); expect(x.frozen).toBe(false); run(2, 0); expect(run(0.5, 0)[0]).toBeLessThan(-80);
  });
  it('Freeze ligado antes de tocar espera o acorde', () => {
    const x = m({ reverb: { ...R0, mix: 0 } }); x.freeze(true); let last = 0; for (let b = 0; b < 1500; b++) { const l = Z(), r = Z(); if (b > 50 && b < 500) for (let i = 0; i < 128; i++) l[i] = r[i] = 0.2 * Math.sin((b * 128 + i) / 30); x.revL.fill(0); x.revR.fill(0); x.process(l, r); last = Math.max(...l.map(Math.abs)); } expect(last).toBeGreaterThan(0.005);
  });
  it('TONE inclina o som inteiro', () => {
    const g = (f: number, tone: number) => { const x = m({ tone, comp: 0, reverb: { ...R0, mix: 0 } }); let s = 0; for (let b = 0; b < 200; b++) { const l = Float32Array.from({ length: 128 }, (_, i) => 0.05 * Math.sin((2 * Math.PI * f * (b * 128 + i)) / SR)); x.process(l, l.slice()); if (b > 100) for (const v of l) s += v * v; } return 10 * Math.log10(s); };
    expect(g(8000, 1) - g(8000, 0)).toBeGreaterThan(4); expect(g(8000, -1) - g(8000, 0)).toBeLessThan(-4); expect(g(80, 1) - g(80, 0)).toBeLessThan(-2.5); expect(g(80, -1)).toBeGreaterThan(g(80, 0));
  });
  it('eco repete no andamento', () => {
    const x = m({ bpm: 120, delay: { time: '1/4', feedback: 0.5, tone: 0.5, mix: 1 }, reverb: { ...R0, mix: 0 } }); const out: number[] = [];
    for (let b = 0; b < 300; b++) { const l = Z(), r = Z(); x.echL.fill(0); x.echR.fill(0); if (!b) { l[0] = 0.01; x.echL[0] = x.echR[0] = 0.5; } x.process(l, r); out.push(...l); }
    let best = 100; for (let i = 100; i < out.length; i++) if (Math.abs(out[i]) > Math.abs(out[best])) best = i; expect(best / SR).toBeCloseTo(0.5, 2);
  });
});

describe('Ambientes', () => {
  const ir = (t: (typeof SPACES)[number], decay: number, secs: number) => { const v = new Reverb(SR, t); v.set({ ...R0, type: t, decay }); const n = SR * secs, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < 4800; i++) v.tick(0, 0); for (let i = 0; i < n; i++) { v.tick(i ? 0 : 1, i ? 0 : 1); L[i] = v.outL; R[i] = v.outR; } return [L, R]; };
  const e = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = (a * SR) | 0; i < ((b * SR) | 0); i++) s += x[i] ** 2; return 10 * Math.log10(s / ((b - a) * SR) + 1e-24); };
  for (const t of SPACES) it(`${t}: estável, largo e sem DC`, () => {
    const [L, R] = ir(t, 1, 5); expect(e(L, 4, 5)).toBeLessThan(e(L, 0.3, 1.3) - 5); let s = 0, l = 0, r = 0, dc = 0; for (let i = 4800; i < 96000; i++) { s += L[i] * R[i]; l += L[i] ** 2; r += R[i] ** 2; dc += L[i]; } expect(Math.abs(s / Math.sqrt(l * r + 1e-30))).toBeLessThan(0.4); expect(Math.abs(dc / 91200)).toBeLessThan(1e-3);
  });
  it('são realmente diferentes: estúdio curto, catedral longa', () => { expect(e(ir('cathedral', 0.5, 3)[0], 2, 3)).toBeGreaterThan(e(ir('room', 0.5, 3)[0], 2, 3) + 30); });
  it('DECAY em segundos é o que se ouve', () => { for (const t of ['studio', 'hall', 'plate'] as const) { const want = Reverb.seconds(t, 0.5), [L] = ir(t, 0.5, 4), a = 0.25, b = Math.min(3, a + want * 0.6), t60 = 60 / ((e(L, a, a + 0.15) - e(L, b, b + 0.15)) / (b - a)); expect(t60 / want).toBeGreaterThan(0.6); expect(t60 / want).toBeLessThan(1.35); } });
  it('cauda densa como sala real: distribuição gaussiana após 80 ms', () => { for (const t of ['hall', 'plate', 'church'] as const) { const [L] = ir(t, 0.6, 1); let ok = 0, n = 0; for (let a = 4800; a < 24000; a += 960) { let s = 0; for (let i = a; i < a + 960; i++) s += L[i] ** 2; const sd = Math.sqrt(s / 960); let out = 0; for (let i = a; i < a + 960; i++) if (Math.abs(L[i]) > sd) out++; ok += out / 960 / 0.3173; n++; } expect(ok / n).toBeGreaterThan(0.8); } });
  it('shimmer com realimentação no máximo não dispara', () => { const v = new Reverb(SR, 'shimmer'); v.set({ ...R0, type: 'shimmer', decay: 1 }); let a = 0, b = 0; for (let i = 0; i < SR * 26; i++) { const x = i < SR * 5 ? 0.2 * Math.sin(i / 20) : 0; v.tick(x, x); const q = Math.abs(v.outL); if (i < SR * 6) a = Math.max(a, q); else if (i > SR * 24) b = Math.max(b, q); } expect(b).toBeLessThan(a * 0.5); });
});
