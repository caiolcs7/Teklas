import { describe, it, expect } from 'vitest';
import { Limiter } from '../../src/audio/limiter';

describe('Limiter', () => {
  it('sinal baixo passa intacto', () => {
    const lim = new Limiter(48000);
    const l = new Float32Array(128).fill(0.3), r = new Float32Array(128).fill(-0.3);
    lim.process(l, r);
    expect(l[127]).toBeCloseTo(0.3, 6); expect(r[0]).toBeCloseTo(-0.3, 6);
  });
  it('pico é limitado a -1 dBFS, estéreo linkado', () => {
    const lim = new Limiter(48000);
    const l = new Float32Array(128).fill(2), r = new Float32Array(128).fill(0.5);
    lim.process(l, r);
    expect(Math.max(...l)).toBeLessThanOrEqual(0.8913);
    expect(r[0] / l[0]).toBeCloseTo(0.25, 5);
  });
  it('recupera depois do pico', () => {
    const lim = new Limiter(48000);
    lim.process(new Float32Array(128).fill(2), new Float32Array(128).fill(2));
    let l = new Float32Array(128);
    for (let b = 0; b < 400; b++) { l = new Float32Array(128).fill(0.3); lim.process(l, new Float32Array(128)); }
    expect(l[127]).toBeCloseTo(0.3, 3);
  });
});
