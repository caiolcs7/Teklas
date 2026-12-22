import { describe, it, expect } from 'vitest';
import { SamplerVoice } from '../../src/audio/sampler-voice';
import { Bus } from '../../src/audio/bus';
import { pickSample, staticSample, type SampleRef } from '../../src/samples/manifest';

const SR = 48000;
const i16 = (fn: (i: number) => number, len: number) => {
  const d = new Int16Array(len);
  for (let i = 0; i < len; i++) d[i] = Math.round(fn(i) * 32767 * 0.9); // mesma escala do toInt16
  return d;
};
const mk = (fn: (i: number) => number, len: number, root = 69): SampleRef => {
  const d = i16(fn, len);
  return staticSample('x', root, [d, d], SR);
};
const unity = () => { const b = new Bus(); b.set(1, 0); b.snap(); return b; };
const run = (v: SamplerVoice, blocks: number, bus?: Bus, k = 1) => {
  const L: number[] = [], R: number[] = [];
  let alive = true;
  for (let b = 0; b < blocks && alive; b++) {
    bus?.step(k);
    const l = new Float32Array(128), r = new Float32Array(128);
    alive = v.render(l, r); L.push(...l); R.push(...r);
  }
  return { L, R, alive };
};
const maxDiff = (a: number[]) => a.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - a[i - 1])) : 0), 0);
const freq = (L: number[], secs: number) => { let z = 0; for (let i = 1; i < secs * SR; i++) if (L[i - 1] < 0 && L[i] >= 0) z++; return z / secs; };

describe('correções por tecla', () => {
  const go = (x: Partial<SampleRef>, fn: (i: number) => number, blocks = 400) => { const v = new SamplerVoice(), r = { ...mk(fn, 60000), ...x }; v.start(r, 69, 1, unity(), SR); return run(v, blocks).L; };
  const lev = (a: number[], f: number, i0: number, n = 9600) => { let re = 0, im = 0; for (let i = i0; i < i0 + n; i++) { re += a[i] * Math.cos((2 * Math.PI * f * i) / SR); im += a[i] * Math.sin((2 * Math.PI * f * i) / SR); } return 20 * Math.log10(Math.hypot(re, im) / n + 1e-12); };
  it('`on` pula o silêncio da gravação: a nota sai na hora e sem estalo', () => {
    const late = (i: number) => (i < 1000 ? 0 : 0.5 * Math.sin((i - 1000) / 8)), first = (a: number[]) => a.findIndex((v) => Math.abs(v) > 0.05); expect(first(go({}, late))).toBeGreaterThan(900); const a = go({ on: 990 }, late); expect(first(a)).toBeLessThan(40); expect(maxDiff(a)).toBeLessThan(0.1);
  });
  it('`hs` corrige só o brilho', () => {
    const two = (i: number) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / SR) + 0.1 * Math.sin((2 * Math.PI * 9000 * i) / SR), a = go({}, two), up = go({ hs: 3 }, two), dn = go({ hs: -3 }, two);
    expect(lev(up, 9000, 9600) - lev(a, 9000, 9600)).toBeGreaterThan(1.5); expect(lev(dn, 9000, 9600) - lev(a, 9000, 9600)).toBeLessThan(-1.5); for (const x of [up, dn]) expect(Math.abs(lev(x, 200, 9600) - lev(a, 200, 9600))).toBeLessThan(0.4);
  });
  it('`su` devolve a sustentação aos poucos, sem mexer no ataque', () => {
    const f = (i: number) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / SR), a = go({}, f), b = go({ su: 6 }, f); expect(Math.abs(lev(b, 440, 0, 1200) - lev(a, 440, 0, 1200))).toBeLessThan(0.3); expect(lev(b, 440, 40000, 4800) - lev(a, 440, 40000, 4800)).toBeCloseTo(6, 0);
  });
});

describe('pickSample', () => {
  const s = [48, 51, 54, 57, 60].flatMap((root) => [
    { ...staticSample(`${root}p`, root, [], SR), velLow: 1, velHigh: 64 },
    { ...staticSample(`${root}f`, root, [], SR), velLow: 65, velHigh: 127 },
  ]) as SampleRef[];
  it('raiz mais próxima e camada certa', () => {
    expect(pickSample(s, 53, 100).id).toBe('54f');
    expect(pickSample(s, 49, 20).id).toBe('48p');
  });
});

