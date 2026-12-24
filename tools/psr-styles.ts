// Ritmos (.sty, SFF1) para tocar camadas dentro do PSR-E353, sem o app. Para gravar os arquivos: npx vite-node tools/psr.ts
// O arquivo é um MIDI tipo 0 com marcadores de seção, seguido do bloco CASM, que diz como cada canal segue o acorde.

export const PPQ = 480, BAR = PPQ * 4;
type Ev = [tick: number, bytes: number[]];
type Kind = 'drum' | 'bass' | 'chord' | 'melody';
interface Part {
  ch: number; name: string; kind: Kind; voice: [msb: number, lsb: number, pc: number];
  vol: number; pan?: number; rev?: number; cho?: number; cut?: number; res?: number; atk?: number; rel?: number;
  /** Desafinação fina em centésimos de semitom: duas camadas opostas soam largas. */ cents?: number;
}
type Note = [beat: number, dur: number, key: number, vel: number];
/** Curva de um controle ao longo da seção: [tempo, valor], ligada por degraus de meia batida. */
type Curve = { cc: number; pts: [beat: number, value: number][] };
interface Section { name: string; bars: number; play: Record<number, Note[]>; curves?: Record<number, Curve[]> }
export interface Style { file: string; title: string; bpm: number; parts: Part[]; sections: Section[] }

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const vlq = (n: number) => { const o = [n & 127]; while ((n >>= 7)) o.unshift((n & 127) | 128); return o };
const chunk = (id: string, body: number[]) => [...text(id), ...u32(body.length), ...body];
const meta = (type: number, body: number[]) => [0xff, type, ...vlq(body.length), ...body];

function setup(p: Part): number[][] {
  const c = 0xb0 | p.ch - 1, cc = (n: number, v?: number) => v === undefined ? [] : [[c, n, v]];
  const fine = p.cents ? Math.round(8192 + p.cents / 100 * 8192) : 0;
  return [
    [c, 0, p.voice[0]], [c, 32, p.voice[1]], [0xc0 | p.ch - 1, p.voice[2] - 1],
    ...cc(7, p.vol), ...cc(10, p.pan ?? 64), [c, 11, 127], ...cc(91, p.rev ?? 40), ...cc(93, p.cho ?? 0),
    ...cc(74, p.cut), ...cc(71, p.res), ...cc(73, p.atk), ...cc(72, p.rel),
    ...(fine ? [[c, 101, 0], [c, 100, 1], [c, 6, fine >> 7], [c, 38, fine & 127], [c, 101, 127], [c, 100, 127]] : []),
  ];
}

function curve(c: Curve, beats: number): [number, number][] {
  const out: [number, number][] = []; let last = -1;
  for (let b = 0; b < beats; b += .5) {
    const i = Math.max(0, c.pts.filter((q) => q[0] <= b).length - 1), a = c.pts[i], z = c.pts[i + 1] ?? a;
    const v = Math.round(z[0] > a[0] ? a[1] + (z[1] - a[1]) * (b - a[0]) / (z[0] - a[0]) : a[1]);
    if (v !== last) out.push([b, last = v]);
  }
  return out;
}

/** Regras do CASM: raiz fixa mantém o pad na mesma região; raiz que transpõe leva o baixo e a melodia juntos. */
const RULE: Record<Kind, [ntr: number, ntt: number, high: number, lo: number, hi: number, rtr: number]> = {
  drum: [1, 0, 11, 0, 127, 0], bass: [0, 3, 6, 24, 60, 3], chord: [1, 2, 6, 36, 96, 3], melody: [0, 1, 6, 48, 103, 3],
};
const ctab = (p: Part) => {
  const [ntr, ntt, high, lo, hi, rtr] = RULE[p.kind];
  // canal, nome, destino, travado, todas as notas, todos os acordes, escrito em Dó 7M, transposição, limites, repique, especial
  return [p.ch - 1, ...text(p.name.padEnd(8).slice(0, 8)), p.ch - 1, 0, 0x0f, 0xff, 0x03, 0xff, 0xff, 0xff, 0xff, 0, 2, ntr, ntt, high, lo, hi, rtr, 0];
};

