// Calibra o piano: nível por tecla, alinhamento e balanço estéreo, afinação. Grava em manifest.json.
// Rodar depois de scripts/build-salamander.mjs:  npx vite-node tools/calibrate.ts
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { manifest, SR, db, fft, power } from './lib';

const DIR = 'public/samples/salamander';
const dec = (file: string) => new Promise<Float32Array[]>((ok, no) => {
  const p = spawn('ffmpeg', ['-v', 'error', '-i', `${DIR}/${file}`, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-']);
  const c: Buffer[] = []; p.stdout.on('data', (d) => c.push(d));
  p.on('close', (k) => { if (k) return no(new Error(file)); const b = Buffer.concat(c); const n = b.length >> 3; const L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { L[i] = b.readFloatLE(i * 8); R[i] = b.readFloatLE(i * 8 + 4); } ok([L, R]); });
});
/** ponderação K (BS.1770) a 48 kHz: aproxima a sonoridade percebida */
function kw(x: Float32Array): Float32Array {
  const bi = (y: Float32Array, b: number[], a: number[]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = new Float32Array(y.length);
    for (let i = 0; i < y.length; i++) { const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; } return o; };
  return bi(bi(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
}
const N = 24000; // janela de 0,5 s
const en = (x: Float32Array) => { let s = 0; for (let i = 0; i < N; i++) s += x[i] * x[i]; return s / N; };

const E = manifest.sets.alta;
const roots = [...new Set(E.map((e) => e.root))];
const layers = [...new Set(E.map((e) => e.velLow))].sort((a, b) => a - b);
const pcm = new Map<string, Float32Array[]>();
let q = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (q < E.length) { const e = E[q++]; pcm.set(e.id, await dec(e.head)); } }));
const of = (root: number, v: number) => pcm.get(E.find((e) => e.root === root && e.velLow === v)!.id)!;

// 1) atraso entre microfones por tecla: correlação cruzada somada em todas as camadas (±2 ms)
const lag = new Map<number, number>(), corr = new Map<number, [number, number]>();
const M = 96;
for (const r of roots) {
  const acc = new Float64Array(2 * M + 1);
  for (const v of layers.slice(3)) {
    const [L, R] = of(r, v); const n = 32768, a = new Float64Array(n), ai = new Float64Array(n), b = new Float64Array(n), bi = new Float64Array(n);
    a.set(L.subarray(0, N)); b.set(R.subarray(0, N)); fft(a, ai); fft(b, bi);
    const cr = new Float64Array(n), ci = new Float64Array(n);
    for (let k = 0; k < n; k++) { cr[k] = a[k] * b[k] + ai[k] * bi[k]; ci[k] = -(ai[k] * b[k] - a[k] * bi[k]) ; }
    // IFFT via conj: re(ifft(X)) = re(fft(conj X))/n
    for (let k = 0; k < n; k++) ci[k] = -ci[k];
    fft(cr, ci); const nrm = n * N * Math.sqrt(en(L) * en(R));
    for (let d = -M; d <= M; d++) acc[d + M] += cr[(d + n) % n] / nrm;
  }
  let best = 0; for (let d = -M; d <= M; d++) if (acc[d + M] - Math.abs(d) * 0.002 > acc[best + M] - Math.abs(best) * 0.002) best = d;
  lag.set(r, best); corr.set(r, [acc[M] / (layers.length - 3), acc[best + M] / (layers.length - 3)]);
}
// 2) balanço por tecla: puxa para uma imagem suave (grave à esquerda, agudo à direita, até 1,5 dB)
const bal = new Map<number, number>();
for (const r of roots) { let s = 0; for (const v of layers.slice(3)) { const [L, R] = of(r, v); s += db(Math.sqrt(en(L) / en(R))); } bal.set(r, s / (layers.length - 3)); }
const want = (r: number) => 1.5 - (3 * (r - 21)) / 87;

// 3) nível: sonoridade K do que sai em mono e em estéreo, já alinhado
const lev = new Map<string, number>();
for (const r of roots) for (const v of layers) {
  const [L, R] = of(r, v).map(kw); const d = lag.get(r)!, c = (want(r) - bal.get(r)!) / 2, gl = 10 ** (c / 20), gr = 10 ** (-c / 20);
  let st = 0, mo = 0; for (let i = M; i < N; i++) { const l = L[i - Math.min(0, d)] * gl, x = R[i + Math.max(0, d)] * gr; st += (l * l + x * x) / 2; mo += ((l + x) / 2) ** 2; }
  lev.set(`${r}:${v}`, 10 * Math.log10((0.5 * st + 0.5 * mo) / N));
}
// curva natural do piano ao longo das teclas (polinômio grau 3) nas camadas de uso normal
const mid = layers.filter((v) => v >= 57 && v <= 105);
const X = roots.map((r) => (r - 64.5) / 43.5), Y = roots.map((r) => mid.reduce((s, v) => s + lev.get(`${r}:${v}`)!, 0) / mid.length);
const A = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => X.reduce((s, x) => s + x ** (i + j), 0)).concat(X.reduce((s, x, k) => s + Y[k] * x ** i, 0)));
for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 5; j++) A[k][j] -= f * A[i][j]; }
const poly = A.map((row, i) => row[4] / row[i]);
const key = (r: number) => { const x = (r - 64.5) / 43.5; return poly.reduce((s, c, i) => s + c * x ** i, 0); };
const REF = -17; // nível de referência (dB, K) da tecla 64 em velocity máxima

