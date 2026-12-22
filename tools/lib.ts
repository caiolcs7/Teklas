// Apoio às medições: decodifica os samples publicados e roda o motor real fora do navegador.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { sealLoop, toInt16 } from '../src/samples/convert';
import { staticSample, type Manifest, type ManifestEntry, type SampleRef } from '../src/samples/manifest';

export const SR = 48000;
const ROOT = 'public/samples';
export const load = (id: string): Manifest => JSON.parse(readFileSync(`${ROOT}/${id}/manifest.json`, 'utf8'));
export const manifest: Manifest = load('salamander');

export function decode(file: string, id = 'salamander'): Float32Array[] {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `${ROOT}/${id}/${file}`, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const n = x.length / 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; }
  return [L, R];
}
/** sample completo na memória, com calibração e laço */
export function fullRef(id: string, e: ManifestEntry): SampleRef {
  let x = decode(e.head, id);
  const join = (a: Float32Array[], b: Float32Array[], at: number) => a.map((c, k) => { const o = new Float32Array(at + b[k].length), ov = c.length - at; o.set(c.subarray(0, at)); for (let i = 0; i < b[k].length; i++) { const w = Math.min(1, i / ov); o[at + i] = (c[at + i] ?? 0) * (1 - w) + b[k][i] * w; } return o; });
  if (e.tail) x = join(x, decode(e.tail, id), e.tailStart); if (e.tail2) x = join(x, decode(e.tail2, id), e.tailStart + (e.tail2Start ?? 0));
  const d = x.map(toInt16); if (e.loop) d.forEach((h) => sealLoop(h, ...e.loop!));
  return { ...staticSample(e.id, e.root, d, SR), velLow: e.velLow, velHigh: e.velHigh, tune: e.tune, gl: e.gl, gr: e.gr, lag: e.lag, on: e.on, hs: e.hs, su: e.su, loop: e.loop };
}
export const db = (x: number) => 20 * Math.log10(x + 1e-12);
export function rms(x: Float32Array, a = 0, b = x.length): number { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); }

const TW = new Map<number, [Float64Array, Float64Array]>();
/** FFT radix-2 in-place, com senos e cossenos tabelados */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length; let t = TW.get(n); if (!t) { t = [Float64Array.from({ length: n / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / n)), Float64Array.from({ length: n / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / n))]; TW.set(n, t); } const [C, S] = t;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const x = re[i], y = im[i]; re[i] = re[j]; re[j] = x; im[i] = im[j]; im[j] = y; } }
  for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, st = n / len; for (let i = 0; i < n; i += len) for (let k = 0, w = 0; k < h; k++, w += st) { const c = C[w], s = S[w], p = i + k, q = p + h, xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; } }
}
export function power(x: Float32Array, at: number, n: number): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  return Float64Array.from({ length: n / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2);
}

/** ponderação K (BS.1770) a 48 kHz: aproxima a sonoridade percebida */
export function kw(x: Float32Array): Float32Array {
  const bi = (y: Float32Array, b: number[], a: number[]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = new Float32Array(y.length); for (let i = 0; i < y.length; i++) { const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; } return o; };
  return bi(bi(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
}
