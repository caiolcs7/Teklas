import { describe, expect, it } from 'vitest';
import { blank, copyOf, DRAFT, dropSound, isBlank, nameFor, toggleSound, without } from '../../src/core/draft';
import { EQ_SETS, flatEq, tidyEq } from '../../src/core/eq';
import { FACTORY } from '../../src/core/factory';
import { defaultFx, defaultSynth, validatePreset } from '../../src/core/preset';
import { splitHands } from '../../src/core/split';
import { coefs, gainAt } from '../../src/audio/biquad';
import { Strip } from '../../src/audio/strip';
import type { EqCfg } from '../../src/core/types';

const SR = 48000;
/** ganho medido do canal numa frequência, em relação ao EQ neutro */
function rel(eq: EqCfg, hz: number): number {
  const rms = (e: EqCfg) => { const s = new Strip(SR, { instrument: 'pad-analogico', fx: { ...defaultFx(), eq: e }, synth: defaultSynth() }); let sum = 0, n = 0;
    for (let b = 0; b < 200; b++) { s.wake(); s.clear(); for (let i = 0; i < 128; i++) s.L[i] = s.R[i] = 0.1 * Math.sin((2 * Math.PI * hz * (b * 128 + i)) / SR); s.process(true, false); if (b > 100) for (const x of s.L) { sum += x * x; n++; } } return Math.sqrt(sum / n); };
  return 20 * Math.log10(rms(eq) / rms({ low: 0, mid: 0, high: 0 }));
}

describe('criar preset', () => {
  it('do zero começa mudo, e o primeiro som ocupa o lugar', () => {
    const z = validatePreset(blank()); expect(isBlank(z)).toBe(true); expect(z.id).toBe(DRAFT); expect(nameFor(z)).toBe('');
    const a = toggleSound(z, 'rhodes'); expect(a.layers.map((l) => l.instrument)).toEqual(['rhodes']); expect(a.layers[0].enabled).toBe(true); expect(isBlank(a)).toBe(false);
  });
  it('soma até quatro sons, com ids diferentes, e tocar de novo tira', () => {
    let p = blank(); for (const i of ['rhodes', 'cordas', 'pad-vozes', 'sinos', 'harpa']) p = toggleSound(p, i);
    expect(p.layers.map((l) => l.instrument)).toEqual(['rhodes', 'cordas', 'pad-vozes', 'sinos']); expect(new Set(p.layers.map((l) => l.id)).size).toBe(4);
    expect(toggleSound(p, 'cordas').layers.map((l) => l.instrument)).toEqual(['rhodes', 'pad-vozes', 'sinos']); expect(nameFor(p)).toBe('Rhodes + String Section');
  });
  it('tirar o último som volta ao começo; tirar um lado do teclado não deixa tecla muda', () => {
    const two = toggleSound(toggleSound(blank(), 'rhodes'), 'cordas'), s = splitHands(two); expect(s.zones.length).toBe(2);
    const one = dropSound(s, 1); expect(one.zones).toEqual([]); expect(one.layers[0].zoneId).toBeNull(); expect(isBlank(dropSound(one, 0))).toBe(true);
  });
  it('cópia não mexe no original', () => { const o = JSON.stringify(FACTORY[1]), c = copyOf(FACTORY[1]); c.layers[0].volume = 0; c.layers[0].fx.reverb = 0; expect(JSON.stringify(FACTORY[1])).toBe(o); expect(c.id).toBe(DRAFT); });
  it('comparar tira só o que o passo acrescentou', () => {
    const p = toggleSound(blank(), 'rhodes'); p.layers[0].fx.eq.low = 5; p.layers[0].fx.chorus.on = true;
    expect(without(p, 'eq').layers[0].fx).toMatchObject({ eq: { low: 0 }, chorus: { on: true }, reverb: 0.4 }); expect(without(p, 'fx').layers[0].fx).toMatchObject({ eq: { low: 5 }, chorus: { on: false } }); expect(without(p, 'space').layers[0].fx.reverb).toBe(0); expect(p.layers[0].fx.eq.low).toBe(5);
  });
});

describe('EQ completo', () => {
  it('só guarda o que saiu do padrão: presets de fábrica continuam idênticos', () => {
    for (const f of FACTORY) for (const l of validatePreset(f).layers) expect(Object.keys(l.fx.eq)).toEqual(['low', 'mid', 'high']);
    expect(tidyEq({ low: 1, mid: 0, high: 0 }, { lowF: 180, midF: 99999, top: NaN, cut: -5 })).toEqual({ low: 1, mid: 0, high: 0, midF: 6000 });
  });
  it('as frequências sobrevivem a salvar e abrir', () => { const p = toggleSound(blank(), 'rhodes'); p.layers[0].fx.eq = { ...EQ_SETS[7].eq }; expect(validatePreset(JSON.parse(JSON.stringify(p))).layers[0].fx.eq).toEqual(EQ_SETS[7].eq); });
  it('neutro é neutro', () => { expect(flatEq(EQ_SETS[0].eq)).toBe(true); expect(EQ_SETS.slice(1).some((s) => flatEq(s.eq))).toBe(false); });
  it('o som segue a curva da tela', () => {
    const e: EqCfg = { low: 6, mid: -5, high: 4, lowF: 90, midF: 2000, highF: 9000, q: 1.2, cut: 60, top: 15000 };
    for (const hz of [120, 400, 2000, 5000, 11000]) {
      const want = gainAt(coefs('hp', 60, 0.707, 0, SR), hz, SR) - gainAt(coefs('hp', 27, 0.707, 0, SR), hz, SR) + gainAt(coefs('ls', 90, 0.707, 6, SR), hz, SR) + gainAt(coefs('pk', 2000, 1.2, -5, SR), hz, SR) + gainAt(coefs('hs', 9000, 0.707, 4, SR), hz, SR) + gainAt(coefs('lp', 15000, 0.707, 0, SR), hz, SR);
      expect(Math.abs(rel(e, hz) - want), `${hz} Hz`).toBeLessThan(0.3);
    }
  });
  it('cortar o grave corta o grave, e o resto fica', () => { const e = { low: 0, mid: 0, high: 0, cut: 200 }; expect(rel(e, 60)).toBeLessThan(-18); expect(Math.abs(rel(e, 1500))).toBeLessThan(0.3); });
  it('arrastar um ponto tocando não estala', () => {
    const s = new Strip(SR, { instrument: 'pad-analogico', fx: defaultFx(), synth: defaultSynth() }); let last = 0, jump = 0;
    for (let b = 0; b < 400; b++) {
      if (b > 50 && b % 6 === 0) { const k = (b - 50) / 350; s.set({ ...defaultFx(), eq: { low: 12 * k, mid: -12 * k, high: 12 * k, lowF: 40 + 400 * k, midF: 200 + 5000 * k, highF: 2000 + 9000 * k, cut: 20 + 300 * k, top: 20000 - 15000 * k } }, defaultSynth()); }
      s.wake(); s.clear(); for (let i = 0; i < 128; i++) s.L[i] = s.R[i] = 0.1 * Math.sin((2 * Math.PI * 220 * (b * 128 + i)) / SR); s.process(true, false);
      for (const x of s.L) { jump = Math.max(jump, Math.abs(x - last)); last = x; }
    }
    expect(jump).toBeLessThan(0.02); // o próprio seno de 220 Hz com até 12 dB anda 0,0115 por amostra
  });
});
