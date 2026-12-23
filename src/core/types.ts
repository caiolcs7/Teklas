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
  synth: SynthCfg;
  /** a camada segue o arpejador */
  arp: boolean;
};

export type VelocityCurve = 'soft' | 'normal' | 'hard' | 'fixed';

export type SpaceType = 'room' | 'studio' | 'hall' | 'plate' | 'church' | 'cathedral' | 'shimmer';
export type Beat = '1/2' | '1/4' | '1/8.' | '1/4t' | '1/8' | '1/8t' | '1/16';
/** SLAP: repetição curta de 95 ms, fora do tempo da música */
export type DelayTime = Beat | 'slap';
/** EQ da camada: ganhos em dB. As frequências (Hz) e a largura só existem quando saem do padrão (EQ0 em core/eq.ts). */
export type EqCfg = { low: number; mid: number; high: number; lowF?: number; midF?: number; highF?: number; /** largura do médio */ q?: number; /** corta o que está abaixo */ cut?: number; /** corta o que está acima */ top?: number };
/** Rack da camada. Valores 0..1, salvo EQ (dB, -12..12). Cada inserto liga e desliga sozinho. */
export type LayerFx = {
  eq: EqCfg;
  drive: { on: boolean; drive: number; tone: number; mix: number };
  comp: { on: boolean; amount: number };
  chorus: { on: boolean; rate: number; depth: number; mix: number };
  phaser: { on: boolean; rate: number; depth: number; feedback: number; mix: number };
  tremolo: { on: boolean; rate: number; depth: number; spread: number };
  rotary: { on: boolean; fast: boolean; mix: number };
  /** filtro que abre com a força do toque */
  wah: { on: boolean; sens: number; peak: number; mix: number };
  /** fita: flutuação de afinação e envelhecimento do agudo, sem saturar */
  tape: { on: boolean; wow: number; age: number };
  /** o volume respira no tempo da música, como se o bumbo o empurrasse */
  pump: { on: boolean; amount: number; rate: Beat };
  delay: number; reverb: number; // envios
  /** ordem dos efeitos no sinal; ausente = a de fábrica (CHAIN) */
  order?: FxKey[];
};
export type FxKey = 'comp' | 'wah' | 'drive' | 'phaser' | 'chorus' | 'tape' | 'tremolo' | 'rotary' | 'pump';
/** Ajustes do sintetizador sobre a receita: cutoff/reso -1..1; attack em s; o resto 0..1 */
export type SynthCfg = { cutoff: number; reso: number; attack: number; release: number; glide: number; vibrato: number };
export type ReverbCfg = { type: SpaceType; decay: number; predelay: number; damp: number; lowcut: number; mix: number; /** chave do efeito no preset */ on?: boolean };
export type DelayCfg = { time: DelayTime; feedback: number; tone: number; mix: number; on?: boolean };
export type ArpMode = 'up' | 'down' | 'updown' | 'random' | 'order' | 'chord';
export type ArpCfg = { on: boolean; mode: ArpMode; rate: Beat; octaves: number; gate: number; swing: number; hold: boolean };

export type Preset = {
  schema: 1;
  id: string;
  name: string;
  layers: Layer[];
  zones: Zone[];
  globalTranspose: number;
  velocityCurve: VelocityCurve;
  masterVolume: number;
  reverb: ReverbCfg;
  delay: DelayCfg;
  arp: ArpCfg;
  bpm: number;
  comp: number;
  /** cor geral: -1 escuro, 1 brilhante */
  tone: number;
  /** bend sem roda: teclas graves como comando, e/ou o pedal de sustain */
  bend: { keys: boolean; pedal: boolean };
  /** os quatro controles do painel ao vivo (core/panel.ts) */
  panel?: string[];
};

export type MidiEvent =
  | { type: 'noteon'; note: number; vel: number }
  | { type: 'noteoff'; note: number }
  | { type: 'cc'; cc: number; value: number }
  | { type: 'pc'; program: number }
  | { type: 'bend'; value: number };
