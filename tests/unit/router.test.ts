import { describe, it, expect } from 'vitest';
import { route, parseMidi } from '../../src/core/router';
import { defaultPreset, defaultLayer } from '../../src/core/preset';

const u = (...b: number[]) => new Uint8Array(b);
describe('parseMidi', () => {
  it('note-on velocity 0 é note-off', () => expect(parseMidi(u(0x90, 60, 0))).toEqual({ type: 'noteoff', note: 60 }));
  it('omni', () => expect(parseMidi(u(0x93, 60, 100))).toEqual({ type: 'noteon', note: 60, vel: 100 }));
  it('note-off 0x80', () => expect(parseMidi(u(0x81, 61, 40))).toEqual({ type: 'noteoff', note: 61 }));
  it('cc 64', () => expect(parseMidi(u(0xb0, 64, 127))).toEqual({ type: 'cc', cc: 64, value: 127 }));
  it('program change', () => expect(parseMidi(u(0xc0, 5))).toEqual({ type: 'pc', program: 5 }));
  it('ignora clock e sysex', () => { expect(parseMidi(u(0xf8))).toBeNull(); expect(parseMidi(u(0xf0, 1, 0xf7))).toBeNull(); });
});

describe('route', () => {
  const split = () => {
    const p = defaultPreset();
    p.zones = [{ id: 0, low: 36, high: 59, color: '#f00' }, { id: 1, low: 60, high: 96, color: '#0f0' }];
    p.layers = [{ ...defaultLayer(0), zoneId: 0 }, { ...defaultLayer(1), zoneId: 1 }];
    return p;
  };
  it('zona aciona só sua camada', () => expect(route(split(), 50, 100).map((t) => t.layerId)).toEqual([0]));
  it('camada sem zona cobre o teclado', () => expect(route(defaultPreset(), 96, 100).length).toBe(1));
  it('oitava, transpose e global', () => {
    const p = defaultPreset();
    p.layers[0].octave = -1; p.layers[0].transpose = 2; p.globalTranspose = 1;
    expect(route(p, 60, 100)[0].note).toBe(51);
  });
  it('faixa de velocity', () => {
    const p = defaultPreset(); p.layers[0].velMin = 80;
    expect(route(p, 60, 50)).toEqual([]);
  });
  it('descarta nota fora de 0..127', () => {
    const p = defaultPreset(); p.layers[0].octave = 3;
    expect(route(p, 120, 100)).toEqual([]);
  });
  it('camada desligada', () => {
    const p = defaultPreset(); p.layers[0].enabled = false;
    expect(route(p, 60, 100)).toEqual([]);
  });
  it('aplica curva', () => {
    const p = defaultPreset(); p.velocityCurve = 'fixed';
    expect(route(p, 60, 10)[0].velocity).toBe(100);
  });
});
