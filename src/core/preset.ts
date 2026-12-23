import { INSTRUMENTS } from './instruments';
import { tidyEq } from './eq';
import { fixPanel } from './panel';
import type { ArpMode, Beat, DelayTime, FxKey, Layer, LayerFx, Preset, SpaceType, SynthCfg, VelocityCurve, Zone } from './types';

/** cor gravada nas zonas pelas primeiras versões: fica no arquivo do preset para ele continuar igual ao de fábrica; a tela usa LAYER_COLORS */
export const ZONE_MARKS = ['#e3242f', '#e3a83b', '#a7ccd6', '#f3b6ae'];
export const LAYER_COLORS = ['#d51a26', '#35151d', '#ea9a9d', '#a3969a'];

export function defaultLayer(id: number): Layer {
  return {
    id, instrument: 'salamander', enabled: true, volume: 0.8, octave: 0,
    transpose: 0, pan: 0, velMin: 1, velMax: 127, zoneId: null, fx: defaultFx(), synth: defaultSynth(), arp: true,
  };
}

export const SPACES: SpaceType[] = ['room', 'studio', 'hall', 'plate', 'church', 'cathedral', 'shimmer'];
export const ARPS: ArpMode[] = ['up', 'down', 'updown', 'random', 'order', 'chord'];
/** duração em tempos (semínimas) */
export const BEATS: Record<Beat, number> = { '1/2': 2, '1/4': 1, '1/8.': 0.75, '1/4t': 2 / 3, '1/8': 0.5, '1/8t': 1 / 3, '1/16': 0.25 };
export const delaySecs = (time: DelayTime, bpm: number): number => (time === 'slap' ? 0.095 : (60 / bpm) * BEATS[time]);
/** ordem de fábrica dos efeitos no sinal */
export const CHAIN: readonly FxKey[] = ['comp', 'wah', 'drive', 'phaser', 'chorus', 'tape', 'tremolo', 'rotary', 'pump'];
/** leva um efeito para o lugar de outro */
export function reorder(order: readonly FxKey[], from: FxKey, to: FxKey): FxKey[] { const i = order.indexOf(from), j = order.indexOf(to), o = order.filter((k) => k !== from); if (i < 0 || j < 0) return [...order]; o.splice(j, 0, from); return o; }
/** só guarda uma ordem completa e diferente da de fábrica */
function fixOrder(f: LayerFx, x: unknown): LayerFx { const o = (x as Partial<LayerFx> | undefined)?.order; return Array.isArray(o) && o.length === CHAIN.length && CHAIN.every((k) => o.includes(k)) && o.some((k, i) => k !== CHAIN[i]) ? { ...f, order: [...o] } : f; }
export const defaultFx = (): LayerFx => ({
  eq: { low: 0, mid: 0, high: 0 }, drive: { on: false, drive: 0.3, tone: 0.5, mix: 1 }, comp: { on: false, amount: 0.4 },
  chorus: { on: false, rate: 0.35, depth: 0.5, mix: 0.6 }, phaser: { on: false, rate: 0.3, depth: 0.7, feedback: 0.4, mix: 0.7 }, tremolo: { on: false, rate: 0.7, depth: 0.5, spread: 1 }, rotary: { on: false, fast: false, mix: 1 },
  wah: { on: false, sens: 0.5, peak: 0.5, mix: 0.8 }, tape: { on: false, wow: 0.4, age: 0.4 }, pump: { on: false, amount: 0.6, rate: '1/4' }, delay: 0, reverb: 0.4,
});
export const defaultSynth = (): SynthCfg => ({ cutoff: 0, reso: 0, attack: 0, release: 0.5, glide: 0, vibrato: 0 });

export function defaultPreset(): Preset {
  return {
    schema: 1, id: 'default', name: 'Piano de palco', layers: [defaultLayer(0)],
    zones: [], globalTranspose: 0, velocityCurve: 'normal', masterVolume: 0.9,
    reverb: { type: 'hall', decay: 0.45, predelay: 0.1, damp: 0.45, lowcut: 0.4, mix: 0.6, on: true }, delay: { time: '1/8.', feedback: 0.35, tone: 0.5, mix: 0.6, on: true },
    arp: { on: false, mode: 'up', rate: '1/16', octaves: 2, gate: 0.6, swing: 0, hold: false }, bpm: 72, comp: 0.4, tone: 0, bend: { keys: false, pedal: false },
  };
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.min(hi, Math.max(lo, n));
};
const CURVES: VelocityCurve[] = ['soft', 'normal', 'hard', 'fixed'];

