import type { MidiEvent, Preset } from './types';
import { applyCurve } from './velocity';

export type Target = { layerId: number; note: number; velocity: number };

export function parseMidi(d: Uint8Array): MidiEvent | null {
  const s = d[0] & 0xf0;
  if (s === 0x90) return d[2] > 0 ? { type: 'noteon', note: d[1], vel: d[2] } : { type: 'noteoff', note: d[1] };
  if (s === 0x80) return { type: 'noteoff', note: d[1] };
  if (s === 0xb0) return { type: 'cc', cc: d[1], value: d[2] };
  if (s === 0xe0) return { type: 'bend', value: Math.max(-1, ((d[1] | (d[2] << 7)) - 8192) / 8191) };
  if (s === 0xc0) return { type: 'pc', program: d[1] };
  return null;
}

/** Zona e faixa de velocity usam a nota e a velocity tocadas (antes de transposições e curva). */
export function route(p: Preset, note: number, velocity: number, arp?: boolean): Target[] {
  const vel = applyCurve(velocity, p.velocityCurve);
  const out: Target[] = [];
  for (const l of p.layers) {
    if (arp !== undefined && l.arp !== arp) continue; // arpejador: só as camadas dele, ou só as outras
    if (!l.enabled || vel < l.velMin || vel > l.velMax) continue;
    if (l.zoneId !== null && !arp) {
      const z = p.zones.find((z) => z.id === l.zoneId);
      if (z && (note < z.low || note > z.high)) continue;
    }
    const n = note + l.octave * 12 + l.transpose + p.globalTranspose;
    if (n < 0 || n > 127) continue;
    out.push({ layerId: l.id, note: n, velocity: vel });
  }
  return out;
}
