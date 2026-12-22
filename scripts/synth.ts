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
const TAU = 2 * Math.PI;
export const organF = (m: number): number => 2 * Math.round(440 * 2 ** ((m - 69) / 12) / 2);
const LO = 2; // laço de 2 s: toda frequência é múltipla de 0,5 Hz e fecha ciclos inteiros
/**
 * Órgão de rodas fônicas: 9 drawbars, cada roda com nível e balanço próprios, vazamento das rodas vizinhas,
 * contatos que fecham em tempos diferentes (o clique), percussão e o vibrato/coro do scanner.
 */
function organ(bars: string, perc: number, chorus = 0) { return (_f: number, m: number): St => {
  const s = 0.55 + LO + 0.05, dry = new Float32Array(len(s)), R = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8], f = organF(m), q = (x: number) => Math.round(x * 2) / 2;
  const wheel = (hz: number, a: number, at: number) => { const p = rnd() * TAU, w = 0.012 + rnd() * 0.02, wr = 1 + Math.floor(rnd() * 5), wp = rnd() * TAU, h2 = hz < 200 ? 0.05 : 0.015, h3 = hz < 200 ? 0.03 : 0.004;
    for (let n = at; n < dry.length; n++) { const t = n / SR, e = Math.min(1, (n - at) / 40), z = TAU * hz * t + p + w * 1.5 * Math.sin((TAU * wr * t) / LO + wp); dry[n] += a * e * (1 + w * Math.sin((TAU * wr * t) / LO + wp)) * (Math.sin(z) + h2 * Math.sin(2 * z) + h3 * Math.sin(3 * z)); } };
  R.forEach((r, i) => { let k = r; while (f * k > 5900) k /= 2; while (f * k < 32) k *= 2; const hz = q(f * k), a = +bars[i] ? 0.5 * 10 ** ((-3 * (8 - +bars[i])) / 20) * (0.93 + rnd() * 0.14) * (hz > 3000 ? 0.7 : 1) : 0, at = Math.floor(rnd() * 260); if (a) wheel(hz, a, at); if (a) for (const n of [-1, 1]) wheel(q(hz * 2 ** (n / 12)), a * 0.008, at); });
  if (perc) for (let n = 0; n < 0.54 * SR; n++) dry[n] += 0.6 * Math.exp(-n / SR / 0.16) * Math.sin((TAU * f * perc * n) / SR) * Math.min(1, n / 60) * smooth(0.54 - n / SR, 0.05);
  const o = buf(s); for (let n = 0; n < dry.length; n++) { const d = 24 + 22 * Math.sin((TAU * 7 * n) / SR), p = n - d, i0 = Math.floor(p), z = p - i0, v = i0 >= 0 ? dry[i0] * (1 - z) + dry[i0 + 1] * z : 0; o[0][n] = o[1][n] = dry[n] * (1 - chorus * 0.45) + v * chorus * 0.55; }
  return o; }; }

export const PATCHES: Record<string, Patch> = {
  'orgao-louvor': { name: 'Órgão louvor', lo: 36, hi: 96, step: 3, secs: 2.6, loop: [0.55, 2.55], xf: 0, coherent: true, make: organ('886400002', 0, 0.8) },
  'orgao-gospel': { name: 'Órgão gospel', lo: 36, hi: 96, step: 3, secs: 2.6, loop: [0.55, 2.55], xf: 0, coherent: true, make: organ('888600000', 3, 0.5) },
  'orgao-cheio': { name: 'Órgão cheio', lo: 36, hi: 96, step: 3, secs: 2.6, loop: [0.55, 2.55], xf: 0, coherent: true, make: organ('888888888', 0, 0.9) },
};
