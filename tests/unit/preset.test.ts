import { describe, it, expect } from 'vitest';
import { defaultPreset, validatePreset } from '../../src/core/preset';

describe('preset', () => {
  it('padrão tem 1 camada salamander e nenhuma zona', () => {
    const p = defaultPreset();
    expect(p.schema).toBe(1);
    expect(p.layers.length).toBe(1);
    expect(p.layers[0].instrument).toBe('salamander');
    expect(p.zones.length).toBe(0);
  });
  it('limita oitava a 3', () => {
    const p = defaultPreset();
    p.layers[0].octave = 9;
    expect(validatePreset(p).layers[0].octave).toBe(3);
  });
  it('rejeita 5 camadas', () => {
    const p = defaultPreset();
    p.layers = [0, 1, 2, 3, 4].map((i) => ({ ...p.layers[0], id: i }));
    expect(() => validatePreset(p)).toThrow();
  });
  it('troca velMin e velMax invertidos', () => {
    const p = defaultPreset();
    p.layers[0].velMin = 100; p.layers[0].velMax = 20;
    const l = validatePreset(p).layers[0];
    expect([l.velMin, l.velMax]).toEqual([20, 100]);
  });
  it('rejeita estrutura inválida', () => {
    expect(() => validatePreset({ foo: 1 })).toThrow();
  });
});
