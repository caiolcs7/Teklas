import { defaultFx, defaultLayer, defaultPreset, defaultSynth, LAYER_COLORS } from './preset';
import type { ArpCfg, DelayCfg, Layer, LayerFx, Preset, ReverbCfg, SpaceType, SynthCfg } from './types';

type Part<T> = { [K in keyof T]?: T[K] extends object ? Partial<T[K]> : T[K] };
const lay = (id: number, instrument: string, volume: number, fx: Part<LayerFx> = {}, synth: Partial<SynthCfg> = {}, more: Partial<Layer> = {}): Layer => {
  const d = defaultFx(), out = { ...d } as Record<string, unknown>;
  for (const [k, v] of Object.entries(fx)) out[k] = typeof v === 'object' ? { ...(d as unknown as Record<string, object>)[k], ...(k === 'eq' ? {} : { on: true }), ...v } : v;
  return { ...defaultLayer(id), instrument, volume, ...more, fx: out as unknown as LayerFx, synth: { ...defaultSynth(), ...synth } };
};
const rv = (type: SpaceType, decay: number, mix: number, predelay = 0.1, damp = 0.4): ReverbCfg => ({ type, decay, mix, predelay, damp, lowcut: 0.4 });
const dl = (time: DelayCfg['time'], feedback: number, mix: number, tone = 0.5): DelayCfg => ({ time, feedback, mix, tone });
/** divide o teclado: camada 1 embaixo, camada 2 em cima */
const split = (at: number, low: Layer, high: Layer): { layers: Layer[]; zones: Preset['zones'] } => ({ layers: [{ ...low, zoneId: 0 }, { ...high, zoneId: 1 }], zones: [{ id: 0, low: 36, high: at - 1, color: LAYER_COLORS[0] }, { id: 1, low: at, high: 96, color: LAYER_COLORS[1] }] });
const make = (id: string, name: string, layers: Layer[], reverb: ReverbCfg, more: Partial<Preset> = {}): Preset => ({ ...defaultPreset(), id, name, layers, reverb, ...more });
const arp = (o: Partial<ArpCfg>): ArpCfg => ({ ...defaultPreset().arp, on: true, ...o });

