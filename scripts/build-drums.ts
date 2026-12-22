// Baterias do Teklas: 3 kits de 12 peças. npx vite-node scripts/build-drums.ts <pasta com os clones> [kit...]
// Peça i toca na nota 36+i. Gravações: Big Rusty Drums (Karoryfer) e VCSL, ambas CC0; o kit eletrônico é síntese própria.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SR, type St, read, write, pool, slice, fadeOut, bounds, level, resample } from './audio';
import { reseed, svf } from './synth';
import { Biquad } from '../src/audio/biquad';
import { Reverb } from '../src/audio/reverb';
import type { SpaceType } from '../src/core/types';

const src = process.argv[2], only = process.argv.slice(3), D = join(src, 'karoryfer.big-rusty-drums/Samples'), I = join(src, 'VCSL/Idiophones/Struck Idiophones');
type Eq = ['hp' | 'lp' | 'ls' | 'pk' | 'hs', number, number, number][];
type Fx = { eq?: Eq; sat?: number; tune?: number; room?: [SpaceType, number, number]; len?: number; wide?: number };
type Piece = { lev: number; hits: { lo: number; hi: number; make: () => Promise<St> }[] };
const zero = (s: number): St => [new Float32Array(Math.round(s * SR)), new Float32Array(Math.round(s * SR))];
/** acabamento de cada batida: afinação, equalização, saturação (cola e corpo) e sala */
function finish(x: St, f: Fx): St {
  if (f.tune) x = resample(x, 2 ** (f.tune / 12)); const n = Math.round(Math.min(f.len ?? 6, x[0].length / SR + (f.room ? 1.6 : 0)) * SR), y = zero(n / SR); for (let c = 0; c < 2; c++) y[c].set(x[c].subarray(0, Math.min(n, x[c].length)));
  for (const [k, hz, q, g] of f.eq ?? []) { const b = new Biquad(SR, k, hz, q); b.set(g, true); b.run(y[0], y[1]); }
  let pk = 1e-6; for (const c of y) for (const v of c) pk = Math.max(pk, Math.abs(v)); const s = f.sat ?? 0; for (const c of y) for (let i = 0; i < n; i++) { const v = c[i] / pk; c[i] = s ? v * (1 - s) + s * 0.75 * Math.tanh(v * 3.2) : v; }
  if (f.room) { const [type, decay, amt] = f.room, r = new Reverb(SR, type); r.set({ type, decay, predelay: 0.06, damp: 0.35, lowcut: 0.55, mix: 1 }); for (let i = 0; i < n; i++) { r.tick(y[0][i], y[1][i]); y[0][i] += r.outL * amt; y[1][i] += r.outR * amt; } }
  return fadeOut(y, Math.min(n * 0.4, SR * 1.2));
}
/** soma os microfones de uma batida: pasta, ganho */
async function mics(dir: string, name: string, m: [string, number][]): Promise<St> { const x = await Promise.all(m.map(([k]) => read(join(D, dir, k, name)))), n = Math.max(...x.map((y) => y[0].length)), o = zero(n / SR); x.forEach((y, j) => { for (let c = 0; c < 2; c++) for (let i = 0; i < y[c].length; i++) o[c][i] += y[c][i] * m[j][1]; }); const [a, b] = bounds(o, -34, -62); return slice(o, a, b); }
/** três forças (camadas gravadas escolhidas) com duas variações cada */
const hit = (dir: string, pre: string, vl: [number, number, number], m: [string, number][], fx: Fx, lev: number, rrs = [1, 3]): Piece => ({ lev, hits: vl.flatMap((v, i) => rrs.map((rr) => ({ lo: [1, 56, 100][i], hi: [55, 99, 127][i], make: async () => finish(await mics(dir, `${pre}_vl${v}_rr${rr}.flac`, m), fx) }))) });
const one = (file: string, fx: Fx, lev: number): Piece => ({ lev, hits: [{ lo: 1, hi: 127, make: async () => { const x = await read(join(I, file)), [a, b] = bounds(x, -44, -60); return finish(slice(x, a, b), fx); } }] });
const alts = (files: string[], fx: Fx, lev: number): Piece => ({ lev, hits: files.flatMap((f) => one(f, fx, lev).hits) });
const layer = async (list: [St, number, number?][]): Promise<St> => { const n = Math.max(...list.map(([x, , d]) => x[0].length + Math.round((d ?? 0) * SR))), o = zero(n / SR); for (const [x, g, d] of list) { const at = Math.round((d ?? 0) * SR); for (let c = 0; c < 2; c++) for (let i = 0; i < x[c].length; i++) o[c][i + at] += x[c][i] * g; } return o; };
let sd = 3; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 1073741823.5 - 1; };
/** tom com queda de altura */
const thump = (f0: number, f1: number, fall: number, dec: number, s: number): St => { const o = zero(s); let p = 0; for (let i = 0; i < o[0].length; i++) { const t = i / SR; p += (f1 + (f0 - f1) * Math.exp(-t / fall)) / SR; o[0][i] = o[1][i] = Math.sin(2 * Math.PI * p) * Math.exp(-t / dec) * Math.min(1, t * 900); } return o; };
const hiss = (s: number, e: (t: number) => number): St => { const o = zero(s); for (let i = 0; i < o[0].length; i++) { const g = e(i / SR); o[0][i] = rnd() * g; o[1][i] = rnd() * g; } return o; };
const synth = (make: () => Promise<St> | St, fx: Fx, lev: number): Piece => ({ lev, hits: [{ lo: 1, hi: 127, make: async () => finish(await make(), fx) }] });
const back = (x: St): St => [x[0].slice().reverse(), x[1].slice().reverse()];

