// Pipeline do Salamander Grand Piano V3 (CC-BY 3.0, Alexander Holm; retune de Markus Fiedler; SFZ de kinwie).
// uso: node scripts/build-salamander.mjs <pasta-do-clone>
// Para cada sample: corta o silêncio antes do ataque (menos atraso), acha o fim natural (-72 dBFS),
// grava a cabeça (1 s, sempre na memória) e a cauda em duas partes (3 s rápidos + resto, sob demanda),
// Opus 256 kbps 48 kHz, com 100 ms de sobreposição em cada emenda. Também processa soltura de tecla (rel) e pedal.
import { readFileSync, mkdirSync, writeFileSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { cpus } from 'node:os';

const src = process.argv[2];
if (!src) { console.error('uso: node scripts/build-salamander.mjs <pasta-do-clone>'); process.exit(1); }
const OUT = 'public/samples/salamander';
const VERSION = 'sal3-3';
const SR = 48000, HEAD = SR, OV = SR / 10;
const T1 = 3 * SR; // primeira parte da cauda: decodifica rápido, cobre o prazo da cabeça
const ONSET = 10 ** (-54 / 20), PRE = 48; // ataque: primeiro pico acima de -54 dBFS, menos 1 ms
const END = 10 ** (-72 / 20), MAXLEN = 40 * SR, FADE = SR;
const BITRATE = '256k';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const run = (args, capture = false) => new Promise((res, rej) => {
  const p = spawn('ffmpeg', ['-v', 'error', ...args], { stdio: ['ignore', capture ? 'pipe' : 'ignore', 'inherit'] });
  const chunks = [];
  if (capture) p.stdout.on('data', (c) => chunks.push(c));
  p.on('close', (c) => (c ? rej(new Error(`ffmpeg ${c}: ${args.join(' ')}`)) : res(capture ? Buffer.concat(chunks) : null)));
});

/** início do ataque e fim natural, em amostras */
async function analyze(file) {
  const buf = await run(['-i', file, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], true);
  const x = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const n = x.length / 2;
  let on = 0;
  while (on < n && Math.abs(x[on * 2]) < ONSET && Math.abs(x[on * 2 + 1]) < ONSET) on++;
  let end = n - 1;
  while (end > on && Math.abs(x[end * 2]) < END && Math.abs(x[end * 2 + 1]) < END) end--;
  const start = Math.max(0, on - PRE);
  return { start, len: Math.min(MAXLEN, end - start + SR * 0.3, n - start) | 0 };
}

const enc = (file, out, from, to, fadeOut) => run(['-y', '-i', file, '-af',
  `atrim=start_sample=${from}:end_sample=${to},asetpts=N/SR/TB${fadeOut ? `,afade=t=out:st=${Math.max(0, (to - from - FADE) / SR)}:d=${Math.min(FADE, to - from) / SR}:curve=exp` : ''}`,
  '-ar', String(SR), '-ac', '2', '-c:a', 'libopus', '-b:a', BITRATE, '-application', 'audio', '-frame_duration', '20', join(OUT, out)]);

async function pool(items, fn, n = cpus().length) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

const data = (f) => readFileSync(join(src, 'Data', f), 'utf8');
const regions = [...data('region.txt').matchAll(/region_label=(\d+) tune=\$TUNE\d+ .*?pitch_keycenter=(\d+) sample=([A-G]#?\d)\$VEL/g)]
  .map((m) => ({ idx: m[1], root: +m[2], name: m[3] }));
const tune = Object.fromEntries([...data('tune_ret.txt').matchAll(/\$TUNE(\d+) (-?\d+)/g)].map((m) => [m[1], +m[2]]));
const vel = [...data('notes.txt').matchAll(/vel_(\d+)\.txt" lovel=(\d+) hivel=(\d+)/g)].map((m) => ({ v: +m[1], lo: +m[2], hi: +m[3] }));
if (regions.length !== 30 || vel.length !== 16) throw new Error(`mapa inesperado: ${regions.length} regiões, ${vel.length} camadas`);

// alta: as 16 camadas originais; leve: 8 (pares, timbre da mais forte do par)
const group = (size) => Array.from({ length: 16 / size }, (_, g) => {
  const part = vel.slice(g * size, g * size + size);
  return { v: part.at(-1).v, lo: part[0].lo, hi: part.at(-1).hi };
});
const sets = { alta: group(2), leve: group(2) }; // 8 camadas: metade do download, sem perda prática

const notes = {};
await pool(regions.flatMap((r) => vel.map((L) => ({ r, v: L.v }))), async ({ r, v }) => {
  const id = `${r.name}v${v}`, file = join(src, 'Samples', `${id}.flac`), safe = id.replace('#', 's');
  const { start, len } = await analyze(file);
  const hasTail = len > HEAD + OV;
  const headLen = hasTail ? HEAD : len;
  await enc(file, `${safe}.h.ogg`, start, start + headLen, !hasTail);
  const two = len > HEAD + T1 + OV * 2;
  if (hasTail) await enc(file, `${safe}.t.ogg`, start + HEAD - OV, start + (two ? HEAD + T1 : len), !two);
  if (two) await enc(file, `${safe}.t2.ogg`, start + HEAD + T1 - OV, start + len, true);
  notes[id] = { head: `${safe}.h.ogg`, tail: hasTail ? `${safe}.t.ogg` : null, headFrames: headLen, tailStart: hasTail ? HEAD - OV : headLen, totalFrames: len,
    tail2: two ? `${safe}.t2.ogg` : null, tail2Start: two ? T1 : 0 };
});

const entries = Object.fromEntries(Object.entries(sets).map(([q, layers]) => [q, layers.flatMap((L) => regions.map((r) => {
  const id = `${r.name}v${L.v}`;
  return { id, root: r.root, velLow: L.lo, velHigh: L.hi, tune: tune[r.idx] ?? 0, ...notes[id] };
}))]));

const release = [], pedal = [];
await pool(Array.from({ length: 88 }, (_, k) => k + 1), async (k) => {
  const file = join(src, 'Samples', `rel${k}.flac`);
  const { start, len } = await analyze(file);
  await enc(file, `rel${k}.ogg`, start, start + len, true);
  release.push({ id: `rel${k}`, file: `rel${k}.ogg`, root: 20 + k });
});
for (const p of ['pedalD1', 'pedalD2', 'pedalU1', 'pedalU2']) {
  const file = join(src, 'Samples', `${p}.flac`);
  const { start, len } = await analyze(file);
  await enc(file, `${p}.ogg`, start, start + len, true);
  pedal.push({ id: p, file: `${p}.ogg`, root: 60 });
}
release.sort((a, b) => a.root - b.root);

copyFileSync(join(src, 'LICENSE'), join(OUT, 'LICENSE.txt'));
const credit = 'Salamander Grand Piano V3 por Alexander Holm (CC-BY 3.0), retune por Markus Fiedler, SFZ por kinwie. Processado (corte de silêncio, cabeça e cauda, Opus) para o Teklas.';
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ version: VERSION, instrument: 'salamander', credit, sets: entries, release, pedal }));
const tails = Object.values(notes).filter((n) => n.tail).length;
console.log(`notas: ${Object.keys(notes).length} (${tails} com cauda), soltura: ${release.length}, pedal: ${pedal.length}`);
