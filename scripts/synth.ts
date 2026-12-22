// Síntese própria, renderizada offline: tabelas de onda sem aliasing, filtros variáveis e estéreo real.
import { SR, type St } from './audio';
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const reseed = (n: number) => { seed = n * 7919 + 13; };
const N = 4096;
const cache = new Map<string, Float32Array>();
/** um período com harmônicos só até 18 kHz para a nota f */
function table(kind: 'saw' | 'sq' | 'tri', f: number): Float32Array {
  const H = Math.max(1, Math.min(1000, Math.floor(18000 / f))), k = `${kind}${H}`; let t = cache.get(k); if (t) return t; t = new Float32Array(N + 3);
  for (let h = 1; h <= H; h++) { const a = kind === 'saw' ? 0.6 / h : h % 2 === 0 ? 0 : kind === 'sq' ? 0.8 / h : (0.8 / (h * h)) * (h % 4 === 1 ? 1 : -1); if (!a) continue; const w = (2 * Math.PI * h) / N; for (let i = 0; i < N; i++) t[i] += a * Math.sin(w * i); }
  t[N] = t[0]; t[N + 1] = t[1]; t[N + 2] = t[2]; cache.set(k, t); return t;
}
export const len = (s: number) => Math.round(s * SR);
export const buf = (s: number): St => [new Float32Array(len(s)), new Float32Array(len(s))];
/** soma um oscilador com deriva lenta de afinação */
export function osc(o: St, kind: 'saw' | 'sq' | 'tri', f: number, gain: number, pan = 0, cents = 0, vib: (t: number) => number = () => 0): void {
  const t = table(kind, f), gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4); let p = rnd() * N; const dp = rnd() * 6.28, dr = 0.1 + rnd() * 0.3;
  let inc = 0; for (let i = 0; i < o[0].length; i++) { if (i % 32 === 0) { const s = i / SR; inc = (f * 2 ** ((cents + vib(s) + Math.sin(dp + s * dr * 6.28) * 1.2) / 1200) * N) / SR; } const k = p | 0, v = t[k] + (t[k + 1] - t[k]) * (p - k); o[0][i] += v * gl; o[1][i] += v * gr; p += inc; if (p >= N) p -= N; }
}
export function stack(o: St, kind: 'saw' | 'sq', f: number, n: number, det: number, width: number, gain: number): void { for (let i = 0; i < n; i++) { const x = n > 1 ? (2 * i) / (n - 1) - 1 : 0; osc(o, kind, f, gain / Math.sqrt(n), (i % 2 ? 1 : -1) * Math.abs(x) * width, Math.sign(x) * Math.abs(x) ** 1.3 * det); } }
export function noise(o: St, g: number): void { for (const c of o) for (let i = 0; i < c.length; i++) c[i] += (rnd() * 2 - 1) * g; }
/** filtro de estado variável (TPT); poles 2 ou 4 */
export function svf(o: St, mode: 'lp' | 'hp' | 'bp', fc: (t: number) => number, q = 0.7, poles = 2): St {
  for (const c of o) for (let s = 0; s < poles / 2; s++) { let a = 0, b = 0, g = 0, k = 1 / q, d = 0; for (let i = 0; i < c.length; i++) { if (i % 16 === 0) { g = Math.tan(Math.PI * Math.min(0.45, Math.max(20, fc(i / SR)) / SR)); d = 1 / (1 + g * (g + k)); } const hp = (c[i] - (k + g) * a - b) * d, bp = hp * g + a, lp = bp * g + b; a = hp * g + bp; b = bp * g + lp; c[i] = mode === 'lp' ? lp : mode === 'hp' ? hp : bp * k; } } return o;
}
export const add = (a: St, b: St, g: number) => { a.forEach((c, k) => { for (let i = 0; i < c.length; i++) c[i] += b[k][i] * g; }); return a; };
export const copy = (a: St): St => [a[0].slice(), a[1].slice()];
export const env = (o: St, f: (t: number) => number) => { for (const c of o) for (let i = 0; i < c.length; i++) c[i] *= f(i / SR); return o; };
export const sat = (o: St, d: number) => { for (const c of o) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * d) / d; return o; };
/** conjunto: 3 linhas moduladas em fases diferentes por canal, como nas máquinas de cordas */
export function ensemble(o: St, depth = 1, mix = 0.6): St {
  const src = copy(o); o.forEach((c, k) => { for (let i = 0; i < c.length; i++) { let v = 0; const t = i / SR; for (let j = 0; j < 3; j++) { const d = 480 + j * 130 + depth * (90 * Math.sin(6.283 * (0.6 * t + j / 3 + k * 0.17)) + 9 * Math.sin(6.283 * (5.8 * t + j / 3))), p = i - d, q = Math.floor(p), z = p - q; if (q >= 0) v += src[(j + k) % 2][q] * (1 - z) + (src[(j + k) % 2][q + 1] ?? 0) * z; } c[i] = c[i] * (1 - mix * 0.5) + v * mix * 0.55; } }); return o;
}
const smooth = (t: number, a: number) => (t >= a ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * t) / a));

