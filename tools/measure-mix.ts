// Toca passagens de louvor no motor real (fora do navegador) e mede o resultado. npx vite-node tools/measure-mix.ts [preset]
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { route } from '../src/core/router';
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { defaultFx } from '../src/core/preset';
import { FACTORY } from '../src/core/factory';
import { pickSample, staticSample, type SampleRef } from '../src/samples/manifest';
import { load, fullRef, SR, db, power } from './lib';
import { VA } from '../src/core/va-patches';
import { INSTRUMENTS } from '../src/core/instruments';
import type { Preset } from '../src/core/types';

const man = new Map<string, SampleRef[]>(), cache = new Map<string, Map<string, SampleRef>>();
/** decodifica só o que a passagem usa */
function need(p: Preset, phys: number, vel: number): void { for (const t of route(p, phys, vel)) { const l = p.layers.find((x) => x.id === t.layerId)!, id = l.instrument; if (VA[id]) continue; if (!man.has(id)) { man.set(id, load(id).sets.alta as unknown as SampleRef[]); cache.set(id, new Map()); } const e = pickSample(man.get(id)!, t.note, colorVel(t.velocity, l.fx.eq.high / 12, INSTRUMENTS[id].color)), c = cache.get(id)!; if (!c.has(e.id)) c.set(e.id, fullRef(id, e as never)); } }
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
  for (const x of ev) if (x[1] === 0x90) need(p, x[2], x[3]);
  for (const [id, c] of cache) e.message({ t: 'samples', instrument: id, s: [...c.values()].map((s) => ({ ...s, users: 0 })) });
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

const arg = process.argv.slice(2), solo = arg[0] === 'solo', keys = arg[0] === 'teclas';
const list: Preset[] = solo || keys ? Object.keys(INSTRUMENTS).filter((i) => arg.length < 2 || arg.includes(i)).map((i) => ({ ...FACTORY[0], id: `i-${i}`, name: i, comp: solo ? 0.5 : 0, layers: [{ ...FACTORY[0].layers[0], instrument: i, fx: defaultFx() }] })) : FACTORY.filter((x) => !arg.length || arg.includes(x.id));
for (const p of list) {
  if (keys) { const out: number[] = []; for (let n = 40; n <= 88; n++) { const { L, R } = render(p, [[0, 0x90, n, 85]], 1, true); let q = 0; for (let i = 0; i < L.length; i++) q += L[i] ** 2 + R[i] ** 2; out.push(db(Math.sqrt(q / L.length / 2))); } const st = out.slice(1).map((x, i) => Math.abs(x - out[i])); console.log(p.name.padEnd(20), 'maior salto entre teclas', Math.max(...st).toFixed(1), 'dB em', 41 + st.indexOf(Math.max(...st))); cache.clear(); man.clear(); continue; }
  const { L, R, load: cpu, vmax } = render(p, song(80, +(process.env.SECS ?? 13)), +(process.env.SECS ?? 13) + 1); const m = lufs(L, R, `mix-${p.id}`), M = L.map((x, i) => (x + R[i]) / 2), mm = lufs(M, M, `mono-${p.id}`);
  console.log(p.name.padEnd(20), `${m.I.toFixed(1)} LUFS`, `pico ${m.TP.toFixed(1)}`, `mono ${(mm.I - m.I).toFixed(1)}`, `vozes ${vmax}`, `CPU ${(cpu * 100).toFixed(1)}%`, '|', bands(L)); cache.clear(); man.clear();
}
