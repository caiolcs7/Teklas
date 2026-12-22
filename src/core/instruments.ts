export type Eq = { body: number; mud: number; pres: number; air: number };
export type Instrument = {
  name: string; group: 'Pianos' | 'Elétricos' | 'Órgãos' | 'Cordas' | 'Pads' | 'Synths';
  /** abafador de piano: release por tecla e agudos livres; senão, release fixo em segundos */
  release: 'piano' | number;
  /** faixa de dinâmica em dB (0 = volume não depende da força) */
  dyn: number;
  eq: Eq; gain: number; resonance?: boolean;
  /** quanto a força muda a cor (escolha da camada gravada) */
  color: number;
};
const flat: Eq = { body: 0, mud: 0, pres: 0, air: 0 };
export const INSTRUMENTS: Record<string, Instrument> = {
  salamander: { name: 'Piano de cauda C5', group: 'Pianos', release: 'piano', dyn: 24, eq: { body: 0, mud: -2.5, pres: 2.5, air: 8 }, gain: 1, resonance: true, color: 1 },
  steinway: { name: 'Piano de cauda B', group: 'Pianos', release: 'piano', dyn: 24, eq: { body: 0, mud: -3, pres: 5, air: 11 }, gain: 1, resonance: true, color: 0.6 },
  vertical: { name: 'Piano vertical', group: 'Pianos', release: 'piano', dyn: 22, eq: { body: 0, mud: -4, pres: 5, air: 11 }, gain: 1, resonance: true, color: 0.4 },
  cp80: { name: 'Piano elétrico de cauda', group: 'Pianos', release: 0.35, dyn: 22, eq: { body: -3, mud: -5, pres: 3, air: 6 }, gain: 1, color: 0.6 },
  rhodes: { name: 'Rhodes', group: 'Elétricos', release: 0.4, dyn: 22, eq: { body: -1, mud: -4, pres: 6, air: 9 }, gain: 1, color: 0.5 },
  wurlitzer: { name: 'Wurlitzer', group: 'Elétricos', release: 0.25, dyn: 20, eq: { body: 0, mud: -2, pres: 5, air: 8 }, gain: 1, color: 0.5 },
  dx: { name: 'DX piano', group: 'Elétricos', release: 0.45, dyn: 20, eq: { body: 1, mud: 0, pres: 0, air: -1 }, gain: 1, color: 0.6 },
  'orgao-louvor': { name: 'Órgão louvor', group: 'Órgãos', release: 0.09, dyn: 0, eq: flat, gain: 0.46, color: 0 },
  'orgao-gospel': { name: 'Órgão gospel', group: 'Órgãos', release: 0.08, dyn: 0, eq: flat, gain: 0.5, color: 0 },
  'orgao-cheio': { name: 'Órgão cheio', group: 'Órgãos', release: 0.09, dyn: 0, eq: flat, gain: 0.44, color: 0 },
  'orgao-tubos': { name: 'Órgão de tubos', group: 'Órgãos', release: 0.9, dyn: 0, eq: { body: 2, mud: 0, pres: 0, air: 1 }, gain: 0.42, color: 0 },
  'orgao-flautas': { name: 'Órgão de flautas', group: 'Órgãos', release: 0.9, dyn: 0, eq: flat, gain: 0.5, color: 0 },
  cordas: { name: 'Naipe de cordas', group: 'Cordas', release: 1.1, dyn: 14, eq: { body: 0, mud: -2, pres: 0, air: 1.5 }, gain: 0.62, color: 0 },
  'cordas-analogicas': { name: 'Cordas analógicas', group: 'Cordas', release: 1.4, dyn: 10, eq: flat, gain: 0.55, color: 0 },
  harpa: { name: 'Harpa', group: 'Cordas', release: 1.8, dyn: 22, eq: { body: 0, mud: -4, pres: 1, air: 4 }, gain: 1.2, color: 0 },
  'pad-quente': { name: 'Pad quente', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.58, color: 0 },
  'pad-ceu': { name: 'Pad céu', group: 'Pads', release: 3.2, dyn: 8, eq: flat, gain: 0.52, color: 0 },
  'pad-coral': { name: 'Pad coral', group: 'Pads', release: 2.6, dyn: 8, eq: flat, gain: 0.56, color: 0 },
  'pad-cristal': { name: 'Pad cristal', group: 'Pads', release: 3.2, dyn: 8, eq: flat, gain: 0.52, color: 0 },
  'pad-profundo': { name: 'Pad profundo', group: 'Pads', release: 3, dyn: 6, eq: flat, gain: 0.58, color: 0 },
  metais: { name: 'Metais synth', group: 'Synths', release: 0.3, dyn: 14, eq: flat, gain: 0.62, color: 0 },
  solo: { name: 'Solo synth', group: 'Synths', release: 0.25, dyn: 10, eq: flat, gain: 0.58, color: 0 },
  pluck: { name: 'Pluck', group: 'Synths', release: 0.8, dyn: 18, eq: flat, gain: 1, color: 0 },
  sinos: { name: 'Sinos', group: 'Synths', release: 2.4, dyn: 20, eq: flat, gain: 0.85, color: 0 },
  'baixo-synth': { name: 'Baixo synth', group: 'Synths', release: 0.12, dyn: 14, eq: flat, gain: 0.62, color: 0 },
};
