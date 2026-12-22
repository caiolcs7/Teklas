import { INSTRUMENTS } from './instruments';
import type { EchoBeat, Layer, LayerFx, ModType, Preset, SpaceType, VelocityCurve, Zone } from './types';

export const LAYER_COLORS = ['#e3242f', '#e3a83b', '#a7ccd6', '#f3b6ae'];

export function defaultLayer(id: number): Layer {
  return {
    id, instrument: 'salamander', enabled: true, volume: 0.8, octave: 0,
    transpose: 0, pan: 0, velMin: 1, velMax: 127, zoneId: null, fx: defaultFx(),
  };
}

export const SPACES: SpaceType[] = ['estudio', 'sala', 'teatro', 'placa', 'igreja', 'catedral', 'celeste'];
export const MODS: ModType[] = ['off', 'chorus', 'phaser', 'tremolo', 'rotary'];
/** duração do eco em tempos (semínimas) */
export const BEATS: Record<EchoBeat, number> = { '1/4': 1, '1/8.': 0.75, '1/4t': 2 / 3, '1/8': 0.5, '1/16': 0.25 };
export const defaultFx = (): LayerFx => ({ bright: 0, body: 0, drive: 0, mod: 'off', depth: 0.5, rate: 0.35, reverb: 0.4, echo: 0, attack: 0 });

export function defaultPreset(): Preset {
  return {
    schema: 1, id: 'default', name: 'Piano de palco', layers: [defaultLayer(0)],
    zones: [], globalTranspose: 0, velocityCurve: 'normal', masterVolume: 0.9,
    space: { type: 'sala', decay: 0.45, level: 0.6 }, echo: { beat: '1/8.', feedback: 0.35, level: 0.5 }, bpm: 72, comp: 0.5,
  };
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.min(hi, Math.max(lo, n));
};
const CURVES: VelocityCurve[] = ['soft', 'normal', 'hard', 'fixed'];

function fx(x: Partial<LayerFx> | undefined, old?: { bright?: number; body?: number }): LayerFx {
  const d = defaultFx(), n = (k: Exclude<keyof LayerFx, 'mod'>, lo = 0, hi = 1, alt?: number) => clamp(x?.[k], lo, hi, alt ?? d[k]);
  return { bright: n('bright', -1, 1, old?.bright), body: n('body', -1, 1, old?.body), drive: n('drive'), mod: MODS.includes(x?.mod as ModType) ? x!.mod! : d.mod, depth: n('depth'), rate: n('rate'), reverb: n('reverb'), echo: n('echo'), attack: n('attack', 0, 3) };
}

export function validatePreset(x: unknown): Preset {
  const o = x as Partial<Preset>;
  if (!o || typeof o !== 'object' || !Array.isArray(o.layers) || !o.layers.length) {
    throw new Error('Preset inválido');
  }
  if (o.layers.length > 4) throw new Error('Máximo de 4 camadas');
  const d = defaultPreset();
  // presets salvos antes dos efeitos por camada guardavam um 'tone' único
  const old = (o as { tone?: { bright?: number; body?: number; room?: number; size?: number; comp?: number } }).tone;
  const zones: Zone[] = (Array.isArray(o.zones) ? o.zones : []).slice(0, 4).map((z, i) => {
    const a = Math.round(clamp(z.low, 0, 127, 0)), b = Math.round(clamp(z.high, 0, 127, 127));
    return { id: typeof z.id === 'number' ? z.id : i, low: Math.min(a, b), high: Math.max(a, b),
      color: typeof z.color === 'string' ? z.color : LAYER_COLORS[i % 4] };
  });
  const layers: Layer[] = o.layers.map((l, i) => {
    const a = Math.round(clamp(l.velMin, 1, 127, 1)), b = Math.round(clamp(l.velMax, 1, 127, 127));
    return {
      id: typeof l.id === 'number' ? l.id : i,
      instrument: l.instrument in INSTRUMENTS ? l.instrument : 'salamander',
      enabled: l.enabled !== false,
      volume: clamp(l.volume, 0, 1, 0.8),
      octave: Math.round(clamp(l.octave, -3, 3, 0)),
      transpose: Math.round(clamp(l.transpose, -12, 12, 0)),
      pan: clamp(l.pan, -1, 1, 0),
      velMin: Math.min(a, b), velMax: Math.max(a, b),
      zoneId: typeof l.zoneId === 'number' && zones.some((z) => z.id === l.zoneId) ? l.zoneId : null,
      fx: fx(l.fx, old),
    };
  });
  return {
    schema: 1,
    id: typeof o.id === 'string' ? o.id : 'default',
    name: typeof o.name === 'string' ? o.name : 'Sem nome',
    layers, zones,
    globalTranspose: Math.round(clamp(o.globalTranspose, -12, 12, 0)),
    velocityCurve: CURVES.includes(o.velocityCurve as VelocityCurve) ? (o.velocityCurve as VelocityCurve) : 'normal',
    masterVolume: clamp(o.masterVolume, 0, 1, 0.9),
    space: { type: SPACES.includes(o.space?.type as SpaceType) ? o.space!.type : d.space.type, decay: clamp(o.space?.decay, 0, 1, old?.size ?? d.space.decay), level: clamp(o.space?.level, 0, 1, old?.room !== undefined ? Math.min(1, old.room * 1.5) : d.space.level) },
    echo: { beat: o.echo && o.echo.beat in BEATS ? o.echo.beat : d.echo.beat, feedback: clamp(o.echo?.feedback, 0, 0.85, d.echo.feedback), level: clamp(o.echo?.level, 0, 1, d.echo.level) },
    bpm: Math.round(clamp(o.bpm, 40, 220, d.bpm)), comp: clamp(o.comp, 0, 1, old?.comp ?? d.comp),
  };
}
