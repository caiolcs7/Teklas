import { defaultFx, defaultLayer, LAYER_COLORS } from './preset';
import type { Preset } from './types';

const LOW = 36, HIGH = 96;

/**
 * Divide o teclado em `note` (primeira nota da zona de cima).
 * A zona de cima mantém a camada que já tinha; a de baixo ganha uma camada (nova se faltar).
 */
export function addSplit(p: Preset, note: number): Preset {
  const q: Preset = structuredClone(p);
  if (q.zones.length >= 4) return q;
  if (!q.zones.length) {
    if (note <= LOW || note > HIGH) return q;
    q.zones = [{ id: 0, low: LOW, high: HIGH, color: LAYER_COLORS[0] }];
    q.layers.forEach((l) => (l.zoneId = 0));
  }
  const z = q.zones.find((z) => note > z.low && note <= z.high);
  if (!z) return q;
  const id = Math.max(...q.zones.map((x) => x.id)) + 1;
  const lower = { id, low: z.low, high: note - 1, color: LAYER_COLORS[q.zones.length % 4] };
  z.low = note;
  q.zones.push(lower);
  q.zones.sort((a, b) => a.low - b.low);
  let layer = q.layers.find((l) => l.zoneId === null);
  if (!layer && q.layers.length < 4) {
    layer = defaultLayer(Math.max(...q.layers.map((l) => l.id)) + 1);
    q.layers.push(layer);
  }
  if (layer) layer.zoneId = id;
  return q;
}

/** contrabaixo na mão esquerda (abaixo do dó central) e o som atual na direita */
export function bassLeft(p: Preset): Preset {
  const q: Preset = structuredClone(p); if (q.zones.length || q.layers.length > 3) return q;
  const l = defaultLayer(Math.max(...q.layers.map((x) => x.id)) + 1), f = defaultFx();
  q.zones = [{ id: 0, low: LOW, high: 59, color: LAYER_COLORS[0] }, { id: 1, low: 60, high: HIGH, color: LAYER_COLORS[1] }];
  q.layers = [...q.layers.map((x) => ({ ...x, zoneId: 1 })), { ...l, instrument: 'baixo', volume: 0.8, octave: -1, zoneId: 0, fx: { ...f, comp: { ...f.comp, on: true, amount: 0.6 }, reverb: 0 } }];
  return q;
}

export function clearSplits(p: Preset): Preset {
  const q: Preset = structuredClone(p);
  q.zones = [];
  q.layers.forEach((l) => (l.zoneId = null));
  return q;
}

/** primeiras teclas de cada divisa entre zonas, da esquerda para a direita */
export const cuts = (p: Preset): number[] => [...p.zones].sort((a, b) => a.low - b.low).slice(1).map((z) => z.low);
/** arrasta a divisa `i` até a tecla `note`; cada lado fica com pelo menos uma tecla */
export function moveCut(p: Preset, i: number, note: number): Preset {
  const q: Preset = structuredClone(p), z = q.zones.sort((a, b) => a.low - b.low), a = z[i], b = z[i + 1]; if (!a || !b) return q;
  const n = Math.max(a.low + 1, Math.min(b.high, Math.round(note))); a.high = n - 1; b.low = n; return q;
}
/** um som em cada mão: o segundo som vai para a esquerda, os outros ficam na direita */
export function splitHands(p: Preset): Preset {
  const q: Preset = structuredClone(p); if (q.zones.length || q.layers.length < 2) return q;
  q.zones = [{ id: 0, low: LOW, high: 59, color: LAYER_COLORS[0] }, { id: 1, low: 60, high: HIGH, color: LAYER_COLORS[1] }];
  q.layers.forEach((l, i) => (l.zoneId = i === 1 ? 0 : 1)); return q;
}
/** zona que ficou sem som some, e a vizinha ocupa o lugar: tirar um som nunca deixa parte do teclado muda */
export function dropMute(p: Preset): Preset {
  if (p.layers.some((l) => l.zoneId === null)) return p; const q: Preset = structuredClone(p), z = q.zones.sort((a, b) => a.low - b.low);
  for (let i = 0; i < z.length && z.length > 1; ) { if (q.layers.some((l) => l.zoneId === z[i].id)) { i++; continue; } const [x] = z.splice(i, 1); if (i) z[i - 1].high = x.high; else z[0].low = x.low; }
  return z.length < 2 ? clearSplits(q) : q;
}
