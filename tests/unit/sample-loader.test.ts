import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { loadOrder, cachedBytes, toInt16, loadSet } from '../../src/samples/sample-loader';
import type { ManifestEntry } from '../../src/samples/manifest';

const ent = (v: number, root: number): ManifestEntry => ({ id: `${root}v${v}`, file: `${root}v${v}.ogg`, root, velLow: v * 10, velHigh: v * 10 + 9, tune: 0 });
const set = [1, 2, 3, 4, 5].flatMap((v) => [40, 60].map((r) => ent(v, r)));

describe('sample-loader', () => {
  it('começa pela camada de velocity do meio', () => {
    const o = loadOrder(set);
    expect(o.slice(0, 2).map((e) => e.velLow)).toEqual([30, 30]);
    expect(o.length).toBe(set.length);
  });
  it('cache no IndexedDB evita novo fetch', async () => {
    const f = vi.fn(async () => new Uint8Array([1, 2, 3]).buffer);
    const a = await cachedBytes('v1/a.ogg', 'a.ogg', f);
    const b = await cachedBytes('v1/a.ogg', 'a.ogg', f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(new Uint8Array(b)).toEqual(new Uint8Array(a));
  });
  it('toInt16 limita e converte', () => {
    const r = toInt16(new Float32Array([0, 1, -1, 2, 0.5]));
    // dither TPDF: ±1 LSB permitido; nunca estoura a faixa
    expect(r[1]).toBeGreaterThanOrEqual(32766); expect(r[2]).toBeLessThanOrEqual(-32767); expect(r[3]).toBe(32767);
    expect(Math.abs(r[4] - 16384)).toBeLessThanOrEqual(1);
  });
  it('progresso chega ao total e entrega lotes por camada', async () => {
    const prog: number[] = []; const batches: number[] = [];
    await loadSet(set, async () => new ArrayBuffer(4),
      async () => ({ sampleRate: 48000, numberOfChannels: 2, getChannelData: () => new Float32Array(8) }) as unknown as AudioBuffer,
      (l, t) => prog.push(l / t), (b) => batches.push(b.length));
    expect(prog.at(-1)).toBe(1);
    expect(batches).toEqual([2, 2, 2, 2, 2]);
  });
});
