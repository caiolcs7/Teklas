// Demonstração das novidades no motor real: npx vite-node tools/demo-band.ts <saida.mp3> <cena...>   cenas: banda pregacao bend kits
import { spawnSync } from 'node:child_process';
import { EngineCore, type EngineMsg } from '../src/audio/engine-core';
import { FACTORY } from '../src/core/factory';
import { defaultFx } from '../src/core/preset';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import type { SampleRef } from '../src/samples/manifest';
import type { Preset } from '../src/core/types';
import { PAD_EQ, type PadUse } from '../src/ui/settings';
import { load, fullRef, SR } from './lib';
type Cue = [number, EngineMsg]; const out: Buffer[] = [], stats: string[] = [];
const P = (id: string) => FACTORY.find((p) => p.id === id)!, on = (t: number, n: number, v: number, d: number): Cue[] => [[t, { t: 'midi', d: new Uint8Array([0x90, n, v]) }], [t + d, { t: 'midi', d: new Uint8Array([0x80, n, 0]) }]];
const drone = (t: number, id: string | null, use: PadUse, vol = 0.75, fade = 1.5): Cue => [t, { t: 'drone', id, vol, fx: { ...defaultFx(), reverb: 0.2 }, fade, prof: PAD_EQ[use] }];
const cache = new Map<string, SampleRef>();
function scene(p: Preset, cues: Cue[], secs: number, o: { kit?: string; notes?: [number, number]; drones?: string[] } = {}): void {
  const e = new EngineCore(SR, 96); e.message({ t: 'preset', p }); const give = (inst: string, f: (x: { id: string; root: number }) => boolean) => e.message({ t: 'samples', instrument: inst, append: true, s: (load(inst).sets.alta).filter(f).map((x) => { let r = cache.get(x.id); if (!r) cache.set(x.id, (r = fullRef(inst, x))); return { ...r, users: 0 }; }) });
  for (const l of p.layers) if (!VA[l.instrument]) { const [a, b] = o.notes ?? [40, 90]; give(l.instrument, (x) => !!INSTRUMENTS[l.instrument].kit || (x.root >= a + l.octave * 12 - 2 && x.root <= b + l.octave * 12 + 2)); }
  if (o.kit) { give(o.kit, () => true); e.message({ t: 'drums', inst: o.kit, vol: 0.8, fx: { ...defaultFx(), reverb: 0.12 }, keys: false }); } if (o.drones) give('drone', (x) => o.drones!.includes(x.id));
  const q = [...cues].sort((a, b) => a[0] - b[0]), n = Math.floor((secs * SR) / 128), x = new Float32Array(n * 256), l = new Float32Array(128), r = new Float32Array(128); let i = 0, pk = 0, sum = 0; const t0 = performance.now();
  for (let b = 0; b < n; b++) { const t = (b * 128) / SR; while (i < q.length && q[i][0] <= t) e.message(q[i++][1]); e.process(l, r); const g = Math.min(1, (secs - t) / 1.2); for (let k = 0; k < 128; k++) { x[(b * 128 + k) * 2] = l[k] * g; x[(b * 128 + k) * 2 + 1] = r[k] * g; pk = Math.max(pk, Math.abs(l[k]), Math.abs(r[k])); sum += l[k] ** 2 + r[k] ** 2; } }
  stats.push(`${p.name}: pico ${(20 * Math.log10(pk)).toFixed(1)} dB, rms ${(10 * Math.log10(sum / n / 256)).toFixed(1)} dB, CPU ${((performance.now() - t0) / secs / 10).toFixed(1)}%`); out.push(Buffer.from(x.buffer));
}
const S: Record<string, () => void> = {
  // bateria + guitarra + pad com espaço para o baixo
  banda: () => {
    const c: Cue[] = [], B = 60 / 74, hit = (t: number, pad: number, vel: number) => c.push([t, { t: 'hit', pad, vel }]); c.push(drone(0, 'drone:guitar:2', 'band', 0.8));
    for (let bar = 0; bar < 5; bar++) { const t = 0.2 + bar * 4 * B; if (bar === 4) { hit(t, 0, 120); hit(t, 10, 118); break; } for (let k = 0; k < 8; k++) hit(t + k * B / 2, bar < 2 ? 7 : 9, k % 2 ? 62 : 88); [0, 1.5, 2.5].forEach((k) => hit(t + k * B, 0, 108)); hit(t + B, 2, 112); hit(t + 3 * B, 2, 116); if (bar === 3) [2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75].forEach((k, j) => hit(t + k * B, [6, 6, 5, 5, 4, 4, 4, 2][j], 88 + j * 5)); if (bar === 0) hit(t, 10, 112); }
    [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 55, 59, 62], [45, 52, 57, 61, 64], [50, 57, 62, 66, 69]].forEach((ch, k) => { const t = 0.2 + k * 4 * B; [0, 1.5, 3].forEach((q) => ch.forEach((n, i) => { if (k < 4 || !q) c.push(...on(t + q * B + i * 0.002, n, q ? 78 : 98, k === 4 ? 3 : 1.4 * B)); })); });
    scene(P('guitar'), c, 17.5, { kit: 'bateria-louvor', notes: [42, 72], drones: ['drone:guitar:2'] });
  },
  pregacao: () => { const c: Cue[] = [drone(0, 'drone:foundation:7', 'speech', 0.8), drone(8, 'drone:warm:0', 'speech', 0.75, 3)]; [[1.5, 67], [3, 71], [4.5, 74], [9.5, 72], [11, 67], [12.5, 64]].forEach(([t, n]) => c.push(...on(t, n, 48, 1.4))); scene(P('felt'), c, 17, { notes: [62, 76], drones: ['drone:foundation:7', 'drone:warm:0'] }); },
  // mesma frase sem mexer na roda: só com as teclas graves
  bend: () => { const c: Cue[] = [], L = (t: number, n: number, d: number, v = 104) => c.push(...on(t, n, v, d)); L(0.1, 67, 0.9); L(0.45, 40, 0.5, 60); L(1.05, 71, 0.25); L(1.3, 72, 0.25); L(1.5, 74, 1.5); L(1.9, 40, 0.45, 40); L(2.45, 37, 0.5); L(3.1, 79, 0.25); L(3.3, 76, 0.25); L(3.5, 74, 0.25); L(3.7, 72, 1.3); L(4.2, 38, 0.3, 90); L(5.1, 69, 0.3); L(5.35, 67, 2.4); L(6, 36, 0.35, 70); L(6.5, 37, 1.2); for (const id of ['gospel-lead', 'fusion-lead']) scene(P(id), c, 8.6); },
  guitarras: () => { for (const [id, ch] of [['guitar-clean', 0], ['guitar-ambient', 1], ['guitar-swell', 2]] as const) { const c: Cue[] = []; [[50, 57, 62, 66, 69], [55, 62, 67, 71], [52, 59, 64, 67, 71]].forEach((k, i) => { k.forEach((n, j) => c.push(...on(0.1 + i * 2.6 + (ch === 0 ? j * 0.002 : j * (ch === 1 ? 0.4 : 0.003)), n, 88, 2.3))); }); scene(P(id), c, 10, { notes: [48, 74] }); } },
  kits: () => { for (const [kit, list] of [['bateria-suave', [[0, 0], [0.8, 4], [1.6, 5], [2.4, 6], [2.8, 6], [3.2, 9], [4, 0], [4, 2], [4.4, 7], [4.8, 8], [5.2, 7], [5.6, 10], [7, 11]]], ['bateria-eletronica', [[0, 0], [0.4, 7], [0.8, 2], [1.2, 8], [1.6, 0], [2, 4], [2.4, 3], [3, 5], [3.4, 6], [4, 1], [5.2, 10], [9.2, 9]]]] as [string, number[][]][]) scene({ ...P('felt'), name: kit }, list.map(([t, pad]) => [t + 0.1, { t: 'hit', pad, vel: 105 }] as Cue), kit === 'bateria-suave' ? 16 : 13, { kit, notes: [0, 1] }); },
  drones: () => { for (const id of ['warm', 'shimmer', 'strings', 'piano', 'air', 'guitar', 'foundation']) scene({ ...P('felt'), name: id }, [drone(0, `drone:${id}:2`, 'full', 0.75, 1)], 6, { notes: [0, 1], drones: [`drone:${id}:2`] }); },
};
for (const k of process.argv.slice(3)) S[k](); console.log(stats.join('\n'));
const f = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '256k', process.argv[2]], { input: Buffer.concat(out), maxBuffer: 1 << 28 }); if (f.status) throw new Error(String(f.stderr));
