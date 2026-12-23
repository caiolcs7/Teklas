// Afinação de cada gravação de um timbre: mede a altura pelos harmônicos fortes e corrige o campo `tune` do manifest, sem recodificar o áudio.
// npx vite-node tools/afinar.ts [ids...]   (GRAVA=1 escreve; sem isso só mostra)
import { writeFileSync } from 'node:fs';
import { fullRef, load, power, SR } from './lib';

const N = 1 << 17, med = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;
/** desvio em cents da nota `root`, com o centro de massa de cada parcial (coro e vibrato espalham a energia em volta da altura percebida) */
export function measure(x: Float32Array, root: number, tune: number): { c: number; spread: number } {
  const at = Math.min(Math.round(0.35 * SR), Math.max(0, x.length - N)), P = power(x, at, N), f0 = 440 * 2 ** ((root + tune / 100 * -1 - 69) / 12), hs = root < 50 ? [1, 2, 3, 4, 5] : root < 62 ? [1, 2, 3, 4] : [1, 2, 3];
  const got = hs.map((h) => { const k = (f0 * h * N) / SR, lo = Math.floor(k * 2 ** (-60 / 1200)), hi = Math.ceil(k * 2 ** (60 / 1200)); let s = 0, m = 0; for (let i = lo; i <= hi; i++) { const w = P[i] ** 1; s += w; m += w * 1200 * Math.log2(i / k); } return { p: s, c: m / (s + 1e-30) }; });
  const top = Math.max(...got.map((g) => g.p)), ok = got.filter((g) => g.p > top * 0.03); let s = 0, m = 0; for (const g of ok) { const w = Math.sqrt(g.p); s += w; m += w * g.c; }
  return { c: m / s, spread: Math.max(...ok.map((g) => g.c)) - Math.min(...ok.map((g) => g.c)) };
}
for (const id of process.argv.slice(2)) {
  const man = load(id), byRoot = new Map<number, number[]>(), E = man.sets.alta, big = Number(process.env.LIM ?? 4); let n = 0;
  for (const e of E) { const r = fullRef(id, e as never) as unknown as { data?: Int16Array[]; head?: Int16Array[] }, d = (r.data ?? r.head)!, x = Float32Array.from({ length: d[0].length }, (_, i) => (d[0][i] + (d[1] ?? d[0])[i]) / 65536), m = measure(x, e.root, e.tune ?? 0);
    console.log(id.padEnd(13), `${e.root}`.padStart(3), `${e.id}`.padEnd(12), 'tune', (e.tune ?? 0).toFixed(1).padStart(6), 'erro', m.c.toFixed(1).padStart(6), 'entre harmônicos', m.spread.toFixed(1));
    if (Math.abs(m.c) > big) { n++; e.tune = +((e.tune ?? 0) - m.c).toFixed(1); } byRoot.set(e.root, [...(byRoot.get(e.root) ?? []), m.c]); }
  if (process.env.GRAVA && n) { const fix = new Map(E.map((e) => [e.id, e.tune])); for (const s of Object.values(man.sets)) for (const e of s) if (fix.has(e.id)) e.tune = fix.get(e.id)!; writeFileSync(`public/samples/${id}/manifest.json`, JSON.stringify(man)); }
  console.log(id, 'fora do limite:', n, 'de', E.length, 'mediana', med([...byRoot.values()].flat()).toFixed(1));
}