export type Patch = { name: string; lo: number; hi: number; step: number; secs: number; loop?: [number, number]; xf?: number; coherent?: boolean; make: (f: number, m: number) => St };
const TAU = 2 * Math.PI, LS = 1.6, LE = 6.6, W = TAU / (LE - LS); // laço de 5 s; LFOs fecham o ciclo nele
const pad = (make: (f: number, m: number) => St): Omit<Patch, 'name'> => ({ lo: 36, hi: 96, step: 6, secs: 7, loop: [LS, LE], xf: 1.4, make });
export const organF = (m: number): number => 2 * Math.round(440 * 2 ** ((m - 69) / 12) / 2);
/** órgão eletromecânico: 9 drawbars, clique de tecla, percussão opcional; laço exato de 1 s */
function organ(bars: string, perc: number) { return (_f: number, m: number): St => {
  const o = buf(1.6), R = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8]; // frequência par: todos os drawbars fecham ciclos inteiros em 1 s (a afinação fina vai no manifest)
  const f = organF(m);
  R.forEach((r, i) => { let k = r; while (f * k > 6000) k /= 2; const a = +bars[i] ? 0.5 * 10 ** ((-3 * (8 - +bars[i])) / 20) : 0, p = rnd() * TAU, at = Math.floor(rnd() * 200); if (a) for (let n = at; n < o[0].length; n++) { const e = Math.min(1, (n - at) / 70), v = a * e * (Math.sin((TAU * f * k * n) / SR + p) + 0.02 * Math.sin((TAU * f * k * 2 * n) / SR)); o[0][n] += v; o[1][n] += v; } });
  if (perc) for (let n = 0; n < o[0].length; n++) { const v = 0.6 * Math.exp(-n / SR / 0.16) * Math.sin((TAU * f * perc * n) / SR) * Math.min(1, n / 60) * smooth(0.55 - n / SR, 0.05); if (n / SR < 0.55) { o[0][n] += v; o[1][n] += v; } }
  return sat(o, 0.5); }; }

