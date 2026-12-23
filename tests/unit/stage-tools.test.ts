import { describe, expect, it } from 'vitest';
import { chordName } from '../../src/core/chord';
import { addTo, emptySet, move, prune, removeAt, step } from '../../src/core/setlist';
import { makeBackup, readBackup } from '../../src/core/backup';
import { FACTORY } from '../../src/core/factory';
import { validatePreset } from '../../src/core/preset';

describe('nome do acorde', () => {
  it.each([
    [[60, 64, 67], 'C'], [[57, 60, 64], 'Am'], [[48, 64, 67, 74], 'C9'], [[59, 62, 67], 'G/B'], [[55, 60, 65, 69], 'F/G'], [[62, 66, 69, 73], 'D7M'], [[64, 67, 71, 74], 'Em7'],
    [[55, 59, 62, 65], 'G7'], [[50, 55, 57], 'D4'], [[48, 50, 55], 'C2'], [[47, 50, 53, 57], 'Bm7(b5)'], [[48, 55], 'C5'], [[60], 'C'], [[60, 61, 62, 63], ''], [[], ''], [[53, 57, 60, 64, 67], 'F7M(9)'], [[46, 50, 53], 'Bb'],
  ])('%j vira %s', (n, s) => expect(chordName(n as number[])).toBe(s));
});

describe('repertório', () => {
  const s = ['a', 'b', 'c', 'a'].reduce(addTo, emptySet());
  it('anda e para nas pontas', () => { expect(step({ ...s, pos: 0 }, 1)).toBe(1); expect(step({ ...s, pos: 3 }, 1)).toBe(-1); expect(step({ ...s, pos: 0 }, -1)).toBe(-1); expect(step(s, 1)).toBe(0); });
  it('mover e remover mantêm a música atual', () => {
    const at = { ...s, pos: 1 };
    expect(move(at, 1, 1)).toEqual({ ids: ['a', 'c', 'b', 'a'], pos: 2 }); expect(move(at, 0, 1)).toEqual({ ids: ['b', 'a', 'c', 'a'], pos: 0 }); expect(move(at, 0, -1)).toBe(at);
    expect(removeAt(at, 0)).toEqual({ ids: ['b', 'c', 'a'], pos: 0 }); expect(removeAt(at, 1).pos).toBe(-1);
  });
  it('preset apagado sai de todas as posições', () => expect(prune({ ...s, pos: 2 }, (id) => id !== 'a')).toEqual({ ids: ['b', 'c'], pos: 1 }));
});

describe('backup', () => {
  const store: Record<string, string> = { 'teklas:set': '{"ids":["a"],"pos":0}', outro: 'x' };
  it('ida e volta sem perder nada', () => {
    const b = readBackup(JSON.stringify(makeBackup(FACTORY, (k) => store[k] ?? null)));
    expect(b.presets).toEqual(FACTORY.map((p) => validatePreset(p))); expect(b.local).toEqual({ 'teklas:set': store['teklas:set'] });
  });
  it('recusa arquivo de outro programa e ignora trecho danificado', () => {
    expect(() => readBackup('{"a":1}')).toThrow(/backup do Teklas/); expect(() => readBackup('nada')).toThrow(/backup do Teklas/);
    expect(readBackup(JSON.stringify({ app: 'teklas', presets: [{}], local: { 'teklas:favs': '[quebrado', x: '1' } })).local).toEqual({});
  });
});
