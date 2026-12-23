import { describe, expect, it } from 'vitest';
import { FACTORY } from '../../src/core/factory';
import { assign, autoPanel, fixPanel, PARAM, PARAMS, plain, sendOn, setSend } from '../../src/core/panel';
import { defaultPreset, validatePreset } from '../../src/core/preset';
import { bassLeft } from '../../src/core/split';
import { route } from '../../src/core/router';
import type { Preset } from '../../src/core/types';

describe('painel por preset', () => {
  it('todo preset de fábrica abre com quatro controles que existem nele, sem repetir', () => {
    for (const f of FACTORY) { const p = validatePreset(f); expect(new Set(p.panel).size, p.id).toBe(4); for (const id of p.panel!) expect(PARAM[id].has(p), `${p.id} ${id}`).toBe(true); }
  });
  it('a escolha fica no preset e sobrevive à validação; lixo volta ao inicial', () => {
    const p = validatePreset(FACTORY[0]);
    expect(validatePreset({ ...p, panel: ['tone', 'tremolo', 'delay', 'volume'] }).panel).toEqual(['tone', 'tremolo', 'delay', 'volume']);
    expect(fixPanel(p, ['tone', 'tone', 'xx', 'constructor'])).toEqual(expect.arrayContaining(['tone', 'volume'])); expect(new Set(fixPanel(p, ['tone', 'tone', 'xx', 7])).size).toBe(4);
    expect(validatePreset({ ...p, panel: ['layer2', 'reverb', 'delay', 'volume'] }).panel).not.toContain('layer2');
  });
  it('pôr um controle que já está no painel troca os dois de lugar', () => { expect(assign(['tone', 'reverb', 'delay', 'volume'], 0, 'volume')).toEqual(['volume', 'reverb', 'delay', 'tone']); });
  it('todo controle lê o que escreve, dentro dos limites do preset', () => {
    const p = validatePreset(FACTORY.find((f) => f.layers.length > 1));
    for (const x of PARAMS) if (x.has(p)) for (const v of [x.min + (x.max - x.min) * 0.75, x.max]) expect(x.get(validatePreset(x.set(p, v))), x.id).toBeCloseTo(v, 5);
  });
  it('subir liga o efeito; zero desliga e guarda o último valor', () => {
    const p = validatePreset(defaultPreset()), a = PARAM.tremolo.set(p, 0.6), b = PARAM.tremolo.set(a, 0);
    expect(a.layers[0].fx.tremolo).toMatchObject({ on: true, depth: 0.6 }); expect(b.layers[0].fx.tremolo).toMatchObject({ on: false, depth: 0.6 }); expect(PARAM.tremolo.get(b)).toBe(0);
  });
  it('o efeito volta só na camada em que o preset original o usa', () => {
    const o = structuredClone(validatePreset(FACTORY.find((f) => f.layers.length > 1))) as Preset; o.layers.forEach((l, i) => (l.fx.chorus.on = i === 1));
    const off = PARAM.chorus.set(o, 0, o), on = PARAM.chorus.set(off, 0.5, o);
    expect(off.layers.some((l) => l.fx.chorus.on)).toBe(false); expect(on.layers.map((l) => l.fx.chorus.on)).toEqual(o.layers.map((l) => l.fx.chorus.on));
  });
});

describe('chave do reverb e do delay', () => {
  it('desligar e ligar devolve o mesmo som', () => {
    const p = validatePreset(FACTORY.find((f) => sendOn(validatePreset(f), 'delay'))), off = validatePreset(setSend(p, 'delay', false));
    expect(sendOn(p, 'delay')).toBe(true); expect(sendOn(off, 'delay')).toBe(false); expect(setSend(off, 'delay', true)).toEqual(p);
  });
  it('ligar num preset sem delay abre o envio', () => { const p = setSend(validatePreset(defaultPreset()), 'delay', true); expect(sendOn(p, 'delay')).toBe(true); expect(p.layers[0].fx.delay).toBeGreaterThan(0); });
  it('num preset sem delay o lugar vai para o efeito que ele usa', () => { const p = validatePreset(FACTORY.find((f) => f.id === 'b3-louvor')); expect(sendOn(p, 'delay')).toBe(false); expect(autoPanel(p)[2]).toBe('rotary'); });
});

it('plain tira só o que esta versão acrescentou', () => { const p = plain(validatePreset(FACTORY[0])); expect('panel' in p || 'on' in p.reverb || 'on' in p.delay).toBe(false); expect(p.reverb.mix).toBe(FACTORY[0].reverb.mix); });

it('baixo na mão esquerda: divide no dó central e mantém o som na direita', () => {
  const p = validatePreset(bassLeft(validatePreset(FACTORY[0]))), who = (n: number) => route(p, n, 100).map((t) => p.layers.find((l) => l.id === t.layerId)!.instrument);
  expect(who(48)).toEqual(['baixo']); expect(who(60)).toEqual(FACTORY[0].layers.map((l) => l.instrument));
});
