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
