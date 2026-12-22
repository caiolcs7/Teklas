// Onde nasce a aspereza: distorção criada por cada estágio com os presets reais. npx vite-node tools/diagnose.ts [força] [preset...]
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { Limiter } from '../src/audio/limiter';
import { Held } from '../src/audio/level';
import { Comp } from '../src/audio/modfx';
import { FACTORY } from '../src/core/factory';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import { route } from '../src/core/router';
import { pickSample, type SampleRef } from '../src/samples/manifest';
import { load, fullRef, SR } from './lib';
/** ganho que varia dentro da onda = distorção. dB em relação ao sinal */
class Side { g: number[] = []; x: number[] = []; add(g: number, x: number) { if (hold) return; this.g.push(g); this.x.push(x); }
  rel(): number { const n = this.g.length, W = 260; let s = 0; const c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + this.g[i]; let d = 0, e = 1e-20; for (let i = W; i < n - W; i++) { s = (c[i + W] - c[i - W]) / (2 * W); d += ((this.g[i] - s) * this.x[i]) ** 2; e += (s * this.x[i]) ** 2; } return 10 * Math.log10(d / e + 1e-12); }
  hit(): number { return (100 * this.g.filter((v) => v < 0.98).length) / this.g.length; } min(): number { return 20 * Math.log10(this.g.reduce((a, v) => Math.min(a, v), 9)); } }
let hold = false; // só o trecho sustentado: no ataque o compressor deve mesmo se mexer
let lim = new Side(), comp = new Side(); const lp = Limiter.prototype.process;
Limiter.prototype.process = function (l, r) { const a = l.slice(); lp.call(this, l, r); for (let i = 0; i < l.length; i++) if (Math.abs(a[i]) > 1e-5) lim.add(l[i] / a[i], a[i]); };
const cp = (Comp.prototype as any).tick; (Comp.prototype as any).tick = function (a: number, b: number) { cp.call(this, a, b); if (Math.abs(a) > 1e-5) comp.add(this.x / a, a); };
const vel = +(process.argv[2] ?? 100), ids = process.argv.slice(3), man = new Map<string, SampleRef[]>();
const C = [[36, 48, 60, 64, 67, 72], [41, 53, 60, 65, 69, 77]];
for (const p of FACTORY.filter((x) => !ids.length || ids.includes(x.id))) {
  lim = new Side(); comp = new Side(); const e = new EngineCore(SR, 96); e.message({ t: 'preset', p }); const mono = VA[p.layers[0].instrument]?.mono, got = new Map<string, Map<string, SampleRef>>(), ch = mono ? [[67], [72]] : p.id === 'bass' ? [[36], [43]] : C;
  for (const c of ch) for (const n of c) for (const t of route(p, n, vel)) { const l = p.layers.find((q) => q.id === t.layerId)!, id = l.instrument; if (VA[id]) continue; if (!man.has(id)) man.set(id, load(id).sets.alta as unknown as SampleRef[]); for (let k = 0; k < 4; k++) { const s = pickSample(man.get(id)!, t.note, colorVel(t.velocity, l.fx.eq.high / 12, INSTRUMENTS[id].color), k + 1), g = got.get(id) ?? new Map(); got.set(id, g); if (!g.has(s.id)) g.set(s.id, fullRef(id, s as never)); } }
  for (const [id, g] of got) e.message({ t: 'samples', instrument: id, s: [...g.values()] });
  const l = new Float32Array(128), r = new Float32Array(128); let gl = new Side(); const T = Math.floor((1.6 * SR) / 128);
  const hd = new Held(SR, 0.06), m = (e as any).master, mp = m.process; m.process = function (a: Float32Array, b: Float32Array) { let { env, env2, comp: c } = this; for (let i = 0; i < a.length; i++) { const q = hd.tick(a[i] ** 2 + b[i] ** 2); env += (q - env) * (q > env ? this.atk : this.rel); env2 += (env - env2) * this.k2; if (Math.abs(a[i]) > 1e-5) gl.add((1 + c * 0.35) / Math.sqrt(1 + env2 * c * 6), a[i]); } mp.call(this, a, b); };
  ch.forEach((c, k) => { for (const n of c) e.message({ t: 'midi', d: new Uint8Array([0x90, n, vel]) }); for (let b = 0; b < T; b++) { hold = k > 0 || b < 0.25 * SR / 128; e.process(l, r); } for (const n of c) e.message({ t: 'midi', d: new Uint8Array([0x80, n, 0]) }); });
  const f = (s: Side) => (s.g.length ? s.rel().toFixed(0).padStart(4) : '   -'); console.log(p.name.padEnd(18), `comp canal ${f(comp)} dB | cola ${f(gl)} dB | limiter ${f(lim)} dB, ativo ${lim.hit().toFixed(0).padStart(3)}%, até ${lim.min().toFixed(1)} dB`);
}
