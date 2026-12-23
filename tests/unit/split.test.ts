import { describe, it, expect } from 'vitest';
import { addSplit, clearSplits, dropMute } from '../../src/core/split';
import { defaultPreset } from '../../src/core/preset';
import { route } from '../../src/core/router';

describe('split', () => {
  it('primeira divisão cria 2 zonas e uma camada para a mão esquerda', () => {
    const p = addSplit(defaultPreset(), 60);
    expect(p.zones.map((z) => [z.low, z.high])).toEqual([[36, 59], [60, 96]]);
    expect(p.layers.length).toBe(2);
    expect(route(p, 59, 100).map((t) => t.layerId)).toEqual([p.layers[1].id]);
    expect(route(p, 60, 100).map((t) => t.layerId)).toEqual([p.layers[0].id]);
  });
  it('divide a zona que contém a nota, até 4 zonas', () => {
    let p = addSplit(defaultPreset(), 60);
    p = addSplit(p, 72);
    p = addSplit(p, 48);
    expect(p.zones.map((z) => [z.low, z.high])).toEqual([[36, 47], [48, 59], [60, 71], [72, 96]]);
    expect(addSplit(p, 84).zones.length).toBe(4);
  });
  it('nota já na borda não cria zona vazia', () => {
    const p = addSplit(defaultPreset(), 60);
    expect(addSplit(p, 60).zones.length).toBe(2);
    expect(addSplit(defaultPreset(), 36).zones.length).toBe(0);
  });
  it('limpar remove zonas e liga as camadas ao teclado inteiro', () => {
    const p = clearSplits(addSplit(defaultPreset(), 60));
    expect(p.zones).toEqual([]);
    expect(p.layers.every((l) => l.zoneId === null)).toBe(true);
  });
  it('tirar o som de uma zona não deixa teclas mudas', () => {
    const p = addSplit(addSplit(defaultPreset(), 60), 72), gone = (i: number) => dropMute({ ...p, layers: p.layers.filter((_, j) => j !== i) });
    for (const i of [0, 1, 2]) { const q = gone(i); expect(q.zones.length).toBe(2); for (const n of [36, 59, 60, 71, 72, 96]) expect(route(q, n, 100).length).toBe(1); }
    expect(dropMute({ ...p, layers: [p.layers[0]] }).zones).toEqual([]); expect(dropMute(p).zones).toEqual(p.zones);
  });
});