export function build(s: Style): Uint8Array {
  const ev: Ev[] = [];
  const at = (t: number, ...m: number[][]) => m.forEach((b) => ev.push([t, b]));
  at(0, meta(3, text(s.title)), meta(0x58, [4, 2, 24, 8]), meta(0x51, u32(Math.round(6e7 / s.bpm)).slice(1)), meta(6, text('SFF1')), meta(6, text('SInt')));
  s.parts.forEach((p, i) => setup(p).forEach((b, j) => at(20 + i * 60 + j * 3, b)));
  let t0 = BAR;
  for (const x of s.sections) {
    at(t0, meta(6, text(x.name)));
    const end = x.bars * BAR, offs: Ev[] = [], ons: Ev[] = [];
    for (const p of s.parts) {
      const cs = x.curves?.[p.ch] ?? [], n = p.ch - 1;
      // Toda seção parte do mesmo ponto: o que a anterior mexeu volta ao lugar.
      if (!cs.some((c) => c.cc === 11)) at(t0, [0xb0 | n, 11, 127]);
      if (p.cut !== undefined && !cs.some((c) => c.cc === 74)) at(t0, [0xb0 | n, 74, p.cut]);
      for (const c of cs) for (const [b, v] of curve(c, x.bars * 4)) at(t0 + b * PPQ, [0xb0 | n, c.cc, v]);
      for (const [b, d, k, v] of x.play[p.ch] ?? []) {
        const a = Math.round(b * PPQ); if (a >= end) continue;
        ons.push([t0 + a, [0x90 | n, k, v]]); offs.push([t0 + Math.min(end - 2, a + Math.round(d * PPQ)), [0x90 | n, k, 0]]);
      }
    }
    ev.push(...offs, ...ons); t0 += end;
  }
  ev.push([t0, meta(0x2f, [])]);
  const track: number[] = []; let last = 0;
  for (const [t, b] of [...ev].sort((a, z) => a[0] - z[0])) { track.push(...vlq(t - last), ...b); last = t; }
  const casm = chunk('CSEG', [...chunk('Sdec', text(s.sections.map((x) => x.name).join(','))), ...s.parts.flatMap((p) => chunk('Ctab', ctab(p)))]);
  return Uint8Array.from([...chunk('MThd', [0, 0, 0, 1, PPQ >> 8, PPQ & 255]), ...chunk('MTrk', track), ...chunk('CASM', casm)]);
}

// ---- Material musical. Tudo escrito em Dó com sétima maior; o teclado adapta ao acorde da mão esquerda.
const hold = (bars: number, keys: number[], vel: number): Note[] => keys.map((k) => [0, bars * 4, k, vel]);
const loop = (bars: number, len: number, pat: Note[]): Note[] => Array.from({ length: Math.ceil(bars * 4 / len) }, (_, i) => pat.map(([b, d, k, v]): Note => [b + i * len, d, k, v])).flat();
const delay = (n: Note[], beats: number, g: number): Note[] => n.map(([b, d, k, v]) => [b + beats, d, k, Math.round(v * g)]);
const wave = (bars: number, lo: number, hi: number): Curve => ({ cc: 74, pts: [[0, lo], [bars * 2, hi], [bars * 4 - .5, lo]] });
const swell = (bars: number, a: number, b: number): Curve => ({ cc: 11, pts: [[0, a], [bars * 4 - .5, b]] });
const all = (parts: Part[], c: Curve) => Object.fromEntries(parts.map((p) => [p.ch, [c]]));
const pick = (o: Record<number, Note[]>, ...ch: number[]) => Object.fromEntries(ch.map((c) => [c, o[c]]));

// 1. Pad: nenhuma bateria, camadas longas que se movem devagar.
const padParts: Part[] = [
  { ch: 11, name: 'Grave', kind: 'bass', voice: [0, 65, 81], vol: 58, rev: 20, atk: 84, rel: 88 },
  { ch: 12, name: 'Analog', kind: 'chord', voice: [0, 126, 90], vol: 84, pan: 46, rev: 92, cho: 60, cut: 54, atk: 88, rel: 96, cents: 4 },
  { ch: 13, name: 'Cordas', kind: 'chord', voice: [0, 113, 50], vol: 62, pan: 84, rev: 96, cho: 30, cut: 56, atk: 92, rel: 94 },
  { ch: 14, name: 'Coral', kind: 'chord', voice: [0, 112, 55], vol: 56, pan: 60, rev: 104, cho: 40, cut: 58, atk: 94, rel: 98 },
  { ch: 15, name: 'Brilho', kind: 'chord', voice: [0, 0, 90], vol: 46, pan: 92, rev: 112, cho: 70, cut: 60, atk: 104, rel: 104, cents: -5 },
  { ch: 16, name: 'Largo', kind: 'chord', voice: [0, 64, 51], vol: 50, pan: 36, rev: 90, cho: 64, cut: 48, atk: 90, rel: 92, cents: 6 },
];
const pad = (bars: number) => ({ 11: hold(bars, [36], 84), 12: hold(bars, [52, 59, 67], 82), 13: hold(bars, [60, 71], 74), 14: hold(bars, [64, 71], 76), 15: hold(bars, [79, 83], 66), 16: hold(bars, [48, 55], 78) });
const worshipPad: Style = {
  file: 'TKPAD.STY', title: 'TkPad', bpm: 72, parts: padParts, sections: [
    { name: 'Intro A', bars: 2, play: pick(pad(2), 11, 12, 13), curves: all(padParts, swell(2, 24, 127)) },
    { name: 'Main A', bars: 16, play: pick(pad(16), 11, 12, 13), curves: { 12: [wave(16, 50, 68)], 13: [wave(16, 60, 50)] } },
    { name: 'Fill In AB', bars: 1, play: pick(pad(1), 11, 12, 13) },
    { name: 'Main B', bars: 16, play: pad(16), curves: { 12: [wave(16, 58, 76)], 14: [wave(16, 54, 66)], 15: [wave(16, 52, 70)] } },
    { name: 'Fill In BA', bars: 1, play: pad(1) },
    { name: 'Ending A', bars: 3, play: pad(3), curves: all(padParts, swell(3, 120, 4)) },
  ],
};

