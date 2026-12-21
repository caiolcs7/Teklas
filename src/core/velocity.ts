import type { VelocityCurve } from './types';

const EXP: Record<Exclude<VelocityCurve, 'fixed'>, number> = { soft: 0.6, normal: 1, hard: 1.6 };

export function applyCurve(vel: number, curve: VelocityCurve): number {
  if (curve === 'fixed') return 100;
  const x = Math.min(127, Math.max(1, vel)) / 127;
  return Math.min(127, Math.max(1, Math.round(127 * x ** EXP[curve])));
}

/** -40 dB·(1 - v/127)² em ganho linear. */
export function velToGain(vel: number): number {
  const x = 1 - Math.min(127, Math.max(1, vel)) / 127;
  return 10 ** ((-40 * x * x) / 20);
}

/** Ganho de amplitude do SFZ (amp_veltrack): (1 - track) + track·(vel/127)². */
export function sfzVelGain(vel: number, track: number): number {
  const x = Math.min(127, Math.max(1, vel)) / 127;
  return 1 - track + track * x * x;
}