const TOM: Eq = [['hp', 45, 0.8, 0], ['ls', 110, 0.7, 4], ['pk', 380, 0.9, -7], ['pk', 3600, 0.8, 4]], KIT: [string, number][] = [['cl', 1], ['oh', 0.7], ['sn', 0.2]];
const claps = [1, 2, 3, 4].map((k) => `Claps/Clap_rr${k}.wav`), S1 = 'Suspended Cymbal 1/', S2 = 'Suspended Cymbal 2/', SH = 'Shaker, Small/Mid_Shaker';
const KITS: Record<string, Piece[]> = {
  // grande e afinado baixo, com sala: refrão de louvor
  'bateria-louvor': [
    hit('kick_24/kick', 'k', [4, 8, 13], [['kick', 1], ['oh', 0.35], ['sn', 0.12]], { eq: [['hp', 32, 0.8, 0], ['pk', 62, 1, 6], ['pk', 340, 0.8, -9], ['pk', 3400, 0.9, 6], ['hs', 9000, 0.7, -3]], sat: 0.45, room: ['studio', 0.4, 0.22], len: 1.6 }, 1),
    hit('snare_14/sidestick', 'sn_ss', [2, 3, 4], [['top', 1], ['oh', 0.8]], { eq: [['hp', 180, 0.8, 0], ['pk', 1700, 1, 3]], room: ['hall', 0.3, 0.5], len: 2.2 }, -6),
    hit('snare_14/center', 'sn_center', [3, 6, 10], [['top', 1], ['btm', 0.5], ['oh', 0.8]], { tune: -2.5, eq: [['hp', 90, 0.8, 0], ['pk', 185, 1, 5], ['pk', 480, 1, -5], ['pk', 4200, 0.7, 4], ['hs', 8000, 0.7, 2]], sat: 0.45, room: ['hall', 0.32, 0.75], len: 2.8 }, -1),
    alts(claps, { eq: [['hp', 350, 0.8, 0], ['pk', 1500, 1, 3]], sat: 0.3, room: ['hall', 0.35, 0.7], len: 2.4 }, -5),
    hit('tom_18/center', 't18', [3, 5, 8], KIT, { tune: -3, eq: TOM, sat: 0.35, room: ['hall', 0.35, 0.6], len: 3.6 }, 0),
    hit('tom_15/center', 't15', [3, 5, 7], KIT, { tune: -2, eq: TOM, sat: 0.35, room: ['hall', 0.35, 0.6], len: 3.2 }, -1),
    hit('tom_14/center', 't14', [2, 4, 6], KIT, { tune: -0.5, eq: TOM, sat: 0.35, room: ['hall', 0.35, 0.6], len: 3 }, -1),
    hit('hihat_14/tc', 'ht_tc', [3, 5, 8], [['cl', 1], ['oh', 0.5]], { eq: [['hp', 320, 0.8, 0], ['hs', 7000, 0.7, 2]], len: 1 }, -11),
    hit('hihat_14/open', 'ht_open', [2, 4, 6], [['cl', 1], ['oh', 0.6]], { eq: [['hp', 320, 0.8, 0], ['hs', 7000, 0.7, 2]], len: 3 }, -10),
    hit('ride_22/rd', 'rd', [3, 6, 10], [['cl', 1], ['oh', 0.8]], { eq: [['hp', 220, 0.8, 0]], len: 5 }, -9),
    hit('crash_17/cr', 'cr', [2, 3, 5], [['cl', 0.8], ['oh', 1]], { tune: -1.5, eq: [['hp', 220, 0.8, 0], ['hs', 6000, 0.7, 2]], room: ['hall', 0.4, 0.35], len: 6 }, -6),
    one(`${S1}susCymb1_cresc_4s.wav`, { eq: [['hp', 220, 0.8, 0], ['hs', 3200, 0.7, 9]], room: ['hall', 0.5, 0.4], len: 9 }, -6),
  ],
  // baquetas de feltro, vassourinha e percussão: ministração e momentos calmos
  'bateria-suave': [
    hit('kick_24/kick', 'k', [2, 4, 7], [['kick', 1], ['oh', 0.5]], { eq: [['hp', 32, 0.8, 0], ['pk', 58, 1, 6], ['pk', 340, 0.8, -5], ['lp', 2200, 0.7, 0]], room: ['church', 0.3, 0.45], len: 3 }, 0),
    hit('snare_14/sidestick', 'sn_ss', [1, 2, 3], [['top', 1], ['oh', 1]], { eq: [['hp', 180, 0.8, 0]], room: ['church', 0.45, 0.9], len: 4 }, -8),
    hit('snare_14/brush', 'sn_b', [2, 4, 7], [['top', 1], ['oh', 0.8], ['btm', 0.3]], { tune: -2, eq: [['hp', 110, 0.8, 0], ['pk', 210, 1, 3]], room: ['church', 0.35, 0.7], len: 3.4 }, -5),
    alts([1, 2].map((v) => `Tambourine 1/Tamb1_Hit_v${v}_rr1_Mid.wav`), { eq: [['hp', 900, 0.8, 0]], room: ['hall', 0.4, 0.5], len: 2.4 }, -12),
    hit('tom_22/mallet', 't22_m', [2, 4, 7], KIT, { tune: -2, eq: [['hp', 38, 0.8, 0], ['ls', 100, 0.7, 4], ['pk', 400, 0.9, -5]], room: ['cathedral', 0.3, 0.6], len: 5 }, 1),
    hit('tom_18/mallet', 't18_m', [2, 4, 7], KIT, { tune: -1, eq: [['hp', 45, 0.8, 0], ['ls', 110, 0.7, 3], ['pk', 400, 0.9, -5]], room: ['cathedral', 0.3, 0.6], len: 5 }, 0),
    hit('tom_14/mallet', 't14_m', [2, 4, 7], KIT, { eq: [['hp', 55, 0.8, 0], ['ls', 120, 0.7, 3], ['pk', 400, 0.9, -5]], room: ['cathedral', 0.3, 0.6], len: 5 }, -1),
    alts([1, 2].map((k) => `${SH}LowFaster_Down_rr${k}.wav`), { eq: [['hp', 1200, 0.8, 0]], room: ['hall', 0.3, 0.25], len: 1.2 }, -15),
    alts([1, 2].map((k) => `${SH}LowFaster_Up_rr${k}.wav`), { eq: [['hp', 1200, 0.8, 0]], room: ['hall', 0.3, 0.25], len: 1.2 }, -16),
    hit('crash_17/mallet', 'cr_m', [2, 3, 4], [['cl', 0.7], ['oh', 1]], { eq: [['hp', 150, 0.8, 0]], room: ['cathedral', 0.3, 0.45], len: 7 }, -8),
    one('Mark Trees/Legacy/windchimes_slowDesc1.wav', { eq: [['hp', 700, 0.8, 0]], room: ['cathedral', 0.35, 0.5], len: 9 }, -13),
    one(`${S2}susCymb2_cresc_7s.wav`, { eq: [['hp', 200, 0.8, 0], ['hs', 2200, 0.7, 11]], room: ['cathedral', 0.4, 0.45], len: 12 }, -7),
  ],
  // graves de sintetizador, palmas e efeitos de transição
  'bateria-eletronica': [
    synth(() => layer([[thump(190, 48, 0.028, 0.22, 0.9), 1], [svf(hiss(0.03, (t) => Math.exp(-t / 0.004)), 'hp', () => 1800, 0.7), 0.25]]), { sat: 0.5, eq: [['pk', 55, 1, 3]] }, 1),
    synth(() => thump(110, 36, 0.09, 1.5, 5), { sat: 0.35, room: ['cathedral', 0.3, 0.2], len: 6 }, 1),
    synth(async () => layer([[finish(await mics('snare_14/center', 'sn_center_vl8_rr1.flac', [['top', 1], ['oh', 0.5]]), { tune: -4, len: 0.6 }), 0.8], [thump(260, 170, 0.02, 0.09, 0.4), 0.7], [svf(hiss(0.5, (t) => Math.exp(-t / 0.11)), 'hp', () => 1400, 0.7), 0.35]]), { sat: 0.5, room: ['hall', 0.45, 0.9], len: 3.2 }, -1),
    synth(async () => layer(await Promise.all(claps.map(async (f, k) => { const x = await read(join(I, f)), [a, b] = bounds(x, -34, -50); return [slice(x, a, b), 1, k * 0.009] as [St, number, number]; }))), { sat: 0.45, eq: [['hp', 500, 0.8, 0], ['pk', 1300, 1, 4]], room: ['plate', 0.45, 0.8], len: 2.8 }, -4),
    synth(() => layer([[svf(hiss(0.12, (t) => Math.exp(-t / 0.012)), 'bp', () => 2300, 3), 3], [svf(hiss(0.12, (t) => Math.exp(-t / 0.02)), 'bp', () => 1300, 4), 1.5]]), { room: ['hall', 0.4, 0.7], len: 2.4 }, -8),
    synth(() => thump(150, 62, 0.06, 0.4, 1.6), { sat: 0.45, room: ['hall', 0.4, 0.5], len: 3 }, 0),
    synth(() => thump(260, 110, 0.05, 0.3, 1.4), { sat: 0.45, room: ['hall', 0.4, 0.5], len: 3 }, -1),
    synth(() => svf(hiss(0.16, (t) => Math.exp(-t / 0.022)), 'hp', () => 7500, 0.8), { len: 0.2 }, -14),
    synth(() => svf(hiss(0.7, (t) => Math.exp(-t / 0.16)), 'hp', () => 6800, 0.8), { len: 0.8 }, -13),
    synth(async () => layer([[thump(90, 34, 0.12, 1.1, 4), 1], [finish(await mics('crash_17/cr', 'cr_vl5_rr1.flac', [['oh', 1]]), { tune: -7, len: 4 }), 0.45], [finish(await mics('tom_18/center', 't18_vl8_rr1.flac', [['cl', 1], ['oh', 0.6]]), { tune: -7, len: 2 }), 0.7]]), { sat: 0.45, room: ['cathedral', 0.45, 0.8], len: 7 }, 1),
    synth(() => svf(hiss(4, (t) => (t / 4) ** 2.2), 'bp', (t) => 300 * 2 ** (t * 1.15), 1.2), { room: ['hall', 0.5, 0.5], len: 6 }, -9),
    synth(async () => back(finish(await mics('crash_17/cr', 'cr_vl5_rr2.flac', [['oh', 1], ['cl', 0.5]]), { eq: [['hp', 250, 0.8, 0]], len: 3.5 })), { room: ['cathedral', 0.4, 0.4], len: 6 }, -7),
  ],
};
const credit = 'Bateria: Big Rusty Drums, de Karoryfer Samples, e Versilian Community Sample Library (CC0), com processamento do Teklas.';
for (const id of only.length ? only : Object.keys(KITS)) {
  const out = join('public/samples', id); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); reseed(5); const set: Record<string, unknown>[] = [];
  await pool(KITS[id].flatMap((p, i) => p.hits.map((h, j) => ({ p, i, h, j }))), async ({ p, i, h, j }) => {
    const x = await h.make(), n = x[0].length; if (x.some((c) => c.some((v) => !Number.isFinite(v)))) throw new Error(`som inválido: ${id} ${i}`); let pk = 1e-6, at = 0; for (const c of x) c.forEach((v, k) => { if (Math.abs(v) > pk) { pk = Math.abs(v); at = k; } }); for (const c of x) for (let k = 0; k < n; k++) c[k] *= 0.85 / pk;
    // nível pelo trecho em volta do pico: crescendos e batidas ficam comparáveis
    const a = Math.max(0, at - SR * 0.05), lev = level(x, a, Math.min(n, a + SR * 0.25)), g = +Math.min(4, 10 ** ((-12 + p.lev - lev) / 20)).toFixed(4), f = `${i}-${j}.ogg`; await write(join(out, f), x, { kbps: 160 });
    set.push({ id: `${id}:${i}:${j}`, root: 36 + i, velLow: h.lo, velHigh: h.hi, tune: 0, gl: g, gr: g, lag: 0, head: f, tail: null, headFrames: n, tailStart: n, totalFrames: n });
  });
  set.sort((a, b) => (a.velLow as number) - (b.velLow as number) || (a.root as number) - (b.root as number) || String(a.id).localeCompare(String(b.id)));
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({ version: `${id}-1`, instrument: id, credit, sets: { alta: set, leve: set }, release: [], pedal: [] })); console.log(id, set.length, 'ganhos', set.map((s) => s.gl).sort().slice(0, 1), set.map((s) => s.gl).sort().slice(-1));
}
