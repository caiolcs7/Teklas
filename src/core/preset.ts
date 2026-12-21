import type { Layer, Preset, Tone, VelocityCurve, Zone } from './types';

export const LAYER_COLORS = ['#e3242f', '#e3a83b', '#a7ccd6', '#f3b6ae'];

export function defaultLayer(id: number): Layer {
  return {
    id, instrument: 'salamander', enabled: true, volume: 0.8, octave: 0,
    transpose: 0, pan: 0, velMin: 1, velMax: 127, zoneId: null,
  };
}

export const defaultTone = (): Tone => ({ bright: 0, body: 0, room: 0.35, size: 0.45, comp: 0.5 });

export function defaultPreset(): Preset {
  return {
    schema: 1, id: 'default', name: 'Piano de palco', layers: [defaultLayer(0)],
    zones: [], globalTranspose: 0, velocityCurve: 'normal', masterVolume: 0.9, tone: defaultTone(),
  };
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.min(hi, Math.max(lo, n));
};
const CURVES: VelocityCurve[] = ['soft', 'normal', 'hard', 'fixed'];

export function validatePreset(x: unknown): Preset {
  const o = x as Partial<Preset>;
  if (!o || typeof o !== 'object' || !Array.isArray(o.layers) || !o.layers.length) {
    throw new Error('Preset inválido');
  }
  if (o.layers.length > 4) throw new Error('Máximo de 4 camadas');
  const zones: Zone[] = (Array.isArray(o.zones) ? o.zones : []).slice(0, 4).map((z, i) => {
    const a = Math.round(clamp(z.low, 0, 127, 0)), b = Math.round(clamp(z.high, 0, 127, 127));
    return { id: typeof z.id === 'number' ? z.id : i, low: Math.min(a, b), high: Math.max(a, b),
      color: typeof z.color === 'string' ? z.color : LAYER_COLORS[i % 4] };
  });
  const layers: Layer[] = o.layers.map((l, i) => {
    const a = Math.round(clamp(l.velMin, 1, 127, 1)), b = Math.round(clamp(l.velMax, 1, 127, 127));
    return {
      id: typeof l.id === 'number' ? l.id : i,
      instrument: typeof l.instrument === 'string' ? l.instrument : 'salamander',
      enabled: l.enabled !== false,
      volume: clamp(l.volume, 0, 1, 0.8),
      octave: Math.round(clamp(l.octave, -3, 3, 0)),
      transpose: Math.round(clamp(l.transpose, -12, 12, 0)),
      pan: clamp(l.pan, -1, 1, 0),
      velMin: Math.min(a, b), velMax: Math.max(a, b),
      zoneId: typeof l.zoneId === 'number' && zones.some((z) => z.id === l.zoneId) ? l.zoneId : null,
    };
  });
  const t0 = defaultTone();
  const tone = (k: keyof Tone, lo: number) => clamp(o.tone?.[k], lo, 1, t0[k]);
  return {
    schema: 1,
    id: typeof o.id === 'string' ? o.id : 'default',
    name: typeof o.name === 'string' ? o.name : 'Sem nome',
    layers, zones,
    globalTranspose: Math.round(clamp(o.globalTranspose, -12, 12, 0)),
    velocityCurve: CURVES.includes(o.velocityCurve as VelocityCurve) ? (o.velocityCurve as VelocityCurve) : 'normal',
    masterVolume: clamp(o.masterVolume, 0, 1, 0.9),
    tone: { bright: tone('bright', -1), body: tone('body', -1), room: tone('room', 0), size: tone('size', 0), comp: tone('comp', 0) },
  };
}