const pickOf = <T, K extends keyof T>(x: T, k: K, ok: readonly T[K][], d: T[K]): T => (ok.includes(x[k]) ? x : { ...x, [k]: d });
type Tree = { [k: string]: number | boolean | string | Tree };
/** funde o salvo com o padrão: mantém só chaves conhecidas, do mesmo tipo, com números dentro da faixa */
function merge<T>(d: T, x: unknown, lo = 0, hi = 1, special: Record<string, [number, number]> = {}): T {
  const out = structuredClone(d) as Tree, src = (x && typeof x === 'object' ? x : {}) as Tree;
  for (const k of Object.keys(out)) { const a = out[k], b = src[k]; if (typeof a === 'object') out[k] = merge(a, b, ...(k === 'eq' ? [-12, 12] as const : [lo, hi] as const), special); else if (typeof b === typeof a) { const [p, q] = special[k] ?? [lo, hi]; out[k] = typeof b === 'number' ? clamp(b, p, q, a as number) : b; } }
  return out as T;
}
/** presets da versão anterior: efeitos com outros nomes */
type Old = { bright?: number; body?: number; drive?: number; mod?: string; depth?: number; rate?: number; echo?: number; reverb?: number; attack?: number };
function fx(x: unknown): LayerFx {
  const o = (x ?? {}) as Old & Partial<LayerFx>; if (o.eq || o.mod === undefined) return merge(defaultFx(), x);
  const d = defaultFx(), on = (m: string) => o.mod === m, dep = o.depth ?? 0.5, rate = o.rate ?? 0.4;
  return merge(d, { ...d, eq: { low: (o.body ?? 0) * 5, mid: 0, high: (o.bright ?? 0) * 6 }, drive: { ...d.drive, on: (o.drive ?? 0) > 0.02, drive: typeof o.drive === 'number' ? o.drive * 0.6 : 0.3 }, chorus: { ...d.chorus, on: on('chorus'), depth: dep, rate }, phaser: { ...d.phaser, on: on('phaser'), depth: dep, rate }, tremolo: { ...d.tremolo, on: on('tremolo'), depth: dep, rate }, rotary: { on: on('rotary'), fast: rate >= 0.5, mix: 1 }, delay: o.echo ?? 0, reverb: o.reverb ?? 0.4 });
}
const RENAMED: Record<string, string> = { solo: 'lead-gospel', 'pad-quente': 'pad-analogico', 'pad-ceu': 'pad-shimmer', 'pad-coral': 'pad-vozes', 'pad-cristal': 'pad-piano', 'pad-profundo': 'pad-analogico', 'orgao-louvor': 'orgao-louvor' };
const SPACE_OLD: Record<string, SpaceType> = { estudio: 'studio', sala: 'hall', teatro: 'hall', placa: 'plate', igreja: 'church', catedral: 'cathedral', celeste: 'shimmer' };

export function validatePreset(x: unknown): Preset {
  const o = x as Partial<Preset>;
  if (!o || typeof o !== 'object' || !Array.isArray(o.layers) || !o.layers.length) {
    throw new Error('Preset inválido');
  }
  if (o.layers.length > 4) throw new Error('Máximo de 4 camadas');
  const d = defaultPreset();
  // versão anterior guardava ambiente em 'space' e o eco em 'echo'
  const old = o as { space?: { type?: string; decay?: number; level?: number }; echo?: { beat?: string; feedback?: number; level?: number } };
  const zones: Zone[] = (Array.isArray(o.zones) ? o.zones : []).slice(0, 4).map((z, i) => {
    const a = Math.round(clamp(z.low, 0, 127, 0)), b = Math.round(clamp(z.high, 0, 127, 127));
    return { id: typeof z.id === 'number' ? z.id : i, low: Math.min(a, b), high: Math.max(a, b),
      color: typeof z.color === 'string' ? z.color : ZONE_MARKS[i % 4] };
  });
  const layers: Layer[] = o.layers.map((l, i) => {
    const a = Math.round(clamp(l.velMin, 1, 127, 1)), b = Math.round(clamp(l.velMax, 1, 127, 127));
    return {
      id: typeof l.id === 'number' ? l.id : i,
      instrument: l.instrument in INSTRUMENTS ? l.instrument : (RENAMED[l.instrument] ?? 'salamander'),
      enabled: l.enabled !== false,
      volume: clamp(l.volume, 0, 1, 0.8),
      octave: Math.round(clamp(l.octave, -3, 3, 0)),
      transpose: Math.round(clamp(l.transpose, -12, 12, 0)),
      pan: clamp(l.pan, -1, 1, 0),
      velMin: Math.min(a, b), velMax: Math.max(a, b),
      zoneId: typeof l.zoneId === 'number' && zones.some((z) => z.id === l.zoneId) ? l.zoneId : null,
      fx: (() => { const g = fixOrder(fx(l.fx), l.fx), f = { ...g, eq: tidyEq(g.eq, l.fx?.eq) }; return f.pump.rate in BEATS ? f : { ...f, pump: { ...f.pump, rate: '1/4' as Beat } }; })(), synth: merge(defaultSynth(), l.synth, 0, 1, { cutoff: [-1, 1], reso: [-1, 1], attack: [0, 3] }), arp: l.arp !== false,
    };
  });
  const out: Preset = {
    schema: 1,
    id: typeof o.id === 'string' ? o.id : 'default',
    name: typeof o.name === 'string' ? o.name : 'Sem nome',
    layers, zones,
    globalTranspose: Math.round(clamp(o.globalTranspose, -12, 12, 0)),
    velocityCurve: CURVES.includes(o.velocityCurve as VelocityCurve) ? (o.velocityCurve as VelocityCurve) : 'normal',
    masterVolume: clamp(o.masterVolume, 0, 1, 0.9),
    reverb: pickOf(merge(d.reverb, o.reverb ?? (old.space && { type: SPACE_OLD[old.space.type ?? ''], decay: old.space.decay, mix: old.space.level })), 'type', SPACES, d.reverb.type),
    delay: pickOf(merge(d.delay, o.delay ?? (old.echo && { time: old.echo.beat, feedback: old.echo.feedback, mix: old.echo.level })), 'time', [...(Object.keys(BEATS) as Beat[]), 'slap'], d.delay.time),
    arp: (() => { const a = pickOf(pickOf(merge(d.arp, o.arp, 0, 1, { octaves: [1, 4] }), 'mode', ARPS, 'up'), 'rate', Object.keys(BEATS) as Beat[], '1/16'); return { ...a, octaves: Math.round(a.octaves) }; })(),
    bpm: Math.round(clamp(o.bpm, 40, 220, d.bpm)), comp: clamp(o.comp, 0, 1, d.comp), tone: clamp(o.tone, -1, 1, 0), bend: merge(d.bend, o.bend),
  };
  return { ...out, panel: fixPanel(out, o.panel) };
}
