// Toca passagens de louvor no motor real (fora do navegador) e mede o resultado. npx vite-node tools/measure-mix.ts [preset]
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { applyCurve } from '../src/core/velocity';
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { FACTORY } from '../src/core/factory';
import { pickSample, staticSample, type SampleRef } from '../src/samples/manifest';
import { manifest, longRef, SR, db, power } from './lib';
import type { Preset } from '../src/core/types';

const E = manifest.sets.alta as unknown as SampleRef[];
const cache = new Map<string, SampleRef>();
const need = (n: number, v: number, b: number) => { const e = pickSample(E, n, colorVel(v, b)); if (!cache.has(e.id)) cache.set(e.id, { ...longRef(e as never), gl: e.gl, gr: e.gr, lag: e.lag }); };
type Ev = [number, number, number, number]; // tempo, status, nota, vel
const chords = [[36, 43, 60, 64, 67, 72], [43, 50, 59, 62, 67, 74], [45, 52, 60, 64, 69, 76], [41, 48, 60, 65, 69, 77]];
export function song(base: number, secs = 16): Ev[] {
  const ev: Ev[] = []; const beat = 0.85; let k = 0;
  for (let t = 0.05; t < secs; t += beat * 4, k++) {
    const c = chords[k % 4]; ev.push([t - 0.03, 0xb0, 64, 0], [t + 0.09, 0xb0, 64, 127]);
    c.forEach((n, i) => { const v = Math.max(1, Math.min(127, Math.round(base + (i === 5 ? 14 : i < 2 ? 4 : -6)))); ev.push([t + i * 0.004, 0x90, n, v], [t + beat * 3.6, 0x80, n, 0]); });
    [2, 3, 4, 5, 4, 3].forEach((i, j) => { const n = c[i] + (j === 3 ? 12 : 0), a = t + beat * (1 + j * 0.5); ev.push([a, 0x90, n, Math.max(1, Math.min(127, base + (j % 2 ? -8 : 6)))], [a + 0.3, 0x80, n, 0]); });
  }
  return ev.sort((a, b) => a[0] - b[0]);
}
function render(p: Preset, ev: Ev[], secs: number, raw = false) {
  const e = new EngineCore(SR, 96, undefined, raw); e.message({ t: 'preset', p });
  for (const x of ev) if (x[1] === 0x90) need(x[2], applyCurve(x[3], p.velocityCurve), p.tone.bright);
  e.message({ t: 'samples', instrument: 'salamander', s: [...cache.values()].map((s) => ({ ...s, users: 0 })) });
  const n = Math.ceil((secs * SR) / 128), L = new Float32Array(n * 128), R = new Float32Array(n * 128); let i = 0, vmax = 0; const l = new Float32Array(128), r = new Float32Array(128);
  const t0 = performance.now(); let worst = 0;
  for (let b = 0; b < n; b++) { const t = (b * 128) / SR; while (i < ev.length && ev[i][0] <= t) { const [, s, a, v] = ev[i++]; e.message({ t: 'midi', d: new Uint8Array([s, a, v]) }); }
    const q = performance.now(); e.process(l, r); if (b > 400) worst = Math.max(worst, performance.now() - q); L.set(l, b * 128); R.set(r, b * 128); vmax = Math.max(vmax, e.activeVoices()); }
  return { L, R, load: (performance.now() - t0) / (secs * 1000), vmax, worst };
}
function lufs(L: Float32Array, R: Float32Array, name: string) {
  const x = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { x[2 * i] = L[i]; x[2 * i + 1] = R[i]; }
  writeFileSync(`work/${name}.f32`, Buffer.from(x.buffer));
  const o = spawnSync('ffmpeg', ['-hide_banner', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', `work/${name}.f32`, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const s = o.slice(o.lastIndexOf('Summary')); return { I: +/I:\s+(-?[\d.]+)/.exec(s)![1], LRA: +/LRA:\s+(-?[\d.]+)/.exec(s)![1], TP: +/Peak:\s+(-?[\d.]+)/.exec(s)![1] };
}
const BANDS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
function bands(L: Float32Array) { const n = 16384, o = BANDS.map(() => 0); for (let a = 0; a + n < L.length; a += n) { const P = power(L, a, n); BANDS.forEach((f, k) => { for (let i = Math.ceil((f / 1.414) * n / SR); i < Math.min(P.length, (f * 1.414) * n / SR); i++) o[k] += P[i]; }); } const m = 10 * Math.log10(o[5]); return o.map((x) => (10 * Math.log10(x + 1e-9) - m).toFixed(1)).join(' '); }

for (const p of FACTORY.filter((x) => !process.argv[2] || x.name === process.argv[2])) {
  const row: string[] = [];
  for (const base of p.id === 'palco' ? [35, 65, 85, 112] : [75]) { const ev = song(base); const { L, R, load, vmax, worst } = render(p, ev, 17); const m = lufs(L, R, `mix-${p.id}-${base}`); const M = L.map((x, i) => (x + R[i]) / 2); const mm = lufs(M, M, 'mono');
    row.push(`  toque ${base}: ${m.I} LUFS  pico ${m.TP} dBTP  LRA ${m.LRA}  mono ${(mm.I - m.I).toFixed(1)} dB  vozes ${vmax}  CPU ${(load * 100).toFixed(1)}% (pior bloco ${worst.toFixed(2)} ms de 2,67)`); if (base === 65 || base === 75) row.push(`  oitavas ref. 1 kHz [${BANDS.join(' ')}]: ${bands(L)}`); }
  console.log(p.name); console.log(row.join('\n'));
}
if (!process.argv[2]) { // igualdade entre teclas, sem master
  const p = FACTORY[0], out: number[] = []; for (let n = 28; n <= 103; n++) { const { L, R } = render(p, [[0, 0x90, n, 80]], 0.5, true); let s = 0; for (let i = 0; i < L.length; i++) s += L[i] ** 2 + R[i] ** 2; out.push(db(Math.sqrt(s / L.length / 2))); }
  const st = out.slice(1).map((x, i) => Math.abs(x - out[i])); console.log('maior salto entre teclas vizinhas (dB):', Math.max(...st).toFixed(1), ' médio:', (st.reduce((a, b) => a + b) / st.length).toFixed(2));
}
