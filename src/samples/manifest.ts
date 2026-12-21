export type SampleRef = {
  id: string;
  root: number;
  velLow: number;
  velHigh: number;
  data: Int16Array[]; // [L, R]
  rate: number;
  tune?: number; // cents
};

export type ManifestEntry = { id: string; file: string; root: number; velLow: number; velHigh: number; tune: number };
export type Quality = 'alta' | 'leve';
export type Manifest = { version: string; instrument: string; credit: string; sets: Record<Quality, ManifestEntry[]> };

/** Camada de velocity que contém `vel` (ou a mais próxima) e, nela, a raiz mais próxima da nota. */
export function pickSample(samples: SampleRef[], note: number, vel: number): SampleRef {
  let best = samples[0], bv = Infinity, bn = Infinity;
  for (const s of samples) {
    const dv = vel < s.velLow ? s.velLow - vel : vel > s.velHigh ? vel - s.velHigh : 0;
    const dn = Math.abs(s.root - note);
    if (dv < bv || (dv === bv && dn < bn)) { best = s; bv = dv; bn = dn; }
  }
  return best;
}
