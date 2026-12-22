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

/**
 * Dinâmica do palco: `range` dB contínuos entre o toque mais leve e o mais forte. As camadas entram com
 * nível calibrado (só o timbre muda), então não há degrau de volume ao cruzar de uma para outra.
 */
export function stageVelGain(vel: number, range = 24): number {
  const x = 1 - Math.min(127, Math.max(1, vel)) / 127;
  return 10 ** ((-range * x ** 1.1) / 20);
}
