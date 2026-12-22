import { defaultFx, defaultLayer, defaultPreset } from './preset';
import type { Layer, LayerFx, Preset } from './types';

const lay = (id: number, instrument: string, volume: number, fx: Partial<LayerFx> = {}, more: Partial<Layer> = {}): Layer => ({ ...defaultLayer(id), instrument, volume, ...more, fx: { ...defaultFx(), ...fx } });
const make = (id: string, name: string, layers: Layer[], more: Partial<Preset> = {}): Preset => ({ ...defaultPreset(), id, name, layers, ...more });
const sp = (type: Preset['space']['type'], decay: number, level: number) => ({ type, decay, level });
const ec = (beat: Preset['echo']['beat'], feedback: number, level: number) => ({ beat, feedback, level });

/** Presets de fábrica, equilibrados em volume por medição (tools/measure-mix.ts). */
export const FACTORY: Preset[] = [
  make('palco', 'Piano de palco', [lay(0, 'salamander', 0.8, { bright: 0.15, reverb: 0.35 })], { space: sp('sala', 0.4, 0.6) }),
  make('igreja', 'Piano na igreja', [lay(0, 'salamander', 0.8, { reverb: 0.6 })], { space: sp('igreja', 0.4, 0.75), comp: 0.4 }),
  make('banda', 'Piano com banda', [lay(0, 'steinway', 0.8, { bright: 0.6, body: -0.5, reverb: 0.25 })], { space: sp('placa', 0.2, 0.55), comp: 0.9 }),
  make('oracao', 'Piano de oração', [lay(0, 'vertical', 0.8, { bright: -0.5, body: 0.2, reverb: 0.7 })], { space: sp('catedral', 0.15, 0.8), velocityCurve: 'soft' }),
  make('piano-pad', 'Piano e pad', [lay(0, 'salamander', 0.8, { reverb: 0.45 }), lay(1, 'pad-quente', 0.52, { reverb: 0.6, attack: 0.6 })], { space: sp('teatro', 0.55, 0.75) }),
  make('piano-cordas', 'Piano e cordas', [lay(0, 'steinway', 0.8, { reverb: 0.4 }), lay(1, 'cordas', 0.55, { reverb: 0.6, attack: 0.25 })], { space: sp('teatro', 0.45, 0.7) }),
  make('rhodes', 'Rhodes', [lay(0, 'rhodes', 0.8, { mod: 'tremolo', depth: 0.45, rate: 0.5, drive: 0.12, reverb: 0.3 })], { space: sp('placa', 0.3, 0.55) }),
  make('rhodes-balada', 'Rhodes balada', [lay(0, 'rhodes', 0.8, { mod: 'chorus', depth: 0.6, rate: 0.25, bright: 0.25, reverb: 0.45, echo: 0.2 }), lay(1, 'pad-cristal', 0.4, { reverb: 0.6, attack: 0.8 })], { space: sp('teatro', 0.5, 0.7), echo: ec('1/8.', 0.3, 0.6) }),
  make('wurli', 'Wurlitzer', [lay(0, 'wurlitzer', 0.8, { mod: 'tremolo', depth: 0.35, rate: 0.62, drive: 0.35, reverb: 0.22 })], { space: sp('estudio', 0.5, 0.6), comp: 0.8 }),
  make('dx', 'DX balada', [lay(0, 'dx', 0.8, { mod: 'chorus', depth: 0.7, rate: 0.2, reverb: 0.5, echo: 0.15 })], { space: sp('placa', 0.6, 0.65) }),
  make('orgao-louvor', 'Órgão louvor', [lay(0, 'orgao-louvor', 0.8, { mod: 'rotary', depth: 0.7, rate: 0.2, drive: 0.1, reverb: 0.35 })], { space: sp('igreja', 0.25, 0.6) }),
  make('orgao-gospel', 'Órgão gospel', [lay(0, 'orgao-gospel', 0.8, { mod: 'rotary', depth: 0.85, rate: 0.8, drive: 0.4, reverb: 0.22 })], { space: sp('sala', 0.4, 0.6), comp: 0.7 }),
  make('orgao-tubos', 'Órgão de tubos', [lay(0, 'orgao-tubos', 0.8, { reverb: 0.55 })], { space: sp('catedral', 0.25, 0.75) }),
  make('adoracao', 'Pad adoração', [lay(0, 'pad-ceu', 0.8, { reverb: 0.8, attack: 0.9 }), lay(1, 'pad-profundo', 0.6, { reverb: 0.4, attack: 1 })], { space: sp('celeste', 0.5, 0.85) }),
  make('coral', 'Coral', [lay(0, 'pad-coral', 0.8, { reverb: 0.75, attack: 0.5 })], { space: sp('catedral', 0.35, 0.8) }),
  make('cordas', 'Cordas', [lay(0, 'cordas', 0.8, { reverb: 0.6, attack: 0.12 })], { space: sp('teatro', 0.5, 0.75) }),
  make('metais', 'Metais', [lay(0, 'metais', 0.8, { mod: 'chorus', depth: 0.3, rate: 0.3, reverb: 0.35 })], { space: sp('placa', 0.35, 0.6) }),
  make('solo', 'Solo', [lay(0, 'solo', 0.8, { reverb: 0.4, echo: 0.45 })], { space: sp('teatro', 0.4, 0.6), echo: ec('1/4', 0.35, 0.6) }),
  make('sinos', 'Sinos', [lay(0, 'sinos', 0.8, { reverb: 0.7, echo: 0.3 }), lay(1, 'pad-cristal', 0.45, { reverb: 0.7, attack: 1 })], { space: sp('celeste', 0.35, 0.75) }),
  make('harpa', 'Harpa', [lay(0, 'harpa', 0.8, { reverb: 0.55 })], { space: sp('teatro', 0.45, 0.7) }),
];