export const PATCHES: Record<string, Patch> = {
  'pad-quente': { name: 'Pad quente', ...pad((f, m) => { const o = buf(7); stack(o, 'saw', f, 7, 13, 0.9, 0.5); osc(o, 'tri', f / 2, 0.22); const tr = 2 ** ((m - 60) / 30); svf(o, 'lp', (t) => (850 + 260 * Math.sin(W * (t - LS))) * tr, 0.75, 4); return env(ensemble(o, 0.8, 0.5), (t) => smooth(t, 0.5)); }) },
  'pad-ceu': { name: 'Pad céu', ...pad((f, m) => { const o = buf(7); stack(o, 'saw', f, 9, 17, 1, 0.4); const hi = buf(7); stack(hi, 'saw', f * 2, 5, 14, 1, 0.22); add(o, hi, 1); svf(o, 'lp', (t) => (2600 + 1100 * Math.sin(W * (t - LS) + 1)) * 2 ** ((m - 60) / 48), 0.6, 2); svf(o, 'hp', () => 130, 0.7); const a = buf(7); noise(a, 0.05); svf(a, 'bp', (t) => 6500 + 1500 * Math.sin(W * (t - LS)), 1.2); add(o, a, 0.5); return env(ensemble(o, 1, 0.6), (t) => smooth(t, 0.7)); }) },
  'pad-coral': { name: 'Pad coral', ...pad((f) => { const s = buf(7); for (let i = 0; i < 10; i++) { const p = rnd() * 6, d = 10 + rnd() * 8; osc(s, 'saw', f, 0.17, rnd() * 1.8 - 0.9, rnd() * 24 - 12, (t) => d * Math.sin(p + t * (28 + i))); } const br = buf(7); noise(br, 0.03); add(s, br, 1); const o = buf(7); for (const [fr, q, g] of [[640, 2.2, 1], [1080, 3.5, 0.55], [2650, 5, 0.22], [3300, 6, 0.14]]) add(o, svf(copy(s), 'bp', (t) => fr * (1 + 0.05 * Math.sin(W * (t - LS))), q), g * 2.2); add(o, svf(copy(s), 'lp', () => 420 + f * 0.8, 0.7, 4), 0.6); return env(o, (t) => smooth(t, 0.6)); }), step: 3 },
  'pad-cristal': { name: 'Pad cristal', ...pad((f) => { const o = buf(7); [1, 2, 3, 4, 5.98, 8.02, 10].forEach((r, j) => { if (f * r > 15000) return; for (let c = 0; c < 2; c++) { const p = rnd() * TAU, q = rnd() * TAU, k = 1 + (j % 3), a = 0.34 / (1 + j * 0.55), df = (rnd() - 0.5) * 0.9; for (let i = 0; i < o[0].length; i++) { const t = i / SR; o[c][i] += a * (0.62 + 0.38 * Math.sin(W * k * (t - LS) + q)) * Math.sin(TAU * (f * r + df) * t + p); } } }); return env(o, (t) => smooth(t, 0.45)); }) },
  'pad-profundo': { name: 'Pad profundo', ...pad((f) => { const o = buf(7); stack(o, 'sq', f, 3, 8, 0.6, 0.3); stack(o, 'saw', f, 4, 11, 0.9, 0.35); osc(o, 'tri', f / 2, 0.35); svf(o, 'lp', (t) => 430 + f * 0.6 + 140 * Math.sin(W * (t - LS)), 0.9, 4); return env(sat(o, 1.4), (t) => smooth(t, 0.8)); }) },
  'cordas-analogicas': { name: 'Cordas analógicas', lo: 36, hi: 96, step: 5, secs: 5.4, loop: [1.2, 5], xf: 1, make: (f, m) => { const o = buf(5.4); stack(o, 'saw', f, 4, 9, 0.7, 0.5); stack(o, 'saw', f * 2, 2, 6, 0.8, 0.16); svf(o, 'lp', () => 3400 * 2 ** ((m - 60) / 50), 0.6); svf(o, 'hp', () => 160, 0.7); return env(ensemble(o, 1.2, 0.85), (t) => smooth(t, 0.16)); } },
  metais: { name: 'Metais synth', lo: 40, hi: 91, step: 4, secs: 3.6, loop: [1.4, 3.2], xf: 0.7, make: (f) => { const o = buf(3.6); stack(o, 'saw', f, 5, 9, 0.75, 0.6); svf(o, 'lp', (t) => f * 1.2 + 5200 * Math.min(1, t / 0.045) * (0.42 + 0.58 * Math.exp(-t / 0.35)), 0.8, 4); return env(ensemble(o, 0.4, 0.25), (t) => smooth(t, 0.018) * (0.75 + 0.25 * Math.exp(-t / 0.3))); } },
  solo: { name: 'Solo synth', lo: 48, hi: 96, step: 4, secs: 3.4, loop: [1.2, 3], xf: 0.6, make: (f) => { const o = buf(3.4), v = (t: number) => 14 * smooth(Math.max(0, t - 0.35), 0.5) * Math.sin(TAU * 5.4 * t); osc(o, 'saw', f, 0.5, -0.2, -4, v); osc(o, 'saw', f, 0.5, 0.2, 5, v); osc(o, 'sq', f, 0.28, 0, 0, v); svf(o, 'lp', (t) => 1500 + f * 2.2 + 2400 * Math.exp(-t / 0.4), 0.95, 4); return env(sat(o, 1.6), (t) => smooth(t, 0.012)); } },
  sinos: { name: 'Sinos', lo: 48, hi: 100, step: 4, secs: 6, make: (f) => { const o = buf(6); for (let c = 0; c < 2; c++) { const d = c ? 0.35 : -0.35; for (let i = 0; i < o[0].length; i++) { const t = i / SR, w = TAU * t; o[c][i] = 0.5 * Math.exp(-t / 1.9) * Math.sin(w * (f + d) + 1.6 * Math.exp(-t / 0.7) * Math.sin(w * f * 3.5)) + 0.25 * Math.exp(-t / 1.1) * Math.sin(w * (f * 2 - d) + 0.9 * Math.exp(-t / 0.25) * Math.sin(w * f * 7.01)) + 0.18 * Math.exp(-t / 2.6) * Math.sin(w * f); } } return env(o, (t) => smooth(t, 0.002)); } },
  pluck: { name: 'Pluck', lo: 40, hi: 100, step: 4, secs: 2.6, make: (f) => { const o = buf(2.6); stack(o, 'saw', f, 5, 11, 0.9, 0.6); osc(o, 'sq', f / 2, 0.15); svf(o, 'lp', (t) => f * 1.3 + 7500 * Math.exp(-t / 0.13), 1, 4); return env(o, (t) => smooth(t, 0.002) * Math.exp(-t / 0.55)); } },
  'baixo-synth': { name: 'Baixo synth', lo: 24, hi: 64, step: 4, secs: 3, loop: [1.2, 2.6], xf: 0.5, make: (f) => { const o = buf(3); osc(o, 'saw', f, 0.6, 0, -3); osc(o, 'saw', f, 0.4, 0, 4); osc(o, 'tri', f, 0.5); svf(o, 'lp', (t) => 260 + f * 1.8 + 2200 * Math.exp(-t / 0.16), 1.1, 4); const m = o[0].map((v, i) => (v + o[1][i]) / 2); return env(sat([m, m.slice()], 1.8), (t) => smooth(t, 0.004) * (0.7 + 0.3 * Math.exp(-t / 0.5))); } },
  'orgao-louvor': { name: 'Órgão louvor', lo: 36, hi: 96, step: 3, secs: 1.6, loop: [0.55, 1.55], xf: 0, coherent: true, make: organ('808808008', 0) },
  'orgao-gospel': { name: 'Órgão gospel', lo: 36, hi: 96, step: 3, secs: 1.6, loop: [0.55, 1.55], xf: 0, coherent: true, make: organ('888600000', 3) },
  'orgao-cheio': { name: 'Órgão cheio', lo: 36, hi: 96, step: 3, secs: 1.6, loop: [0.55, 1.55], xf: 0, coherent: true, make: organ('888888888', 0) },
};
