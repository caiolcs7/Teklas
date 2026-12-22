// Pads tocáveis e pads contínuos (12 tons), feitos de gravações reais esticadas + camada analógica.
// npx vite-node scripts/build-pads.ts <pasta com os clones> <pads|drones|join> [nome...]  (join: monta o manifest dos pads contínuos)
import { mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SR, type St, read, write, slice, bounds, level, loop, cents } from './audio';
import { stretch } from './stretch';
import { add, buf, ensemble, env, osc, reseed, stack, svf } from './synth';
import { Reverb } from '../src/audio/reverb';
import { Biquad } from '../src/audio/biquad';
import type { SpaceType } from '../src/core/types';

const src = process.argv[2], kind = process.argv[3], only = process.argv.slice(4), cache = new Map<string, Promise<St>>();
const get = (f: string) => { let p = cache.get(f); if (!p) { p = read(f).then((x) => { const [a, b] = bounds(x, -30); return slice(x, a, b); }); cache.set(f, p); } return p; };
const near = (list: number[], m: number) => list.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
const PIANO = Array.from({ length: 30 }, (_, i) => 21 + 3 * i), STR = Array.from({ length: 20 }, (_, i) => 36 + 3 * i);
const FL = readdirSync(join(src, 'VCSL/Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet')).map((f) => { const m = /_([A-G]#?)(\d)_rr1/.exec(f)!; return { f, m: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].indexOf(m[1]) + 12 * (+m[2] + 2) }; }).filter((x) => x.m !== 42);
// a Karoryfer nomeia uma oitava acima do som real
const GD = join(src, 'karoryfer.black-and-green-guitars/Samples/black/ord'), GT = readdirSync(GD).flatMap((f) => { const m = /_([a-g]b?)(\d)_mf_rr1\.wav$/.exec(f); return m ? [{ f, m: ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'].indexOf(m[1]) + 12 * +m[2] }] : []; });
/** uma nota esticada do instrumento, nivelada */
async function voice(k: 'piano' | 'cordas' | 'flautas' | 'guitarra', m: number, secs: number, win = 32768): Promise<St> {
  let file: string, r: number, a = 0.6, b = 4; if (k === 'piano') { r = near(PIANO, m); file = join(src, `BengtNilsson.HeadroomPiano/Samples/HEADROOM PIANO LEVEL4 DECCA ${r}.flac`); a = 0.25; b = 2.4; } else if (k === 'cordas') { r = near(STR, m); file = join(src, `../strings-mix/${r}.ogg`); a = 1; b = 6; } else if (k === 'guitarra') { r = near(GT.map((x) => x.m), m); file = join(GD, GT.find((x) => x.m === r)!.f); a = 0.2; b = 2.6; } else { r = near(FL.map((x) => x.m), m); file = join(src, 'VCSL/Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet', FL.find((x) => x.m === r)!.f); a = 1; b = 6; }
  const x = await get(file), c = k === 'cordas' ? 0 : Math.max(-25, Math.min(25, cents(x, r, 1, 9600, 16384))), y = stretch(x, a, Math.min(b, x[0].length / SR - 0.6), secs, 2 ** ((m - r - c / 100) / 12), win), g = 10 ** ((-22 - level(y, SR, SR * 4)) / 20); for (const q of y) for (let i = 0; i < q.length; i++) q[i] *= g; return y;
}
/** reverb impresso no som (só a parte molhada é somada) */
function wet(x: St, type: SpaceType, decay: number, amt: number): St { const v = new Reverb(SR, type); v.set({ type, decay, predelay: 0.1, damp: 0.35, lowcut: 0.5, mix: 1 }); const o: St = [x[0].slice(), x[1].slice()]; for (let i = 0; i < x[0].length; i++) { v.tick(x[0][i], x[1][i]); o[0][i] += v.outL * amt; o[1][i] += v.outR * amt; } return o; }
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
function warm(m: number, secs: number, cut: number): St { const o = buf(secs), f = hz(m); stack(o, 'saw', f, 7, 13, 1, 0.4); stack(o, 'saw', f / 2, 3, 7, 0.6, 0.18); svf(o, 'lp', (t) => cut * (1 + 0.35 * Math.sin(t * 0.9 + m)) * 2 ** ((m - 60) / 30), 0.7, 4); const y = ensemble(o, 1, 0.6), g = 10 ** ((-22 - level(y, SR, SR * 4)) / 20); for (const q of y) for (let i = 0; i < q.length; i++) q[i] *= g; return y; }
function vowel(x: St): St { const o: St = [new Float32Array(x[0].length), new Float32Array(x[0].length)], c = () => [x[0].slice(), x[1].slice()] as St; for (const [f, q, g] of [[600, 2, 1], [1050, 3, 0.8], [2500, 4, 0.55], [3400, 4, 0.4]]) add(o, svf(c(), 'bp', (t) => f * (1 + 0.04 * Math.sin(t * 0.7)), q), g * 1.6); return add(o, x, 0.35); }
const shelf = (x: St, f: number, g: number): St => { const h = svf([x[0].slice(), x[1].slice()], 'hp', () => f, 0.7); return add(x, h, g); };

type Mk = (m: number, secs: number) => Promise<St>;
const POLY: Record<string, Mk> = {
  'pad-piano': async (m, s) => { const o = await voice('piano', m, s); add(o, await voice('piano', m + 12, s), 0.45); add(o, warm(m, s, 1100), 0.3); return shelf(wet(o, 'hall', 0.6, 0.6), 2500, 1.6); },
  'pad-cordas': async (m, s) => { const o = await voice('cordas', m, s); add(o, await voice('cordas', m + 12, s), 0.35); add(o, warm(m, s, 900), 0.3); return shelf(wet(o, 'church', 0.4, 0.5), 2500, 1.1); },
  'pad-shimmer': async (m, s) => { const o = await voice('cordas', m, s); add(o, await voice('piano', m + 12, s), 0.7); add(o, await voice('piano', m + 24, s), 0.35); add(o, warm(m, s, 1600), 0.35); return shelf(wet(svf(o, 'hp', () => 110, 0.7), 'shimmer', 0.55, 1.1), 3000, 1.5); },
  'pad-vozes': async (m, s) => { const o = vowel(await voice('cordas', m, s)); add(o, await voice('flautas', m, s), 0.6); return shelf(wet(o, 'cathedral', 0.35, 0.8), 2500, 1.4); },
};
/**
 * Pads contínuos: fundamental, quinta e oitavas, sem terça (servem para maior e menor). Cada parte respira
 * e passeia no estéreo em ciclos inteiros dentro do laço de 36 s: o som nunca para e a emenda não aparece.
 */
const LA = 4, LB = 40;
const stackOf = async (k: number, s: number, parts: [number, number, Mk][], move = 0.45): Promise<St> => {
  const o = buf(s); let n = 0;
  for (const [iv, g, f] of parts) { const x = await f(36 + k + iv, s), cy = [2, 3, 5, 4, 7, 3, 5][n % 7], ph = n * 2.4 + k, low = iv < 12, mv = low ? 0.12 : move, pw = low ? 0 : 0.35, w = (2 * Math.PI) / ((LB - LA) * SR); n++;
    for (let i = 0; i < o[0].length; i++) { const a = g * (1 + mv * Math.sin(w * cy * i + ph)) / (1 + mv * 0.4), q = pw * Math.sin(w * (cy - 1) * i + ph * 1.7); o[0][i] += x[0][i] * a * (1 - q); o[1][i] += x[1][i] * a * (1 + q); } }
  return o;
};
/** acabamento: graves no centro (caixa de igreja soma em mono), menos embolo em 300 Hz, brilho largo */
function polish(x: St, mud: number, pres: number, air: number): St {
  const n = x[0].length, side = new Float32Array(n), z = new Float32Array(n); for (let i = 0; i < n; i++) side[i] = (x[0][i] - x[1][i]) / 2; const h = new Biquad(SR, 'hp', 170, 0.7); h.set(0, true); h.run(side, z);
  for (let i = 0; i < n; i++) { const m = (x[0][i] + x[1][i]) / 2; x[0][i] = m + side[i] * 1.15; x[1][i] = m - side[i] * 1.15; }
  for (const [t, f, q, g] of [['hp', 38, 0.7, 0], ['pk', 310, 0.8, mud], ['pk', 2200, 0.7, pres], ['hs', 5500, 0.7, air]] as const) { const b = new Biquad(SR, t, f, q); b.set(g, true); b.run(x[0], x[1]); } return x;
}
const P: Mk = (m, s) => voice('piano', m, s, 65536), C: Mk = (m, s) => voice('cordas', m, s, 65536), F: Mk = (m, s) => voice('flautas', m, s, 65536), G: Mk = async (m, s) => ensemble(await voice('guitarra', m, s), 1, 0.4), A = (cut: number): Mk => async (m, s) => warm(m, s, cut);
const DRONES: Record<string, Mk> = {
  warm: async (k, s) => polish(wet(await stackOf(k, s, [[0, 0.7, A(600)], [12, 1, A(1100)], [19, 0.5, A(1000)], [24, 0.7, A(1700)], [24, 0.5, C], [31, 0.3, C], [36, 0.35, P]]), 'hall', 0.8, 0.8), -3, 1, 5),
  shimmer: async (k, s) => polish(wet(await stackOf(k, s, [[0, 0.45, A(700)], [12, 0.8, C], [19, 0.45, P], [24, 0.9, P], [31, 0.45, C], [36, 0.65, P], [48, 0.35, P]], 0.55), 'shimmer', 0.8, 1.3), -3, 1, 6),
  strings: async (k, s) => polish(wet(await stackOf(k, s, [[0, 0.8, C], [12, 1, C], [19, 0.55, C], [24, 0.85, C], [31, 0.4, C], [36, 0.45, C], [24, 0.3, A(1500)]]), 'cathedral', 0.45, 0.8), -3, 2, 5),
  piano: async (k, s) => polish(wet(await stackOf(k, s, [[0, 0.7, P], [12, 1, P], [19, 0.5, P], [24, 0.95, P], [31, 0.4, P], [36, 0.55, P], [48, 0.25, P]], 0.55), 'cathedral', 0.45, 0.8), -3, 2, 7),
  air: async (k, s) => { const o = vowel(await stackOf(k, s, [[12, 0.9, F], [19, 0.5, F], [24, 0.9, F], [24, 0.6, C], [36, 0.45, F]])); return polish(wet(add(o, await stackOf(k, s, [[0, 0.8, A(600)], [24, 0.3, C]]), 1), 'cathedral', 0.55, 1), -2, 1, 6); },
  // guitarra com pedal de volume, eco e reverb: preenche acima do baixo
  guitar: async (k, s) => polish(wet(await stackOf(k, s, [[0, 0.35, A(600)], [12, 0.8, G], [19, 0.6, G], [24, 1, G], [31, 0.5, G], [36, 0.6, G], [24, 0.35, C]], 0.6), 'shimmer', 0.65, 1.1), -3, 2, 5),
  // fundo de pregação: escuro, macio, quase parado
  foundation: async (k, s) => polish(svf(wet(await stackOf(k, s, [[0, 0.55, A(500)], [12, 0.85, A(900)], [12, 0.5, F], [19, 0.4, A(700)], [24, 0.5, C], [24, 0.35, F]], 0.25), 'church', 0.7, 0.8), 'lp', () => 3600, 0.6), -4, -1, 0),
};
/**
 * Firmeza: nivela devagar graves e o resto em separado (os batimentos do grave não puxam o brilho junto)
 * e segura a largura para que nada suma numa caixa mono.
 */
function steady(x: St): St {
  const n = x[0].length, lo: St = [x[0].slice(), x[1].slice()], lp = new Biquad(SR, 'lp', 240, 0.6); lp.set(0, true); lp.run(lo[0], lo[1]); const hi: St = [x[0].map((v, i) => v - lo[0][i]), x[1].map((v, i) => v - lo[1][i])];
  for (const b of [lo, hi]) {
    const H = SR / 20, W = 10, m = Math.floor(n / H), e = Array.from({ length: m }, (_, k) => { let q = 0; for (let i = k * H; i < (k + 1) * H; i++) q += b[0][i] ** 2 + b[1][i] ** 2; return q / H; }), r = e.map((_, k) => { let q = 0, w = 0; for (let j = Math.max(0, k - W); j <= Math.min(m - 1, k + W); j++) { const h = 1 + Math.cos((Math.PI * (j - k)) / (W + 1)); q += e[j] * h; w += h; } return q / w; });
    const ref = r.slice(LA * 20, LB * 20).reduce((a, v) => a + v, 0) / ((LB - LA) * 20), g = r.map((v) => Math.min(2.2, Math.max(0.45, (ref / (v + ref * 1e-3)) ** 0.36)));
    for (let i = 0; i < n; i++) { const p = Math.min(m - 1.001, Math.max(0, i / H - 0.5)), k = Math.floor(p), q = g[k] + (g[k + 1] - g[k]) * (p - k); b[0][i] *= q; b[1][i] *= q; }
  }
  let M = 0, S = 0; for (let i = 0; i < n; i++) { const a = lo[0][i] + hi[0][i], c = lo[1][i] + hi[1][i]; x[0][i] = a; x[1][i] = c; M += (a + c) ** 2; S += (a - c) ** 2; }
  const w = Math.min(1, Math.sqrt((0.42 * M) / S)); for (let i = 0; i < n; i++) { const a = (x[0][i] + x[1][i]) / 2, d = ((x[0][i] - x[1][i]) / 2) * w; x[0][i] = a + d; x[1][i] = a - d; } return x;
}
async function out(dir: string, name: string, id: string, root: number, x: St, a: number, b: number, xf: number, ref: number): Promise<object> {
  const y = loop(x, Math.round(a * SR), Math.round(b * SR), Math.round(xf * SR)); if (y[0].some((v) => !Number.isFinite(v))) throw new Error(`som inválido: ${id}`); let pk = 0; for (const c of y) for (const v of c) pk = Math.max(pk, Math.abs(v)); for (const c of y) for (let i = 0; i < c.length; i++) c[i] *= 0.8 / pk; await write(join(dir, `${name}.ogg`), y, { kbps: id.startsWith('drone:') ? 160 : 192 }); const n = y[0].length, g = +(10 ** ((ref - level(y, a * SR, Math.min(b * SR, a * SR + 6 * SR))) / 20)).toFixed(4);
  return { id, root, velLow: 1, velHigh: 127, tune: 0, gl: g, gr: g, lag: 0, head: `${name}.ogg`, tail: null, headFrames: n, tailStart: n, totalFrames: n, loop: [a * SR, b * SR] };
}
const credit = 'Feito a partir de Headroom Piano (Bengt Nilsson, CC BY 4.0), VSCO 2 CE, VCSL e Black And Green Guitars (CC0), com processamento do Teklas.';
if (kind === 'join') { const dir = 'public/samples/drone', parts = readdirSync(dir).filter((f) => f.startsWith('part-')), novo = parts.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id: string }[]), ids = new Set(novo.map((e) => e.id)); let antes: { id: string }[] = []; try { antes = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).sets.alta; } catch { /* primeira vez */ } const set = [...antes.filter((e) => !ids.has(e.id)), ...novo]; writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: 'drone-2', instrument: 'drone', credit, sets: { alta: set, leve: set }, release: [], pedal: [] })); for (const f of parts) rmSync(join(dir, f)); console.log('tons:', set.length); process.exit(0); }
for (const id of only.length ? only : Object.keys(kind === 'pads' ? POLY : DRONES)) {
  const t = Date.now(); if (kind === 'pads') { const dir = join('public/samples', id); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); const set: object[] = []; for (let r = 36; r <= 96; r += 4) { reseed(r); set.push(await out(dir, `${r}`, `${id}:${r}`, r, env(await POLY[id](r, 11), (q) => Math.min(1, 0.25 + q * 1.5)), 2.5, 10, 2.2, -20)); } writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: `${id}-1`, instrument: id, credit, sets: { alta: set, leve: set }, release: [], pedal: [] })); }
  else { const dir = join('public/samples/drone'); mkdirSync(dir, { recursive: true }); const set: object[] = []; for (let k = 0; k < 12; k++) { reseed(k + 40); set.push(await out(dir, `${id}-${k}`, `drone:${id}:${k}`, 60, steady(await DRONES[id](k, LB + 1)), LA, LB, 4, -20)); } writeFileSync(join(dir, `part-${id}.json`), JSON.stringify(set)); }
  console.log(id, ((Date.now() - t) / 1000).toFixed(0), 's');
}
