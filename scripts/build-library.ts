// Fábrica dos timbres além do piano principal. npx vite-node scripts/build-library.ts <pasta com os clones> [id...]
import { readdirSync, readFileSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SR, type St, read, write, pool, slice, fadeOut, bounds, level, resample, loop, cents, octave } from './audio';
import { PATCHES, organF, reseed } from './synth';

const src = process.argv[2], only = process.argv.slice(3);
type Zone = { file: string; root: number; lo: number; hi: number; name: string; /** variação da mesma nota, para não repetir sempre a mesma gravação */ rr?: number };
type Out = { id: string; root: number; velLow: number; velHigh: number; tune: number; gl: number; gr: number; lag: number; head: string; tail: string | null; headFrames: number; tailStart: number; totalFrames: number; tail2?: string | null; tail2Start?: number; loop?: [number, number]; mono?: boolean };
type Ent = Out & { lev: number; c: number; k?: number; bal?: number };
const PC: Record<string, number> = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 };
const key = (s: string) => (/^\d+$/.test(s) ? +s : (() => { const m = /^([A-Ga-g][#b]?)(-?\d)$/.exec(s)!; return PC[m[1].toLowerCase()] + 12 * (+m[2] + 1); })());
const HEAD = SR, OV = SR / 10, T1 = 3 * SR;

/** leitor de SFZ: herda grupo, aceita #define e valores com espaço no nome do arquivo */
function sfz(dir: string, file: string, base = ''): Zone[] {
  let t = readFileSync(join(dir, file), 'utf8').replace(/\r/g, '').replace(/\/\/.*$/gm, ''); const def = [...t.matchAll(/#define (\$\w+) (\S+)/g)]; for (const [, k, v] of def) t = t.split(k).join(v);
  const out: Zone[] = []; let g: Record<string, string> = {}, r: Record<string, string> = {};
  for (const [, h, body] of t.matchAll(/<(\w+)>([^<]*)/g)) { const o: Record<string, string> = {}; for (const m of body.matchAll(/(\w+)=(.*?)(?=\s+\w+=|\s*\n|\s*$)/g)) o[m[1]] = m[2].trim();
    if (h === 'group') g = o; else if (h === 'region') { r = { ...g, ...o }; if (r.sample) out.push({ file: join(dir, base, r.sample), root: key(r.pitch_keycenter ?? r.key ?? r.lokey), lo: +(r.lovel ?? 1), hi: +(r.hivel ?? 127), name: r.sample }); } }
  const seen = new Set<string>(); return out.filter((z) => { const k = `${z.file}:${z.lo}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
/** pasta com nomes tipo X_C#4_vl2.wav; a convenção de oitava é decidida pelo som */
async function folder(dir: string, re: RegExp, vel: [string, number, number][], oct?: number): Promise<Zone[]> {
  const fs = readdirSync(dir).filter((f) => re.test(f)).map((f) => { const m = re.exec(f)!; return { f, pc: PC[m[1].toLowerCase()], o: +m[2], v: m[3] ?? '' }; });
  const pick = fs.filter((x) => x.o >= 2 && x.o <= 4).slice(0, 9); let two = 0; await pool(pick, async (x) => { if (octave(await read(join(dir, x.f)), x.pc, x.o) === 2) two++; });
  const add = oct ?? (two > pick.length / 2 ? 2 : 1); console.log(' oitavas', dir.split('/').slice(-2).join('/'), two, '/', pick.length);
  return fs.flatMap((x) => { const v = vel.find((q) => q[0] === x.v); return v ? [{ file: join(dir, x.f), root: x.pc + 12 * (x.o + add), lo: v[1], hi: v[2], name: x.f }] : []; });
}
const poly = (X: number[], Y: number[]) => { const n = Math.min(3, X.length), A = [...Array(n).keys()].map((i) => [...Array(n).keys()].map((j) => X.reduce((s, x) => s + x ** (i + j), 0)).concat(X.reduce((s, x, k) => s + Y[k] * x ** i, 0))); for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; } return (x: number) => A.reduce((s, r, i) => s + (r[n] / r[i]) * x ** i, 0); };
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** leva o pico a 0,8 antes de codificar (aproveita os 16 bits na memória); devolve o ganho usado */
function normal(x: St): number { let pk = 1e-6; for (const c of x) for (const v of c) if (Math.abs(v) > pk) pk = Math.abs(v); const g = 0.8 / pk; for (const c of x) for (let i = 0; i < c.length; i++) c[i] *= g; return g; }
/** atraso entre microfones que mais soma em mono (±2 ms) e desequilíbrio entre canais */
function align([L, R]: St): { lag: number; corr: number; bal: number } {
  const n = Math.min(12000, L.length - 200); let a = 0, b = 0; for (let i = 100; i < n; i++) { a += L[i] ** 2; b += R[i] ** 2; } let best = 0, bv = -9;
  for (let d = -96; d <= 96; d++) { let s = 0; for (let i = 100; i < n; i++) s += L[i] * R[i + d]; s = s / Math.sqrt(a * b + 1e-12) - Math.abs(d) * 0.002; if (s > bv) { bv = s; best = d; } } return { lag: best, corr: bv, bal: 10 * Math.log10((a + 1e-9) / (b + 1e-9)) };
}

type Spec = { zones: () => Promise<Zone[]>; credit: string; mono?: boolean; rel?: () => Promise<Zone[]>; partial?: (m: number) => number; loop?: [number, number, number]; ref?: number; tilt?: number; tune?: boolean; /** corta gravações longas demais, em s */ max?: number };
async function build(id: string, s: Spec): Promise<void> {
  const out = join('public/samples', id); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const zones = await s.zones(); const E: Ent[] = []; if (!zones.length) throw new Error(id);
  await pool(zones, async (z) => {
    const raw = await read(z.file), [a, b] = bounds(raw), x = slice(raw, a, s.max ? Math.min(b, a + s.max * SR) : b), up = normal(x), n = x[0].length; const nm = `${z.root}v${z.lo}${z.rr ? `r${z.rr}` : ''}`;
    const e = { id: `${id}:${nm}`, root: z.root, velLow: z.lo, velHigh: z.hi, tune: 0, gl: 1, gr: 1, lag: 0, tail: null as string | null, mono: s.mono || undefined, lev: 0, c: 0 } as Ent;
    const o = { mono: s.mono };
    if (s.loop) { // sustentado: laço longo com emenda, tudo na memória
      const [la, lb, xf] = s.loop.map((q) => q * SR), end = Math.min(lb, n - SR * 0.6); const y = loop(x, la, Math.round(end), Math.min(xf, la)); await write(join(out, `${nm}.ogg`), y, { kbps: 192 });
      Object.assign(e, { head: `${nm}.ogg`, headFrames: y[0].length, tailStart: y[0].length, totalFrames: y[0].length, loop: [la, Math.round(end)] }); e.lev = level(x, SR, SR * 3);
    } else {
      const tail = n > HEAD + OV, two = n > HEAD + T1 + 2 * OV; await write(join(out, `${nm}.h.ogg`), tail ? slice(x, 0, HEAD) : fadeOut(slice(x, 0, n), SR / 4), o);
      if (tail) await write(join(out, `${nm}.t.ogg`), two ? slice(x, HEAD - OV, HEAD + T1) : fadeOut(slice(x, HEAD - OV, n), SR / 2), o); if (two) await write(join(out, `${nm}.t2.ogg`), fadeOut(slice(x, HEAD + T1 - OV, n), SR), o);
      Object.assign(e, { head: `${nm}.h.ogg`, tail: tail ? `${nm}.t.ogg` : null, headFrames: tail ? HEAD : n, tailStart: tail ? HEAD - OV : n, totalFrames: n, tail2: two ? `${nm}.t2.ogg` : null, tail2Start: two ? T1 : 0 }); e.lev = level(x, 0, Math.min(n, SR / 2));
    }
    // gravação baixa demais: levantar traria o chiado junto; a tecla vizinha cobre
    if (up > 60) { console.log('  descartado (baixo demais):', z.name); return; }
    if (!s.mono && !s.loop) { const q = align(x); e.lag = q.lag; e.k = q.corr; e.bal = q.bal; }
    if (s.tune !== false) e.c = cents(x, z.root, s.partial?.(z.root) ?? (z.root < 45 ? 2 : 1), s.loop ? SR : 4800); E.push(e);
  });
  finish(id, E, s); if (s.rel) { const R = await s.rel(); const rel: { id: string; file: string; root: number; gain: number }[] = []; await pool(R, async (z) => { const raw = await read(z.file), [a, b] = bounds(raw, -30, -60), f = `rel${z.root}.ogg`; await write(join(out, f), fadeOut(slice(raw, a, b), SR / 10), { kbps: 128 }); rel.push({ id: `${id}:rel${z.root}`, file: f, root: z.root, gain: 1 }); }); save(id, E, s.credit, rel); } else save(id, E, s.credit);
}
function finish(id: string, E: Ent[], s: { ref?: number; tilt?: number }): void {
  const roots = [...new Set(E.map((e) => e.root))].sort((a, b) => a - b), X = (r: number) => (r - 64) / 40; const L = roots.map((r) => med(E.filter((e) => e.root === r).map((e) => e.lev))); const f = poly(roots.map(X), L), mid = f(X(64)); const ref = s.ref ?? -17;
  // teclas iguais, com a inclinação natural limitada; afinação: mediana por tecla, sem saltos contra as vizinhas
  const T = roots.map((r) => -med(E.filter((x) => x.root === r).map((x) => x.c))), sm = id.startsWith('orgao-') && !SPECS[id] ? T : T.map((t, i) => { const m = med(T.slice(Math.max(0, i - 2), i + 3)); return Math.abs(t - m) > 12 ? m : t; });
  for (const e of E) {
    const i = roots.indexOf(e.root), g = 10 ** ((ref + Math.max(-7, Math.min(4, (f(X(e.root)) - mid) * (s.tilt ?? 0.8))) - e.lev) / 20), same = E.filter((x) => x.root === e.root), q = same.reduce((a, b) => ((b.k ?? 0) > (a.k ?? 0) ? b : a));
    const c = Math.max(-6, Math.min(6, -(q.bal ?? 0) * 0.4)); e.gl = +(g * 10 ** (c / 20)).toFixed(4); e.gr = +(g * 10 ** (-c / 20)).toFixed(4); e.lag = q.lag; e.tune = Math.round(10 *Math.max(-30, Math.min(30, sm[i]))) / 10 || 0;
  }
  console.log(id.padEnd(18), `${E.length} samples, raízes ${roots[0]}–${roots.at(-1)} (${roots.length}), correção de nível até ${Math.max(...E.map((e) => Math.abs(e.lev - med(L)))).toFixed(1)} dB, afinação ${Math.min(...E.map((e) => e.tune))}..${Math.max(...E.map((e) => e.tune))}`);
}
function save(id: string, E: Ent[], credit: string, release: unknown[] = []): void {
  E.sort((a, b) => a.velLow - b.velLow || a.root - b.root); const set = E.map(({ lev: _l, c: _c, k: _k, bal: _b, ...e }) => e);
  writeFileSync(join('public/samples', id, 'manifest.json'), JSON.stringify({ version: `${id}-${id === 'guitarra' || id.startsWith('orgao-') && PATCHES[id] ? 3 : 2}`, instrument: id, credit, sets: { alta: set, leve: set }, release, pedal: [] }));
}
async function synth(id: string): Promise<void> {
  const p = PATCHES[id], out = join('public/samples', id); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); const E: Ent[] = []; const roots: number[] = []; for (let r = p.lo; r <= p.hi; r += p.step) roots.push(r);
  const mono = id.startsWith('orgao') || id === 'baixo-synth';
  await pool(roots, async (r) => { reseed(r); const f = 440 * 2 ** ((r - 69) / 12); let x = p.make(f, r); let lp: [number, number] | undefined;
    if (p.loop) { lp = [Math.round(p.loop[0] * SR), Math.round(p.loop[1] * SR)]; x = loop(x, lp[0], lp[1], (p.xf ?? 0) * SR, p.coherent); } else fadeOut(x, SR / 4);
    let pk = 0; for (const c of x) for (const v of c) pk = Math.max(pk, Math.abs(v)); for (const c of x) for (let i = 0; i < c.length; i++) c[i] *= 0.7 / pk; await write(join(out, `${r}.ogg`), x, { mono });
    const n = x[0].length; E.push({ id: `${id}:${r}`, root: r, velLow: 1, velHigh: 127, tune: 0, gl: 1, gr: 1, lag: 0, head: `${r}.ogg`, tail: null, headFrames: n, tailStart: n, totalFrames: n, loop: lp, mono: mono || undefined, lev: lp ? level(x, lp[0], Math.min(lp[1], lp[0] + 2 * SR)) : level(x, 0, SR / 2), c: id.startsWith('orgao') ? 1200 * Math.log2(organF(r) / f) : 0 }); });
  finish(id, E, { ref: p.loop ? -20 : -17, tilt: 0.4 }); save(id, E, 'Síntese própria do Teklas.');
}

/** Headroom: dois pares de microfones (próximo e Decca Tree) somados na proporção pedida */
async function headroom(close: number, decca: number, tag: string): Promise<Zone[]> {
  const dir = join(src, 'BengtNilsson.HeadroomPiano/Samples'), tmp = join(src, '../headroom-mix', tag), out: Zone[] = [], V5 = [[1, 45], [46, 72], [73, 96], [97, 114], [115, 127]]; mkdirSync(tmp, { recursive: true });
  const jobs: [number, number][] = []; for (let l = 1; l <= 5; l++) for (let k = 21; k <= 108; k += 3) jobs.push([l, k]);
  await pool(jobs, async ([l, k]) => { const f = join(tmp, `${l}-${k}.wav`); if (!existsSync(f)) { const [a, b] = await Promise.all(['CLOSE', 'DECCA'].map((m) => read(join(dir, `HEADROOM PIANO LEVEL${l} ${m} ${k}.flac`)))), n = Math.max(a[0].length, b[0].length), la = 10 ** ((-20 - level(a, 0, SR / 2)) / 20) * close, lb = 10 ** ((-20 - level(b, 0, SR / 2)) / 20) * decca; const y = [0, 1].map((c) => Float32Array.from({ length: n }, (_, i) => (a[c][i] ?? 0) * la + (b[c][i] ?? 0) * lb)) as St; let pk = 0; for (const c of y) for (const v of c) pk = Math.max(pk, Math.abs(v)); await write(f, y.map((c) => c.map((v) => (v * 0.8) / pk)) as St, { wav: true }); } out.push({ file: f, root: k, lo: V5[l - 1][0], hi: V5[l - 1][1], name: `${l}-${k}` }); }); return out;
}
const V = 'VCSL/', S = 'VSCO-2-CE/Strings/', G = 'GregSullivan.E-Pianos/';
/** naipe completo: para cada nota mistura violinos, violas, violoncelos e a oitava grave */
async function strings(): Promise<Zone[]> {
  const tmp = join(src, '../strings-mix'); mkdirSync(tmp, { recursive: true });
  const sec: [string, Zone[], number, number, number][] = [
    ['vc', await folder(join(src, S, 'Cello Section/susvib'), /_([A-G]#?)(\d)_(v3)_1\.wav$/, [['v3', 1, 127]]), 24, 67, -0.35], ['va', await folder(join(src, S, 'Viola Section/susvib'), /_([A-G]#?)(\d)_(v2)_1\.wav$/, [['v2', 1, 127]]), 48, 79, 0.3], ['vn', await folder(join(src, S, 'Violin Section/susVib'), /_([A-G]#?)(\d)_(v2)\.wav$/, [['v2', 1, 127]]), 55, 100, -0.15]];
  const out: Zone[] = []; const cache = new Map<string, Promise<St>>(); const get = (f: string) => { let p = cache.get(f); if (!p) { p = read(f).then((x) => { const [a, b] = bounds(x, -30); return slice(x, a, b); }); cache.set(f, p); } return p; };
  const roots: number[] = []; for (let r = 36; r <= 93; r += 3) roots.push(r);
  await pool(roots, async (r) => { const L = new Float32Array(SR * 8), R = new Float32Array(SR * 8); let k = 0;
    for (const [, z, lo, hi, pan] of sec) for (const [shift, g] of [[0, 1], [-12, 0.35]] as const) { const n = r + shift; if (n < lo || n > hi || (shift && r < 60)) continue; const near = [...z].sort((a, b) => Math.abs(a.root - n) - Math.abs(b.root - n))[0]; if (Math.abs(near.root - n) > 5) continue; k++;
      const x = await get(near.file), c = cents(x, near.root, 1, SR), y = resample(x, 2 ** ((n - near.root - c / 100) / 12)), lev = 10 ** ((-20 - level(y, SR, SR * 3)) / 20) * g, off = k * 260; for (let i = 0; i < L.length - off; i++) { const w = Math.min(1, Math.max(0, (y[0].length - 4800 - i) / 4800)); L[i + off] += (y[0][i] ?? 0) * lev * (1 - pan) * w; R[i + off] += (y[1][i] ?? 0) * lev * (1 + pan) * w; } }
    const f = join(tmp, `${r}.ogg`); let pk = 0; for (const c of [L, R]) for (const v of c) pk = Math.max(pk, Math.abs(v)); await write(f, [L.map((v) => (v * 0.7) / pk), R.map((v) => (v * 0.7) / pk)], { kbps: 320 }); out.push({ file: f, root: r, lo: 1, hi: 127, name: `${r}` }); }, 3); return out;
}
/** Naipe de metais: trompete, trombone e trompa em uníssono e oitava, em duas forças gravadas */
async function brass(): Promise<Zone[]> {
  const B = join(src, 'VSCO-2-CE/Brass'), tmp = join(src, '../brass-mix'), out: Zone[] = []; mkdirSync(tmp, { recursive: true }); const V3: [string, number, number][] = [['v1', 1, 74], ['v3', 75, 127]];
  const sec = [[await folder(join(B, 'Trumpet/sus'), /_([A-G]#?)(\d)_(v[13])_rr1\.wav$/, V3, 2), 52, 90, -0.3, 1], [await folder(join(B, 'Tenor Trombone/sus'), /_([A-G]#?)(\d)_(v[13])_1\.wav$/, V3, 2), 33, 68, 0.35, 0.9], [await folder(join(B, 'F Horn/sus'), /_([A-G]#?)(\d)_(v[13])_1\.wav$/, V3, 2), 36, 79, 0.05, 0.6]] as const;
  const jobs: [number, (typeof V3)[number]][] = []; for (let r = 36; r <= 90; r += 3) for (const v of V3) jobs.push([r, v]);
  await pool(jobs, async ([r, [tag, lo, hi]]) => { const n = 6 * SR, L = new Float32Array(n), R = new Float32Array(n); let k = 0;
    for (const [z, a, b, pan, amp] of sec) for (const [shift, g] of [[0, 1], [-12, 0.6]] as const) { const m = r + shift; if (m < a || m > b || (shift && r < 57)) continue; const near = z.filter((q) => q.lo === lo).sort((p, q) => Math.abs(p.root - m) - Math.abs(q.root - m))[0]; if (!near || Math.abs(near.root - m) > 4) continue;
      const raw = await read(near.file), [s0, s1] = bounds(raw, -26), x = slice(raw, s0, s1), c = cents(x, near.root, 1, SR), y = resample(x, 2 ** ((m - near.root - c / 100) / 12)), T = Math.min(n, y[0].length), lev = 10 ** ((-20 - level(y, SR / 2, Math.min(T, SR * 3))) / 20) * g * amp, off = k++ * 170;
      for (let i = 0; i < T - 2400 && i + off < n; i++) { const w = Math.min(1, (T - 2400 - i) / 24000); L[i + off] += y[0][i] * lev * (1 - pan) * w; R[i + off] += y[1][i] * lev * (1 + pan) * w; } }
    const f = join(tmp, `${tag}-${r}.wav`); let pk = 0; for (const c of [L, R]) for (const v of c) pk = Math.max(pk, Math.abs(v)); await write(f, [L.map((v) => (v * 0.7) / pk), R.map((v) => (v * 0.7) / pk)], { wav: true }); out.push({ file: f, root: r, lo, hi, name: `${tag}-${r}` }); }, 3); return out;
}
/** Sino de palco: hand chime (corpo), glockenspiel uma oitava acima (brilho) e sino tubular (batida metálica), todos gravados */
async function bells(): Promise<Zone[]> {
  const I = join(src, 'VCSL/Idiophones/Struck Idiophones'), tmp = join(src, '../bells-mix'), out: Zone[] = []; mkdirSync(tmp, { recursive: true });
  const ch = await folder(join(I, 'Hand Chimes'), /_([A-G]#?)(\d)_(r01)/, [['r01', 1, 127]], 2), gl = await folder(join(I, 'Glockenspiel'), /_(?=[A-G]#?\d_)([A-G]#?)(\d)_\d+()/, [['', 1, 127]], 2), tb = await folder(join(I, 'Tubular Bells 2'), /_([A-G]#?)(\d)_(v\d)/, [['v2', 1, 63], ['v4', 64, 127]], 1);
  const get = async (z: Zone[], n: number, part: number, ref: number) => { const near = [...z].sort((a, b) => Math.abs(a.root - n) - Math.abs(b.root - n))[0], r = await read(near.file), [a, b] = bounds(r), x = slice(r, a, b), y = resample(x, 2 ** ((n - near.root - cents(x, near.root, part) / 100) / 12)), g = 10 ** ((ref - level(y, 0, Math.min(y[0].length, SR / 2))) / 20); return y.map((c) => c.map((v) => v * g)) as St; };
  const V3 = [['soft', 1, 55, -13, -13], ['medium', 56, 97, -8, -9], ['loud', 98, 127, -4, -6]] as const, jobs: [number, (typeof V3)[number]][] = []; for (let r = 48; r <= 96; r += 4) for (const v of V3) jobs.push([r, v]);
  await pool(jobs, async ([r, [tag, lo, hi, gG, gT]]) => {
    const P = [await get(ch, r, 1, -20), await get(gl.filter((z) => z.name.includes(tag)), Math.min(108, r + 12), 1, -20 + gG), await get(tb.filter((z) => (tag === 'soft') === (z.hi < 64)), r, 2, -20 + gT)], n = Math.min(9 * SR, Math.max(...P.map((p) => p[0].length)));
    const pan = [0, 0.3, -0.25], y = [0, 1].map((c) => Float32Array.from({ length: n }, (_, i) => P.reduce((s, p, k) => s + (p[c][i] ?? 0) * (1 + (c ? pan[k] : -pan[k])), 0))) as St; let pk = 0; for (const c of y) for (const v of c) pk = Math.max(pk, Math.abs(v));
    const f = join(tmp, `${tag}-${r}.wav`); await write(f, fadeOut(y.map((c) => c.map((v) => (v * 0.8) / pk)) as St, SR), { wav: true }); out.push({ file: f, root: r, lo, hi, name: `${tag}-${r}` }); }); return out;
}
const KB = 'karoryfer.black-and-blue-basses/Samples/darkblack/reg', KG = 'karoryfer.black-and-green-guitars/Samples/black';
const HR = 'Headroom Piano (Yamaha C3), de Bengt Nilsson (CC BY 4.0), mapeado por kinwie.';
const SPECS: Record<string, Spec> = {
  headroom: { zones: () => headroom(1, 0.55, 'palco'), partial: (m) => (m < 45 ? 4 : m < 60 ? 2 : 1), credit: HR },
  // a tecla 66 deste par de microfones morre quase na hora (na gravação original): as vizinhas cobrem
  'headroom-sala': { zones: async () => (await headroom(0.35, 1, 'sala')).filter((z) => z.root !== 66), partial: (m) => (m < 45 ? 4 : m < 60 ? 2 : 1), credit: HR },
  // os nomes da Karoryfer estão uma oitava acima do som real
  baixo: { zones: async () => (await folder(join(src, KB), /_([a-g]b?)(\d)_(p|mp|mf|f)_rr1\.wav$/, [['p', 1, 40], ['mp', 41, 72], ['mf', 73, 104], ['f', 105, 127]], 0)).filter((z) => z.root % 2 === 0), mono: true, tilt: 0.3, credit: 'Baixo: Black And Blue Basses, de Karoryfer Samples (CC0).' },
  guitarra: { zones: async () => (await Promise.all([1, 2].map(async (rr) => (await folder(join(src, KG, 'ord'), new RegExp(`_([a-g]b?)(\\d)_(p|mf|f)_rr${rr}\\.wav$`), [['p', 1, 52], ['mf', 53, 98], ['f', 99, 127]], 0)).map((z) => ({ ...z, rr: rr - 1 }))))).flat().filter((z) => z.root % 2 === 0), rel: async () => (await folder(join(src, KG, 'rel'), /_([a-g]b?)(\d)_(rr1)\.wav$/, [['rr1', 1, 127]], 0)).filter((z) => z.root % 2 === 0), mono: true, tilt: 0.4, credit: 'Guitarra: Black And Green Guitars, de Karoryfer Samples (CC0).' },
  violao: { zones: async () => (await Promise.all([1, 2].map(async (rr) => (await folder(join(src, 'karoryfer.shinyguitar/Samples/acoustic'), new RegExp(`^([a-g]b?)(\\d)_(vl[134])_rr${rr}_1\\.wav$`), [['vl1', 1, 56], ['vl3', 57, 102], ['vl4', 103, 127]], 1)).map((z) => ({ ...z, rr: rr - 1 }))))).flat(), mono: true, tilt: 0.4, max: 6, credit: 'Violão: Shinyguitar, de Karoryfer Samples (CC0).' },
  'baixo-acustico': { zones: async () => { const z = (await Promise.all([1, 2].map(async (rr) => (await folder(join(src, S, 'Solo Contrabass/Pizz'), new RegExp(`_([A-G]#?)(\\d)_(v[13])_rr${rr}\\.wav$`), [['v1', 1, 80], ['v3', 81, 127]], 2)).map((q) => ({ ...q, rr: rr - 1 }))))).flat(); return z.map((q) => (z.some((o) => o.root === q.root && o.hi === 127) ? q : { ...q, hi: 127 })); }, mono: true, tilt: 0.3, credit: 'Contrabaixo acústico da VSCO 2 Community Edition (CC0).' },
  pianet: { zones: () => folder(join(src, G, 'Pianet T/Samples'), /^\d+_([A-G]#?)(\d)_(P|FF)\.flac$/, [['P', 1, 78], ['FF', 79, 127]], 1), mono: true, credit: 'Hohner Pianet T de Greg Sullivan (CC BY 3.0).' },
  vibrafone: { zones: async () => { const I = join(src, V, 'Idiophones/Struck Idiophones/Vibraphone'), re = /_([A-G]#?)(\d)_(v\d)_rr1_Main\.wav$/; return [...(await folder(join(I, 'Soft Mallets'), re, [['v1', 1, 48], ['v2', 49, 84]], 2)), ...(await folder(join(I, 'Hard Mallets'), re, [['v2', 85, 110], ['v3', 111, 127]], 2))]; }, max: 8, credit: 'Vibrafone da Versilian Community Sample Library (CC0).' },
  marimba: { zones: () => folder(join(src, V, 'Idiophones/Struck Idiophones/Marimba'), /_([A-G]#?)(\d)_(soft|med|loud)_01\.wav$/, [['soft', 1, 58], ['med', 59, 100], ['loud', 101, 127]], 2), credit: 'Marimba da Versilian Community Sample Library (CC0).' },
  flauta: { zones: () => folder(join(src, 'VSCO-2-CE/Woodwinds/Flute/susvib'), /_([A-G]#?)(\d)_(v1)_1\.wav$/, [['v1', 1, 127]], 2), loop: [1.6, 5.4, 1.2], ref: -20, credit: 'Flauta da VSCO 2 Community Edition (CC0).' },
  'metais-naipe': { zones: brass, loop: [1.4, 4.4, 1.1], ref: -20, tune: false, credit: 'Naipe de metais montado a partir da VSCO 2 Community Edition (CC0).' },
  sinos: { zones: bells, credit: 'Sinos montados a partir da Versilian Community Sample Library (CC0).' },
  tubulares: { zones: () => folder(join(src, 'VCSL/Idiophones/Struck Idiophones/Tubular Bells 2'), /_([A-G]#?)(\d)_(v\d)/, [['v2', 1, 70], ['v4', 71, 127]], 1), partial: () => 2, credit: 'Sinos tubulares da Versilian Community Sample Library (CC0).' },
  rhodes: { zones: async () => sfz(join(src, 'jlearman.jRhodes3d'), 'jRhodes3d-mono-no-xfade.sfz', 'jRhodes3d-mono'), mono: true, credit: 'Baseado em jRhodes3d, de Jeff Learman (CC BY 4.0), github.com/sfzinstruments/jlearman.jRhodes3d.' },
  wurlitzer: { zones: async () => sfz(join(src, G, 'Wurlitzer EP200'), 'Wurlitzer EP200.sfz', 'Samples'), mono: true, credit: 'Wurlitzer EP200 de Greg Sullivan (CC BY 3.0).' },
  cp80: { zones: async () => sfz(join(src, G, 'CP80'), 'CP80.sfz', 'Samples'), mono: true, credit: 'CP-80 de Greg Sullivan (CC BY 3.0).' },
  steinway: { zones: () => folder(join(src, V, 'Chordophones/Zithers/Grand Piano, Steinway B/NoSus'), /_([A-G]#?)(\d)_(vl\d)_rr1\.wav$/, [['vl2', 1, 58], ['vl3', 59, 97], ['vl4', 98, 127]]), rel: () => folder(join(src, V, 'Chordophones/Zithers/Grand Piano, Steinway B/Rel'), /_([A-G]#?)(\d)_(vl3)_rr1\.wav$/, [['vl3', 1, 127]]), partial: (m) => (m < 45 ? 4 : m < 60 ? 2 : 1), credit: 'Steinway B da Versilian Community Sample Library (CC0).' },
  vertical: { zones: async () => sfz(join(src, 'upright-piano-KW'), 'UprightPianoKW-20220221.sfz').map((z) => ({ ...z, lo: z.hi === 80 ? 1 : 81 })), partial: (m) => (m < 45 ? 4 : m < 60 ? 2 : 1), credit: 'Upright Piano KW, FreePats (CC0).' },
  dx: { zones: () => folder(join(src, V, 'Electrophones/TX81Z/FM Piano'), /_([A-G]#?)(\d)_(vl\d)\.wav$/, [['vl1', 1, 60], ['vl2', 61, 100], ['vl3', 101, 127]]), mono: true, credit: 'FM Piano (TX81Z) da Versilian Community Sample Library (CC0).' },
  harpa: { zones: () => folder(join(src, S, 'Harp'), /_([A-G]#?)(\d)_(m?[fp]+)\.wav$/, [['mf', 1, 127], ['f', 1, 127], ['mp', 1, 127]]), credit: 'Harpa da VSCO 2 Community Edition (CC0).' },
  cordas: { zones: strings, loop: [2, 6.2, 1.6], ref: -20, tune: false, credit: 'Naipe montado a partir da VSCO 2 Community Edition (CC0).' },
  'orgao-tubos': { zones: () => folder(join(src, V, 'Aerophones/Edge-blown Aerophones/Pipe Organ/Loud'), /_([A-G]#?)(\d)\.wav$/, [['', 1, 127]], 2), loop: [1.5, 5, 1], ref: -20, credit: 'Órgão de tubos da Versilian Community Sample Library (CC0).' },
  'orgao-flautas': { zones: () => folder(join(src, V, 'Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet'), /_([A-G]#?)(\d)_(rr1)\.wav$/, [['rr1', 1, 127]]), loop: [1.5, 5, 1], ref: -20, credit: 'Órgão de tubos (flautas) da Versilian Community Sample Library (CC0).' },
};
for (const id of only.length ? only : [...Object.keys(SPECS), ...Object.keys(PATCHES)]) { if (SPECS[id]) await build(id, SPECS[id]); else await synth(id); }
if (!existsSync('public/samples')) throw new Error('saída');
