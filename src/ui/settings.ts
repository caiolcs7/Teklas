import type { Quality } from '../samples/manifest';

export type Settings = { quality: 'auto' | Quality; lowLatency: boolean; precise: boolean; mono: boolean };
const KEY = 'teklas:settings';
const DEF: Settings = { quality: 'auto', lowLatency: true, precise: false, mono: false };

export function loadSettings(): Settings {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEF }; }
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento */ }
}

export type PadCfg = { sound: string; vol: number; tone: number; reverb: number; fade: number };
export const PAD_SOUNDS: [string, string][] = [['warm', 'Warm'], ['shimmer', 'Shimmer'], ['strings', 'Strings'], ['piano', 'Piano'], ['air', 'Air']];
export function loadPads(): PadCfg { const d: PadCfg = { sound: 'warm', vol: 0.65, tone: 0, reverb: 0.2, fade: 3 }; try { return { ...d, ...JSON.parse(localStorage.getItem('teklas:pads') ?? '{}') }; } catch { return d; } }
export function savePads(p: PadCfg): void { try { localStorage.setItem('teklas:pads', JSON.stringify(p)); } catch { /* sem armazenamento */ } }
