export type Eq = { body: number; mud: number; pres: number; air: number };
export type Instrument = {
  name: string; group: 'Pianos' | 'E. Pianos' | 'Órgãos' | 'Strings' | 'Pads' | 'Leads' | 'Synths' | 'Baixo e guitarra' | 'Sinos';
  /** abafador de piano: release por tecla e agudos livres; senão, release fixo em segundos */
  release: 'piano' | number;
  /** faixa de dinâmica em dB (0 = volume não depende da força) */
  dyn: number;
  eq: Eq; gain: number; resonance?: boolean;
  /** quanto a força muda a cor (escolha da camada gravada) */
  color: number;
  /** passa pela caixa de guitarra depois do drive */
  cab?: boolean;
};
const flat: Eq = { body: 0, mud: 0, pres: 0, air: 0 };
const E = (body: number, mud: number, pres: number, air: number): Eq => ({ body, mud, pres, air });
export const INSTRUMENTS: Record<string, Instrument> = {
  headroom: { name: 'Headroom Grand', group: 'Pianos', release: 'piano', dyn: 23, eq: E(0, -2, 4.5, 9), gain: 1, resonance: true, color: 1 },
  'headroom-sala': { name: 'Headroom ambiente', group: 'Pianos', release: 'piano', dyn: 22, eq: E(4, 1, 3.5, 8), gain: 1, resonance: true, color: 0.9 },
  salamander: { name: 'Concert C5', group: 'Pianos', release: 'piano', dyn: 24, eq: E(0, -1.5, 3.5, 11), gain: 1, resonance: true, color: 1 },
  steinway: { name: 'Concert B', group: 'Pianos', release: 'piano', dyn: 24, eq: E(1, -2, 6, 13), gain: 1, resonance: true, color: 0.6 },
  vertical: { name: 'Upright', group: 'Pianos', release: 'piano', dyn: 22, eq: E(1, -2, 5, 11), gain: 1, resonance: true, color: 0.4 },
  cp80: { name: 'CP-80', group: 'Pianos', release: 0.35, dyn: 22, eq: E(-1.5, -3, 4, 7), gain: 1, color: 0.6 },
  rhodes: { name: 'Rhodes', group: 'E. Pianos', release: 0.4, dyn: 22, eq: E(1, -2, 9, 13), gain: 1, color: 0.8 },
  wurlitzer: { name: 'Wurlitzer', group: 'E. Pianos', release: 0.25, dyn: 20, eq: E(1.5, -1, 7, 14), gain: 1, color: 0.8 },
  dx: { name: 'DX Piano', group: 'E. Pianos', release: 0.45, dyn: 20, eq: E(1.5, 0, 0.5, 1), gain: 1, color: 0.6 },
  'orgao-louvor': { name: 'B3 Louvor', group: 'Órgãos', release: 0.09, dyn: 0, eq: E(1, 0, 1, 2), gain: 0.46, color: 0 },
  'orgao-gospel': { name: 'B3 Gospel', group: 'Órgãos', release: 0.08, dyn: 0, eq: E(0, 0, 3, 4), gain: 0.5, color: 0 },
  'orgao-cheio': { name: 'B3 Full', group: 'Órgãos', release: 0.09, dyn: 0, eq: E(1, 0, 0, 2), gain: 0.44, color: 0 },
  'orgao-tubos': { name: 'Pipe Organ', group: 'Órgãos', release: 0.9, dyn: 0, eq: E(3, 0, 0, 2), gain: 0.42, color: 0 },
  'orgao-flautas': { name: 'Pipe Flutes', group: 'Órgãos', release: 0.9, dyn: 0, eq: E(0, -2, 5, 8), gain: 0.5, color: 0 },
  cordas: { name: 'String Section', group: 'Strings', release: 1.1, dyn: 14, eq: E(1, -1, 1, 3), gain: 0.62, color: 0 },
  'cordas-analogicas': { name: 'Analog Strings', group: 'Strings', release: 1.4, dyn: 10, eq: flat, gain: 0.22, color: 0 },
  harpa: { name: 'Harp', group: 'Strings', release: 1.8, dyn: 22, eq: E(0, -3, 2, 5), gain: 1.2, color: 0 },
  'pad-analogico': { name: 'Analog Pad', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.2, color: 0 },
  'pad-pwm': { name: 'PWM Pad', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.22, color: 0 },
  'pad-piano': { name: 'Frozen Piano', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.45, color: 0 },
  'pad-cordas': { name: 'Frozen Strings', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.55, color: 0 },
  'pad-shimmer': { name: 'Shimmer Pad', group: 'Pads', release: 3.8, dyn: 8, eq: flat, gain: 0.45, color: 0 },
  'pad-vozes': { name: 'Air Voices', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.55, color: 0 },
  'lead-gospel': { name: 'Soul Lead', group: 'Leads', release: 0.2, dyn: 10, eq: E(0, 0, 1, 0), gain: 0.32, color: 0 },
  'lead-fusion': { name: 'Fusion Lead', group: 'Leads', release: 0.2, dyn: 10, eq: E(0, 0, 1, 0), gain: 0.4, color: 0 },
  'lead-talk': { name: 'Talk Lead', group: 'Leads', release: 0.2, dyn: 9, eq: flat, gain: 0.4, color: 0 },
  'lead-rock': { name: 'Rock Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.34, color: 0 },
  'lead-quadrada': { name: 'Square Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.28, color: 0 },
  'lead-assobio': { name: 'Whistle Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.42, color: 0 },
  'lead-super': { name: 'Supersaw', group: 'Leads', release: 0.4, dyn: 12, eq: flat, gain: 0.24, color: 0 },
  metais: { name: 'Synth Brass', group: 'Synths', release: 0.3, dyn: 14, eq: flat, gain: 0.25, color: 0 },
  pluck: { name: 'Pluck', group: 'Synths', release: 0.8, dyn: 16, eq: flat, gain: 0.8, color: 0 },
  baixo: { name: 'Electric Bass', group: 'Baixo e guitarra', release: 0.09, dyn: 14, eq: E(3, -5, 9, 6), gain: 1.15, color: 0.8 },
  'baixo-synth': { name: 'Synth Bass', group: 'Baixo e guitarra', release: 0.12, dyn: 12, eq: flat, gain: 0.6, color: 0 },
  guitarra: { name: 'Electric Guitar', group: 'Baixo e guitarra', release: 0.14, dyn: 14, eq: E(3, 0, 2, 2), gain: 0.75, color: 0.8, cab: true },
  sinos: { name: 'Bells', group: 'Sinos', release: 2.2, dyn: 18, eq: E(-3, -1, 0, 0), gain: 0.9, color: 0.9 },
  tubulares: { name: 'Tubular Bells', group: 'Sinos', release: 2.6, dyn: 18, eq: flat, gain: 1, color: 0.8 },
};
export const GROUPS = ['Pianos', 'E. Pianos', 'Órgãos', 'Strings', 'Pads', 'Leads', 'Synths', 'Baixo e guitarra', 'Sinos'] as const;
