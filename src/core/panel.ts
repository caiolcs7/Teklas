import { VA } from './va-patches';
import { INSTRUMENTS } from './instruments';
import type { Layer, LayerFx, Preset } from './types';

/** Um controle que pode ocupar um dos quatro faders do painel. */
export type Param = {
  id: string; label: string; name: string; group: string; color: string;
  min: number; max: number; def: number; unit: 'pct' | 'bip' | 'db' | 's';
  get: (p: Preset) => number; /** `ref` é o preset original: diz em quais camadas o efeito volta quando estava todo desligado */ set: (p: Preset, v: number, ref?: Preset | null) => Preset; has: (p: Preset) => boolean;
};
export const SLOTS = 4;
const yes = () => true;
const base = { min: 0, max: 1, def: 0, unit: 'pct' as const, has: yes };
const layers = (p: Preset, f: (l: Layer) => Layer): Preset => ({ ...p, layers: p.layers.map(f) });

type Sw = 'comp' | 'wah' | 'drive' | 'phaser' | 'chorus' | 'tape' | 'tremolo' | 'rotary' | 'pump';
/** quantidade de um efeito: subir liga; zero desliga e guarda o último valor. Vale para as camadas que já usam o efeito, ou para todas. */
function amount<K extends Sw>(k: K, key: keyof LayerFx[K] & string, id: string, label: string, name: string, color: string): Param {
  const val = (l: Layer) => (l.fx[k] as unknown as Record<string, number>)[key];
  return { ...base, id, label, name, group: 'Efeitos', color,
    get: (p) => Math.max(0, ...p.layers.filter((l) => l.fx[k].on).map(val)),
    set: (p, v, ref) => { const on = (q?: Preset | null) => (q?.layers ?? []).filter((l) => l.fx[k].on).map((l) => l.id), now = on(p), was = on(ref).filter((id) => p.layers.some((l) => l.id === id)), who = now.length ? now : was; return layers(p, (l) => (who.length && !who.includes(l.id) ? l : { ...l, fx: { ...l.fx, [k]: { ...l.fx[k], on: v > 0, ...(v > 0 ? { [key]: v } : {}) } } })); } };
}
const rate = (k: 'tremolo' | 'chorus' | 'phaser', name: string, color: string): Param => ({ ...base, id: `${k}-rate`, label: 'RATE', name, group: 'Efeitos', color,
  get: (p) => (p.layers.find((l) => l.fx[k].on) ?? p.layers[0]).fx[k].rate, set: (p, v) => layers(p, (l) => ({ ...l, fx: { ...l.fx, [k]: { ...l.fx[k], rate: v } } })) });
const eq = (k: 'low' | 'mid' | 'high', name: string): Param => ({ ...base, id: k, label: k.toUpperCase(), name, group: 'Timbre', color: '#c8d4d1', min: -12, max: 12, unit: 'db',
  get: (p) => p.layers[0].fx.eq[k], set: (p, v) => { const d = v - p.layers[0].fx.eq[k]; return layers(p, (l) => ({ ...l, fx: { ...l.fx, eq: { ...l.fx.eq, [k]: Math.min(12, Math.max(-12, l.fx.eq[k] + d)) } } })); } });
const syn = (k: 'cutoff' | 'reso' | 'attack' | 'release', label: string, name: string, o: Partial<Param>): Param => {
  const mine = (l: Layer) => k === 'attack' || l.instrument in VA;
  return { ...base, id: k, label, name, group: 'Timbre', color: '#b9a3d8', ...o, has: (p) => p.layers.some(mine), get: (p) => (p.layers.find(mine) ?? p.layers[0]).synth[k], set: (p, v) => layers(p, (l) => (mine(l) ? { ...l, synth: { ...l.synth, [k]: v } } : l)) };
};

/** reverb e delay: ligados quando a chave está ligada e alguma camada manda sinal */
export const sendOn = (p: Preset, k: 'reverb' | 'delay'): boolean => p[k].on !== false && p.layers.some((l) => l.fx[k] > 0);
export function setSend(p: Preset, k: 'reverb' | 'delay', on: boolean): Preset {
  const open = on && !p.layers.some((l) => l.fx[k] > 0);
  return { ...p, [k]: { ...p[k], on, mix: on && p[k].mix === 0 ? 0.5 : p[k].mix }, layers: open ? p.layers.map((l) => ({ ...l, fx: { ...l.fx, [k]: 0.35 } })) : p.layers };
}
const mix = (k: 'reverb' | 'delay', color: string, def: number, name: string): Param => ({ ...base, id: k, label: k.toUpperCase(), name, group: 'Ambiente', color, def,
  get: (p) => (sendOn(p, k) ? p[k].mix : 0), set: (p, v) => { const q = setSend(p, k, v > 0); return v > 0 ? { ...q, [k]: { ...q[k], mix: v } } : q; } });
const layerVol = (i: number, color: string): Param => ({ ...base, id: `layer${i + 1}`, label: `SOM ${i + 1}`, name: `Volume do som ${i + 1}`, group: 'Volumes', color, def: 0.8,
  has: (p) => p.layers.length > 1 && i < p.layers.length, get: (p) => p.layers[i]?.volume ?? 0, set: (p, v) => ({ ...p, layers: p.layers.map((l, j) => (j === i ? { ...l, volume: v } : l)) }) });

