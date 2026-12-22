// Demonstração tocada pelo motor real: npx vite-node tools/demo.ts <saida.mp3>
import { spawnSync } from 'node:child_process';
import { EngineCore, colorVel } from '../src/audio/engine-core';
import { FACTORY } from '../src/core/factory';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import { defaultFx, defaultPreset } from '../src/core/preset';
import { route } from '../src/core/router';
import { pickSample, type SampleRef } from '../src/samples/manifest';
import { load, fullRef, SR } from './lib';
type Ev = [number, number, number, number]; const man = new Map<string, SampleRef[]>();
const chords: Ev[] = [], C = [[36, 43, 60, 64, 67, 72], [43, 50, 59, 62, 67, 74], [45, 52, 60, 64, 69, 76], [41, 48, 60, 65, 69, 77]];
C.forEach((c, k) => { const t = 0.05 + k * 1.9; chords.push([t - 0.03, 0xb0, 64, 0], [t + 0.08, 0xb0, 64, 127]); c.forEach((n, i) => chords.push([t + i * 0.006, 0x90, n, 74 + (i === 5 ? 18 : 0)], [t + 1.7, 0x80, n, 0])); [4, 5, 4].forEach((i, j) => chords.push([t + 0.75 + j * 0.32, 0x90, c[i] + (j === 1 ? 12 : 0), 80], [t + 1 + j * 0.32, 0x80, c[i] + (j === 1 ? 12 : 0), 0])); });
// frase ligada: as notas se sobrepõem um pouco, como num solo com glide
const line: Ev[] = [], N: [number, number][] = [[0, 0.5], [3, 0.25], [5, 0.25], [6, 0.12], [7, 0.9], [10, 0.25], [12, 0.75], [10, 0.25], [7, 0.25], [5, 0.25], [3, 0.5], [5, 0.25], [3, 0.25], [0, 0.6], [12, 0.3], [15, 1.6]]; { let t = 0.1; for (const [i, d] of N) { line.push([t, 0x90, 64 + i, 104], [t + d + 0.03, 0x80, 64 + i, 0]); t += d; } }
const out: Float32Array[] = [];
function play(e: EngineCore, ev: Ev[], secs: number, at: (t: number) => void = () => {}): void { const q = [...ev].sort((a, b) => a[0] - b[0]), n = Math.floor((secs * SR) / 128), x = new Float32Array(n * 256), l = new Float32Array(128), r = new Float32Array(128); let i = 0; for (let b = 0; b < n; b++) { const t = (b * 128) / SR; at(t); while (i < q.length && q[i][0] <= t) e.message({ t: 'midi', d: new Uint8Array(q[i++].slice(1)) }); e.process(l, r); const g = Math.min(1, (secs - t) / 0.7); for (let k = 0; k < 128; k++) { x[(b * 128 + k) * 2] = l[k] * g; x[(b * 128 + k) * 2 + 1] = r[k] * g; } } out.push(x); }
// linha de baixo: fundamental, quinta e oitava, no registro da mão esquerda
const bass: Ev[] = []; { const R = [36, 43, 45, 41]; R.forEach((r, k) => [[0, 0, 0.7], [0.75, 0, 0.2], [1, 7, 0.4], [1.5, 12, 0.35]].forEach(([t, i, d]) => bass.push([0.05 + k * 1.95 + t, 0x90, r + i, i ? 84 : 104], [0.05 + k * 1.95 + t + d, 0x80, r + i, 0]))); }
const only = process.argv.slice(3), LIST = only.length ? only.map((id) => FACTORY.find((p) => p.id === id)!) : FACTORY;
for (const p of LIST) {
  const e = new EngineCore(SR, 96); e.message({ t: 'preset', p }); const solo = !!VA[p.layers[0].instrument]?.mono, ev = p.id === 'bass' ? bass : p.id === 'bass-piano' ? [...bass, ...chords.filter((x) => x[1] === 0xb0 ? false : x[2] >= 60)] : solo ? line : chords, got = new Map<string, Map<string, SampleRef>>();
  for (const x of ev) if (x[1] === 0x90) for (const o of p.arp.on ? [0, 12, 24] : [0]) for (const t of route(p, x[2] + o, x[3])) { const l = p.layers.find((q) => q.id === t.layerId)!, id = l.instrument; if (VA[id]) continue; if (!man.has(id)) man.set(id, load(id).sets.alta as unknown as SampleRef[]); const s = pickSample(man.get(id)!, t.note, colorVel(t.velocity, l.fx.eq.high / 12, INSTRUMENTS[id].color)), g = got.get(id) ?? new Map(); got.set(id, g); if (!g.has(s.id)) g.set(s.id, fullRef(id, s as never)); }
  for (const [id, g] of got) e.message({ t: 'samples', instrument: id, s: [...g.values()] }); play(e, ev, 8.4);
}
if (!only.length) for (const id of ['warm', 'shimmer', 'strings', 'piano', 'air']) { const e = new EngineCore(SR, 8), m = load('drone').sets.alta, fx = { ...defaultFx(), reverb: 0.2 }; e.message({ t: 'preset', p: defaultPreset() }); e.message({ t: 'samples', instrument: 'drone', s: [2, 7].map((k) => fullRef('drone', m.find((x) => x.id === `drone:${id}:${k}`)!)), append: true }); let s = 0; play(e, [], 11, (t) => { if (s === 0) { s = 1; e.message({ t: 'drone', id: `drone:${id}:2`, vol: 0.8, fx, fade: 1.5 }); } else if (s === 1 && t > 5) { s = 2; e.message({ t: 'drone', id: `drone:${id}:7`, vol: 0.8, fx, fade: 2.5 }); } }); }
const o = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '256k', process.argv[2]], { input: Buffer.concat(out.map((x) => Buffer.from(x.buffer))), maxBuffer: 1 << 28 }); if (o.status) throw new Error(String(o.stderr)); console.log('ok', LIST.map((p, i) => `${i + 1}. ${p.name}`).join(', '));