// 2. Synth: pad mais arpejo com eco escrito em notas (o teclado não tem delay).
const arp: Note[] = ([72, 79, 76, 83, 79, 76, 84, 79] as const).map((k, i) => [i * .5, .32, k, i % 4 ? 72 : 88]);
const synthParts: Part[] = [
  { ch: 10, name: 'Bateria', kind: 'drum', voice: [127, 0, 9], vol: 82, rev: 24 },
  { ch: 11, name: 'Baixo', kind: 'bass', voice: [0, 6, 40], vol: 92, rev: 8, cut: 58 },
  { ch: 12, name: 'Analog', kind: 'chord', voice: [0, 126, 90], vol: 80, pan: 44, rev: 84, cho: 64, cut: 60, atk: 80, rel: 88, cents: 5 },
  { ch: 14, name: 'Largo', kind: 'chord', voice: [0, 64, 51], vol: 58, pan: 86, rev: 84, cho: 60, cut: 54, atk: 82, rel: 88, cents: -5 },
  { ch: 15, name: 'Arpejo', kind: 'melody', voice: [0, 19, 82], vol: 60, pan: 54, rev: 60, cho: 40, cut: 52, res: 74, rel: 74 },
  { ch: 16, name: 'Eco', kind: 'melody', voice: [0, 19, 82], vol: 44, pan: 88, rev: 90, cho: 50, cut: 44, res: 70, rel: 78 },
];
const kick: Note[] = [0, 1, 2, 3].map((b) => [b, .2, 36, 100]), hat: Note[] = [.5, 1.5, 2.5, 3.5].map((b) => [b, .1, 42, 58]), clap: Note[] = [[1, .2, 40, 72], [3, .2, 40, 78]];
const synth = (bars: number) => {
  const a = loop(bars, 4, arp);
  return { 10: loop(bars, 4, [...kick, ...hat, ...clap]), 11: loop(bars, 4, [0, .5, 1, 1.5, 2, 2.5, 3, 3.5].map((b): Note => [b, .42, 36, b % 1 ? 82 : 98])),
    12: hold(bars, [52, 59, 67], 80), 14: hold(bars, [48, 55, 64], 76), 15: a, 16: delay(a, .75, .7) };
};
const worshipSynth: Style = {
  file: 'TKSYNTH.STY', title: 'TkSynth', bpm: 122, parts: synthParts, sections: [
    { name: 'Intro A', bars: 4, play: pick(synth(4), 12, 15, 16), curves: { 12: [swell(4, 30, 127)], 15: [{ cc: 74, pts: [[0, 30], [15, 62]] }] } },
    { name: 'Main A', bars: 8, play: pick(synth(8), 12, 14, 15, 16), curves: { 15: [wave(8, 46, 72)], 12: [wave(8, 56, 70)] } },
    { name: 'Fill In AB', bars: 1, play: { ...pick(synth(1), 12, 14, 15, 16), 10: [0, .5, 1, 1.5, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75].map((b): Note => [b, .1, 40, 40 + Math.round(b * 18)]) } },
    { name: 'Main B', bars: 8, play: synth(8), curves: { 15: [wave(8, 60, 86)], 12: [wave(8, 62, 78)] } },
    { name: 'Fill In BA', bars: 1, play: { ...pick(synth(1), 12, 14, 15, 16), 10: [[0, .2, 36, 100], [0, .5, 49, 84]] } },
    { name: 'Ending A', bars: 3, play: { ...pick(synth(3), 12, 14), 11: hold(3, [36], 90), 10: [[0, .2, 36, 104], [0, 1, 49, 92]] }, curves: { 12: [swell(3, 127, 4)], 14: [swell(3, 127, 4)], 11: [swell(3, 110, 4)] } },
  ],
};

