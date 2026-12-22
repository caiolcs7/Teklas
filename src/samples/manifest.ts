/**
 * Um sample na linha do tempo completa. A cabeça (início) fica sempre na memória;
 * a cauda chega sob demanda. Entre tailStart e headFrames as duas se sobrepõem (crossfade).
 */
export type SampleRef = {
  id: string;
  root: number;
  velLow: number;
  velHigh: number;
  tune?: number; // cents
  /** calibração: ganho por canal e atraso do canal direito em frames (alinha os microfones; mono sem cancelamento) */
  gl?: number; gr?: number; lag?: number;
  /** nivelamento entre teclas: começo real da nota (frames a pular), correção de brilho e de sustentação em dB */
  on?: number; hs?: number; su?: number;
  /** laço de sustentação em frames (pode ser fracionário fora de 48 kHz) */
  loop?: [number, number];
  rate: number;
  head: Int16Array[]; // [L, R]
  headFrames: number;
  tailStart: number;
  totalFrames: number;
  tail?: Int16Array[] | null;
  tailPending?: boolean;
  /** vozes tocando este sample agora (a cauda não pode ser descartada enquanto > 0) */
  users?: number;
};

export type ManifestEntry = {
  id: string; root: number; velLow: number; velHigh: number; tune: number;
  gl?: number; gr?: number; lag?: number; on?: number; hs?: number; su?: number;
  loop?: [number, number]; mono?: boolean;
  head: string; tail: string | null; headFrames: number; tailStart: number; totalFrames: number;
  /** resto da cauda, depois dos primeiros segundos (null se a cauda é curta) */
  tail2?: string | null; tail2Start?: number;
};
export type Extra = { id: string; file: string; root: number; gain?: number };
export type Quality = 'alta' | 'leve';
export type Manifest = {
  version: string; instrument: string; credit: string;
  sets: Record<Quality, ManifestEntry[]>;
  release: Extra[]; pedal: Extra[];
};

/** Sample inteiro na memória (sem cauda). */
export function staticSample(id: string, root: number, data: Int16Array[], rate: number): SampleRef {
  const n = data[0]?.length ?? 0;
  return { id, root, velLow: 1, velHigh: 127, rate, head: data, headFrames: n, tailStart: n, totalFrames: n, tail: null };
}

/** Camada de velocity que contém `vel` (ou a mais próxima) e, nela, a raiz mais próxima da nota. */
export function pickSample(samples: SampleRef[], note: number, vel: number, turn = 0): SampleRef {
  let best = samples[0], bv = Infinity, bn = Infinity, same = 0;
  for (const s of samples) {
    const dv = vel < s.velLow ? s.velLow - vel : vel > s.velHigh ? vel - s.velHigh : 0;
    const dn = Math.abs(s.root - note);
    if (dv < bv || (dv === bv && dn < bn)) { best = s; bv = dv; bn = dn; same = 1; } else if (dv === bv && dn === bn && s.root === best.root) same++;
  }
  // variações gravadas da mesma nota se alternam
  if (turn && same > 1) { let k = turn % same; for (const s of samples) if (s.root === best.root && s.velLow === best.velLow && s.velHigh === best.velHigh && k-- === 0) return s; }
  return best;
}
