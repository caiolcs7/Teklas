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

import { sfzVelGain } from '../../src/core/velocity';
describe('sfzVelGain', () => {
  it('amp_veltrack 73% como no SFZ do Salamander', () => {
    expect(sfzVelGain(127, 0.73)).toBeCloseTo(1, 6);
    expect(sfzVelGain(1, 0.73)).toBeCloseTo(0.27, 2);
    expect(sfzVelGain(64, 0.73)).toBeCloseTo(0.27 + 0.73 * (64 / 127) ** 2, 6);
  });
});
