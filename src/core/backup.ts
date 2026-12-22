import { validatePreset } from './preset';
import type { Preset } from './types';

/** O que você montou no app, num arquivo só: presets, repertório, favoritos e ajustes (as chaves do localStorage). */
export type Backup = { app: 'teklas'; v: 1; presets: Preset[]; local: Record<string, string> };
export const LOCAL_KEYS = ['teklas:settings', 'teklas:pads', 'teklas:drums', 'teklas:set', 'teklas:favs'];

export const makeBackup = (presets: Preset[], get: (k: string) => string | null): Backup =>
  ({ app: 'teklas', v: 1, presets, local: Object.fromEntries(LOCAL_KEYS.flatMap((k) => { const v = get(k); return v === null ? [] : [[k, v]]; })) });

/** Lê um arquivo de backup. Presets inválidos ficam de fora; arquivo de outro programa é recusado. */
export function readBackup(text: string): Backup {
  let x: Partial<Backup>; try { x = JSON.parse(text); } catch { throw new Error('Este arquivo não é um backup do Teklas.'); }
  if (x?.app !== 'teklas' || !Array.isArray(x.presets)) throw new Error('Este arquivo não é um backup do Teklas.');
  const presets = x.presets.flatMap((p) => { try { return [validatePreset(p)]; } catch { return []; } }), local: Record<string, string> = {};
  for (const k of LOCAL_KEYS) { const v = (x.local as Record<string, unknown> | undefined)?.[k]; if (typeof v !== 'string') continue; try { JSON.parse(v); local[k] = v; } catch { /* trecho danificado: fica o atual */ } }
  return { app: 'teklas', v: 1, presets, local };
}
