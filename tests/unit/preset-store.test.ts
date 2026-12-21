import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { PresetStore } from '../../src/store/preset-store';
import { defaultPreset } from '../../src/core/preset';

describe('PresetStore', () => {
  it('salva, lista e remove', async () => {
    const s = new PresetStore('t1');
    const p = { ...defaultPreset(), id: 'a', name: 'Balada' };
    await s.save(p);
    expect((await s.list()).map((x) => x.name)).toEqual(['Balada']);
    await s.remove('a');
    expect(await s.list()).toEqual([]);
  });
  it('último preset', async () => {
    const s = new PresetStore('t2');
    await s.save({ ...defaultPreset(), id: 'b', name: 'Oração' });
    await s.setLast('b');
    expect((await s.getLast()).name).toBe('Oração');
  });
  it('vazio devolve o padrão', async () => {
    expect((await new PresetStore('t3').getLast()).id).toBe('default');
  });
  it('IndexedDB quebrado devolve o padrão', async () => {
    const s = new PresetStore('t4', () => Promise.reject(new Error('sem idb')));
    expect((await s.getLast()).id).toBe('default');
    await expect(s.save(defaultPreset())).resolves.toBeUndefined();
  });
  it('preset salvo inválido é corrigido ao ler', async () => {
    const s = new PresetStore('t5');
    const p = defaultPreset(); p.id = 'c'; p.layers[0].octave = 99;
    await s.save(p); await s.setLast('c');
    expect((await s.getLast()).layers[0].octave).toBe(3);
  });
});
