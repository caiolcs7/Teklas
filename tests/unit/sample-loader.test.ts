import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { loadOrder, cachedBytes, toInt16, loadSet, TailService } from '../../src/samples/sample-loader';
import type { ManifestEntry } from '../../src/samples/manifest';

const ent = (v: number, root: number): ManifestEntry => ({ id: `${root}v${v}`, head: `${root}v${v}.h.ogg`, tail: `${root}v${v}.t.ogg`, root, velLow: v * 10, velHigh: v * 10 + 9, tune: 0, headFrames: 48000, tailStart: 43200, totalFrames: 480000 });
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
    const r = toInt16(new Float32Array([0, 1, -1, 2, 0.5, 1.1]));
    // dither TPDF: ±1 LSB permitido; nunca estoura a faixa
    expect(r[1]).toBeGreaterThanOrEqual(29490); expect(r[2]).toBeLessThanOrEqual(-29490); expect(r[3]).toBe(32767); expect(r[5]).toBeLessThan(32767); // overshoot de 10% cabe sem clipar
    expect(Math.abs(r[4] - 14746)).toBeLessThanOrEqual(1); // escala 0,9: margem para o overshoot do Opus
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

const fakeBuf = (len: number, rate = 48000) => ({ sampleRate: rate, numberOfChannels: 2, length: len, getChannelData: () => new Float32Array(len) }) as unknown as AudioBuffer;

describe('cabeça e cauda', () => {
  it('ajusta os frames à taxa do AudioContext (44,1 kHz)', async () => {
    let got: import('../../src/samples/manifest').SampleRef[] = [];
    await loadSet([ent(1, 60)], async () => new ArrayBuffer(4), async () => fakeBuf(44100, 44100), () => {}, (b) => (got = b));
    expect(got[0].headFrames).toBe(44100);
    expect(got[0].tailStart).toBe(39690);
    expect(got[0].totalFrames).toBe(441000);
    expect(got[0].tail).toBeNull();
  });
  it('TailService decodifica sob demanda, sem repetir pedidos simultâneos', async () => {
    const bytes = vi.fn(async () => new ArrayBuffer(4));
    const sent: string[] = [];
    const svc = new TailService(new Map([[ent(1, 60).id, ent(1, 60)]]), bytes, async () => fakeBuf(1000), async (c) => c.map(() => new Int16Array(1000)), (id) => sent.push(id));
    await Promise.all([svc.need('60v1'), svc.need('60v1')]);
    expect(bytes).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['60v1']);
  });
});

import { joinTail } from '../../src/samples/convert';
describe('joinTail', () => {
  it('emenda com crossfade linear na sobreposição', () => {
    const a = new Int16Array(100).fill(1000), b = new Int16Array(200).fill(3000);
    const j = joinTail(a, b, 80, 20);
    expect(j.length).toBe(280);
    expect(j[79]).toBe(1000); expect(j[90]).toBe(2000); expect(j[100]).toBe(3000); expect(j[279]).toBe(3000);
  });
});

describe('TailService em duas partes', () => {
  it('manda os primeiros segundos e depois a cauda inteira', async () => {
    const e = { ...ent(1, 60), tail2: '60v1.t2.ogg', tail2Start: 144000 };
    const sent: number[] = [];
    const svc = new TailService(new Map([[e.id, e]]), async () => new ArrayBuffer(4),
      async () => fakeBuf(1000), async (c, j) => c.map((x, i) => (j ? joinTail(j.prev[i], new Int16Array(x.length), j.at, j.ov) : new Int16Array(x.length))),
      (_id, data) => sent.push(data[0].length));
    await svc.need(e.id);
    expect(sent.length).toBe(2);
    expect(sent[1]).toBeGreaterThan(sent[0]);
  });
});

import { sealLoop } from '../../src/samples/convert';
describe('sealLoop', () => {
  for (const [a, b] of [[4000, 9000], [3675.3, 8268.9]]) it(`a volta do laço é contínua (${a}–${b})`, () => {
    const n = 9600, w = (2 * Math.PI * 25) / (b - a), h = new Int16Array(n); for (let i = 0; i < n; i++) h[i] = Math.round(8000 * Math.sin(w * i) + (Math.random() - 0.5) * 60);
    sealLoop(h, a, b); const at = (p: number) => { const k = Math.floor(p); return h[k] + (h[k + 1] - h[k]) * (p - k); };
    for (const d of [0, 1, 2]) expect(Math.abs(at(b + d - 0.001) - at(a + d - 0.001))).toBeLessThan(12); // sem a costura, o ruído daria até 60
  });
});
