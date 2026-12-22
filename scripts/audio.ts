// Ferramentas de áudio usadas pela fábrica de sons (offline, sem limite de CPU).
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
export const SR = 48000;
export type St = [Float32Array, Float32Array];

const ff = (args: string[], input?: Buffer) => new Promise<Buffer>((ok, no) => {
  const p = spawn('ffmpeg', ['-v', 'error', ...args]); const c: Buffer[] = []; let e = '';
  p.stdout.on('data', (d) => c.push(d)); p.stderr.on('data', (d) => (e += d)); p.on('close', (k) => (k ? no(new Error(e + args.join(' '))) : ok(Buffer.concat(c))));
  p.stdin.on('error', () => {}); p.stdin.end(input);
});
export async function read(file: string): Promise<St> {
  const b = await ff(['-i', file, '-ac', '2', '-af', 'aresample=48000:resampler=swr:filter_size=64:cutoff=0.97', '-f', 'f32le', '-']);
  const n = b.length >> 3, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = b.readFloatLE(i * 8); R[i] = b.readFloatLE(i * 8 + 4); } return [L, R];
}
/** grava Opus; rate permite sintetizar em 96 kHz e reduzir com filtro de qualidade */
export async function write(file: string, s: St, o: { mono?: boolean; kbps?: number; wav?: boolean } = {}): Promise<void> {
  const n = s[0].length, x = Buffer.alloc(n * 8); for (let i = 0; i < n; i++) { x.writeFloatLE(s[0][i], i * 8); x.writeFloatLE(s[1][i], i * 8 + 4); }
  await ff(['-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', '-', ...(o.mono ? ['-ac', '1'] : []), ...(o.wav ? ['-c:a', 'pcm_s24le', file] : ['-c:a', 'libopus', '-b:a', `${o.kbps ?? (o.mono ? 128 : 192)}k`, '-application', 'audio', file])], x);
}
export async function pool<T>(items: T[], fn: (x: T) => Promise<void>, n = Math.max(2, cpus().length)): Promise<void> { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); })); }
export const db = (x: number) => 20 * Math.log10(x + 1e-12);
export const slice = (s: St, a: number, b: number): St => [s[0].slice(a, b), s[1].slice(a, b)];
export function fadeOut(s: St, n: number): St { for (const c of s) { const N = Math.min(n, c.length); for (let i = 0; i < N; i++) c[c.length - 1 - i] *= Math.sin((i / N) * Math.PI / 2) ** 2; } return s; }
/** início do ataque e fim natural */
export function bounds(s: St, onDb = -50, endDb = -72): [number, number] {
  let pk = 0; for (const c of s) for (const v of c) pk = Math.max(pk, Math.abs(v)); const on = pk * 10 ** (onDb / 20), en = 10 ** (endDb / 20) * Math.max(pk, 0.02) * 4;
  const n = s[0].length; let a = 0; while (a < n && Math.abs(s[0][a]) < on && Math.abs(s[1][a]) < on) a++; let b = n - 1; while (b > a && Math.abs(s[0][b]) < en && Math.abs(s[1][b]) < en) b--; return [Math.max(0, a - 40), Math.min(n, b + SR * 0.3)];
}
export function kw(x: Float32Array): Float32Array {
  const bi = (y: Float32Array, b: number[], a: number[]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = new Float32Array(y.length); for (let i = 0; i < y.length; i++) { const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; } return o; };
  return bi(bi(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
}
export function level(s: St, a: number, b: number): number { let e = 0; for (const c of s) { const k = kw(c.subarray(0, b)); for (let i = a; i < b; i++) e += k[i] * k[i]; } return 10 * Math.log10(e / (2 * Math.max(1, b - a)) + 1e-14); }
export function resample(s: St, ratio: number): St { return s.map((c) => { const n = Math.floor((c.length - 4) / ratio), o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * ratio + 1, k = p | 0, t = p - k, a = c[k - 1], b = c[k], d = c[k + 1], e = c[k + 2]; o[i] = b + t * 0.5 * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))); } return o; }) as St; }
/**
 * Laço contínuo: mistura o trecho antes do início do laço no fim dele (potência constante para material
 * descorrelacionado). Devolve o áudio cortado logo após o fim, com sobra para a interpolação.
 */
export function loop(s: St, a: number, b: number, xf: number, coherent = false): St {
  const extra = 2400, out = s.map((c) => c.slice(0, b + extra)) as St;
  s.forEach((c, k) => { const o = out[k];
    for (let i = 0; i < xf; i++) { const w = i / xf, g = coherent ? 1 - w : Math.cos(w * Math.PI / 2), h = coherent ? w : Math.sin(w * Math.PI / 2); o[b - xf + i] = c[b - xf + i] * g + c[a - xf + i] * h; }
    for (let i = 0; i < extra; i++) o[b + i] = c[a + i]; });
  return out;
}
function goertzel(x: Float32Array, a: number, n: number, f: number): number { let re = 0, im = 0; const w = (2 * Math.PI * f) / SR; for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); re += x[a + i] * h * Math.cos(w * i); im += x[a + i] * h * Math.sin(w * i); } return re * re + im * im; }
/** desvio em cents do parcial k perto de `midi` (busca ±60) */
export function cents(s: St, midi: number, k = 1, at = 4800, n = 32768): number {
  n = Math.min(n, s[0].length - at - 1); const m = s[0].map((v, i) => v + s[1][i]), f = 440 * 2 ** ((midi - 69) / 12) * k; let best = 0, bv = -1;
  for (let c = -60; c <= 60; c += 6) { const p = goertzel(m, at, n, f * 2 ** (c / 1200)); if (p > bv) { bv = p; best = c; } }
  for (let c = best - 6, b0 = best; c <= b0 + 6; c += 1) { const p = goertzel(m, at, n, f * 2 ** (c / 1200)); if (p > bv) { bv = p; best = c; } } return best;
}
/** decide a oitava de um nome de nota pelo som: compara a energia da fundamental em cada hipótese */
export function octave(s: St, pc: number, oct: number): number { const m = s[0].map((v, i) => v + s[1][i]), n = Math.min(24000, s[0].length - 9601), e = [1, 2].map((o) => { const f = 440 * 2 ** ((pc + 12 * (oct + o) - 69) / 12); return goertzel(m, 9600, n, f) + goertzel(m, 9600, n, 3 * f); }); return e[1] > e[0] * 30 ? 2 : 1; }
