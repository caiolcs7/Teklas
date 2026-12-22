// Revisão de cada timbre, tecla a tecla, no motor real. npx vite-node tools/review.ts [ids...]
// eq: quanto o canal muda a gravação original por oitava (dB, sobre 1 kHz) | saltos entre teclas vizinhas (nível e brilho)
// afin: desvio de afinação (cents) | ataque (ms até metade do pico) | din: diferença toque 35→120 (dB) e brilho | ruído de fundo
import { route } from '../src/core/router';
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { defaultFx } from '../src/core/preset';
import { FACTORY } from '../src/core/factory';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import { pickSample, type SampleRef } from '../src/samples/manifest';
import type { Preset } from '../src/core/types';
import { db, fullRef, kw, load, power, rms, SR } from './lib';

const ids = process.argv.slice(2), N = 16384;
const OUT: Record<string, [number, number]> = { baixo: [28, 55], 'baixo-synth': [28, 55], guitarra: [40, 76] };
const med = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;
for (const id of Object.keys(INSTRUMENTS).filter((i) => !INSTRUMENTS[i].kit && (!ids.length || ids.includes(i)))) {
  const man = VA[id] ? null : (load(id).sets.alta as unknown as SampleRef[]), cache = new Map<string, SampleRef>(), def = INSTRUMENTS[id];
  const p: Preset = { ...FACTORY[0], id: 'r', comp: 0, reverb: { ...FACTORY[0].reverb, mix: 0 }, layers: [{ ...FACTORY[0].layers[0], instrument: id, volume: 0.55, fx: { ...defaultFx(), reverb: 0 } }] };
  const play = (note: number, vel: number, secs: number, raw: boolean): [Float32Array, Float32Array] => {
    const e = new EngineCore(SR, 8, undefined, raw); e.message({ t: 'preset', p });
    if (man) { const t = route(p, note, vel)[0], s = pickSample(man, t.note, colorVel(t.velocity, 0, def.color), 1); let r = cache.get(s.id); if (!r) cache.set(s.id, (r = fullRef(id, s as never))); e.message({ t: 'samples', instrument: id, s: [{ ...r, users: 0 }] }); }
    e.message({ t: 'midi', d: new Uint8Array([0x90, note, vel]) }); const n = Math.ceil((secs * SR) / 128), L = new Float32Array(n * 128), R = new Float32Array(n * 128); for (let b = 0; b < n; b++) e.process(L.subarray(b * 128, b * 128 + 128), R.subarray(b * 128, b * 128 + 128)); return [L, R];
  };
  const slow = (VA[id]?.a ?? 0) > 0.1 || def.group === 'Pads' || def.group === 'Strings' && id !== 'harpa', T = slow ? 4 : 0.75, at = slow ? Math.round(1.1 * SR) : Math.round(0.06 * SR), [lo, hi] = OUT[id] ?? [40, 91];
  const spec = (x: [Float32Array, Float32Array]) => { const a = power(x[0], at, N), b = power(x[1], at, N); return a.map((v, i) => v + b[i]); };
  const oct = (P: Float64Array) => [63, 125, 250, 500, 1000, 2000, 4000, 8000].map((f) => { let s = 0; for (let i = Math.ceil(((f / 1.414) * N) / SR); i < (f * 1.414 * N) / SR; i++) s += P[i]; return s; });
  /** brilho: harmônicos acima do 3º contra os três primeiros, em dB (não depende da altura da nota) */
  const bri = (P: Float64Array, note: number) => { const f = 3.5 * 440 * 2 ** ((note - 69) / 12); let a = 1e-20, b = 1e-20; for (let i = 5; i < (12000 * N) / SR; i++) if (i > (f * N) / SR) a += P[i]; else b += P[i]; return 10 * Math.log10(a / b); };
  /** altura pelo pico interpolado do parcial mais forte perto de f, 2f e 3f */
  const tune = (P: Float64Array, note: number) => { const f0 = 440 * 2 ** ((note - 69) / 12), c: number[] = []; for (const h of note < 50 ? [2, 3, 4] : note < 62 ? [1, 2, 3] : [1, 2]) { const k = (f0 * h * N) / SR, w = Math.max(3, k * 0.028); let m = 0; for (let i = Math.floor(k - w); i <= k + w; i++) if (P[i] > P[m] || !m) m = i; const a = Math.log(P[m - 1] + 1e-20), b = Math.log(P[m] + 1e-20), d = Math.log(P[m + 1] + 1e-20); c.push(1200 * Math.log2(((m + (0.5 * (a - d)) / (a - 2 * b + d)) / k))); } return med(c); };
  const lv: number[] = [], ce: number[] = [], tu: number[] = [], sum = [0, 0, 0, 0, 0, 0, 0, 0], sumR = [...sum], att: number[] = [], ini: number[] = [];
  for (let n = lo; n <= hi; n++) {
    const x = play(n, 85, T, false), P = spec(x); { const w = slow ? 2.6 * SR : 14000; lv.push(db(Math.hypot(rms(kw(x[0]), at, at + w), rms(kw(x[1]), at, at + w)))); } ce.push(bri(P, n)); tu.push(tune(P, n));
    let pk = 0; for (let i = 0; i < SR * 0.4; i++) pk = Math.max(pk, Math.abs(x[0][i]) + Math.abs(x[1][i])); let k = 0; while (k < x[0].length && Math.abs(x[0][k]) + Math.abs(x[1][k]) < pk / 2) k++; att.push((1000 * k) / SR); let q = 0; while (q < x[0].length && Math.abs(x[0][q]) + Math.abs(x[1][q]) < pk / 30) q++; ini.push((1000 * q) / SR);
    if ((n - lo) % 4 === 0) { oct(P).forEach((v, i) => (sum[i] += v)); oct(spec(play(n, 85, T, true))).forEach((v, i) => (sumR[i] += v)); }
  }
  const step = (v: number[], f: (a: number, b: number) => number) => { let m = 0, w = 0; for (let i = 1; i < v.length; i++) { const d = Math.abs(f(v[i], v[i - 1])); if (d > m) { m = d; w = lo + i; } } return [m, w]; };
  const sl = step(lv, (a, b) => a - b), sc = step(ce, (a, b) => a - b), mt = tu.reduce((m, v, i) => (Math.abs(v) > Math.abs(m[0]) ? [v, lo + i] : m), [0, 0]);
  const dyn = [52, 64, 76].map((n) => { const m = id.startsWith('baixo') ? n - 20 : n, a = play(m, 35, T, false), b = play(m, 120, T, false); return [db(rms(b[0], at)) - db(rms(a[0], at)), bri(spec(b), m) - bri(spec(a), m)]; });
  const eq = sum.map((v, i) => 10 * Math.log10((v / sum[4]) / (sumR[i] / sumR[4])));
  if (process.env.V) console.log(id, lv.map((v, i) => `${lo + i}:${(v - med(lv)).toFixed(0)}/${ce[i].toFixed(0)}/${ini[i].toFixed(0)}`).join(' '));
  const range = Math.max(...lv) - Math.min(...lv);
  console.log(id.padEnd(18), 'eq', eq.map((v) => v.toFixed(0).padStart(3)).join(''), '| nível', range.toFixed(1), `salto ${sl[0].toFixed(1)}@${sl[1]}`, `brilho ${sc[0].toFixed(1)} dB@${sc[1]}`, '| afin', med(tu).toFixed(1), `pior ${mt[0].toFixed(0)}@${mt[1]}`, '| início', med(ini).toFixed(0), `máx ${Math.max(...ini).toFixed(0)}@${lo + ini.indexOf(Math.max(...ini))}`, '| ataque', med(att).toFixed(0), `máx ${Math.max(...att).toFixed(0)}@${lo + att.indexOf(Math.max(...att))}`, '| din', med(dyn.map((d) => d[0])).toFixed(0), 'dB, brilho', med(dyn.map((d) => d[1])).toFixed(1));
}
