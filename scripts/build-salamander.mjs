// Pipeline do Salamander Grand Piano V3 (CC-BY 3.0, Alexander Holm; retune de Markus Fiedler).
// uso: node scripts/build-salamander.mjs <pasta-do-clone>
// Saída: public/samples/salamander/*.ogg (Opus 192 kbps, 48 kHz estéreo) + manifest.json
import { readFileSync, mkdirSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const src = process.argv[2];
if (!src) { console.error('uso: node scripts/build-salamander.mjs <pasta-do-clone>'); process.exit(1); }
const OUT = 'public/samples/salamander';
const VERSION = 'sal3-1';
mkdirSync(OUT, { recursive: true });

const data = (f) => readFileSync(join(src, 'Data', f), 'utf8');
const regions = [...data('region.txt').matchAll(/region_label=(\d+) tune=\$TUNE\d+ .*?pitch_keycenter=(\d+) sample=([A-G]#?\d)\$VEL/g)]
  .map((m) => ({ idx: m[1], root: +m[2], name: m[3] }));
const tune = Object.fromEntries([...data('tune_ret.txt').matchAll(/\$TUNE(\d+) (-?\d+)/g)].map((m) => [m[1], +m[2]]));
const vel = [...data('notes.txt').matchAll(/vel_(\d+)\.txt" lovel=(\d+) hivel=(\d+)/g)].map((m) => ({ v: +m[1], lo: +m[2], hi: +m[3] }));
if (regions.length !== 30 || vel.length !== 16) throw new Error(`mapa inesperado: ${regions.length} regiões, ${vel.length} camadas`);

// Agrupa camadas consecutivas; usa a mais forte do grupo (timbre do topo da faixa).
const group = (size) => Array.from({ length: 16 / size }, (_, g) => {
  const part = vel.slice(g * size, g * size + size);
  return { v: part.at(-1).v, lo: part[0].lo, hi: part.at(-1).hi };
});
const sets = { alta: group(2), leve: group(4) };

// Duração máxima (s) até o streaming da etapa 9; fade exponencial de 1,5 s no fim.
const maxDur = (root) => (root < 48 ? 10 : root < 72 ? 8 : root < 96 ? 6 : 4);

const done = new Set();
const entries = { alta: [], leve: [] };
for (const [q, layers] of Object.entries(sets)) {
  for (const L of layers) {
    for (const r of regions) {
      const id = `${r.name}v${L.v}`;
      const file = `${id.replace('#', 's')}.ogg`;
      if (!done.has(file)) {
        const out = join(OUT, file);
        if (!existsSync(out)) {
          const d = maxDur(r.root), fade = 1.5;
          execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(src, 'Samples', `${id}.flac`),
            '-af', `atrim=0:${d},afade=t=out:st=${d - fade}:d=${fade}:curve=exp`,
            '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '192k', '-application', 'audio', out]);
        }
        done.add(file);
      }
      entries[q].push({ id, file, root: r.root, velLow: L.lo, velHigh: L.hi, tune: tune[r.idx] ?? 0 });
    }
  }
}
copyFileSync(join(src, 'LICENSE'), join(OUT, 'LICENSE.txt'));
const credit = 'Salamander Grand Piano V3 por Alexander Holm (CC-BY 3.0), retune por Markus Fiedler, SFZ por kinwie. Processado (corte, fade e Opus) para o LCA Stage.';
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ version: VERSION, instrument: 'salamander', credit, sets: entries }, null, 1));
console.log(`arquivos: ${done.size}, alta: ${entries.alta.length}, leve: ${entries.leve.length}`);