// 3. Banda: balada de louvor, com baixo, piano elétrico e as mesmas camadas por trás.
const bandParts: Part[] = [
  { ch: 10, name: 'Bateria', kind: 'drum', voice: [127, 0, 9], vol: 88, rev: 36 },
  { ch: 11, name: 'Baixo', kind: 'bass', voice: [0, 116, 34], vol: 94, rev: 8 },
  { ch: 12, name: 'EP', kind: 'chord', voice: [0, 114, 5], vol: 58, pan: 78, rev: 56, cho: 60, rel: 74 },
  { ch: 13, name: 'Cordas', kind: 'chord', voice: [0, 113, 50], vol: 56, pan: 86, rev: 90, cho: 30, cut: 58, atk: 88, rel: 90 },
  { ch: 14, name: 'Analog', kind: 'chord', voice: [0, 126, 90], vol: 74, pan: 46, rev: 84, cho: 60, cut: 54, atk: 84, rel: 90, cents: 4 },
  { ch: 15, name: 'Guitarra', kind: 'melody', voice: [0, 117, 28], vol: 46, pan: 34, rev: 76, cho: 50, cut: 58, rel: 76 },
  { ch: 16, name: 'Eco', kind: 'melody', voice: [0, 117, 28], vol: 32, pan: 98, rev: 96, cho: 50, cut: 48, rel: 78 },
];
const gtr: Note[] = [[0, .7, 72, 82], [.75, .7, 79, 74], [1.5, .9, 76, 78], [2.5, .7, 79, 72], [3.25, .7, 76, 70]];
const eighth = (k: number, a: number, b: number): Note[] => Array.from({ length: 8 }, (_, i): Note => [i * .5, .1, k, i % 2 ? b : a]);
const drumA: Note[] = [[0, .2, 36, 96], [2.5, .2, 36, 82], [1, .2, 37, 70], [3, .2, 37, 74], ...eighth(42, 60, 42)];
const drumB: Note[] = [[0, .2, 36, 108], [1.5, .2, 36, 84], [2, .2, 36, 98], [1, .2, 40, 100], [3, .2, 40, 104], ...eighth(51, 74, 54)];
const band = (bars: number) => {
  const g = loop(bars, 4, gtr);
  return { 11: loop(bars, 4, [[0, 2.4, 36, 100], [2.5, 1.4, 36, 88]]), 12: loop(bars, 4, [0, 2].flatMap((b): Note[] => [[b, 1.9, 60, 70], [b, 1.9, 64, 66], [b, 1.9, 71, 64]])),
    13: hold(bars, [67, 72], 74), 14: hold(bars, [52, 59], 80), 15: g, 16: delay(g, .75, .7) };
};
const crash: Note[] = [[0, 1, 49, 88]];
const worshipBand: Style = {
  file: 'TKBANDA.STY', title: 'TkBanda', bpm: 74, parts: bandParts, sections: [
    { name: 'Intro A', bars: 2, play: pick(band(2), 14, 15, 16), curves: { 14: [swell(2, 24, 127)] } },
    { name: 'Main A', bars: 8, play: { ...pick(band(8), 11, 12, 14, 15), 10: loop(8, 4, drumA) }, curves: { 14: [wave(8, 50, 64)] } },
    { name: 'Fill In AB', bars: 1, play: { ...pick(band(1), 11, 14), 10: [[0, .2, 36, 100], [1, .2, 40, 90], [2, .2, 50, 88], [2.5, .2, 48, 92], [3, .2, 45, 98], [3.5, .2, 41, 104]] } },
    { name: 'Main B', bars: 8, play: { ...band(8), 10: [...crash, ...loop(8, 4, drumB)] }, curves: { 14: [wave(8, 60, 76)] } },
    { name: 'Fill In BA', bars: 1, play: { ...pick(band(1), 11, 14), 10: [[0, .2, 36, 100], [2, .2, 40, 88], [3, .2, 45, 84], [3.5, .2, 41, 80]] } },
    { name: 'Ending A', bars: 2, play: { ...pick(band(2), 13, 14), 11: hold(2, [36], 90), 10: [[0, .2, 36, 100], ...crash] }, curves: { 13: [swell(2, 127, 4)], 14: [swell(2, 127, 4)] } },
  ],
};
export const STYLES = [worshipPad, worshipSynth, worshipBand];