// 4) afinação: parcial de referência por região (4ª nos graves, 2ª no médio-grave, fundamental acima), leve estiramento no agudo
const cents = new Map<number, number>();
for (const r of roots) {
  const k = r < 45 ? 4 : r < 60 ? 2 : 1, f = 440 * 2 ** ((r - 69) / 12) * k, n = 32768; const got: number[] = [];
  for (const v of [57, 65, 73, 81, 89]) { const [L, R] = of(r, v); const P = power(L, 4800, n), P2 = power(R, 4800, n); for (let i = 0; i < P.length; i++) P[i] += P2[i];
    const c = (f * n) / SR; let b = Math.round(c); for (let i = Math.floor(c * 0.972); i <= Math.ceil(c * 1.029); i++) if (P[i] > P[b]) b = i;
    const y = [P[b - 1], P[b], P[b + 1]].map((z) => Math.log(z + 1e-30)); got.push(1200 * Math.log2(((b + 0.5 * (y[0] - y[2]) / (y[0] - 2 * y[1] + y[2])) * SR) / n / f)); }
  got.sort((a, b) => a - b); const stretch = r > 72 ? ((r - 72) / 36) ** 1.5 * 12 : 0;
  cents.set(r, Math.max(-45, Math.min(45, stretch - got[2])));
}
for (const set of Object.values(manifest.sets)) for (const e of set) {
  const v = E.find((x) => x.id === e.id)!.velLow, c = (want(e.root) - bal.get(e.root)!) / 2;
  const g = REF + (key(e.root) - key(64)) - lev.get(`${e.root}:${v}`)!;
  e.tune = +cents.get(e.root)!.toFixed(1); e.gl = +(10 ** ((g + c) / 20)).toFixed(4); e.gr = +(10 ** ((g - c) / 20)).toFixed(4); e.lag = lag.get(e.root)!;
}
writeFileSync(`${DIR}/manifest.json`, JSON.stringify(manifest));
console.log('tecla lag corr(antes>depois) balanço afinação  desvio residual de nível');
for (const r of roots) console.log(r, lag.get(r), corr.get(r)!.map((x) => x.toFixed(2)).join('>'), bal.get(r)!.toFixed(1), cents.get(r)!.toFixed(1), (Y[roots.indexOf(r)] - key(r)).toFixed(1));