export const PARAMS: Param[] = [
  { ...base, id: 'volume', label: 'VOLUME', name: 'Volume geral', group: 'Volumes', color: '#e3a83b', def: 0.9, get: (p) => p.masterVolume, set: (p, v) => ({ ...p, masterVolume: v }) },
  layerVol(0, '#f26a66'), layerVol(1, '#e3a83b'), layerVol(2, '#a7ccd6'), layerVol(3, '#f3b6ae'),
  mix('reverb', '#f26a66', 0.6, 'Reverb'),
  { ...base, id: 'decay', label: 'DECAY', name: 'Duração do reverb', group: 'Ambiente', color: '#f3b6ae', def: 0.45, get: (p) => p.reverb.decay, set: (p, v) => ({ ...p, reverb: { ...p.reverb, decay: v } }) },
  mix('delay', '#8fc9ae', 0, 'Delay'),
  { ...base, id: 'repeats', label: 'REPEATS', name: 'Repetições do delay', group: 'Ambiente', color: '#8fc9ae', def: 0.35, get: (p) => p.delay.feedback, set: (p, v) => ({ ...p, delay: { ...p.delay, feedback: v } }) },
  { ...base, id: 'tone', label: 'TONE', name: 'Tone, escuro ou brilhante', group: 'Timbre', color: '#edf1ec', min: -1, unit: 'bip', get: (p) => p.tone, set: (p, v) => ({ ...p, tone: v }) },
  eq('low', 'Low, graves'), eq('mid', 'Mid, médios'), eq('high', 'High, agudos'),
  syn('cutoff', 'CUTOFF', 'Cutoff do synth', { min: -1, unit: 'bip' }), syn('reso', 'RESO', 'Resonance do synth', { min: -1, unit: 'bip' }),
  syn('attack', 'ATTACK', 'Attack, entrada da nota', { max: 3, unit: 's' }), syn('release', 'RELEASE', 'Release do synth', { def: 0.5 }),
  amount('tremolo', 'depth', 'tremolo', 'TREMOLO', 'Tremolo', '#cfd36a'), rate('tremolo', 'Velocidade do Tremolo', '#cfd36a'),
  amount('chorus', 'mix', 'chorus', 'CHORUS', 'Chorus', '#6fb1d6'), rate('chorus', 'Velocidade do Chorus', '#6fb1d6'),
  amount('phaser', 'mix', 'phaser', 'PHASER', 'Phaser', '#f3b6ae'), rate('phaser', 'Velocidade do Phaser', '#f3b6ae'),
  amount('rotary', 'mix', 'rotary', 'ROTARY', 'Rotary', '#dc8f5a'), amount('drive', 'drive', 'drive', 'DRIVE', 'Drive', '#e3a83b'),
  amount('wah', 'mix', 'wah', 'WAH', 'Auto-Wah', '#8fc9ae'), amount('tape', 'wow', 'tape', 'TAPE', 'Tape', '#dcc3a1'),
  amount('pump', 'amount', 'pump', 'PUMP', 'Pump', '#b9a3d8'), amount('comp', 'amount', 'comp', 'COMP', 'Compressor', '#a7ccd6'),
];
export const PARAM = Object.fromEntries(PARAMS.map((x) => [x.id, x])) as Record<string, Param>;
/** o preset sem os campos que esta versão acrescentou, para comparar com o que versões anteriores gravaram */
export function plain(p: Preset): Preset { const { panel: _, ...o } = p, r = { ...p.reverb }, d = { ...p.delay }; delete r.on; delete d.on; return { ...o, reverb: r, delay: d }; }
/** nome completo; para as camadas, o do som que está nela */
export const paramName = (x: Param, p: Preset): string => { const m = /^layer(\d)$/.exec(x.id), l = m && p.layers[+m[1] - 1]; return l ? `Volume: ${INSTRUMENTS[l.instrument]?.name}` : x.name; };

/** painel inicial: se o preset não usa delay, o lugar dele fica para o efeito que o som usa, ou para o volume do segundo som */
export function autoPanel(p: Preset): string[] {
  const alt = (['rotary', 'tremolo', 'wah', 'phaser', 'chorus', 'tape', 'pump'] as const).find((k) => p.layers.some((l) => l.fx[k].on));
  return ['tone', 'reverb', sendOn(p, 'delay') ? 'delay' : alt ?? (p.layers.length > 1 ? 'layer2' : 'delay'), 'volume'];
}
/** quatro controles conhecidos, sem repetir e que existam neste preset; o que faltar vem do painel inicial */
export function fixPanel(p: Preset, x: unknown): string[] {
  const auto = autoPanel(p), src = Array.isArray(x) ? x : [], out: string[] = [], ok = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(PARAM, id) && PARAM[id].has(p);
  for (let i = 0; i < SLOTS; i++) out.push([src[i], auto[i], ...auto, 'tone', 'decay', 'high', 'low'].find((id) => ok(id) && !out.includes(id) && (id === src[i] || !src.includes(id))) as string);
  return out;
}
/** põe um controle num lugar; se ele já estava em outro, os dois trocam */
export function assign(panel: string[], slot: number, id: string): string[] { const at = panel.indexOf(id); return panel.map((x, i) => (i === slot ? id : i === at ? panel[slot] : x)); }
