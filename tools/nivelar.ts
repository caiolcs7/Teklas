// Nivela as teclas de um timbre gravado sem recodificar o áudio: volume, brilho e começo de cada nota, no manifest.
// npx vite-node tools/nivelar.ts [ids...]   (GRAVA=1 escreve; sem isso só mostra)
import { writeFileSync } from 'node:fs';
import { Strip } from '../src/audio/strip';
import { defaultFx, defaultSynth } from '../src/core/preset';
import type { ManifestEntry } from '../src/samples/manifest';
import { decode, kw, load, power, SR } from './lib';

/** órgãos por síntese já nascem iguais */
const B3 = /^orgao-(louvor|gospel|cheio)$/;
const med = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;
/** ajuste polinomial robusto: refaz sem os pontos muito fora */
function curve(X: number[], Y: number[], deg: number): (x: number) => number {
  let w = X.map(() => 1); let c: number[] = [];
  for (let it = 0; it < 4; it++) {
    const n = Math.min(deg + 1, new Set(X).size), A = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => X.reduce((s, x, k) => s + w[k] * x ** (i + j), 0)), X.reduce((s, x, k) => s + w[k] * Y[k] * x ** i, 0)]);
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; }
    c = A.map((r, i) => r[n] / r[i]); const e = X.map((x, k) => Math.abs(Y[k] - c.reduce((s, q, i) => s + q * x ** i, 0))), m = Math.max(0.3, med(e)); w = e.map((v) => (v < 3 * m ? 1 : (3 * m) / v));
  }
  return (x) => c.reduce((s, q, i) => s + q * x ** i, 0);
}
for (const id of process.argv.slice(2)) {
  const man = load(id), E = man.sets.alta, eng = id === 'drone' ? 'pad-analogico' : id, rows: { e: ManifestEntry; lev: number; br: number; on: number; su: number }[] = [], slow = id === 'cordas' || id.startsWith('pad-');
  for (const e of E) {
    const long = !!e.loop, secs = long ? 10 : 1; const raw = decode(e.head, id), n = Math.min(raw[0].length, Math.round(secs * SR)) & ~127;
    const st = new Strip(SR, { instrument: eng, fx: defaultFx(), synth: defaultSynth() }); st.wake(); const L = new Float32Array(n), R = new Float32Array(n), lag = Math.round(e.lag ?? 0), oL = Math.max(0, -lag), oR = Math.max(0, lag);
    for (let b = 0; b < n; b += 128) { for (let i = 0; i < 128; i++) { st.L[i] = (raw[0][b + i + oL] ?? 0) * (e.gl ?? 1); st.R[i] = (raw[1][b + i + oR] ?? 0) * (e.gr ?? 1); } st.process(true, false); L.set(st.L, b); R.set(st.R, b); }
    // começo: quando a envoltória (1 ms) chega a 5% do pico (35% nos órgãos de tubo, que demoram a falar) dos primeiros 0,4 s
    const env = (i: number) => { let m = 0; for (let k = i; k < i + 48; k++) m = Math.max(m, Math.abs(L[k] ?? 0) + Math.abs(R[k] ?? 0)); return m; }; let pk = 0; for (let i = 0; i < Math.min(n, SR * 0.4); i += 48) pk = Math.max(pk, env(i)); let on = 0; while (on < n - 96 && env(on) < pk * (long ? 0.35 : 0.05)) on += 48; on = Math.max(0, on - 96);
    const K = [kw(L), kw(R)], a = long ? SR : on, z = long ? n : Math.min(n, on + 0.6 * SR), W = long ? z - a : 9600; let best = 0; for (let p = a; p + W <= z; p += 2400) { let s = 0; for (const c of K) for (let i = p; i < p + W; i++) s += c[i] * c[i]; best = Math.max(best, s / W); }
    const N = 16384, f0 = 440 * 2 ** ((e.root - 69) / 12), fc = Math.min(9000, 700 + f0 * 2.5); let hi = 1e-20, lo = 1e-20; for (const s of long ? [1, 2, 3, 5, 7].map((q) => Math.min(q * SR, n - 16500)) : [on + 480]) for (const c of [L, R]) { const P = power(c, s, N); for (let i = 3; i < (13000 * N) / SR; i++) { const q = ((i * SR) / N / fc) ** 2; hi += (P[i] * q) / (1 + q); lo += P[i] / (1 + q); } } // o mesmo filtro de 1 polo usado na voz
    // sustentação: queda entre o ataque e 0,6–0,95 s
    const seg = (a: number, b: number) => { let s = 0; for (const c of K) for (let i = a; i < b; i++) s += c[i] * c[i]; return 10 * Math.log10(s / (b - a) + 1e-20); }, su = long ? 0 : seg(on + 28800, Math.min(n, on + 45600)) - seg(on, on + 7200);
    rows.push({ e, su, lev: 10 * Math.log10(best + 1e-20), br: 10 * Math.log10(hi / lo), on: slow ? 0 : on });
  }
  const layers = [...new Set(E.map((e) => e.velLow))].sort((a, b) => a - b), X = (r: number) => (r - 64) / 32, L0 = layers.map((v) => med(rows.filter((r) => r.e.velLow === v).map((r) => r.lev))), all = med(L0);
  const f = curve(rows.map((r) => X(r.e.root)), rows.map((r) => r.lev - L0[layers.indexOf(r.e.velLow)]), 2), clip = (x: number, m: number) => Math.max(-m, Math.min(m, x)); let worst = 0, wb = 0, ws = 0;
  for (const v of layers) {
    const g = rows.filter((r) => r.e.velLow === v), b = curve(g.map((r) => X(r.e.root)), g.map((r) => r.br), 3), m = med(g.map((r) => r.lev)), h = curve(g.map((r) => X(r.e.root)), g.map((r) => r.su), 2);
    for (const r of g) { const dl = clip(f(X(r.e.root)) + all - r.lev, 6), db = clip(b(X(r.e.root)) - r.br, 5) * (r.br < -40 || B3.test(id) ? 0 : 0.8); worst = Math.max(worst, Math.abs(dl)); wb = Math.max(wb, Math.abs(db));
      const k = 10 ** (dl / 20); r.e.gl = +((r.e.gl ?? 1) * k).toFixed(4); r.e.gr = +((r.e.gr ?? 1) * k).toFixed(4); const hs = +db.toFixed(1); if (Math.abs(hs) >= 0.5) r.e.hs = hs; else delete r.e.hs; const gap = h(X(r.e.root)) + 1 - r.su, q = +(gap > 0 ? Math.min(9, gap * 0.9) : Math.max(-3, gap * 0.35)).toFixed(1); // nota que morre cedo ganha corpo; a que dura mais quase não é tocada
      ws = Math.max(ws, Math.abs(q)); if (Math.abs(q) >= 1) r.e.su = q; else delete r.e.su; if (r.on > 144) r.e.on = r.on; else delete r.e.on; }
    if (process.env.V) console.log(' ', v, 'camada', (m - all).toFixed(1), g.sort((x, y) => x.e.root - y.e.root).map((r) => `${r.e.root}:${(r.lev - m).toFixed(0)}/${r.br.toFixed(0)}${r.e.hs ? `(${r.e.hs})` : ''}/${r.su.toFixed(0)}(${r.e.su ?? 0})`).join(' '));
  }
  console.log(id.padEnd(16), `nível corrigido até ${worst.toFixed(1)} dB, brilho até ${wb.toFixed(1)} dB, sustentação até ${ws.toFixed(1)} dB, começo até ${Math.round(Math.max(...rows.map((r) => r.on)) / 48)} ms; curva 36/60/84/96:`, [36, 60, 84, 96].map((r) => f(X(r)).toFixed(1)).join(' '));
  if (process.env.GRAVA) { if (E !== man.sets.leve) { const by = new Map(E.map((e) => [e.id, e])); man.sets.leve = man.sets.leve.map((e) => { const q = by.get(e.id); return q ? { ...e, gl: q.gl, gr: q.gr, on: q.on, hs: q.hs, su: q.su } : e; }); } writeFileSync(`public/samples/${id}/manifest.json`, JSON.stringify(man)); }
}
