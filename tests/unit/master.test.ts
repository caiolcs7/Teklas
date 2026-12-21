import { describe, it, expect } from 'vitest';
import { Master } from '../../src/audio/master';
import { Reverb } from '../../src/audio/reverb';
import { defaultTone } from '../../src/core/preset';

const SR = 48000;
const sine = (f: number, tone = {}, a = 0.05) => {
  const m = new Master(SR); m.setTone({ ...defaultTone(), room: 0, comp: 0, ...tone }, true);
  let s = 0;
  for (let b = 0; b < 400; b++) {
    const l = new Float32Array(128), r = new Float32Array(128);
    for (let i = 0; i < 128; i++) l[i] = r[i] = a * Math.sin((2 * Math.PI * f * (b * 128 + i)) / SR);
    m.process(l, r); if (b >= 200) for (const x of l) s += x * x;
  }
  return 20 * Math.log10(Math.sqrt((2 * s) / (200 * 128)) / a);
};

describe('Master', () => {
  it('brilho e corpo agem só na sua região', () => {
    expect(sine(9000, { bright: 1 }) - sine(9000)).toBeGreaterThan(3);
    expect(Math.abs(sine(200, { bright: 1 }) - sine(200))).toBeLessThan(0.5);
    expect(sine(110, { body: 1 }) - sine(110)).toBeGreaterThan(2);
    expect(Math.abs(sine(5000, { body: 1 }) - sine(5000))).toBeLessThan(0.5);
  });
  it('não atrasa o som: a primeira amostra sai no mesmo frame', () => {
    const m = new Master(SR); m.setTone(defaultTone(), true);
    const l = new Float32Array(128), r = new Float32Array(128); l[0] = r[0] = 0.5;
    m.process(l, r);
    expect(Math.abs(l[0])).toBeGreaterThan(0.2);
  });
  it('mudar o timbre com som tocando não estala', () => {
    const m = new Master(SR); m.setTone({ ...defaultTone(), bright: -1 }, true);
    let p1 = 0, p2 = 0, max = 0, base = 0;
    for (let b = 0; b < 300; b++) {
      if (b === 150) m.setTone({ ...defaultTone(), bright: 1, room: 1 });
      const l = new Float32Array(128), r = new Float32Array(128);
      for (let i = 0; i < 128; i++) l[i] = r[i] = 0.3 * Math.sin((2 * Math.PI * 200 * (b * 128 + i)) / SR);
      m.process(l, r);
      for (const x of l) { const d = Math.abs(x - 2 * p1 + p2); p2 = p1; p1 = x; // curvatura: um estalo salta, um volume maior não
        if (b > 20 && b < 150) base = Math.max(base, d); if (b >= 150) max = Math.max(max, d); }
    }
    expect(max).toBeLessThan(base * 4);
  });
  it('em mono, os dois canais saem iguais', () => {
    const m = new Master(SR); m.setTone(defaultTone(), true); m.mono = true;
    const l = Float32Array.from({ length: 128 }, (_, i) => Math.sin(i / 5) * 0.3), r = Float32Array.from({ length: 128 }, (_, i) => Math.cos(i / 9) * 0.2);
    m.process(l, r); expect([...l]).toEqual([...r]);
  });
  it('dorme em silêncio e acorda com som', () => {
    const m = new Master(SR); m.setTone(defaultTone(), true);
    const z = () => new Float32Array(128);
    const a = z(); a[0] = 0.5; m.process(a, z()); expect(m.asleep).toBe(false);
    for (let b = 0; b < 375 * 12; b++) m.process(z(), z());
    expect(m.asleep).toBe(true);
    const l = z(); l[0] = 0.5; m.process(l, z()); expect(m.asleep).toBe(false); expect(Math.abs(l[0])).toBeGreaterThan(0.2);
  });
});

describe('Reverb', () => {
  const ir = (size: number, secs = 4) => {
    const v = new Reverb(SR); v.set(size); const n = SR * secs, L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { v.tick(i === 0 ? 1 : 0, i === 0 ? 1 : 0); L[i] = v.outL; R[i] = v.outR; } return [L, R];
  };
  const e = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = a * SR | 0; i < (b * SR | 0); i++) s += x[i] ** 2; return 10 * Math.log10(s / ((b - a) * SR) + 1e-20); };
  it('decai de forma estável no tempo pedido', () => {
    const [L] = ir(0.5); const rate = (e(L, 0.3, 0.5) - e(L, 1.3, 1.5)); // dB por segundo
    const t60 = 60 / rate; expect(t60).toBeGreaterThan(1.4); expect(t60).toBeLessThan(3.2);
  });
  it('sala maior decai mais devagar', () => { const [a] = ir(0.2), [b] = ir(1); expect(e(b, 1, 1.3)).toBeGreaterThan(e(a, 1, 1.3) + 6); });
  it('canais descorrelacionados (largura) e sem DC', () => {
    const [L, R] = ir(0.6); let s = 0, l = 0, r = 0, dc = 0; for (let i = 4800; i < 48000; i++) { s += L[i] * R[i]; l += L[i] ** 2; r += R[i] ** 2; dc += L[i]; }
    expect(Math.abs(s / Math.sqrt(l * r))).toBeLessThan(0.35); expect(Math.abs(dc / 43200)).toBeLessThan(1e-3);
  });
});
