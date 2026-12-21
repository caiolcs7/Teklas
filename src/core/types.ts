export type Zone = { id: number; low: number; high: number; color: string };

export type Layer = {
  id: number;
  instrument: string;
  enabled: boolean;
  volume: number; // 0..1
  octave: number; // -3..3
  transpose: number; // -12..12
  pan: number; // -1..1
  velMin: number;
  velMax: number;
  zoneId: number | null;
};

export type VelocityCurve = 'soft' | 'normal' | 'hard' | 'fixed';

/** Timbre do preset. bright/body: -1..1 (0 = neutro); room, size, comp: 0..1 */
export type Tone = { bright: number; body: number; room: number; size: number; comp: number };

export type Preset = {
  schema: 1;
  id: string;
  name: string;
  layers: Layer[];
  zones: Zone[];
  globalTranspose: number;
  velocityCurve: VelocityCurve;
  masterVolume: number;
  tone: Tone;
};

export type MidiEvent =
  | { type: 'noteon'; note: number; vel: number }
  | { type: 'noteoff'; note: number }
  | { type: 'cc'; cc: number; value: number }
  | { type: 'pc'; program: number };
