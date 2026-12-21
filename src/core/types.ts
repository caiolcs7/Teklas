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

export type Preset = {
  schema: 1;
  id: string;
  name: string;
  layers: Layer[];
  zones: Zone[];
  globalTranspose: number;
  velocityCurve: VelocityCurve;
  masterVolume: number;
};

export type MidiEvent =
  | { type: 'noteon'; note: number; vel: number }
  | { type: 'noteoff'; note: number }
  | { type: 'cc'; cc: number; value: number }
  | { type: 'pc'; program: number };
