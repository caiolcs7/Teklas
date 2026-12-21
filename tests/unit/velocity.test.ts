import { describe, it, expect } from 'vitest';
import { applyCurve, velToGain } from '../../src/core/velocity';

const all = Array.from({ length: 127 }, (_, i) => i + 1);
describe('velocity', () => {
  it('normal é identidade', () => expect(applyCurve(64, 'normal')).toBe(64));
  it('soft sobe e hard desce', () => {
    expect(applyCurve(64, 'soft')).toBeGreaterThan(64);
    expect(applyCurve(64, 'hard')).toBeLessThan(64);
  });
  it('fixed é 100', () => all.forEach((v) => expect(applyCurve(v, 'fixed')).toBe(100)));
  it('saída em 1..127 e monotônica', () => {
    for (const c of ['soft', 'normal', 'hard'] as const) {
      let prev = 0;
      for (const v of all) {
        const o = applyCurve(v, c);
        expect(o).toBeGreaterThanOrEqual(1); expect(o).toBeLessThanOrEqual(127);
        expect(o).toBeGreaterThanOrEqual(prev); prev = o;
      }
    }
  });
  it('ganho', () => {
    expect(velToGain(127)).toBe(1);
    expect(velToGain(1)).toBeLessThan(0.02);
  });
});

import { stageVelGain } from '../../src/core/velocity';
describe('stageVelGain', () => {
  it('24 dB contínuos, sem degraus', () => {
    expect(stageVelGain(127)).toBe(1);
    expect(20 * Math.log10(stageVelGain(1))).toBeCloseTo(-23.8, 0);
    for (let v = 2; v <= 127; v++) { const d = 20 * Math.log10(stageVelGain(v) / stageVelGain(v - 1)); expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(0.3); }
  });
});
