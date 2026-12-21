import { defaultPreset } from './preset';
import type { Preset, Tone } from './types';

const make = (id: string, name: string, tone: Tone, more: Partial<Preset> = {}): Preset => ({ ...defaultPreset(), id, name, tone, ...more });

/** Presets de fábrica: prontos para tocar, ajustados por medição (tools/measure-mix.ts). */
export const FACTORY: Preset[] = [
  make('palco', 'Piano de palco', { bright: 0.15, body: 0, room: 0.3, size: 0.4, comp: 0.5 }),
  make('igreja', 'Piano na igreja', { bright: 0, body: 0.1, room: 0.62, size: 0.85, comp: 0.4 }),
  make('banda', 'Piano com banda', { bright: 0.7, body: -0.6, room: 0.22, size: 0.3, comp: 0.9 }),
  make('oracao', 'Piano de oração', { bright: -0.75, body: 0.35, room: 0.7, size: 1, comp: 0.6 }, { velocityCurve: 'soft' }),
];
