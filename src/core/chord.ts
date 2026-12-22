/** Nome do acorde em cifra brasileira: C, Cm7, C7M, C9, C4, G/B. Vazio quando não há acorde claro. */
const NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** intervalos a partir da fundamental, do mais comum ao mais raro */
const SHAPES: [number[], string][] = [
  [[0, 4, 7], ''], [[0, 3, 7], 'm'], [[0, 2, 4, 7], '9'], [[0, 5, 7], '4'], [[0, 4, 7, 10], '7'], [[0, 3, 7, 10], 'm7'], [[0, 4, 7, 11], '7M'], [[0, 2, 7], '2'],
  [[0, 2, 3, 7], 'm9'], [[0, 2, 4, 7, 11], '7M(9)'], [[0, 2, 3, 7, 10], 'm7(9)'], [[0, 2, 4, 7, 10], '7(9)'], [[0, 5, 7, 10], '7(4)'], [[0, 2, 5, 7, 10], '7(4/9)'], [[0, 3, 5, 7, 10], 'm7(11)'], [[0, 2, 3, 5, 7, 10], 'm7(9/11)'], [[0, 2, 5, 7], '4(9)'],
  [[0, 4, 7, 9], '6'], [[0, 2, 4, 7, 9], '6(9)'], [[0, 3, 7, 9], 'm6'], [[0, 3, 6], 'dim'], [[0, 3, 6, 10], 'm7(b5)'], [[0, 3, 6, 9], '°'], [[0, 4, 8], '(#5)'], [[0, 3, 7, 11], 'm(7M)'],
  [[0, 4, 10], '7'], [[0, 3, 10], 'm7'], [[0, 4, 11], '7M'], [[0, 2, 4, 11], '7M(9)'], [[0, 2, 4, 10], '7(9)'], [[0, 2, 3, 10], 'm7(9)'], [[0, 4, 5, 7], '(4)'], [[0, 1, 4, 7, 10], '7(b9)'], [[0, 3, 4, 7, 10], '7(#9)'], [[0, 4, 6, 7, 11], '7M(#11)'],
];
const TABLE = new Map(SHAPES.map(([iv, s], i) => [iv.join(), { s, i }]));

export function chordName(notes: readonly number[]): string {
  if (!notes.length) return '';
  const low = Math.min(...notes), bass = low % 12, pcs = [...new Set(notes.map((n) => n % 12))];
  if (pcs.length === 1) return NOTE[bass];
  const at = (root: number, set: number[]) => TABLE.get(set.map((p) => (p - root + 12) % 12).sort((a, b) => a - b).join());
  if (pcs.length === 2) { const o = pcs.find((p) => p !== bass)!, d = (o - bass + 12) % 12; return d === 7 ? `${NOTE[bass]}5` : d === 5 ? `${NOTE[o]}5/${NOTE[bass]}` : ''; }
  const own = at(bass, pcs); if (own) return NOTE[bass] + own.s;
  // baixo invertido (G/B) ou nota de baixo fora do acorde (F/G)
  let best: { s: string; i: number; r: number } | null = null;
  const upper = pcs.filter((p) => p !== bass);
  for (const set of [upper, pcs]) { if (set.length > 2) for (const r of set) { const t = r === bass ? undefined : at(r, set); if (t && (!best || t.i < best.i)) best = { ...t, r }; } if (best) break; }
  return best ? `${NOTE[best.r]}${best.s}/${NOTE[bass]}` : '';
}
