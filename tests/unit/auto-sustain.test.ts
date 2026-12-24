import { describe, expect, it } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { autoSustain, SUS_SEC } from '../../src/core/instruments';
import { defaultPreset } from '../../src/core/preset';
import { staticSample } from '../../src/samples/manifest';

const SR = 48000, d = new Int16Array(SR * 6).fill(12000);
const mk = (sec: number, inst = 'salamander') => {
  const e = new EngineCore(SR, 16, undefined, true), p = defaultPreset(); p.layers[0].instrument = inst; e.message({ t: 'preset', p });
  e.message({ t: 'samples', instrument: inst, s: [staticSample('dc', 60, [d, d], SR)] }); e.message({ t: 'autosus', sec }); return e;
};
const midi = (e: EngineCore, ...b: number[]) => e.message({ t: 'midi', d: new Uint8Array(b) });
/** anda `sec` segundos e devolve o nível do último bloco */
const go = (e: EngineCore, sec: number) => { let p = 0; for (let i = 0; i < (sec * SR) / 128; i++) { const l = new Float32Array(128), r = new Float32Array(128); e.process(l, r); p = Math.max(...l.map(Math.abs)); } return p; };
const tail = (e: EngineCore, wait: number) => { midi(e, 0x90, 60, 100); const on = go(e, 0.2); midi(e, 0x80, 60, 0); return go(e, wait) / on; };

describe('sustain automático', () => {
  it('desligado para como sempre; ligado some devagar e termina', () => {
    expect(tail(mk(0), 0.5)).toBeLessThan(0.001);
    const e = mk(SUS_SEC.medio), t = tail(e, 0.5); expect(t).toBeGreaterThan(0.1); expect(t).toBeLessThan(0.4); expect(go(e, 3)).toBeLessThan(1e-4);
  });
  it('mais longo dura mais', () => { const [a, b, c] = (['curto', 'medio', 'longo'] as const).map((k) => tail(mk(SUS_SEC[k]), 0.5)); expect(b).toBeGreaterThan(a * 1.5); expect(c).toBeGreaterThan(b * 1.3); });
  it('órgão, baixo, solo e bateria não usam; o grave some antes', () => {
    for (const id of ['orgao-louvor', 'baixo', 'lead-gospel', 'bateria-louvor', 'nao-existe']) expect(autoSustain(id, 60, 3)).toBe(0);
    expect(autoSustain('salamander', 30, 3)).toBeLessThan(autoSustain('salamander', 72, 3)); expect(tail(mk(3, 'orgao-louvor'), 0.5)).toBeLessThan(0.001);
  });
  it('soltar o pedal abafa como sempre, mesmo ligado', () => {
    const e = mk(SUS_SEC.longo); midi(e, 0xb0, 64, 127); midi(e, 0x90, 60, 100); const on = go(e, 0.2); midi(e, 0x80, 60, 0); expect(go(e, 0.5) / on).toBeGreaterThan(0.9);
    midi(e, 0xb0, 64, 0); expect(go(e, 0.6) / on).toBeLessThan(0.001);
  });
  it('repetir a mesma nota não acumula caudas', () => {
    const level = (sec: number) => { const e = mk(sec); let p = 0; for (let i = 0; i < 12; i++) { midi(e, 0x90, 60, 100); p = go(e, 0.12); midi(e, 0x80, 60, 0); go(e, 0.05); } return p; };
    expect(level(SUS_SEC.longo) / level(0)).toBeLessThan(1.25);
  });
  it('pânico corta a cauda na hora', () => { const e = mk(SUS_SEC.longo); midi(e, 0x90, 60, 100); go(e, 0.1); midi(e, 0x80, 60, 0); go(e, 0.05); e.message({ t: 'panic' }); expect(go(e, 0.05)).toBeLessThan(1e-4); });
});
