import type { EqCfg } from './types';

/** Padrões e limites do EQ. `cut` e `top` nos extremos ficam desligados. */
export const EQ0 = { lowF: 180, midF: 900, highF: 5000, q: 0.7, cut: 20, top: 20000 } as const;
export type EqFree = keyof typeof EQ0;
export const EQ_RANGE: Record<EqFree, readonly [number, number]> = { lowF: [40, 500], midF: [150, 6000], highF: [1500, 14000], q: [0.3, 4], cut: [20, 500], top: [1500, 20000] };
const FREE = Object.keys(EQ0) as EqFree[];

export const eqVal = (e: EqCfg, k: EqFree): number => e[k] ?? EQ0[k];
/** guarda só o que saiu do padrão, dentro da faixa: preset que não usa o EQ completo continua igual ao que era */
export function tidyEq(base: EqCfg, x: unknown): EqCfg {
  const o = (x ?? {}) as Partial<EqCfg>, out: EqCfg = { low: base.low, mid: base.mid, high: base.high };
  for (const k of FREE) { const v = o[k]; if (typeof v !== 'number' || !Number.isFinite(v)) continue; const [a, b] = EQ_RANGE[k], n = Math.min(b, Math.max(a, v)); if (n !== EQ0[k]) out[k] = n; }
  return out;
}
export const flatEq = (e: EqCfg): boolean => !e.low && !e.mid && !e.high && eqVal(e, 'cut') === EQ0.cut && eqVal(e, 'top') === EQ0.top;

/** pontos de partida, para quem não quer mexer na curva */
export const EQ_SETS: { name: string; eq: EqCfg }[] = [
  { name: 'Neutro', eq: { low: 0, mid: 0, high: 0 } },
  { name: 'Encorpado', eq: { low: 3.5, mid: -1.5, high: 0.5, lowF: 160 } },
  { name: 'Brilhante', eq: { low: -1, mid: -1, high: 4.5, highF: 6000 } },
  { name: 'Macio', eq: { low: 1.5, mid: -1, high: -4, highF: 4000, top: 12000 } },
  { name: 'À frente', eq: { low: -1.5, mid: 3, high: 1.5, midF: 2400, q: 0.8 } },
  { name: 'Com banda', eq: { low: -3, mid: 1, high: 2, midF: 2000, cut: 120 } },
  { name: 'Fundo', eq: { low: -2, mid: -3, high: -3, midF: 2500, cut: 90, top: 9000 } },
  { name: 'Telefone', eq: { low: 0, mid: 6, high: 0, midF: 1500, q: 0.8, cut: 380, top: 3400 } },
];
