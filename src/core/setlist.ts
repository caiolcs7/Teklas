/** Repertório: presets na ordem do culto. O mesmo preset pode aparecer mais de uma vez. */
export type Setlist = { ids: string[]; pos: number };
export const emptySet = (): Setlist => ({ ids: [], pos: -1 });

export const addTo = (s: Setlist, id: string): Setlist => ({ ...s, ids: [...s.ids, id] });
/** tira a entrada `i`; a posição atual continua na mesma música */
export function removeAt(s: Setlist, i: number): Setlist {
  return { ids: s.ids.filter((_, j) => j !== i), pos: s.pos === i ? -1 : s.pos > i ? s.pos - 1 : s.pos };
}
export function move(s: Setlist, i: number, by: number): Setlist {
  const j = i + by; if (j < 0 || j >= s.ids.length) return s;
  const ids = [...s.ids]; [ids[i], ids[j]] = [ids[j], ids[i]];
  return { ids, pos: s.pos === i ? j : s.pos === j ? i : s.pos };
}
/** leva a entrada `i` para o lugar `j`, empurrando as outras */
export function moveTo(s: Setlist, i: number, j: number): Setlist { let out = s; for (let k = i; k !== j && k >= 0 && k < s.ids.length; k += Math.sign(j - i)) out = move(out, k, Math.sign(j - i)); return out; }
/** entradas de presets que não existem mais saem */
export function prune(s: Setlist, has: (id: string) => boolean): Setlist {
  let out = s; for (let i = s.ids.length - 1; i >= 0; i--) if (!has(s.ids[i])) out = removeAt(out, i); return out;
}
/** próxima entrada na direção `by`, parando nas pontas; -1 quando não há */
export function step(s: Setlist, by: number): number { const n = s.pos + by; return n >= 0 && n < s.ids.length ? n : -1; }
