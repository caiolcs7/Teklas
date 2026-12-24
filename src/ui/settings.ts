import type { Eq, SusLen } from '../core/instruments';
import { AUX_DEF, type Out } from '../audio/output';
import type { Quality } from '../samples/manifest';
import type { Draft } from '../core/draft';
import { validatePreset } from '../core/preset';
import { emptySet, type Setlist } from '../core/setlist';

export type Settings = { quality: 'auto' | Quality; lowLatency: boolean; precise: boolean; mono: boolean; /** mixagem para tocar com banda */ band: boolean; /** sustain automático, para tocar sem pedal */ sus: boolean; susLen: SusLen; /** mostra tudo; desligado, só o que se usa sempre */ full: boolean; /** por onde o som sai */ out: Out; /** nível no cabo, 0 a 1 */ aux: number; /** versão dos ajustes */ rev: number };
const KEY = 'teklas:settings';
const DEF: Settings = { quality: 'auto', lowLatency: true, precise: false, mono: false, band: false, sus: false, susLen: 'medio', full: false, out: 'line', aux: AUX_DEF, rev: 1 };

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // antes da revisão 1, falhas soltas desligavam o atraso mínimo para sempre e sem aviso: começa de novo
    return { ...DEF, ...s, ...(s.rev ? {} : { lowLatency: true, rev: 1 }) };
  } catch { return { ...DEF }; }
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento */ }
}

/** repertório e favoritos */
export function loadSet(): Setlist { try { const s = JSON.parse(localStorage.getItem('teklas:set') ?? ''); return { ids: s.ids.filter((x: unknown) => typeof x === 'string'), pos: Number.isInteger(s.pos) ? s.pos : -1 }; } catch { return emptySet(); } }
export function saveSet(s: Setlist): void { try { localStorage.setItem('teklas:set', JSON.stringify(s)); } catch { /* sem armazenamento */ } }
export function loadFavs(): string[] { try { const f = JSON.parse(localStorage.getItem('teklas:favs') ?? '[]'); return Array.isArray(f) ? f.filter((x) => typeof x === 'string') : []; } catch { return []; } }
export function saveFavs(f: string[]): void { try { localStorage.setItem('teklas:favs', JSON.stringify(f)); } catch { /* sem armazenamento */ } }

/** preset em criação: fica guardado se você sair no meio */
export function loadDraft(): Draft | null { try { const d = JSON.parse(localStorage.getItem('teklas:draft') ?? 'null'); return d ? { p: validatePreset(d.p), edit: typeof d.edit === 'string' ? d.edit : '', step: typeof d.step === 'string' ? d.step : 'pick' } : null; } catch { return null; } }
export function saveDraft(d: Draft | null): void { try { if (d) localStorage.setItem('teklas:draft', JSON.stringify(d)); else localStorage.removeItem('teklas:draft'); } catch { /* sem armazenamento */ } }

export type PadCfg = { sound: string; vol: number; tone: number; reverb: number; fade: number; use: PadUse };
/** lugar do pad na mixagem: sozinho, com a banda, ou por baixo da fala */
export type PadUse = 'full' | 'band' | 'speech';
export const PAD_USES: [PadUse, string][] = [['full', 'Sozinho'], ['band', 'Com banda'], ['speech', 'Pregação']];
export const PAD_EQ: Record<PadUse, Eq> = {
  full: { body: 0, mud: 0, pres: 0, air: 0 },
  band: { body: -13, mud: -4, pres: 1.5, air: 3 }, // abre espaço para baixo e bumbo
  speech: { body: 1, mud: -2, pres: -8, air: -5 }, // livra a região que faz a fala ser entendida
};
export const PAD_SOUNDS: [string, string][] = [['warm', 'Warm'], ['shimmer', 'Shimmer'], ['strings', 'Strings'], ['piano', 'Piano'], ['air', 'Air'], ['guitar', 'Guitar'], ['foundation', 'Foundation']];
export function loadPads(): PadCfg { const d: PadCfg = { sound: 'warm', vol: 0.65, tone: 0, reverb: 0.2, fade: 3, use: 'full' }; try { return { ...d, ...JSON.parse(localStorage.getItem('teklas:pads') ?? '{}') }; } catch { return d; } }
export function savePads(p: PadCfg): void { try { localStorage.setItem('teklas:pads', JSON.stringify(p)); } catch { /* sem armazenamento */ } }

export type DrumCfg = { kit: string; vol: number; reverb: number; keys: boolean; /** volume de cada peça, por kit */ levels: Record<string, number[]> };
export function loadDrums(): DrumCfg { const d: DrumCfg = { kit: 'bateria-louvor', vol: 0.8, reverb: 0.15, keys: false, levels: {} }; try { return { ...d, ...JSON.parse(localStorage.getItem('teklas:drums') ?? '{}') }; } catch { return d; } }
export function saveDrums(p: DrumCfg): void { try { localStorage.setItem('teklas:drums', JSON.stringify(p)); } catch { /* sem armazenamento */ } }
