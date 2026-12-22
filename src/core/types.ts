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
  fx: LayerFx;
};

export type VelocityCurve = 'soft' | 'normal' | 'hard' | 'fixed';

export type ModType = 'off' | 'chorus' | 'phaser' | 'tremolo' | 'rotary';
export type SpaceType = 'estudio' | 'sala' | 'teatro' | 'placa' | 'igreja' | 'catedral' | 'celeste';
export type EchoBeat = '1/4' | '1/8.' | '1/8' | '1/4t' | '1/16';
/** Efeitos da camada. bright/body: -1..1 (0 = neutro); o resto 0..1; attack em segundos (0..3) */
export type LayerFx = { bright: number; body: number; drive: number; mod: ModType; depth: number; rate: number; reverb: number; echo: number; attack: number };
/** Ambiente e eco comuns a todas as camadas; cada camada decide quanto manda para eles */
export type Space = { type: SpaceType; decay: number; level: number };
export type EchoCfg = { beat: EchoBeat; feedback: number; level: number };

export type Preset = {
  schema: 1;
  id: string;
  name: string;
  layers: Layer[];
  zones: Zone[];
  globalTranspose: number;
  velocityCurve: VelocityCurve;
  masterVolume: number;
  space: Space;
  echo: EchoCfg;
  bpm: number;
  comp: number;
};

export type MidiEvent =
  | { type: 'noteon'; note: number; vel: number }
  | { type: 'noteoff'; note: number }
  | { type: 'cc'; cc: number; value: number }
  | { type: 'pc'; program: number };
