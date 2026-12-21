import { describe, it, expect } from 'vitest';
import { keyRects } from '../../src/ui/keyboard-geom';
describe('keyRects', () => {
  it('61 teclas, 36 brancas, cobrindo a largura', () => {
    const k = keyRects(720, 100);
    expect(k.length).toBe(61);
    expect(k.filter((x) => !x.black).length).toBe(36);
    const last = k.filter((x) => !x.black).at(-1)!;
    expect(last.x + last.w).toBeCloseTo(720);
  });
});
