export type Eq = { body: number; mud: number; pres: number; air: number };
export type Instrument = {
  name: string; group: 'Pianos' | 'E. Pianos' | 'Órgãos' | 'Strings' | 'Sopros' | 'Pads' | 'Leads' | 'Synths' | 'Baixo e guitarra' | 'Sinos e mallets' | 'Bateria';
  /** abafador de piano: release por tecla e agudos livres; senão, release fixo em segundos */
  release: 'piano' | number;
  /** faixa de dinâmica em dB (0 = volume não depende da força) */
  dyn: number;
  eq: Eq; gain: number; resonance?: boolean;
  /** quanto a força muda a cor (escolha da camada gravada) */
  color: number;
  /** passa pela caixa de guitarra depois do drive */
  cab?: boolean;
  /** palhetada: notas de um acorde entram uma após a outra, neste intervalo em s (a primeira é imediata) */
  strum?: number;
  /** região do grave: não perde corpo no modo Banda */
  low?: boolean;
  /** bateria: 12 peças a partir de C; `hat` = [fechado, aberto] */
  kit?: { pads: string[]; hat: [number, number] };
};
const flat: Eq = { body: 0, mud: 0, pres: 0, air: 0 };
const E = (body: number, mud: number, pres: number, air: number): Eq => ({ body, mud, pres, air });
export const INSTRUMENTS: Record<string, Instrument> = {
  headroom: { name: 'Headroom Grand', group: 'Pianos', release: 'piano', dyn: 23, eq: E(2, -1, 3, 7), gain: 1, resonance: true, color: 1 },
  'headroom-sala': { name: 'Headroom ambiente', group: 'Pianos', release: 'piano', dyn: 22, eq: E(4.5, 0, 2.5, 6), gain: 1, resonance: true, color: 0.9 },
  salamander: { name: 'Concert C5', group: 'Pianos', release: 'piano', dyn: 24, eq: E(2, -1, 2.5, 8.5), gain: 1, resonance: true, color: 1 },
  steinway: { name: 'Concert B', group: 'Pianos', release: 'piano', dyn: 24, eq: E(2.5, -1, 4, 9.5), gain: 1, resonance: true, color: 0.6 },
  vertical: { name: 'Upright', group: 'Pianos', release: 'piano', dyn: 22, eq: E(4, -1, 4, 9), gain: 1, resonance: true, color: 0.4 },
  cp80: { name: 'CP-80', group: 'Pianos', release: 0.35, dyn: 22, eq: E(1, -2, 3, 5), gain: 1.6, color: 0.6 },
  rhodes: { name: 'Rhodes', group: 'E. Pianos', release: 0.4, dyn: 22, eq: E(5, 0, 7.5, 9), gain: 1.2, color: 0.8 },
  wurlitzer: { name: 'Wurlitzer', group: 'E. Pianos', release: 0.25, dyn: 20, eq: E(4.5, 0, 6, 10), gain: 1, color: 0.8 },
  dx: { name: 'DX Piano', group: 'E. Pianos', release: 0.45, dyn: 20, eq: E(1.5, 0, 0.5, 1), gain: 1, color: 0.6 },
  pianet: { name: 'Pianet T', group: 'E. Pianos', release: 0.12, dyn: 20, eq: E(1, 0, 8, 10), gain: 1.1, color: 0.8 },
  'orgao-louvor': { name: 'B3 Louvor', group: 'Órgãos', release: 0.09, dyn: 0, eq: E(1, 1, 1, 1), gain: 0.46, color: 0 },
  'orgao-gospel': { name: 'B3 Gospel', group: 'Órgãos', release: 0.08, dyn: 0, eq: E(1.5, 0.5, 1.5, 2), gain: 0.37, color: 0 },
  'orgao-cheio': { name: 'B3 Full', group: 'Órgãos', release: 0.09, dyn: 0, eq: E(1, 0, 0, 2), gain: 0.44, color: 0 },
  'orgao-tubos': { name: 'Pipe Organ', group: 'Órgãos', release: 0.9, dyn: 0, eq: E(3, 0, 0, 2), gain: 0.42, color: 0 },
  'orgao-flautas': { name: 'Pipe Flutes', group: 'Órgãos', release: 0.9, dyn: 0, eq: E(0, -2, 5, 8), gain: 0.5, color: 0 },
  cordas: { name: 'String Section', group: 'Strings', release: 1.1, dyn: 14, eq: E(1, -1, 1, 3), gain: 0.62, color: 0 },
  'cordas-analogicas': { name: 'Analog Strings', group: 'Strings', release: 1.4, dyn: 10, eq: flat, gain: 0.22, color: 0 },
  harpa: { name: 'Harp', group: 'Strings', release: 1.8, dyn: 22, eq: E(0, -3, 2, 5), gain: 1.2, color: 0 },
  flauta: { name: 'Flute', group: 'Sopros', release: 0.25, dyn: 12, eq: E(0, 0, 0, 2), gain: 0.6, color: 0 },
  'metais-naipe': { name: 'Brass Section', group: 'Sopros', release: 0.22, dyn: 14, eq: E(3, 0, 0, 1), gain: 1.15, color: 0.9 },
  'pad-analogico': { name: 'Analog Pad', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.2, color: 0 },
  'pad-pwm': { name: 'PWM Pad', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.185, color: 0 },
  'pad-piano': { name: 'Frozen Piano', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.45, color: 0 },
  'pad-cordas': { name: 'Frozen Strings', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.55, color: 0 },
  'pad-shimmer': { name: 'Shimmer Pad', group: 'Pads', release: 3.8, dyn: 8, eq: flat, gain: 0.45, color: 0 },
  'pad-vozes': { name: 'Air Voices', group: 'Pads', release: 3.4, dyn: 8, eq: flat, gain: 0.55, color: 0 },
  'lead-gospel': { name: 'Soul Lead', group: 'Leads', release: 0.2, dyn: 10, eq: E(3, 0, 0.5, 0), gain: 0.3, color: 0 },
  'lead-fusion': { name: 'Fusion Lead', group: 'Leads', release: 0.2, dyn: 10, eq: E(3, 0, 0.5, 0), gain: 0.385, color: 0 },
  'lead-talk': { name: 'Talk Lead', group: 'Leads', release: 0.2, dyn: 9, eq: flat, gain: 0.3, color: 0 },
  'lead-rock': { name: 'Rock Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.34, color: 0 },
  'lead-quadrada': { name: 'Square Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.25, color: 0 },
  'lead-assobio': { name: 'Whistle Lead', group: 'Leads', release: 0.2, dyn: 8, eq: flat, gain: 0.42, color: 0 },
  'lead-super': { name: 'Supersaw', group: 'Leads', release: 0.4, dyn: 12, eq: flat, gain: 0.215, color: 0 },
  metais: { name: 'Synth Brass', group: 'Synths', release: 0.3, dyn: 14, eq: flat, gain: 0.25, color: 0 },
  pluck: { name: 'Pluck', group: 'Synths', release: 0.8, dyn: 16, eq: flat, gain: 0.8, color: 0 },
  baixo: { name: 'Electric Bass', group: 'Baixo e guitarra', release: 0.09, dyn: 14, eq: E(3.5, -3, 7.5, 4.5), gain: 1.4, color: 0.8, low: true },
  'baixo-acustico': { name: 'Upright Bass', group: 'Baixo e guitarra', release: 0.12, dyn: 14, eq: E(-1, -2, 7, 7), gain: 1.75, color: 0.8, low: true },
  'baixo-synth': { name: 'Synth Bass', group: 'Baixo e guitarra', release: 0.12, dyn: 12, eq: flat, gain: 0.72, color: 0, low: true },
  guitarra: { name: 'Electric Guitar', group: 'Baixo e guitarra', release: 0.1, dyn: 16, eq: E(3, 0, 1.5, 0), gain: 0.85, color: 0.9, cab: true, strum: 0.009 },
  violao: { name: 'Acoustic Guitar', group: 'Baixo e guitarra', release: 0.16, dyn: 18, eq: E(8, 1, -1, 0), gain: 1.8, color: 0.9, strum: 0.012 },
  'bateria-louvor': { name: 'Worship Kit', group: 'Bateria', release: 1, dyn: 26, eq: flat, gain: 1, color: 0, kit: { pads: ['Kick', 'Cross-stick', 'Snare', 'Claps', 'Floor tom', 'Tom 2', 'Tom 1', 'Hi-hat', 'Hat aberto', 'Ride', 'Crash', 'Swell'], hat: [7, 8] } },
  'bateria-suave': { name: 'Mallet Kit', group: 'Bateria', release: 1, dyn: 24, eq: flat, gain: 1, color: 0, kit: { pads: ['Kick macio', 'Cross-stick', 'Vassourinha', 'Pandeirola', 'Surdo feltro', 'Tom 2 feltro', 'Tom 1 feltro', 'Shaker 1', 'Shaker 2', 'Prato feltro', 'Carrilhão', 'Swell longo'], hat: [-1, -1] } },
  'bateria-eletronica': { name: 'Electronic Kit', group: 'Bateria', release: 1, dyn: 20, eq: flat, gain: 1, color: 0, kit: { pads: ['Kick', 'Sub drop', 'Snare', 'Clap', 'Snap', 'Tom grave', 'Tom agudo', 'Hi-hat', 'Hat aberto', 'Impacto', 'Riser', 'Reverse'], hat: [7, 8] } },
  vibrafone: { name: 'Vibraphone', group: 'Sinos e mallets', release: 0.9, dyn: 20, eq: flat, gain: 1.15, color: 0.9 },
  marimba: { name: 'Marimba', group: 'Sinos e mallets', release: 0.9, dyn: 20, eq: flat, gain: 1.35, color: 0.9 },
  sinos: { name: 'Bells', group: 'Sinos e mallets', release: 2.2, dyn: 18, eq: E(-3, -1, 0, 0), gain: 0.9, color: 0.9 },
  tubulares: { name: 'Tubular Bells', group: 'Sinos e mallets', release: 2.6, dyn: 18, eq: flat, gain: 1, color: 0.8 },
};
export const GROUPS = ['Pianos', 'E. Pianos', 'Órgãos', 'Strings', 'Sopros', 'Pads', 'Leads', 'Synths', 'Baixo e guitarra', 'Sinos e mallets', 'Bateria'] as const;
/** famílias que acompanham o bend; piano, órgão, sino e bateria ficam firmes */
const BENDS = new Set<string>(['Strings', 'Sopros', 'Pads', 'Leads', 'Synths', 'Baixo e guitarra']);
export const canBend = (id: string): boolean => BENDS.has(INSTRUMENTS[id]?.group);
/**
 * Sustain automático: quanto do tempo escolhido vale para cada família. Fora da lista a nota para ao soltar a tecla:
 * órgão, solo e bateria perdem o desenho se ficarem soando, e baixo embola.
 */
const SUSTAINS: Partial<Record<Instrument['group'], number>> = { Pianos: 1, 'E. Pianos': 1, Strings: 1, Pads: 1, 'Sinos e mallets': 1, 'Baixo e guitarra': 0.8, Synths: 0.7, Sopros: 0.5 };
export type SusLen = 'curto' | 'medio' | 'longo';
/** segundos até sumir (-80 dB); o ouvido perde a nota por volta da metade */
export const SUS_SEC: Record<SusLen, number> = { curto: 1.7, medio: 2.8, longo: 4.4 };
/** cauda da nota solta sem pedal, em segundos; 0 = este som não usa. O grave some antes, para o acorde seguinte não embolar. */
export function autoSustain(id: string, note: number, sec: number): number {
  const d = INSTRUMENTS[id], k = d && !d.low ? SUSTAINS[d.group] ?? 0 : 0;
  return sec * k * (0.6 + 0.4 * Math.min(1, Math.max(0, (note - 36) / 24)));
}
export const KITS = Object.keys(INSTRUMENTS).filter((i) => INSTRUMENTS[i].kit);
