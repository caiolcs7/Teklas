// Aliasing: energia fora da série harmônica com nota pura. npx vite-node tools/alias.ts
import { Drive } from '../src/audio/modfx';
import { Va } from '../src/audio/va';
import { VA } from '../src/core/va-patches';
import { defaultFx, defaultSynth } from '../src/core/preset';
import { power, SR } from './lib';
const N = 32768;
function off(x: Float32Array, f0: number, tol: number): string { const P = power(x, 24000, N); let h = 0, o = 0; for (let i = 40; i < N / 2; i++) { const f = (i * SR) / N, k = Math.round(f / f0), d = Math.abs(f - k * f0); if (d < Math.max(8, tol * f)) h += P[i]; else o += P[i]; } return (10 * Math.log10(o / h + 1e-15)).toFixed(0); }
for (const [d, amp] of [[0.14, 0.3], [0.42, 0.3], [0.72, 0.3]]) { const o: string[] = []; for (const f of [440, 1318.5, 2637]) { const D = new Drive(SR); D.cfg({ ...defaultFx().drive, on: true, drive: d, tone: 0.8, mix: 1 }, true); const x = new Float32Array(60000), y = new Float32Array(60000); for (let i = 0; i < x.length; i++) x[i] = y[i] = amp * Math.sin((2 * Math.PI * f * i) / SR); D.process(x, y); o.push(off(x, f, 0)); } console.log(`Drive ${d}`.padEnd(18), 'fora dos harmônicos em 440/1318/2637 Hz:', o.join(' / '), 'dB'); }
for (const id of Object.keys(VA)) { const p = { ...VA[id], det: 0, fine: 0, semi: Math.round(VA[id].semi / 12) * 12, vib: 0, noise: 0, scoop: 0, pw: 0, lfoCut: 0, ...(VA[id].pw ? { sq2: false } : {}) }, o: string[] = []; for (const n of [60, 72, 84]) { const v = new Va(SR); (v as any).slop = 0; v.start(p, defaultSynth(), n, 1, 0.3, null); const l = new Float32Array(60000), r = new Float32Array(60000); for (let i = 0; i < 60000; i += 128) v.render(l.subarray(i, i + 128), r.subarray(i, i + 128), 0, Math.min(128, 60000 - i)); o.push(off(l, (440 * 2 ** ((n - 69) / 12)) / 2, 0.006)); } console.log(id.padEnd(18), 'C4/C5/C6:', o.join(' / '), 'dB'); }