const BK = { keys: true, pedal: false };
/** Presets de fábrica, equilibrados em volume por medição (tools/measure-mix.ts). */
export const FACTORY: Preset[] = [
  make('grand-live', 'Grand Live', [lay(0, 'headroom', 0.8, { reverb: 0.35, eq: { high: 1.5 } })], rv('hall', 0.35, 0.55)),
  make('worship-piano', 'Worship Piano', [lay(0, 'headroom', 0.92, { reverb: 0.7, delay: 0.1, comp: { amount: 0.45 }, eq: { low: 5, mid: 1.5, high: 1 } }), lay(1, 'pad-cordas', 0.44, { reverb: 0.5, eq: { low: 2, high: -5 } }, { attack: 0.6 })], rv('church', 0.5, 0.72, 0.15, 0.38), { delay: dl('1/8.', 0.3, 0.5) }),
  make('piano-ambiente', 'Ambient Piano', [lay(0, 'headroom-sala', 0.56, { reverb: 1, delay: 0.25, eq: { low: -1, high: 1 } })], rv('shimmer', 0.55, 0.85, 0.12, 0.3), { delay: dl('1/4', 0.45, 0.6), velocityCurve: 'soft' }),
  make('piano-pad', 'Piano + Warm Pad', [lay(0, 'headroom', 0.8, { reverb: 0.5 }), lay(1, 'pad-analogico', 0.5, { reverb: 0.6, chorus: {} }, { attack: 0.4 })], rv('hall', 0.6, 0.7)),
  make('piano-strings', 'Piano + Strings', [lay(0, 'headroom', 0.8, { reverb: 0.45 }), lay(1, 'cordas', 0.55, { reverb: 0.65 }, { attack: 0.2 }), lay(2, 'pad-cordas', 0.4, { reverb: 0.4 }, { attack: 0.5 })], rv('hall', 0.6, 0.7)),
  make('pop-piano', 'Pop Piano', [lay(0, 'headroom', 0.94, { reverb: 0.25, comp: { amount: 0.5 }, eq: { low: -2, mid: 1, high: 4 } })], rv('plate', 0.3, 0.55)),
  make('concert-c5', 'Concert C5', [lay(0, 'salamander', 0.8, { reverb: 0.4, eq: { high: 2 } })], rv('hall', 0.4, 0.6)),
  make('felt', 'Felt Upright', [lay(0, 'vertical', 0.7, { reverb: 0.65, eq: { low: 1, high: -4 } })], rv('church', 0.4, 0.75), { velocityCurve: 'soft' }),
  make('suitcase', 'Suitcase Rhodes', [lay(0, 'rhodes', 0.8, { tremolo: { rate: 0.68, depth: 0.55, spread: 1 }, drive: { drive: 0.16, tone: 0.65, mix: 0.6 }, chorus: { rate: 0.2, depth: 0.4, mix: 0.4 }, reverb: 0.3 })], rv('plate', 0.35, 0.55)),
  make('neo-soul', 'Neo Soul Rhodes', [lay(0, 'rhodes', 0.95, { phaser: { rate: 0.25, depth: 0.7, feedback: 0.35, mix: 0.6 }, comp: { amount: 0.4 }, reverb: 0.3, delay: 0.1 })], rv('plate', 0.4, 0.55), { delay: dl('1/8t', 0.3, 0.5) }),
  make('wurli', 'Dirty Wurli', [lay(0, 'wurlitzer', 0.8, { tremolo: { rate: 0.72, depth: 0.45, spread: 0.3 }, drive: { drive: 0.32, tone: 0.6, mix: 0.75 }, reverb: 0.25 })], rv('studio', 0.45, 0.6)),
  make('dx-ballad', 'DX Ballad', [lay(0, 'dx', 0.8, { chorus: { rate: 0.25, depth: 0.7, mix: 0.75 }, reverb: 0.55, delay: 0.15 }), lay(1, 'pad-analogico', 0.4, { reverb: 0.6 }, { attack: 0.6 })], rv('plate', 0.65, 0.65)),
  make('b3-louvor', 'B3 Worship', [lay(0, 'orgao-louvor', 0.8, { rotary: { fast: false }, drive: { drive: 0.14, tone: 0.5, mix: 0.6 }, reverb: 0.4 })], rv('church', 0.35, 0.6)),
  make('b3-gospel', 'B3 Gospel', [lay(0, 'orgao-gospel', 0.8, { rotary: { fast: true }, drive: { drive: 0.36, tone: 0.55, mix: 0.8 }, reverb: 0.25 })], rv('studio', 0.5, 0.6)),
  make('pipe', 'Pipe Organ', [lay(0, 'orgao-tubos', 0.8, { reverb: 0.6 })], rv('cathedral', 0.35, 0.75)),
  make('shimmer-pad', 'Shimmer Pad', [lay(0, 'pad-shimmer', 0.72, { reverb: 0.7, delay: 0.2 }, { attack: 0.5 }), lay(1, 'pad-analogico', 0.45, { reverb: 0.4 }, { attack: 0.8 })], rv('shimmer', 0.6, 0.75), { delay: dl('1/8.', 0.4, 0.5) }),
  make('warm-pad', 'Warm Analog Pad', [lay(0, 'pad-analogico', 0.8, { chorus: { mix: 0.5 }, reverb: 0.55 }, { attack: 0.3 })], rv('hall', 0.7, 0.7)),
  make('voices', 'Air Voices', [lay(0, 'pad-vozes', 0.8, { reverb: 0.7 }, { attack: 0.3 })], rv('cathedral', 0.4, 0.75)),
  make('strings', 'Cinematic Strings', [lay(0, 'cordas', 0.8, { reverb: 0.6, eq: { high: 1.5 } }, { attack: 0.08 }), lay(1, 'pad-cordas', 0.6, { reverb: 0.5 }, { attack: 0.3 })], rv('hall', 0.65, 0.75)),
  make('harp', 'Harp', [lay(0, 'harpa', 0.8, { reverb: 0.6 })], rv('hall', 0.55, 0.7)),
  make('gospel-lead', 'Soul Lead', [lay(0, 'lead-gospel', 0.8, { reverb: 0.3, delay: 0.3 })], rv('plate', 0.42, 0.5), { delay: dl('1/8.', 0.28, 0.5), bpm: 84, bend: BK }),
  make('fusion-lead', 'Fusion Lead', [lay(0, 'lead-fusion', 0.8, { drive: { drive: 0.12, tone: 0.6, mix: 0.5 }, reverb: 0.25, delay: 0.3 })], rv('plate', 0.35, 0.5), { delay: dl('1/8', 0.28, 0.5), bpm: 96, bend: BK }),
  make('talk-lead', 'Talk Lead', [lay(0, 'lead-talk', 0.8, { chorus: { rate: 0.2, depth: 0.3, mix: 0.35 }, reverb: 0.3, delay: 0.25 })], rv('plate', 0.4, 0.5), { delay: dl('1/8.', 0.25, 0.5), bpm: 84, bend: BK }),
  make('rock-lead', 'Rock Lead', [lay(0, 'lead-rock', 0.8, { drive: { drive: 0.72, tone: 0.55, mix: 1 }, reverb: 0.35, delay: 0.5 })], rv('hall', 0.4, 0.55), { delay: dl('1/4', 0.36, 0.6), bpm: 120, bend: BK }),
  make('whistle-lead', 'Whistle Lead', [lay(0, 'lead-assobio', 0.8, { reverb: 0.45, delay: 0.4 })], rv('hall', 0.5, 0.6), { delay: dl('1/8.', 0.35, 0.6), bpm: 84, bend: BK }),
  make('brass', 'Synth Brass', [lay(0, 'metais', 0.8, { chorus: { rate: 0.25, depth: 0.4, mix: 0.4 }, reverb: 0.35 })], rv('plate', 0.35, 0.6)),
  make('arp-pluck', 'Pluck Arp', [lay(0, 'pluck', 0.8, { reverb: 0.45, delay: 0.4 }), lay(1, 'pad-analogico', 0.5, { reverb: 0.6 }, { attack: 0.6 }, { arp: false })], rv('hall', 0.55, 0.65), { arp: arp({ mode: 'updown', rate: '1/16', octaves: 2, gate: 0.5 }), delay: dl('1/8.', 0.42, 0.65), bpm: 120 }),
  make('bells', 'Bells + Pad', [lay(0, 'sinos', 0.8, { reverb: 0.6, delay: 0.15 }), lay(1, 'pad-cordas', 0.4, { reverb: 0.6, eq: { high: -3 } }, { attack: 0.7 })], rv('hall', 0.6, 0.65)),
  make('tubular', 'Tubular Bells', [lay(0, 'tubulares', 0.8, { reverb: 0.6 })], rv('cathedral', 0.3, 0.6)),
  make('bass', 'Electric Bass', [lay(0, 'baixo', 0.85, { comp: { amount: 0.6 }, drive: { drive: 0.14, tone: 0.75, mix: 0.4 }, reverb: 0 }, {}, { octave: -1 })], rv('room', 0.2, 0.3)),
  make('bass-piano', 'Bass + Piano', [], rv('hall', 0.4, 0.6), split(60, lay(0, 'baixo', 0.8, { comp: { amount: 0.6 }, drive: { drive: 0.14, tone: 0.75, mix: 0.4 }, reverb: 0 }, {}, { octave: -1 }), lay(1, 'headroom', 0.8, { reverb: 0.5, eq: { low: 1.5, high: 1 } }))),
  make('guitar', 'Drive Guitar', [lay(0, 'guitarra', 0.8, { comp: { amount: 0.4 }, drive: { drive: 0.42, tone: 0.85, mix: 1 }, reverb: 0.8, delay: 0.6 })], rv('hall', 0.56, 0.9, 0.12), { delay: dl('slap', 0.35, 0.75), bend: BK }),
  make('guitar-clean', 'Clean Guitar', [lay(0, 'guitarra', 0.95, { comp: { amount: 0.5 }, drive: { drive: 0.12, tone: 0.9, mix: 0.7 }, chorus: { rate: 0.25, depth: 0.35, mix: 0.35 }, reverb: 0.8, delay: 0.5 })], rv('plate', 0.66, 0.85, 0.12), { delay: dl('slap', 0.3, 0.7), bend: BK }),
  make('guitar-ambient', 'Ambient Guitar', [lay(0, 'guitarra', 0.8, { comp: { amount: 0.5 }, drive: { drive: 0.26, tone: 0.85, mix: 0.9 }, reverb: 0.75, delay: 0.75 })], rv('shimmer', 0.5, 0.75, 0.15), { delay: dl('1/8.', 0.48, 0.75), bend: BK }),
  make('guitar-swell', 'Guitar Swell', [lay(0, 'guitarra', 0.9, { comp: { amount: 0.7 }, drive: { drive: 0.3, tone: 0.75, mix: 0.9 }, reverb: 1, delay: 0.7 }, { attack: 0.8 })], rv('cathedral', 0.45, 0.85, 0.1), { delay: dl('1/4', 0.5, 0.7), bend: BK }),
  make('drum-kit', 'Worship Kit', [lay(0, 'bateria-louvor', 0.8, { reverb: 0.12 })], rv('hall', 0.35, 0.5)),
];
