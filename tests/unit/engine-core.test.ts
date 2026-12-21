import { describe, it, expect } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { defaultPreset } from '../../src/core/preset';
import type { SampleRef } from '../../src/samples/manifest';

const SR = 48000;
const dc = (): SampleRef[] => {
  const d = new Int16Array(SR * 4).fill(16384);
  return [{ id: 'dc', root: 60, velLow: 1, velHigh: 127, data: [d, d], rate: SR }];
};
const u = (...b: number[]) => new Uint8Array(b);
const mk = () => {
  const e = new EngineCore(SR, 16);
  e.message({ t: 'preset', p: defaultPreset() });
  e.message({ t: 'samples', instrument: 'salamander', s: dc() });
  return e;
};
const blocks = (e: EngineCore, n: number) => {
  const L: number[] = [];
  for (let i = 0; i < n; i++) {
    const l = new Float32Array(128), r = new Float32Array(128);
    e.process(l, r); L.push(...l);
  }
  return L;
};
const maxDiff = (a: number[]) => a.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - a[i - 1])) : 0), 0);

describe('EngineCore', () => {
  it('note-on gera som', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(Math.max(...blocks(e, 2))).toBeGreaterThan(0.01);
    expect(e.activeNotes()).toEqual([60]);
  });
  it('pânico silencia rápido', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    e.message({ t: 'panic' });
    const L = blocks(e, 4);
    expect(Math.abs(L[L.length - 1])).toBe(0);
    expect(e.activeNotes()).toEqual([]);
    expect(maxDiff(L)).toBeLessThan(0.05);
  });
  it('troca de preset com pedal mantém as notas antigas sem corte', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    const p = defaultPreset(); p.layers[0].transpose = 5;
    e.message({ t: 'preset', p });
    const L = blocks(e, 10);
    expect(Math.min(...L.slice(-128))).toBeGreaterThan(0.01); // ainda soando pelo pedal
    expect(maxDiff(L)).toBeLessThan(0.05);
    e.message({ t: 'midi', d: u(0xb0, 64, 0) });
    const R = blocks(e, 600);
    expect(Math.abs(R[R.length - 1])).toBeLessThan(1e-3);
  });
  it('note-off após mudar transpose solta a nota certa', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 1);
    const p = defaultPreset(); p.globalTranspose = 2;
    e.message({ t: 'preset', p });
    e.message({ t: 'midi', d: u(0x90, 60, 0) });
    const R = blocks(e, 600);
    expect(Math.abs(R[R.length - 1])).toBeLessThan(1e-3);
  });
  it('CC 123 e CC 120 fazem pânico', () => {
    for (const cc of [120, 123]) {
      const e = mk();
      e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 1);
      e.message({ t: 'midi', d: u(0xb0, cc, 0) });
      const L = blocks(e, 4);
      expect(L[L.length - 1]).toBe(0);
    }
  });
  it('acorde acima da polifonia rouba sem clique', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 64; n++) { e.message({ t: 'midi', d: u(0x90, n, 30) }); blocks(e, 1); }
    // ganho total soma muitas vozes DC; mede a suavidade por voz
    const L = blocks(e, 10);
    expect(maxDiff(L)).toBeLessThan(0.05);
  });
});

describe('EngineCore samples', () => {
  it('append soma camadas ao instrumento', () => {
    const e = new EngineCore(SR, 4);
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc(), append: true });
    e.message({ t: 'samples', instrument: 'salamander', s: dc(), append: true });
    expect(e.sampleCount('salamander')).toBe(2);
  });
});

describe('EngineCore sem cortes secos', () => {
  const twoLayers = () => { const p = defaultPreset(); p.layers.push({ ...p.layers[0], id: 1 }); return p; };
  it('rajada de 20 roubos num bloco não corta voz seca', () => {
    const e = new EngineCore(SR, 16);
    e.message({ t: 'preset', p: twoLayers() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 48; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 2);
    for (let n = 60; n < 70; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 4);
    expect(e.stats.hardStops).toBe(0);
  });
  it('pânico com 64 vozes soando não corta seco', () => {
    const e = new EngineCore(SR, 64);
    e.message({ t: 'preset', p: twoLayers() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 36; n < 68; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 2);
    e.message({ t: 'panic' });
    blocks(e, 4);
    expect(e.stats.hardStops).toBe(0);
  });
  it('versão das notas só muda com note-on, note-off ou pânico', () => {
    const e = mk();
    const v0 = e.notesVersion;
    blocks(e, 3);
    expect(e.notesVersion).toBe(v0);
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(e.notesVersion).toBe(v0 + 1);
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    e.message({ t: 'panic' });
    expect(e.notesVersion).toBe(v0 + 3);
  });
  it('saída nunca passa do teto de -1 dBFS', () => {
    const e = new EngineCore(SR, 64);
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    for (let n = 50; n < 70; n++) e.message({ t: 'midi', d: u(0x90, n, 127) });
    const L = blocks(e, 20);
    expect(Math.max(...L.map(Math.abs))).toBeLessThanOrEqual(0.8913);
  });
});
