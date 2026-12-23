// Revisão geral do motor: atraso da nota, efeitos nos extremos, estalos ao mexer, custo. npx vite-node tools/check-effects.ts [atraso|efeitos|custo]
import { route } from '../src/core/router';
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { CHAIN, defaultFx } from '../src/core/preset';
import { FACTORY } from '../src/core/factory';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import { pickSample, type SampleRef } from '../src/samples/manifest';
import type { LayerFx, Preset } from '../src/core/types';
import { db, fullRef, load, SR } from './lib';

const want = process.argv[2], cache = new Map<string, SampleRef>();
const feed = (e: EngineCore, p: Preset, notes: number[], vel: number) => {
  const by = new Map<string, SampleRef[]>();
  for (const n of notes) for (const t of route(p, n, vel)) { const l = p.layers.find((x) => x.id === t.layerId)!, id = l.instrument; if (VA[id]) continue; const man = load(id).sets.alta as unknown as SampleRef[], s = pickSample(man, t.note, colorVel(t.velocity, l.fx.bright ?? 0, INSTRUMENTS[id].color), 1), k = id + s.id; let r = cache.get(k); if (!r) cache.set(k, (r = fullRef(id, s as never))); by.set(id, [...(by.get(id) ?? []).filter((x) => x.id !== r!.id), { ...r, users: 0 }]); }
  for (const [instrument, s] of by) e.message({ t: 'samples', instrument, s });
};
const on = (e: EngineCore, n: number, v = 100) => e.message({ t: 'midi', d: new Uint8Array([0x90, n, v]) }), off = (e: EngineCore, n: number) => e.message({ t: 'midi', d: new Uint8Array([0x80, n, 0]) });
const run = (e: EngineCore, secs: number) => { const n = Math.ceil((secs * SR) / 128), L = new Float32Array(n * 128), R = new Float32Array(n * 128); for (let b = 0; b < n; b++) e.process(L.subarray(b * 128, b * 128 + 128), R.subarray(b * 128, b * 128 + 128)); return [L, R]; };
const peak = (x: Float32Array[]) => { let m = 0; for (const c of x) for (const v of c) { if (!Number.isFinite(v)) return NaN; m = Math.max(m, Math.abs(v)); } return m; };
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

if (!want || want === 'atraso') {
  const out: [string, number][] = [];
  for (const p of FACTORY) { const n = p.layers.some((l) => l.instrument.startsWith('baixo')) ? 40 : 64, e = new EngineCore(SR, 32); e.message({ t: 'preset', p }); feed(e, p, [n], 110); run(e, 0.05); on(e, n, 110); const [L, R] = run(e, 0.5); let i = 0; while (i < L.length && Math.abs(L[i]) + Math.abs(R[i]) < 1e-4) i++; out.push([p.name, (1000 * i) / SR]); }
  out.sort((a, b) => b[1] - a[1]); const v = out.map((x) => x[1]).sort((a, b) => a - b); console.log(`atraso do motor até o primeiro som: mediana ${v[v.length >> 1].toFixed(1)} ms; maiores: ${out.slice(0, 8).map((x) => `${x[0]} ${x[1].toFixed(1)}`).join(', ')}`);
}
if (!want || want === 'efeitos') {
  const base = FACTORY.find((p) => p.id === 'grand-live') ?? FACTORY[0], bad: string[] = [], D = defaultFx() as unknown as Record<string, Record<string, unknown>>;
  const mk = (fx: Partial<LayerFx>): Preset => ({ ...base, id: 't', layers: [{ ...base.layers[0], fx: { ...defaultFx(), ...fx } }] });
  const play = (a: Preset, b?: Preset) => { const e = new EngineCore(SR, 32); e.message({ t: 'preset', p: a }); feed(e, a, [48, 60, 64, 67], 100); [48, 60, 64, 67].forEach((n) => on(e, n)); const x = run(e, 0.8); if (b) e.message({ t: 'preset', p: b }); return [x, run(e, 0.8)]; };
  /** quina na onda logo após a mudança, contra a maior quina do som antes e depois: acima de 3 é estalo */
  const click = ([was, x]: Float32Array[][]) => { const d = (y: Float32Array, a: number, b: number) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(y[i] - 2 * y[i - 1] + y[i - 2])); return m; }; return d(x[0], 2, 2400) / (Math.max(d(x[0], 12000, 36000), d(was[0], 26000, 38000)) + 1e-9); };
  const [, dry] = play(mk({})), ref = rms(dry[0]);
  for (const k of CHAIN) {
    const cfg = D[k], nums = Object.keys(cfg).filter((q) => typeof cfg[q] === 'number'), line: string[] = [];
    for (const v of [0, 0.5, 1]) { const f = { ...cfg, on: true, ...Object.fromEntries(nums.map((q) => [q, v])) }, on1 = mk({ [k]: f } as Partial<LayerFx>), [, x] = play(on1), pk = peak(x), g = db(rms(x[0])) - db(ref); line.push(`${v}: ${g.toFixed(1)} dB`); if (!Number.isFinite(pk) || pk > 1) bad.push(`${k} em ${v}: pico ${pk}`); if (v === 0.5) { const a = click(play(mk({}), on1)), b = click(play(on1, mk({}))); line.push(`liga ${a.toFixed(1)}x, desliga ${b.toFixed(1)}x`); if (a > 3 || b > 3) bad.push(`${k}: estalo ${a.toFixed(1)} / ${b.toFixed(1)}`); } }
    console.log(k.padEnd(8), line.join(' | '));
  }
  const all = Object.fromEntries(CHAIN.map((k) => [k, { ...D[k], on: true }])) as unknown as Partial<LayerFx>;
  for (const order of [CHAIN, [...CHAIN].reverse()]) { const [, x] = play(mk({ ...all, order: [...order] })), pk = peak(x); console.log('todos ligados', order[0], 'primeiro: pico', db(pk).toFixed(1), 'dBFS, nível', (db(rms(x[0])) - db(ref)).toFixed(1), 'dB'); if (!(pk <= 1)) bad.push('todos: ' + pk); }
  console.log(bad.length ? 'PROBLEMAS: ' + bad.join('; ') : 'efeitos sem problema');
}
if (!want || want === 'custo') {
  const p = FACTORY.find((x) => x.name === 'Worship Piano')!, N = [36, 43, 48, 52, 55, 60, 64, 67, 72, 76], fx = defaultFx();
  const cost = (room: boolean) => { const e = new EngineCore(SR, 48); e.message({ t: 'preset', p }); feed(e, p, N, 100); if (room) { const d = load('bateria-louvor').sets.alta as unknown as SampleRef[]; e.message({ t: 'samples', instrument: 'bateria-louvor', s: d.slice(0, 1).map((x) => ({ ...fullRef('bateria-louvor', x as never), users: 0 })) }); e.message({ t: 'drums', inst: 'bateria-louvor', vol: 0.8, fx: { ...fx, reverb: 0.3 }, keys: false }); } N.forEach((n) => on(e, n)); if (room) e.message({ t: 'hit', pad: 0, vel: 100 }); run(e, 1.5); let best = 1e9; for (let i = 0; i < 6; i++) { if (room) e.message({ t: 'hit', pad: 0, vel: 100 }); const t = performance.now(); run(e, 0.5); best = Math.min(best, performance.now() - t); } N.forEach((n) => off(e, n)); return best / 5; };
  cost(true); const a = cost(false), b = cost(true); console.log(`custo do motor (% de um núcleo): 10 notas em 2 sons ${a.toFixed(1)}; com bateria e sala própria ${b.toFixed(1)}`);
}
