import { INSTRUMENTS } from './instruments';
import { defaultFx, defaultLayer, defaultPreset } from './preset';
import { clearSplits, dropMute } from './split';
import type { FxKey, Preset } from './types';

/** Preset em criação: tudo o que se mexe já soa, mas só entra na lista quando é salvo. */
export const DRAFT = 'rascunho';
/** `edit`: id do preset seu que está sendo refeito; vazio num preset novo */
export type Draft = { p: Preset; edit: string; step: string };

/** do zero: uma camada muda guarda o lugar do primeiro som */
export function blank(): Preset { const p = defaultPreset(); return { ...p, id: DRAFT, name: '', layers: [{ ...defaultLayer(0), instrument: 'headroom', enabled: false, volume: 0 }] }; }
export const isBlank = (p: Preset): boolean => p.layers.every((l) => !l.enabled && l.volume === 0);
/** cópia de um preset pronto, para continuar dali */
export const copyOf = (p: Preset): Preset => ({ ...structuredClone(p), id: DRAFT, name: '' });

/** toca no som: entra na soma; tocar de novo tira. Quatro é o limite */
export function toggleSound(p: Preset, instrument: string): Preset {
  const q: Preset = structuredClone(p);
  if (isBlank(q)) return { ...clearSplits(q), layers: [{ ...defaultLayer(0), instrument }] };
  const at = q.layers.findIndex((l) => l.instrument === instrument); if (at >= 0) return dropSound(q, at);
  if (q.layers.length > 3) return q;
  const l = defaultLayer(Math.max(...q.layers.map((x) => x.id)) + 1); q.layers.push({ ...l, instrument, volume: 0.6, zoneId: q.layers[0].zoneId });
  return q;
}
export function dropSound(p: Preset, i: number): Preset {
  if (p.layers.length < 2) return { ...clearSplits(p), layers: blank().layers };
  const q = { ...p, layers: p.layers.filter((_, j) => j !== i) }; return q.layers.length < 2 ? clearSplits(q) : dropMute(q);
}

/** o mesmo som sem o que o passo acrescentou, para comparar */
export function without(p: Preset, what: 'eq' | 'fx' | 'space'): Preset {
  const q: Preset = structuredClone(p), d = defaultFx();
  for (const l of q.layers) {
    if (what === 'eq') l.fx.eq = d.eq; else if (what === 'space') l.fx = { ...l.fx, reverb: 0, delay: 0 };
    else for (const k of ['comp', 'wah', 'drive', 'phaser', 'chorus', 'tape', 'tremolo', 'rotary', 'pump'] as FxKey[]) l.fx[k].on = false;
  }
  return q;
}
/** nome sugerido: os sons que ele soma */
export const nameFor = (p: Preset): string => (isBlank(p) ? '' : [...new Set(p.layers.filter((l) => l.enabled || p.layers.length < 2).map((l) => INSTRUMENTS[l.instrument]?.name ?? ''))].slice(0, 2).join(' + '));
