import { describe, it, expect } from 'vitest';
import { Limiter } from '../../src/audio/limiter';
import { Master } from '../../src/audio/master';
import { Comp, Drive } from '../../src/audio/modfx';
import { defaultFx } from '../../src/core/preset';
import { FACTORY } from '../../src/core/factory';

const SR = 48000, N = SR;
type Proc = (l: Float32Array, r: Float32Array) => void;
/** energia fora das notas tocadas, em dB: é o "drive" que não devia existir */
function dirt(p: Proc, notes: number[], amp: number): number {
  const x = Float32Array.from({ length: N * 2 }, (_, i) => notes.reduce((s, f) => s + (amp / notes.length) * Math.sin((2 * Math.PI * f * i) / SR), 0)), y = x.slice();
  for (let i = 0; i < x.length; i += 128) p(x.subarray(i, i + 128), y.subarray(i, i + 128));
  const s = x.subarray(N); let tot = 0; for (const v of s) tot += v * v; let clean = 0; // 1 s: cada nota inteira em Hz é ortogonal
  for (const f of notes) { let a = 0, b = 0; for (let i = 0; i < N; i++) { a += s[i] * Math.sin((2 * Math.PI * f * i) / SR); b += s[i] * Math.cos((2 * Math.PI * f * i) / SR); } clean += (2 * (a * a + b * b)) / N; }
  return 10 * Math.log10(Math.max(1e-12, tot - clean) / tot);
}
const LOW = [55], CHORD = [65, 130, 260, 325, 390, 520];

describe('som limpo: dinâmica não pode soar como drive', () => {
  it('compressor do canal', () => { for (const n of [LOW, CHORD]) { const c = new Comp(SR); c.cfg({ on: true, amount: 0.6 }, true); expect(dirt((l, r) => c.process(l, r), n, 0.6)).toBeLessThan(-46); } });
  it('cola do master', () => { for (const n of [LOW, CHORD]) { const m = new Master(SR); m.set({ reverb: { type: 'hall', decay: 0.4, predelay: 0, damp: 0.4, lowcut: 0.4, mix: 0 }, delay: { time: '1/8', feedback: 0, mix: 0, tone: 0.5 }, bpm: 80, tone: 0, comp: 0.6 }, true); expect(dirt((l, r) => m.process(l, r), n, 0.6)).toBeLessThan(-46); } });
  it('limiter em nota grave segurada acima do teto', () => { const m = new Limiter(SR); expect(dirt((l, r) => m.process(l, r), LOW, 1.4)).toBeLessThan(-46); });
  it('drive baixo com toque fraco é quase limpo; drive alto distorce', () => {
    const run = (d: number, a: number) => { const D = new Drive(SR); D.cfg({ on: true, drive: d, tone: 1, mix: 1 }, true); return dirt((l, r) => D.process(l, r), [220], a); };
    expect(run(0.1, 0.05)).toBeLessThan(-34); expect(run(0.8, 0.4)).toBeGreaterThan(-14);
  });
  it('só presets de som sujo saem de fábrica com drive', () => { const dirty = FACTORY.filter((p) => p.layers.some((l) => l.fx.drive.on)).map((p) => p.id); expect(dirty.sort()).toEqual(['b3-gospel', 'guitar', 'guitar-ambient', 'guitar-clean', 'guitar-swell', 'rock-lead', 'wurli']); void defaultFx; });
});
