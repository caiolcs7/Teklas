import { describe, it, expect } from 'vitest';
import { SamplerVoice } from '../../src/audio/sampler-voice';
import { pickSample, type SampleRef } from '../../src/samples/manifest';

const SR = 48000;
const mk = (fn: (i: number) => number, len: number, root = 69): SampleRef => {
  const d = new Int16Array(len);
  for (let i = 0; i < len; i++) d[i] = Math.round(fn(i) * 32767);
  return { id: 'x', root, velLow: 1, velHigh: 127, data: [d, d], rate: SR };
};
const run = (v: SamplerVoice, blocks: number) => {
  const L: number[] = [], R: number[] = [];
  let alive = true;
  for (let b = 0; b < blocks && alive; b++) {
    const l = new Float32Array(128), r = new Float32Array(128);
    alive = v.render(l, r); L.push(...l); R.push(...r);
  }
  return { L, R, alive };
};

describe('pickSample', () => {
  const s = [48, 51, 54, 57, 60].flatMap((root) => [
    { id: `${root}p`, root, velLow: 1, velHigh: 64, data: [], rate: SR },
    { id: `${root}f`, root, velLow: 65, velHigh: 127, data: [], rate: SR },
  ]) as SampleRef[];
  it('raiz mais próxima e camada certa', () => {
    expect(pickSample(s, 53, 100).id).toBe('54f');
    expect(pickSample(s, 49, 20).id).toBe('48p');
  });
  it('fora do mapa usa a mais próxima', () => expect(Math.abs(pickSample(s, 30, 50).root - 30)).toBeLessThanOrEqual(18));
});

describe('SamplerVoice', () => {
  it('transpõe uma oitava com precisão', () => {
    const v = new SamplerVoice();
    v.start(mk((i) => Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5, SR), 81, 1, 0, SR);
    const { L } = run(v, 300);
    let z = 0;
    for (let i = 1; i < 24000; i++) if (L[i - 1] < 0 && L[i] >= 0) z++;
    expect(z / 0.5).toBeGreaterThan(880 * 0.99);
    expect(z / 0.5).toBeLessThan(880 * 1.01);
  });
  it('aplica afinação em cents (tune)', () => {
    const v = new SamplerVoice();
    const s = mk((i) => Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5, SR);
    s.tune = 1200; // +1 oitava
    v.start(s, 69, 1, 0, SR);
    const { L } = run(v, 300);
    let z = 0;
    for (let i = 1; i < 24000; i++) if (L[i - 1] < 0 && L[i] >= 0) z++;
    expect(z / 0.5).toBeGreaterThan(880 * 0.99);
  });
  it('roubo termina em ≤ 5 ms + 1 bloco sem clique', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.5, SR), 69, 1, 0, SR);
    run(v, 4);
    v.steal();
    const { L, alive } = run(v, 3);
    expect(alive).toBe(false);
    expect(L.length).toBeLessThanOrEqual(Math.ceil((0.005 * SR) / 128) * 128 + 128);
    let m = 0;
    for (let i = 1; i < L.length; i++) m = Math.max(m, Math.abs(L[i] - L[i - 1]));
    expect(m).toBeLessThan(0.05);
  });
  it('termina no fim do sample', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.1, 1000), 69, 1, 0, SR);
    expect(run(v, 20).alive).toBe(false);
  });
  it('release decai e termina', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.5, SR * 4), 69, 1, 0, SR);
    run(v, 2); v.release(0.35);
    const { L, alive } = run(v, 400);
    expect(alive).toBe(false);
    expect(Math.abs(L[L.length - 1])).toBeLessThan(0.001);
  });
  it('pan -1 silencia o direito', () => {
    const v = new SamplerVoice();
    v.start(mk(() => 0.5, SR), 69, 1, -1, SR);
    const { L, R } = run(v, 2);
    expect(Math.max(...R.map(Math.abs))).toBeLessThan(1e-6);
    expect(Math.max(...L)).toBeGreaterThan(0.4);
  });
});