describe('SamplerVoice', () => {
  it('transpõe uma oitava com precisão', () => {
    const v = new SamplerVoice();
    v.start(mk((i) => Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5, SR), 81, 1, unity(), SR);
    const f = freq(run(v, 300).L, 0.5);
    expect(f).toBeGreaterThan(880 * 0.99); expect(f).toBeLessThan(880 * 1.01);
  });
  it('aplica afinação em cents', () => {
    const v = new SamplerVoice();
    const s = mk((i) => Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5, SR); s.tune = 1200;
    v.start(s, 69, 1, unity(), SR);
    expect(freq(run(v, 300).L, 0.5)).toBeGreaterThan(880 * 0.99);
  });
  it('roubo termina em ≤ 5 ms + 1 bloco sem clique', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.5, SR), 69, 1, unity(), SR);
    run(v, 4); v.steal();
    const { L, alive } = run(v, 3);
    expect(alive).toBe(false);
    expect(maxDiff(L)).toBeLessThan(0.05);
  });
  it('release decai e termina', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.5, SR * 4), 69, 1, unity(), SR);
    run(v, 2); v.release(0.35);
    const { L, alive } = run(v, 400);
    expect(alive).toBe(false);
    expect(Math.abs(L[L.length - 1])).toBeLessThan(0.001);
  });
  it('pan -1 silencia o direito', () => {
    const v = new SamplerVoice(); const b = new Bus(); b.set(1, -1); b.snap();
    v.start(mk(() => 0.5, SR), 69, 1, b, SR);
    const { L, R } = run(v, 2);
    expect(Math.max(...R.map(Math.abs))).toBeLessThan(1e-6);
    expect(Math.max(...L)).toBeGreaterThan(0.4);
  });
  it('fader muda nota soando sem degrau', () => {
    const v = new SamplerVoice(); const b = unity();
    v.start(mk(() => 0.5, SR * 2), 69, 1, b, SR);
    run(v, 4, b);
    b.set(0.25, 0);
    const { L } = run(v, 60, b, 0.12);
    expect(L.at(-1)!).toBeCloseTo(0.125, 2);
    expect(maxDiff(L)).toBeLessThan(0.01);
  });
});

describe('streaming cabeça + cauda', () => {
  const head = i16(() => 0.5, 1000);
  const tail = i16(() => 0.5, 5000);
  const ref = (): SampleRef => ({ ...staticSample('st', 69, [head, head], SR), headFrames: 1000, tailStart: 900, totalFrames: 5900 });
  it('pede a cauda ao começar e emenda sem degrau', () => {
    const s = ref(); const v = new SamplerVoice();
    const asked: string[] = [];
    v.start(s, 69, 1, unity(), SR, (id) => asked.push(id));
    expect(asked).toEqual(['st']);
    s.tail = [tail, tail];
    const { L } = run(v, 30);
    expect(L.length).toBe(30 * 128);
    expect(Math.min(...L.slice(1, 3000))).toBeGreaterThan(0.49);
    expect(maxDiff(L.slice(1))).toBeLessThan(0.002);
  });
  it('sem cauda no fim da cabeça: fade suave, sem clique', () => {
    const s = ref(); const v = new SamplerVoice();
    v.start(s, 69, 1, unity(), SR, () => {});
    const { L, alive } = run(v, 20);
    expect(alive).toBe(false);
    expect(maxDiff(L.slice(1))).toBeLessThan(0.05);
  });
});

describe('cauda parcial', () => {
  it('cauda curta some suave no fim disponível; cauda completa continua', () => {
    const head = i16(() => 0.5, 1000);
    const mkS = (): SampleRef => ({ ...staticSample('p', 69, [head, head], SR), headFrames: 1000, tailStart: 900, totalFrames: 20000 });
    const s1 = mkS(); const part = i16(() => 0.5, 3000);
    s1.tail = [part, part];
    const v = new SamplerVoice(); v.start(s1, 69, 1, unity(), SR, () => {});
    const { L, alive } = run(v, 60);
    expect(alive).toBe(false);
    expect(maxDiff(L.slice(1))).toBeLessThan(0.05);
    const s2 = mkS(); s2.tail = [part, part];
    const w = new SamplerVoice(); w.start(s2, 69, 1, unity(), SR, () => {});
    run(w, 10);
    const full = i16(() => 0.5, 19100); s2.tail = [full, full];
    const r = run(w, 60);
    expect(r.L.at(-1)!).toBeGreaterThan(0.49);
  });
});
