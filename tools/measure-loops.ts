// Procura emendas audíveis: segura uma nota por 14 s e mede oscilação de nível e saltos. npx vite-node tools/measure-loops.ts
import { EngineCore } from '../src/audio/engine-core';
import { FACTORY } from '../src/core/factory';
import { INSTRUMENTS } from '../src/core/instruments';
import { VA } from '../src/core/va-patches';
import { load, fullRef, SR, db } from './lib';
for (const id of Object.keys(INSTRUMENTS)) { if (id in VA) continue; const E = load(id).sets.alta; if (!E[0].loop) continue; const out: string[] = [];
  for (const n of [48, 60, 72]) { const e = [...E].sort((a, b) => Math.abs(a.root - n) - Math.abs(b.root - n))[0]; const c = new EngineCore(SR, 4, undefined, true); c.message({ t: 'preset', p: { ...FACTORY[0], layers: [{ ...FACTORY[0].layers[0], instrument: id }] } }); c.message({ t: 'samples', instrument: id, s: [fullRef(id, e)] }); c.message({ t: 'midi', d: new Uint8Array([0x90, n, 100]) });
    const B = Math.floor((14 * SR) / 128), x = new Float32Array(B * 128), l = new Float32Array(128), r = new Float32Array(128); for (let b = 0; b < B; b++) { c.process(l, r); x.set(l, b * 128); }
    const w = 4800; let hi = -99, lo = 99, cur = 0, med: number[] = []; for (let a = SR; a + w < x.length; a += w) { let s = 0; for (let i = a; i < a + w; i++) s += x[i] ** 2; const d = db(Math.sqrt(s / w)); hi = Math.max(hi, d); lo = Math.min(lo, d); } for (let i = SR; i < x.length; i++) { const q = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]); if (q > cur) cur = q; if (i % 97 === 0) med.push(q); } med.sort((a, b) => a - b); out.push(`${n}: ${(hi - lo).toFixed(1)} dB, salto x${(cur / med[Math.floor(med.length * 0.99)]).toFixed(1)}`); }
  console.log(id.padEnd(18), out.join('  ')); }
