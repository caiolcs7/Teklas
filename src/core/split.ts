import { defaultLayer, LAYER_COLORS } from './preset';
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

export function clearSplits(p: Preset): Preset {
  const q: Preset = structuredClone(p);
  q.zones = [];
  q.layers.forEach((l) => (l.zoneId = null));
  return q;
}
