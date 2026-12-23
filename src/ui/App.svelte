<script lang="ts">
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import Knob from './Knob.svelte';
  import Pedal from './Pedal.svelte';
  import Pads from './Pads.svelte';
  import Drums, { HUE } from './Drums.svelte';
  import Bend from './Bend.svelte';
  import { bendMsg, bendOf } from '../core/bend';
  import Glyph, { FAMILY } from './Glyph.svelte';
  import Strings from './Strings.svelte';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';
  import Pick from './Pick.svelte';
  import Panel from './Panel.svelte';
  import Vu from './Vu.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { Library, pickQuality } from '../samples/sample-loader';
  import { canBend, GROUPS, INSTRUMENTS, KITS } from '../core/instruments';
  import { VA } from '../core/va-patches';
  import { Reverb } from '../audio/reverb';
  import { defaultFx, defaultLayer, defaultPreset, defaultSynth, BEATS, delaySecs, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, bassLeft, clearSplits } from '../core/split';
  import { fixPanel, PARAM, plain, sendOn, setSend, type Param } from '../core/panel';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import { chordName } from '../core/chord';
  import { addTo, emptySet, move, prune, removeAt, step } from '../core/setlist';
  import { makeBackup, readBackup } from '../core/backup';
  import type { ArpMode, Beat, DelayTime, Layer, LayerFx, Preset, SpaceType, SynthCfg, VelocityCurve } from '../core/types';
  import { loadDrums, loadFavs, loadPads, loadSet, loadSettings, PAD_EQ, PAD_SOUNDS, PAD_USES, saveDrums, saveFavs, savePads, saveSet, saveSettings, type Settings } from './settings';

  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (n: number) => `${NOTE[n % 12]}${Math.floor(n / 12) - 1}`;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasMidi = 'requestMIDIAccess' in navigator;
  const settings = $state<Settings>(loadSettings());
  const quality = settings.quality === 'auto' ? pickQuality() : settings.quality;

  let preset = $state<Preset>(structuredClone(FACTORY[0]));
  let presets = $state<Preset[]>([]);
  let notes = $state<number[]>([]);
  let midi = $state<MidiStatus>({ connected: false, name: null });
  let lat = $state({ midi: 0, out: 0 });
  let progress = $state(0);
  let offline = $state(0);
  let needsTap = $state(true);
  let learning = $state(false);
  let loadError = $state('');
  let tab = $state<'presets' | 'layers' | 'fx' | 'arp' | 'pads' | 'drums'>('presets');
  let config = $state(false);
  let drops = $state(0);
  let naming = $state(false);
  let newName = $state('');
  let hits = $state<{ n: number; v: number }[]>([0, 1, 2, 3].map(() => ({ n: 0, v: 0 })));
  let engine: AudioEngine | null = null;
  let lib: Library | null = null;
  /** preset ou camada esperando o som carregar; o som atual continua até lá */
  let waiting = $state<string | null>(null);
  /** camada escolhendo timbre, e camada em edição nos efeitos */
  let picking = $state<number | null>(null);
  let sel = $state(0);
  const store = new PresetStore();
  let saveT = 0;
  const snap = () => $state.snapshot(preset) as Preset;
  /** contadores para diagnóstico e testes */
  const stats = ((globalThis as unknown as { __teklas: { tails: number } }).__teklas = { tails: 0 });

  let pending: Preset | null = null;
  async function flush() {
    const p = pending;
    pending = null;
    if (!p) return;
    await store.save(p); await store.setLast(p.id);
    presets = await listed();
  }
  /** ordem de fábrica primeiro, depois os seus por nome */
  async function listed() {
    const at = (p: Preset) => { const i = FACTORY.findIndex((f) => f.id === p.id); return i < 0 ? 99 : i; };
    return (await store.list()).sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name));
  }
  /** grava os presets de fábrica uma única vez por versão (apagar um deles é definitivo) */
  async function seed() {
    const KEY = 'teklas:factory', OLD = ['palco', 'igreja', 'banda', 'oracao', 'piano-pad', 'piano-cordas', 'rhodes', 'rhodes-balada', 'wurli', 'dx', 'orgao-louvor', 'orgao-gospel', 'orgao-tubos', 'adoracao', 'coral', 'cordas', 'metais', 'solo', 'sinos', 'harpa', 'default'];
    let done = ''; try { done = localStorage.getItem(KEY) ?? ''; } catch { /* sem armazenamento */ }
    const have = await store.list();
    if (done !== '7') {
      // presets refeitos, por versão instalada: se você mexeu num deles, a sua versão continua, com "(seu)" no nome
      const hash = (s: string) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x; };
      const REDONE: Record<string, Record<string, number>> = {
        '3': { 'worship-piano': 1682669011, 'piano-ambiente': 2906250304, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'gospel-lead': 1288879480, 'rock-lead': 1997118707, 'whistle-lead': 3718823147, 'bells': 955296431, 'harp': 3105685911 },
        '4': { 'worship-piano': 1058956083, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'harp': 3105685911, 'gospel-lead': 1094237675, 'fusion-lead': 124985853, 'talk-lead': 3784543998, 'rock-lead': 1997118707, 'whistle-lead': 3718823147, 'bass': 2945545914, 'bass-piano': 2658799091, 'guitar': 820261451 },
        '5': { 'worship-piano': 1058956083, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'harp': 3105685911, 'fusion-lead': 1235422614, 'rock-lead': 3147942616, 'bass': 2945545914, 'bass-piano': 2658799091, 'guitar': 2819723779, 'guitar-clean': 153355814, 'guitar-ambient': 3108359219, 'guitar-swell': 126121795 },
        '6': { 'worship-piano': 1058956083, 'wurli': 2695139805, 'harp': 3105685911 },
      }, redone = REDONE[done] ?? {}, old = !!done && done < '3';
      for (const p of have) if (p.id in redone) { if (hash(JSON.stringify(plain(validatePreset(p)))) !== redone[p.id]) await store.save({ ...p, id: crypto.randomUUID(), name: `${p.name} (seu)` }); await store.remove(p.id); }
      // os presets de fábrica antigos saem (os sons foram refeitos); os que você salvou com outro nome ficam
      if (old) for (const p of have) if (OLD.includes(p.id)) await store.remove(p.id);
      const kept = new Set(have.map((p) => p.id));
      for (const f of FACTORY) if ((old && OLD.includes(f.id)) || !kept.has(f.id) || f.id in redone) await store.save(f);
      try { localStorage.setItem(KEY, '7'); } catch { /* sem armazenamento */ }
    }
    presets = await listed();
    if (!presets.length) presets = FACTORY.map((f) => structuredClone(f));
  }

  function commit(p: Preset) {
    preset = validatePreset(p);
    const s = snap();
    pinAll(s);
    engine?.setPreset(s);
    // debounce por preset: trocar de preset grava na hora o que estava pendente do anterior
    if (pending && pending.id !== s.id) flush();
    pending = s;
    clearTimeout(saveT);
    saveT = window.setTimeout(flush, 300);
  }
  const setLayer = (i: number, l: Layer) => commit({ ...preset, layers: preset.layers.map((x, j) => (j === i ? l : x)) });
  const removeLayer = (i: number) => commit({ ...preset, layers: preset.layers.filter((_, j) => j !== i) });
  const instOf = (p: Preset) => [...new Set(p.layers.map((l) => l.instrument))];
  /** troca o timbre de uma camada assim que ele puder tocar */
  async function pick(i: number, instrument: string) {
    picking = null;
    const id = preset.id, layer = preset.layers[i].id;
    await when([instrument], `camada ${layer}`, () => { const k = preset.layers.findIndex((l) => l.id === layer); if (preset.id === id && k >= 0) setLayer(k, { ...preset.layers[k], instrument }); });
  }
  /** roda `go` já, se o som está na memória; senão carrega antes, com o som atual ainda tocando */
  async function when(ids: string[], tag: string, go: () => void) {
    if (!lib || lib.isReady(ids)) { waiting = null; go(); return; }
    waiting = tag;
    try { await lib.ensure(ids); if (waiting === tag) { waiting = null; go(); } } catch (e) { if (waiting === tag) waiting = null; loadError = e instanceof Error ? e.message : String(e); }
  }
  const addLayer = () => { commit({ ...preset, layers: [...preset.layers, defaultLayer(Math.max(...preset.layers.map((l) => l.id)) + 1)] }); picking = preset.layers.length - 1; };
  /** divide no dó central: contrabaixo à esquerda, o som atual à direita */
  function addBass() { const id = preset.id; void when(['baixo'], 'baixo', () => { if (preset.id === id) commit(bassLeft(snap())); }); }

  /** soma um som ao que já está tocando */
  function addSound(instrument: string) {
    const id = preset.id;
    void when([instrument], `soma ${instrument}`, () => { if (preset.id !== id || preset.layers.length > 3) return; const s = snap(), l = defaultLayer(Math.max(...s.layers.map((x) => x.id)) + 1); commit({ ...s, layers: [...s.layers, { ...l, instrument, volume: 0.55, zoneId: s.layers[0].zoneId }] }); });
  }
  const PARTNERS = ['pad-analogico', 'pad-cordas', 'cordas', 'pad-vozes', 'headroom', 'rhodes', 'orgao-flautas', 'sinos', 'metais-naipe'];

  /** troca de preset: uma mensagem pequena; as notas soando terminam no som antigo */
  function choose(p: Preset, at = -1) {
    if (at < 0 && setl.pos >= 0) keepSet({ ...setl, pos: -1 });
    if (p.id === preset.id) { waiting = null; if (at >= 0) keepSet({ ...setl, pos: at }); return; }
    const next = validatePreset(structuredClone($state.snapshot(p)));
    void when(instOf(next), next.id, () => {
      if (pending) flush();
      const ix = (id: string) => presets.findIndex((q) => q.id === id); nameDir = at >= 0 ? (at >= setl.pos ? 1 : -1) : ix(next.id) >= ix(preset.id) ? 1 : -1;
      if (at >= 0) keepSet({ ...setl, pos: at });
      preset = next; sel = 0; picking = null;
      pinAll(next);
      engine?.setPreset(snap());
      store.setLast(next.id);        // sem regravar nem recarregar a lista durante a música
    });
  }
  function saveAsNew() {
    const name = newName.trim();
    if (!name) return;
    commit({ ...snap(), id: crypto.randomUUID(), name });
    naming = false; newName = '';
  }
  async function removePreset() {
    if (presets.length <= 1) return;
    const id = preset.id;
    await store.remove(id);
    presets = await listed(); keepSet(prune($state.snapshot(setl), (x) => presets.some((p) => p.id === x)));
    commit(presets.find((p) => p.id !== id) ?? defaultPreset());
  }

  function zoneLabel(l: Layer) {
    const z = preset.zones.find((z) => z.id === l.zoneId);
    return z ? `${noteName(z.low)} a ${noteName(z.high)}` : 'Teclado inteiro';
  }

  async function activate() {
    if (!engine) return;
    await engine.resume().catch(() => {});
    needsTap = engine.suspended;
    requestWake();
  }

  async function requestWake() {
    try { await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock?.request('screen'); } catch { /* sem wake lock */ }
  }

  function panic() { engine?.panic(); notes = []; padKey = null; padWait = null; frozen = false; down.clear(); held = false; }

  // ---- console ao vivo
  let frozen = $state(false), recAt = $state(0), recSecs = $state(0), wake = $state(0);
  function freeze() { frozen = !frozen; engine?.freeze(frozen); wake++; }
  async function record() {
    if (!engine) return;
    if (!recAt) { try { engine.startRec(); recAt = Date.now(); recSecs = 0; } catch { loadError = 'Este navegador não grava áudio.'; } return; }
    recAt = 0; const b = await engine.stopRec(); if (!b) return;
    const d = new Date(), z = (n: number) => `${n}`.padStart(2, '0');
    save(b, `Teklas ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}h${z(d.getMinutes())} ${preset.name}.${b.type.includes('mp4') ? 'm4a' : 'webm'}`);
  }
  function save(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name.replace(/[\\/:*?"<>|]/g, ' '); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000); }
  const clock = (s: number) => `${Math.floor(s / 60)}:${`${s % 60}`.padStart(2, '0')}`;
  /** o preset como saiu de fábrica, para voltar atrás */
  const orig = $derived.by(() => { const f = FACTORY.find((x) => x.id === preset.id); return f ? validatePreset(f) : null; });
  const changed = $derived(!!orig && JSON.stringify(orig) !== JSON.stringify(preset));

  /** painel ao vivo: quatro controles, escolhidos por preset */
  let tuning = $state<number | null>(null);
  const panel = $derived(fixPanel(preset, preset.panel));
  const over = $derived(config || picking !== null || tuning !== null), deck = $derived(!over && (tab === 'pads' || tab === 'drums'));
  const short = (x: Param, v: number) => (x.unit === 'pct' ? `${Math.round(v * 100)}` : x.unit === 'bip' ? bip(v) : x.unit === 'db' ? `${v > 0 ? '+' : ''}${Math.round(v)}` : `${v.toFixed(1)}s`);
  const home = (x: Param) => (orig && x.has(orig) ? x.get(orig) : x.def);
  function restore() { if (orig) commit(structuredClone($state.snapshot(orig)) as Preset); }

  // ---- acorde: só as teclas presas, com a transposição que o público ouve
  const down = new Set<number>(); let chord = $state(''), held = $state(false), chordT = 0;
  function track(n: number, on: boolean) {
    if (on) down.add(n); else down.delete(n);
    held = down.size > 0; if (!on || chordT) return;
    chordT = window.setTimeout(() => { chordT = 0; const c = chordName([...down].map((x) => x + preset.globalTranspose)); if (c) chord = c; }, 45);
  }

  // ---- repertório, favoritos e backup
  let setl = $state(loadSet()), favs = $state(loadFavs()), adding = $state(false);
  function keepSet(s: typeof setl) { setl = s; saveSet($state.snapshot(setl)); }
  const byId = (id: string) => presets.find((p) => p.id === id);
  const inSet = $derived(setl.pos >= 0 && setl.ids[setl.pos] === preset.id), nextUp = $derived(inSet && step(setl, 1) > 0 ? byId(setl.ids[setl.pos + 1])?.name : undefined);
  const rows = $derived(setl.ids.flatMap((id, i) => { const p = byId(id); return p ? [{ p, i, k: `${id} ${setl.ids.slice(0, i).filter((x) => x === id).length}` }] : []; }));
  function playSet(i: number) { const p = byId(setl.ids[i]); if (p) choose(p, i); }
  function toggleFav() { favs = favs.includes(preset.id) ? favs.filter((x) => x !== preset.id) : [...favs, preset.id]; saveFavs($state.snapshot(favs)); }
  /** anterior e próximo: dentro do repertório segue a ordem dele; fora, a lista à vista */
  function go(by: number) {
    if (inSet) { const n = step(setl, by); if (n >= 0) playSet(n); return; }
    const list = shownPresets.some((p) => p.id === preset.id) ? shownPresets : presets, i = list.findIndex((p) => p.id === preset.id);
    if (list.length > 1) choose(list[(i + by + list.length) % list.length]);
  }
  async function exportAll() { if (pending) await flush(); save(new Blob([JSON.stringify(makeBackup(await store.list(), (k) => localStorage.getItem(k)))], { type: 'application/json' }), `Teklas backup ${new Date().toISOString().slice(0, 10)}.json`); }
  async function importAll(f: File | undefined) {
    if (!f) return;
    try { const b = readBackup(await f.text()); for (const p of b.presets) await store.save(p); for (const [k, v] of Object.entries(b.local)) localStorage.setItem(k, v); location.reload(); } catch (e) { loadError = e instanceof Error ? e.message : String(e); config = false; }
  }

  function connectMidi() {
    if (!hasMidi) return;
    // cabo removido: silencia tudo e solta o pedal (o pedal físico também foi desconectado)
    new MidiService(browserMidiAccess).start(onMidi, (s) => (midi = s), () => { panic(); engine?.sendMidi(new Uint8Array([0xb0, 64, 0])); });
  }

  const ROOMS: [SpaceType, string][] = [['room', 'Room'], ['studio', 'Studio'], ['hall', 'Hall'], ['plate', 'Plate'], ['church', 'Church'], ['cathedral', 'Cathedral'], ['shimmer', 'Shimmer']];
  const BEAT: [Beat, string][] = [['1/2', '1/2'], ['1/4', '1/4'], ['1/8.', '1/8.'], ['1/4t', '1/4T'], ['1/8', '1/8'], ['1/8t', '1/8T'], ['1/16', '1/16']];
  const DELAYS: [DelayTime, string][] = [['slap', 'Slap'], ...BEAT];
  const MODES: [ArpMode, string][] = [['up', 'Up'], ['down', 'Down'], ['updown', 'Up/Down'], ['random', 'Random'], ['order', 'As played'], ['chord', 'Chord']];
  const cur = $derived(Math.min(sel, preset.layers.length - 1)), fx = $derived(preset.layers[cur].fx), syn = $derived(preset.layers[cur].synth), a = $derived(preset.arp), D = defaultFx();
  const edit = (o: Partial<Layer>): Preset => ({ ...snap(), layers: snap().layers.map((l, i) => (i === cur ? { ...l, ...o } : l)) });
  const withFx = <K extends keyof LayerFx>(k: K, o: Partial<LayerFx[K]> | number): Preset => { const f = snap().layers[cur].fx; return edit({ fx: { ...f, [k]: typeof o === 'number' ? o : { ...(f[k] as object), ...(o as object) } } }); };
  /** mexer no SEND de um efeito desligado liga ele de novo */
  const waken = (k: 'reverb' | 'delay', v: number): Preset => { const p = withFx(k, v); return v > 0 ? { ...p, [k]: { ...p[k], on: true } } : p; };
  const withSyn = (o: Partial<SynthCfg>): Preset => edit({ synth: { ...snap().layers[cur].synth, ...o } });
  type Sw = { [K in keyof LayerFx]: LayerFx[K] extends { on: boolean } ? K : never }[keyof LayerFx];
  const CHAIN: [Sw, string, string][] = [['comp', 'Compressor', '#a7ccd6'], ['wah', 'Auto-Wah', '#8fc9ae'], ['drive', 'Drive', '#e3a83b'], ['phaser', 'Phaser', '#f3b6ae'], ['chorus', 'Chorus', '#6fb1d6'], ['tape', 'Tape', '#dcc3a1'], ['tremolo', 'Tremolo', '#cfd36a'], ['rotary', 'Rotary', '#dc8f5a'], ['pump', 'Pump', '#b9a3d8']];
  /** durante o arrasto só o motor muda; ao soltar, grava */
  const live = (p: Preset) => engine?.setPreset(p);
  const pct = (v: number) => `${Math.round(v * 100)}%`, dB = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`, Hz = (v: number) => (v < 1 ? `${v.toFixed(2)} Hz` : v < 100 ? `${v.toFixed(1)} Hz` : `${Math.round(v)} Hz`), bip = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;

  // pads contínuos: independentes do preset, seguem tocando na troca de timbre
  const pads = $state(loadPads());
  let padKey = $state<number | null>(null), padWait = $state<number | null>(null);
  function sendPad() { const f = defaultFx(); engine?.drone(padKey === null ? null : `drone:${pads.sound}:${padKey}`, pads.vol, { ...f, eq: { low: 0, mid: 0, high: pads.tone }, reverb: pads.reverb }, pads.fade, PAD_EQ[pads.use]); savePads($state.snapshot(pads)); }
  async function padPress(k: number) {
    if (padWait === k) { padWait = null; return; }
    if (padKey === k) { padKey = null; padWait = null; sendPad(); return; }
    await padLoad(k);
  }
  async function padLoad(k: number) {
    if (!lib) return; padWait = k;
    try { await lib.drone(`drone:${pads.sound}:${k}`); if (padWait === k) { padWait = null; padKey = k; sendPad(); } } catch (e) { if (padWait === k) padWait = null; loadError = e instanceof Error ? e.message : String(e); }
  }
  function padSound(v: string) { pads.sound = v; if (padKey !== null) void padLoad(padKey); else savePads($state.snapshot(pads)); }

  // bateria: independente do preset; o kit só é carregado quando você abre a aba ou liga as teclas
  const drums = $state(loadDrums());
  let mixing = $state(false);
  let drumReady = $state(false), flash = $state({ pad: 0, v: 0, n: 0 });
  /** volume de cada peça do kit atual, de 0 a 1 */
  const levels = $derived(Array.from({ length: 12 }, (_, i) => drums.levels[drums.kit]?.[i] ?? 1));
  function setLevel(i: number, v: number) { drums.levels[drums.kit] = levels.map((x, j) => (j === i ? v : x)); sendDrums(); }
  function sendDrums() { engine?.drums(drums.kit, drums.vol, { ...defaultFx(), reverb: drums.reverb }, drums.keys, levels.map((v) => v * v)); saveDrums($state.snapshot(drums)); }
  async function loadKit() { if (!lib) return; const k = drums.kit; drumReady = lib.isReady([k]); sendDrums(); pinAll(snap()); try { await lib.ensure([k]); if (k === drums.kit) drumReady = true; } catch (e) { loadError = e instanceof Error ? e.message : String(e); } }
  const pinAll = (p: Preset) => lib?.pin([...instOf(p), ...(drums.keys || drumReady || deck ? [drums.kit] : [])]);
  function hit(pad: number, vel: number) { if (engine?.suspended) activate(); engine?.hit(pad, vel); flash = { pad, v: vel / 127, n: flash.n + 1 }; lastNote = performance.now(); }
  /** a fita aparece nos presets de solo, sintetizador e guitarra */
  const showBend = $derived(preset.layers.some((l) => canBend(l.instrument) && !['Pads', 'Strings'].includes(INSTRUMENTS[l.instrument].group)));

  /** família de um preset: a do primeiro som */
  const famOf = (p: Preset) => INSTRUMENTS[p.layers[0].instrument]?.group ?? 'Pianos';
  let view = $state<(typeof GROUPS)[number] | 'all' | 'favs' | 'set'>('all');
  const shownPresets = $derived(view === 'favs' ? presets.filter((p) => favs.includes(p.id)) : view === 'all' || view === 'set' ? presets : presets.filter((p) => famOf(p) === view)), families = $derived(GROUPS.filter((g) => presets.some((p) => famOf(p) === g)));
  const TABS = [['presets', 'Presets'], ['layers', 'Layers'], ['fx', 'Effects'], ['arp', 'Arp'], ['pads', 'Pads'], ['drums', 'Drums']] as const;
  /** sentido do movimento: a tela e o nome entram do lado para onde você foi */
  let mainEl: HTMLDivElement;
  $effect(() => { void tab; void config; void picking; void tuning; void view; mainEl.scrollTop = 0; });
  let dir = $state(1), nameDir = $state(1);
  function openTab(k: typeof tab) { const at = (x: string) => TABS.findIndex((t) => t[0] === x); dir = at(k) >= at(tab) ? 1 : -1; tab = k; config = false; picking = tuning = null; if (k === 'drums' || k === 'pads') void loadKit(); }

  let taps: number[] = [];
  function tap() {
    const t = performance.now(); taps = taps.filter((x) => t - x < 3000).concat(t).slice(-6);
    if (taps.length > 2) commit({ ...snap(), bpm: Math.round(60000 / ((t - taps[0]) / (taps.length - 1))) });
  }

  let keyBend = false;
  const bend = (x: number) => engine?.sendMidi(bendMsg(x));
  let lastNote = 0;
  function onMidi(d: Uint8Array, ts: number) {
    engine?.sendMidi(d, ts);
    lastNote = performance.now();
    if (engine?.suspended) activate();
    const ev = parseMidi(d); wake++;
    if (ev?.type === 'noteoff') track(ev.note, false);
    if (ev?.type !== 'noteon') return;
    if (drums.keys && ev.note >= 36 && ev.note < 48) { flash = { pad: ev.note - 36, v: ev.vel / 127, n: flash.n + 1 }; return; }
    if (preset.bend.keys && bendOf(ev.note, drums.keys) !== null) return;
    track(ev.note, true);
    if (learning) { learning = false; commit(addSplit(snap(), ev.note)); return; }
    for (const t of route(preset, ev.note, ev.vel)) {
      const i = preset.layers.findIndex((l) => l.id === t.layerId);
      if (i >= 0) hits[i] = { n: hits[i].n + 1, v: t.velocity / 127 };
    }
  }

  function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
    settings[k] = v;
    saveSettings($state.snapshot(settings));
    if (k === 'mono') engine?.setMono(v as boolean);
    if (k === 'band') engine?.setBand(v as boolean);
    if (k === 'precise') engine?.setPrecise(v as boolean);
  }

  /** abre tocando: o som do preset atual primeiro; depois deixa prontos os dos outros presets */
  async function loadSounds() {
    if (!engine) return;
    loadError = ''; progress = 0;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    lib ??= new Library(`${import.meta.env.BASE_URL}samples`, engine.ctx, quality, {
      samples: (n, x) => engine!.loadSamples(n, x), tail: (id, d) => { engine!.sendTail(id, d); stats.tails++; },
      tailFailed: (id) => engine!.tailFailed(id), unload: (n) => engine!.unload(n), forget: (n, id) => engine!.forget(n, id),
    }, (quality === 'alta' ? 420 : mem <= 2 ? 90 : 130) * 1024 * 1024, (id) => id in VA);
    const l = lib, now = instOf(preset).filter((i) => !(i in VA)), part = new Map(now.map((i) => [i, 0]));
    engine.needCb = (id) => l.need(id);
    l.onProgress = (i, p) => { if (part.has(i)) { part.set(i, p); let s = 0; for (const v of part.values()) s += v; progress = s / part.size; } };
    l.pin(now);
    try { if (now.length) await l.full(now); progress = 1; } catch (e) { loadError = e instanceof Error ? e.message : String(e); return; }
    if (drums.keys) await loadKit(); else sendDrums();
    for (const p of presets) { if (!l.room) break; await l.full(instOf(p)).catch(() => {}); }
    void l.prefetch([...Object.keys(INSTRUMENTS).filter((i) => !(i in VA)), 'drone'], (p) => (offline = p), () => performance.now() - lastNote > 3000);
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
      if (e.code === 'Space' && !typing) { e.preventDefault(); panic(); }
      const pk = typing || e.ctrlKey || e.metaKey || e.altKey ? -1 : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='].indexOf(e.key);
      if (pk >= 0 && !e.repeat) void padPress(pk);
      const dk = !deck || typing || e.ctrlKey || e.metaKey || e.altKey ? -1 : 'qwerasdfzxcv'.indexOf(e.key.toLowerCase());
      if (dk >= 0 && e.key.length === 1 && !e.repeat) hit(dk, 105);
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && showBend && !e.repeat && !(e.target instanceof HTMLElement && e.target.closest('input, select, [role=slider]'))) { e.preventDefault(); bend(e.key === 'ArrowUp' ? 1 : -1); keyBend = true; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing && presets.length > 1 && !(e.target instanceof HTMLInputElement)) {
        go(e.key === 'ArrowRight' ? 1 : -1);
      }
      if (!typing && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !deck) { if (e.key.toLowerCase() === 'f') freeze(); else if (e.key.toLowerCase() === 'g') void record(); }
    };
    const offKey = (e: KeyboardEvent) => { if (keyBend && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { keyBend = false; bend(0); } };
    addEventListener('keyup', offKey);
    const onVis = () => { if (document.visibilityState === 'visible' && !needsTap) requestWake(); };
    addEventListener('keydown', onKey);
    // o navegador exige um primeiro gesto para liberar som: qualquer toque ou tecla serve
    const wakeUp = () => { if (needsTap) activate(); };
    for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(t, wakeUp, true);
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (engine) lat = { midi: engine.midiMs, out: engine.outputMs() }; if (recAt) recSecs = Math.floor((Date.now() - recAt) / 1000); }, 1000);
    (async () => {
      engine = await AudioEngine.create({ lowLatency: settings.lowLatency, quality });
      engine.onNotes((n) => (notes = n));
      engine.setPrecise(settings.precise); engine.setMono(settings.mono); engine.setBand(settings.band);
      // aparelho que falha com o buffer mínimo: o motor já reduz vozes na hora; o buffer seguro vale na próxima abertura
      engine.dropoutCb = (n) => { drops = n; if (n === 3 && settings.lowLatency) setSetting('lowLatency', false); };
      needsTap = engine.suspended;
      engine.ctx.addEventListener('statechange', () => { needsTap = engine!.suspended; });
      requestWake();
      navigator.storage?.persist?.().catch(() => {});
      await seed();
      const last = await store.getLast();
      preset = validatePreset($state.snapshot(presets.find((p) => p.id === last.id) ?? presets[0]));
      engine.setPreset(snap());
      connectMidi();
      await loadSounds();
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) removeEventListener(t, wakeUp, true); removeEventListener('keydown', onKey); removeEventListener('keyup', offKey); document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  });

  const total = $derived(lat.midi + lat.out);
</script>

{#if ios || !hasMidi}
  <div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>
{/if}

{#snippet knob(label: string, value: number, make: (x: number) => Preset, def = 0, fmt = pct, min = 0, max = 1)}
  <Knob {label} {value} {def} {fmt} {min} {max} oninput={(x) => live(make(x))} onchange={(x) => commit(make(x))} />
{/snippet}
{#snippet bar(label: string, color: string, value: number, def: number, set: (v: number) => void, min = 0, max = 1, fmt = pct)}
  <Slab row {label} {color} {value} {def} {min} {max} {fmt} oninput={set} onchange={set} />
{/snippet}
{#snippet tempo()}
  <div class="bpm"><Stepper label="BPM" value={preset.bpm} min={40} max={220} fmt={(v) => `${v}`} onchange={(bpm) => commit({ ...snap(), bpm })} /><button type="button" class="tapt" onclick={tap}>Tap tempo</button></div>
{/snippet}

<main class={['app', { over, deck }]} data-tab={tab}>
  <header class="slab">
    <Strings {notes} light={quality === 'leve'} />
    <div class="bar">
      <span class="brand">Teklas</span>
      {#if midi.blocked}<button type="button" class="status" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
      {:else}<span class="status" data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
      <span class="lat" data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
      {#if inSet}<span class="up" data-testid="next-up">{setl.pos + 1} de {setl.ids.length}{nextUp ? `, a seguir ${nextUp}` : ''}</span>{/if}
      {#if loadError}<span role="alert">{loadError} <button type="button" class="flat" onclick={loadSounds}>Tentar de novo</button></span>
      {:else if progress < 1}<span class="load" data-testid="progress">Carregando som {Math.round(progress * 100)}%</span>{/if}
      <button type="button" class="flat cfg" aria-pressed={config} onclick={() => { config = !config; picking = tuning = null; }}>Ajustes</button>
      <button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo" title="Corta na hora tudo o que está soando: nota presa, pad, Freeze">Pânico</button>
    </div>
    <div class="title">
      <div class="nav"><button type="button" class="flat" aria-label="Preset anterior" disabled={inSet && setl.pos === 0} onclick={() => go(-1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 2L6 12l11 10z" /></svg></button><button type="button" class="flat" aria-label="Próximo preset" disabled={inSet && !nextUp} onclick={() => go(1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2l11 10L7 22z" /></svg></button></div>
      <div class="clip">{#key preset.id}<i class="mark"><Glyph group={famOf(preset)} play live={held && quality === 'alta'} /></i><h1 style="--d:{nameDir}" data-testid="preset-name">{preset.name}</h1>{/key}
        <button type="button" class={['fav', { on: favs.includes(preset.id) }]} aria-pressed={favs.includes(preset.id)} aria-label="Favorito" onclick={toggleFav}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l3.2 7.4 8 .7-6 5.3 1.800 7.900L12 18.100l-7 4.200 1.800-7.900-6-5.300 8-.7z" /></svg></button>
        {#if chord}<output class={['chord', { held }]} data-testid="chord" aria-label="Acorde">{#key chord}<span>{chord}</span>{/key}</output>{/if}</div>
      <div class="globals">
        <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
        {#if changed}<button type="button" class="flat orig" onclick={restore}>Voltar ao original</button>{/if}
        {#if naming}
          <form class="name" onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
            <!-- svelte-ignore a11y_autofocus -->
            <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" /><button type="submit" class="flat">Salvar</button>
          </form>
        {:else}<button type="button" class="flat" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>{/if}
      </div>
    </div>
    <div class="vu"><Vu read={() => engine?.level() ?? 0} wake={`${wake} ${padKey} ${flash.n}`} /></div>
    <i class={['prog', { done: progress >= 1 }]} style="--p:{progress}"></i>
  </header>

  {#if needsTap}<button type="button" class="tap" data-testid="tap" onclick={activate}>Toque na tela uma vez para ligar o som</button>{/if}

  <nav class={['tabs', { away: over }]} style="--i:{TABS.findIndex((t) => t[0] === tab)}" aria-label="Seções">
    {#each TABS as [k, label] (k)}
      <button type="button" aria-pressed={!over && tab === k} onclick={() => openTab(k)}>{label}</button>
    {/each}
  </nav>

  <div class="main" bind:this={mainEl} style="--d:{dir}">
    {#if picking !== null}
      <section class="picker" aria-label="Escolher som">
        {#each GROUPS as g (g)}
          <div style="--fam:{FAMILY[g]}"><h2><i><Glyph group={g} /></i>{g}</h2>{#each Object.entries(INSTRUMENTS).filter(([, x]) => x.group === g) as [id, x] (id)}<button type="button" aria-pressed={preset.layers[picking]?.instrument === id} onclick={() => pick(picking!, id)}>{x.name}</button>{/each}</div>
        {/each}
      </section>
    {:else if tuning !== null}
      <Panel {preset} {panel} slot={tuning} show={(id) => short(PARAM[id], PARAM[id].get(preset))} onslot={(i) => (tuning = i)} onchange={(x) => commit({ ...snap(), panel: x })} ondone={() => (tuning = null)} />
    {:else if config}
      <section class="ajustes" aria-label="Ajustes">
        <div>
          <label class="tg"><input type="checkbox" checked={settings.mono} onchange={(e) => setSetting('mono', e.currentTarget.checked)} /><span>Saída mono<small>Ligue se o som vai para uma caixa só ou por um cabo mono.</small></span></label>
          <label class="tg"><input type="checkbox" checked={settings.band} onchange={(e) => setSetting('band', e.currentTarget.checked)} /><span>Com banda<small>Tira o grave que briga com o baixo e o bumbo. É o mesmo botão Banda do painel.</small></span></label>
          <label class="tg"><input type="checkbox" checked={settings.lowLatency} onchange={(e) => setSetting('lowLatency', e.currentTarget.checked)} /><span>Atraso mínimo<small>{drops >= 3 ? 'Este aparelho falhou com o menor buffer. O buffer seguro entra na próxima abertura.' : 'Usa o menor buffer do aparelho. Mudança vale ao reabrir.'}</small></span></label>
          <label class="tg"><input type="checkbox" checked={settings.precise} onchange={(e) => setSetting('precise', e.currentTarget.checked)} /><span>Tempo preciso<small>Ritmo exato do toque em troca de 2,7 ms fixos a mais.</small></span></label>
        </div>
        <div>
          <label class="sel"><span>Samples</span><select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}><option value="auto">Automático ({quality === 'alta' ? 'completo' : 'leve'})</option><option value="alta">Completo</option><option value="leve">Leve</option></select></label>
          <p>{offline >= 1 ? 'Todos os sons salvos. Funciona sem internet.' : `Salvando os sons para uso sem internet: ${Math.floor(offline * 100)}%`}</p>
          <p>Atraso: motor {lat.midi.toFixed(1).replace('.', ',')} ms, saída {lat.out.toFixed(1).replace('.', ',')} ms.</p>
          <div class="bk"><button type="button" onclick={exportAll}>Exportar backup</button><label>Importar backup<input type="file" accept=".json,application/json" onchange={(e) => importAll(e.currentTarget.files?.[0])} /></label></div>
          <p>O backup leva presets, repertório, favoritos e ajustes para outro aparelho. Ao importar, um preset do arquivo substitui o de mesma origem.</p>
          <p>Teclas do computador: setas trocam o preset, 1 a = ligam os pads, F congela, G grava, espaço silencia tudo.</p>
          <p>Pânico corta na hora tudo o que está soando: nota presa, pad contínuo ou Freeze. Não apaga nem muda nada.</p>
          {#if changed}<button type="button" class="del" onclick={restore}>Desfazer as mudanças em {preset.name}</button>{/if}
          {#if presets.length > 1}<button type="button" class="del" onclick={() => { config = false; void removePreset(); }}>Excluir o preset {preset.name}</button>{/if}
        </div>
      </section>
    {:else if tab === 'presets'}
      <section class="presets" aria-label="Presets">
        <div class="fams" role="group" aria-label="Família">
          <button type="button" aria-pressed={view === 'all'} onclick={() => (view = 'all')}>Todos</button>
          <button type="button" aria-pressed={view === 'favs'} style="--fam:#fff" onclick={() => (view = 'favs')}>Favoritos</button>
          <button type="button" aria-pressed={view === 'set'} style="--fam:#f26a66" onclick={() => { view = 'set'; adding = false; }}>Repertório</button>
          {#each families as g (g)}<button type="button" aria-pressed={view === g} style="--fam:{FAMILY[g]}" onclick={() => (view = view === g ? 'all' : g)}>{g}</button>{/each}
        </div>
        {#if view === 'set'}
          <div class="setbar">
            {#if adding}<p>Toque nos presets na ordem do culto.</p><button type="button" class="go" onclick={() => (adding = false)}>Pronto</button>
            {:else}<p>{setl.ids.length ? 'As setas e os botões do topo seguem esta ordem.' : 'Monte aqui a ordem do culto e passe de um som para o outro com um toque.'}</p><button type="button" class="go" onclick={() => (adding = true)}>Adicionar presets</button>{#if setl.ids.length}<button type="button" onclick={() => keepSet(emptySet())}>Limpar</button>{/if}{/if}
          </div>
        {/if}
        {#if view === 'favs' && !shownPresets.length}<p class="none">Toque na estrela ao lado do nome do preset para guardá-lo aqui.</p>{/if}
        {#if view === 'set' && !adding}
          {#each rows as { p, i, k } (k)}
            <div class={['row', { cur: setl.pos === i, wait: waiting === p.id && setl.pos !== i }]} style="--fam:{FAMILY[famOf(p)]}" animate:flip={{ duration: 220 }}>
              <button type="button" class="play" aria-pressed={setl.pos === i} onclick={() => playSet(i)}><em>{i + 1}</em><b>{p.name}</b></button>
              <button type="button" aria-label="Subir {p.name}" disabled={i === 0} onclick={() => keepSet(move($state.snapshot(setl), i, -1))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 17L12 6l10 11z" /></svg></button><button type="button" aria-label="Descer {p.name}" disabled={i === setl.ids.length - 1} onclick={() => keepSet(move($state.snapshot(setl), i, 1))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7l10 11L22 7z" /></svg></button><button type="button" aria-label="Tirar {p.name} do repertório" onclick={() => keepSet(removeAt($state.snapshot(setl), i))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z" /></svg></button>
            </div>
          {/each}
        {:else}
          {#each shownPresets as p, i (p.id)}
            <button type="button" style="--fam:{FAMILY[famOf(p)]};--o:{Math.min(i, 24)}" class={['pre', { wait: waiting === p.id }]} aria-pressed={adding && view === 'set' ? setl.ids.includes(p.id) : p.id === preset.id} onclick={() => (adding && view === 'set' ? keepSet(addTo($state.snapshot(setl), p.id)) : choose(p))}><b>{p.name}</b><small>{p.layers.map((l) => INSTRUMENTS[l.instrument]?.name).join(' + ')}</small><i>{#if adding && view === 'set' && setl.ids.includes(p.id)}<em>{setl.ids.lastIndexOf(p.id) + 1}</em>{:else}<Glyph group={famOf(p)} play={p.id === preset.id} />{/if}</i></button>
          {/each}
        {/if}
      </section>
    {:else if tab === 'layers'}
      <section class="lay" aria-label="Layers">
        <p class="intro">{preset.zones.length ? 'O teclado está dividido: cada som toca só na faixa de teclas escrita embaixo do nome dele.' : preset.layers.length > 1 ? `Este preset junta ${preset.layers.length} sons. Cada tecla toca todos ao mesmo tempo; use os faders para dosar cada um.` : 'Este preset usa um som só. Some outro para tocarem juntos na mesma tecla, como piano com cordas, ou divida o teclado entre as mãos.'}</p>
        <div class="layers">
        {#each preset.layers as l, i (l.id)}
          <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={waiting === `camada ${l.id}` ? 'Carregando o som novo' : zoneLabel(l)} hit={hits[i]} onpick={() => (picking = i)}
            onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
        {/each}
        <div class="side">{#if preset.layers.length < 4}<div class="sum" role="group" aria-label="Somar um som"><h2>Somar um som</h2>{#each PARTNERS.filter((x) => !preset.layers.some((l) => l.instrument === x)).slice(0, 8) as x (x)}<button type="button" class={{ wait: waiting === `soma ${x}` }} style="--fam:{FAMILY[INSTRUMENTS[x].group]}" onclick={() => addSound(x)}><i><Glyph group={INSTRUMENTS[x].group} /></i>{INSTRUMENTS[x].name}</button>{/each}<button type="button" class="any" onclick={addLayer}>Escolher na lista completa</button></div>{/if}
        <div class="more"><h2>Dividir o teclado</h2>
          <div class="tr"><Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} /></div>
          <button type="button" class={{ on: learning }} data-testid="split-learn" disabled={preset.zones.length >= 4} onclick={() => (learning = !learning)}>{learning ? 'Toque a tecla onde divide' : 'Escolher a tecla'}</button>
          {#if !preset.zones.length && preset.layers.length < 4}<button type="button" class={{ wait: waiting === 'baixo' }} onclick={addBass}>Baixo na mão esquerda</button>{/if}
          {#if preset.zones.length}<button type="button" onclick={() => commit(clearSplits(snap()))}>Juntar o teclado de novo</button>{/if}
          <label class="sel"><span>Força do toque</span><select value={preset.velocityCurve} onchange={(e) => commit({ ...preset, velocityCurve: e.currentTarget.value as VelocityCurve })}><option value="soft">Suave</option><option value="normal">Normal</option><option value="hard">Firme</option><option value="fixed">Fixo</option></select></label>
        </div></div>
        </div>
      </section>
    {:else if tab === 'fx'}
      <section class="fx" aria-label="Effects">
        {#if preset.layers.length > 1}<div class="who" role="group" aria-label="Camada em edição">{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={i === cur} style="--k:{LAYER_COLORS[i % 4]}" onclick={() => (sel = i)}><b>{i + 1}</b>{INSTRUMENTS[l.instrument]?.name}</button>{/each}</div>{/if}
        <div class="chain" role="group" aria-label="Efeitos, na ordem do sinal">{#each CHAIN as [k, name, color] (k)}<button type="button" style="--k:{color}" aria-pressed={fx[k].on} aria-label="{name}: {fx[k].on ? 'desligar' : 'ligar'}" onclick={() => commit(withFx(k, { on: !fx[k].on }))}><i></i>{name}</button>{/each}{#each [['delay', 'Delay', '#8fc9ae'], ['reverb', 'Reverb', '#f26a66']] as const as [k, name, color] (k)}<button type="button" style="--k:{color}" aria-pressed={sendOn(preset, k)} aria-label="{name}: {sendOn(preset, k) ? 'desligar' : 'ligar'}" onclick={() => commit(setSend(snap(), k, !sendOn(preset, k)))}><i></i>{name}</button>{/each}</div>
        <div class="rack">
          {#if fx.comp.on}<Pedal name="Compressor" color="#a7ccd6" on={fx.comp.on} act="Tirar Compressor" ontoggle={(on) => commit(withFx('comp', { on }))}>{@render knob('AMOUNT', fx.comp.amount, (amount) => withFx('comp', { amount }), D.comp.amount)}</Pedal>{/if}
          {#if fx.wah.on}<Pedal name="Auto-Wah" color="#8fc9ae" act="Tirar Auto-Wah" ontoggle={(on) => commit(withFx('wah', { on }))}>{@render knob('SENS', fx.wah.sens, (sens) => withFx('wah', { sens }), D.wah.sens)}{@render knob('PEAK', fx.wah.peak, (peak) => withFx('wah', { peak }), D.wah.peak)}{@render knob('MIX', fx.wah.mix, (mix) => withFx('wah', { mix }), D.wah.mix)}</Pedal>{/if}
          {#if fx.drive.on}<Pedal name="Drive" color="#e3a83b" on={fx.drive.on} act="Tirar Drive" ontoggle={(on) => commit(withFx('drive', { on }))}>{@render knob('DRIVE', fx.drive.drive, (drive) => withFx('drive', { drive }), D.drive.drive)}{@render knob('TONE', fx.drive.tone, (tone) => withFx('drive', { tone }), D.drive.tone)}{@render knob('MIX', fx.drive.mix, (mix) => withFx('drive', { mix }), 1)}</Pedal>{/if}
          {#if fx.phaser.on}<Pedal name="Phaser" pulse={1 / (0.05 * 100 ** fx.phaser.rate)} color="#f3b6ae" on={fx.phaser.on} act="Tirar Phaser" ontoggle={(on) => commit(withFx('phaser', { on }))}>{@render knob('RATE', fx.phaser.rate, (rate) => withFx('phaser', { rate }), D.phaser.rate, (v) => Hz(0.05 * 100 ** v))}{@render knob('DEPTH', fx.phaser.depth, (depth) => withFx('phaser', { depth }), D.phaser.depth)}{@render knob('FEEDBACK', fx.phaser.feedback, (feedback) => withFx('phaser', { feedback }), D.phaser.feedback)}{@render knob('MIX', fx.phaser.mix, (mix) => withFx('phaser', { mix }), D.phaser.mix)}</Pedal>{/if}
          {#if fx.chorus.on}<Pedal name="Chorus" pulse={1 / (0.1 * 40 ** fx.chorus.rate)} color="#6fb1d6" on={fx.chorus.on} act="Tirar Chorus" ontoggle={(on) => commit(withFx('chorus', { on }))}>{@render knob('RATE', fx.chorus.rate, (rate) => withFx('chorus', { rate }), D.chorus.rate, (v) => Hz(0.1 * 40 ** v))}{@render knob('DEPTH', fx.chorus.depth, (depth) => withFx('chorus', { depth }), D.chorus.depth)}{@render knob('MIX', fx.chorus.mix, (mix) => withFx('chorus', { mix }), D.chorus.mix)}</Pedal>{/if}
          {#if fx.tape.on}<Pedal name="Tape" color="#dcc3a1" act="Tirar Tape" ontoggle={(on) => commit(withFx('tape', { on }))}>{@render knob('WOW', fx.tape.wow, (wow) => withFx('tape', { wow }), D.tape.wow)}{@render knob('AGE', fx.tape.age, (age) => withFx('tape', { age }), D.tape.age)}</Pedal>{/if}
          {#if fx.tremolo.on}<Pedal name="Tremolo" pulse={1 / (0.5 * 24 ** fx.tremolo.rate)} color="#cfd36a" on={fx.tremolo.on} act="Tirar Tremolo" ontoggle={(on) => commit(withFx('tremolo', { on }))}>{@render knob('RATE', fx.tremolo.rate, (rate) => withFx('tremolo', { rate }), D.tremolo.rate, (v) => Hz(0.5 * 24 ** v))}{@render knob('DEPTH', fx.tremolo.depth, (depth) => withFx('tremolo', { depth }), D.tremolo.depth)}{@render knob('SPREAD', fx.tremolo.spread, (spread) => withFx('tremolo', { spread }), 1)}</Pedal>{/if}
          {#if fx.rotary.on}<Pedal name="Rotary" pulse={fx.rotary.fast ? 0.15 : 1.25} color="#dc8f5a" on={fx.rotary.on} act="Tirar Rotary" ontoggle={(on) => commit(withFx('rotary', { on }))}><div class="col"><Seg label="Velocidade da Rotary" options={[['slow', 'Slow'], ['fast', 'Fast']]} value={fx.rotary.fast ? 'fast' : 'slow'} onchange={(v) => commit(withFx('rotary', { fast: v === 'fast' }))} /></div>{@render knob('MIX', fx.rotary.mix, (mix) => withFx('rotary', { mix }), 1)}</Pedal>{/if}
          {#if fx.pump.on}<Pedal name="Pump" color="#b9a3d8" pulse={(60 / preset.bpm) * BEATS[fx.pump.rate]} act="Tirar Pump" ontoggle={(on) => commit(withFx('pump', { on }))}><div class="wide"><Seg label="Ritmo do Pump" options={BEAT.filter(([b]) => ['1/2', '1/4', '1/8', '1/16'].includes(b))} value={fx.pump.rate} onchange={(rate) => commit(withFx('pump', { rate }))} /></div>{@render knob('AMOUNT', fx.pump.amount, (amount) => withFx('pump', { amount }), D.pump.amount)}{@render tempo()}</Pedal>{/if}
          <Pedal name="Reverb" color="#f26a66" on={sendOn(preset, 'reverb')} act={sendOn(preset, 'reverb') ? 'Desligar o Reverb' : 'Ligar o Reverb'} ontoggle={(on) => commit(setSend(snap(), 'reverb', on))}>
            <div class="wide"><Seg label="Tipo de reverb" options={ROOMS} value={preset.reverb.type} onchange={(type) => commit({ ...snap(), reverb: { ...snap().reverb, type } })} /></div>
            {@render knob('SEND', fx.reverb, (x) => waken('reverb', x), 0.4)}{@render knob('DECAY', preset.reverb.decay, (decay) => ({ ...snap(), reverb: { ...snap().reverb, decay } }), 0.45, (v) => `${Reverb.seconds(preset.reverb.type, v).toFixed(1)} s`)}{@render knob('PRE-DELAY', preset.reverb.predelay, (predelay) => ({ ...snap(), reverb: { ...snap().reverb, predelay } }), 0.1, (v) => `${Math.round(1 + v * 200)} ms`)}
            {@render knob('DAMP', preset.reverb.damp, (damp) => ({ ...snap(), reverb: { ...snap().reverb, damp } }), 0.4)}{@render knob('LOW CUT', preset.reverb.lowcut, (lowcut) => ({ ...snap(), reverb: { ...snap().reverb, lowcut } }), 0.4, (v) => Hz(40 * 16 ** v))}{@render knob('MIX', preset.reverb.mix, (mix) => ({ ...snap(), reverb: { ...snap().reverb, mix } }), 0.6)}
          </Pedal>
          <Pedal name="EQ" color="#c8d4d1">{@render knob('LOW', fx.eq.low, (low) => withFx('eq', { low }), 0, dB, -12, 12)}{@render knob('MID', fx.eq.mid, (mid) => withFx('eq', { mid }), 0, dB, -12, 12)}{@render knob('HIGH', fx.eq.high, (high) => withFx('eq', { high }), 0, dB, -12, 12)}</Pedal>
          <Pedal name={VA[preset.layers[cur].instrument] ? 'Synth' : 'Envelope'} color="#edf1ec">
            {#if VA[preset.layers[cur].instrument]}
              {@render knob('CUTOFF', syn.cutoff, (cutoff) => withSyn({ cutoff }), 0, bip, -1, 1)}{@render knob('RESONANCE', syn.reso, (reso) => withSyn({ reso }), 0, bip, -1, 1)}
              {@render knob('RELEASE', syn.release, (release) => withSyn({ release }), 0.5)}{@render knob('GLIDE', syn.glide, (glide) => withSyn({ glide }))}{@render knob('VIBRATO', syn.vibrato, (vibrato) => withSyn({ vibrato }))}
            {/if}
            {@render knob('ATTACK', syn.attack, (attack) => withSyn({ attack }), 0, (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(1)} s`), 0, 3)}
          </Pedal>
          <Pedal name="Delay" on={sendOn(preset, 'delay')} act={sendOn(preset, 'delay') ? 'Desligar o Delay' : 'Ligar o Delay'} ontoggle={(on) => commit(setSend(snap(), 'delay', on))} pulse={fx.delay > 0 ? delaySecs(preset.delay.time, preset.bpm) : 0} color="#8fc9ae">
            <div class="wide"><Seg label="Tempo do delay" options={DELAYS} value={preset.delay.time} onchange={(time) => commit({ ...snap(), delay: { ...snap().delay, time } })} /></div>
            {@render knob('SEND', fx.delay, (x) => waken('delay', x))}{@render knob('FEEDBACK', preset.delay.feedback, (feedback) => ({ ...snap(), delay: { ...snap().delay, feedback } }), 0.35)}{@render knob('TONE', preset.delay.tone, (tone) => ({ ...snap(), delay: { ...snap().delay, tone } }), 0.5)}{@render knob('MIX', preset.delay.mix, (mix) => ({ ...snap(), delay: { ...snap().delay, mix } }), 0.6)}{@render tempo()}
          </Pedal>
          {#if canBend(preset.layers[cur].instrument)}<Pedal name="Bend" color="#e3a83b"><div class="col bendsel"><button type="button" aria-pressed={preset.bend.keys} onclick={() => commit({ ...snap(), bend: { ...snap().bend, keys: !preset.bend.keys } })}>Teclas graves</button><button type="button" aria-pressed={preset.bend.pedal} onclick={() => commit({ ...snap(), bend: { ...snap().bend, pedal: !preset.bend.pedal } })}>Pedal sobe 1 tom</button></div></Pedal>{/if}
          <Pedal name="Master" color="#edf1ec">{@render knob('TONE', preset.tone, (tone) => ({ ...snap(), tone }), 0, bip, -1, 1)}{@render knob('GLUE', preset.comp, (comp) => ({ ...snap(), comp }), 0.4)}{@render knob('VOLUME', preset.masterVolume, (masterVolume) => ({ ...snap(), masterVolume }), 0.9)}</Pedal>
        </div>
      </section>
    {:else if tab === 'arp'}
      <section class="arp" aria-label="Arp">
        <Pedal name="Arpeggiator" pulse={(60 / preset.bpm) * BEATS[a.rate]} color="#e3a83b" on={a.on} ontoggle={(on) => commit({ ...snap(), arp: { ...snap().arp, on } })}>
          <div class="row"><span>MODE</span><Seg label="Modo do arpejador" options={MODES} value={a.mode} onchange={(mode) => commit({ ...snap(), arp: { ...snap().arp, mode } })} /></div>
          <div class="row"><span>RATE</span><Seg label="Ritmo do arpejador" options={BEAT} value={a.rate} onchange={(rate) => commit({ ...snap(), arp: { ...snap().arp, rate } })} /></div>
          <div class="row"><span>OCTAVES</span><Seg label="Oitavas do arpejador" options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} value={`${a.octaves}`} onchange={(o) => commit({ ...snap(), arp: { ...snap().arp, octaves: +o } })} /></div>
          <div class="row"><span>HOLD</span><Seg label="Hold do arpejador" options={[['off', 'Off'], ['on', 'On']]} value={a.hold ? 'on' : 'off'} onchange={(h) => commit({ ...snap(), arp: { ...snap().arp, hold: h === 'on' } })} /></div>
          {@render knob('GATE', a.gate, (gate) => ({ ...snap(), arp: { ...snap().arp, gate } }), 0.6)}{@render knob('SWING', a.swing, (swing) => ({ ...snap(), arp: { ...snap().arp, swing } }))}{@render tempo()}
        </Pedal>
        <div class="who col2"><h2>Camadas no arpejador</h2>{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={l.arp} style="--k:{LAYER_COLORS[i % 4]}" onclick={() => setLayer(i, { ...l, arp: !l.arp })}><b>{i + 1}</b>{INSTRUMENTS[l.instrument]?.name}</button>{/each}</div>
      </section>
    {:else}
      <section class={['deck', tab, { mixing }]} aria-label={tab === 'pads' ? 'Pads' : 'Drums'}>
        <div class="tones">
          <div class="picks"><Pick label="Som do pad" options={PAD_SOUNDS} value={pads.sound} onchange={padSound} /><div class="use"><Pick label="Uso do pad" options={PAD_USES} value={pads.use} onchange={(u) => { pads.use = u; sendPad(); }} /></div></div>
          <div class="grid"><Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} /></div>
          <button type="button" class="stop" disabled={padKey === null} onclick={() => padKey !== null && void padPress(padKey)}><b>{padKey === null ? '' : NOTE[padKey]}</b><span>{padKey === null ? 'Toque um tom' : 'Parar com fade'}</span><i></i></button>
          {#if tab === 'pads'}<div class="mix">
            {@render bar('VOLUME', '#e3a83b', pads.vol, 0.65, (v) => { pads.vol = v; sendPad(); })}{@render bar('REVERB', '#f26a66', pads.reverb, 0.2, (v) => { pads.reverb = v; sendPad(); })}
            {@render bar('HIGH', '#edf1ec', pads.tone, 0, (v) => { pads.tone = v; sendPad(); }, -12, 12, dB)}{@render bar('FADE', '#a7ccd6', pads.fade, 3, (v) => { pads.fade = v; sendPad(); }, 0.5, 8, (v) => `${v.toFixed(1)} s`)}
          </div>{/if}
        </div>
        <div class={['hits', { ok: drumReady }]}>
          <div class="picks"><Pick label="Kit de bateria" options={KITS.map((k) => [k, INSTRUMENTS[k].name.replace(' Kit', '')] as const)} value={drums.kit} onchange={(k) => { drums.kit = k; void loadKit(); }} />
            {#if tab === 'drums'}<button type="button" class="tgl" aria-pressed={drums.keys} title="A oitava mais grave do teclado vira bateria; o resto continua com o seu som" onclick={() => { drums.keys = !drums.keys; void loadKit(); }}>Tocar nas teclas</button><button type="button" class="tgl vols" aria-pressed={mixing} onclick={() => (mixing = !mixing)}>Volumes</button>{/if}</div>
          <div class={['grid', { dim: !drumReady }]} aria-busy={!drumReady}><Drums kit={drums.kit} {flash} onhit={hit} /></div>
          {#if tab === 'drums'}<div class="mix">
            {@render bar('KIT', '#e3a83b', drums.vol, 0.8, (v) => { drums.vol = v; sendDrums(); })}{@render bar('REVERB', '#f26a66', drums.reverb, 0.15, (v) => { drums.reverb = v; sendDrums(); })}
            {#each INSTRUMENTS[drums.kit]?.kit?.pads ?? [] as n, i (i)}{@render bar(n, HUE[i], levels[i], 1, (v) => setLevel(i, v))}{/each}
          </div>{/if}
        </div>
      </section>
    {/if}
  </div>

  {#if !deck}<section class="live" aria-label="Ao vivo">
    {#if preset.layers.length > 1}<div class="mutes">{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={l.enabled} style="--k:{LAYER_COLORS[i % 4]}" aria-label="{INSTRUMENTS[l.instrument]?.name}: {l.enabled ? 'silenciar' : 'ligar'}" onclick={() => setLayer(i, { ...l, enabled: !l.enabled })}><i><Glyph group={INSTRUMENTS[l.instrument]?.group ?? 'Pianos'} live={held && l.enabled && quality === 'alta'} /></i></button>{/each}</div>{/if}
    <div class="slabs">
      {#each panel.map((id) => PARAM[id]) as x, i (i)}<Slab label={x.label} color={x.color} delay={i * 40} min={x.min} max={x.max} def={home(x)} value={x.get(preset)} fmt={(v) => short(x, v)} oninput={(v) => live(x.set(snap(), v, orig))} onchange={(v) => commit(x.set(snap(), v, orig))} />{/each}
    </div>
    <div class="sw">
      <button type="button" class="ice" aria-pressed={frozen} onclick={freeze}>Freeze</button>
      <button type="button" aria-pressed={preset.arp.on} onclick={() => commit({ ...snap(), arp: { ...snap().arp, on: !preset.arp.on } })}>Arp</button>
      <button type="button" aria-pressed={settings.band} title="Tira o grave do seu som para não brigar com o baixo e o bumbo da banda" onclick={() => setSetting('band', !settings.band)}>Banda</button>
      <button type="button" class="rec" aria-pressed={recAt > 0} aria-label={recAt ? 'Parar a gravação' : 'Gravar'} onclick={record}><i></i>{recAt ? clock(recSecs) : 'Gravar'}</button>
      <button type="button" class="swap" aria-pressed={tuning !== null} aria-label="Trocar controles" onclick={() => { tuning = tuning === null ? 0 : null; config = false; picking = null; }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2h3v7H4zM4 15h3v7H4zM2 10h7v4H2zM17 2h3v3h-3zM17 11h3v11h-3zM15 6h7v4h-7z" /></svg><span>Trocar controles</span></button>
    </div>
  </section>

  {#if showBend && tab !== 'fx'}<section class="bend"><Bend onbend={bend} /></section>{/if}
  <section class="padbar"><Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} /></section>
  <section class="kbd"><Keyboard {notes} {preset} drums={drums.keys} onnote={(n, v) => { if (engine?.suspended) void activate(); onMidi(new Uint8Array([v ? 0x90 : 0x80, n, v]), performance.now()); }} /></section>{/if}
</main>

<style>
  .warn { background: var(--ochre); color: var(--bg); padding: 12px 16px; font-weight: 700; }
  .app { height: 100dvh; overflow: hidden; display: grid; grid-template-columns: 116px minmax(0, 1fr) clamp(196px, 17.5vw, 260px) auto; grid-template-areas: 'slab slab slab slab' 'tap tap tap tap' 'tabs main live bend' 'pads pads pads pads' 'kbd kbd kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) auto clamp(96px, 16vh, 170px); padding-bottom: env(safe-area-inset-bottom); }
  .slab { grid-area: slab; background: var(--red); color: #fff; position: relative; display: grid; gap: 4px; --mut: #fff; --key: var(--red-2); --ink: #fff; padding: max(10px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 18px max(20px, env(safe-area-inset-left)); }
  /* as cordas param nas placas de texto, para o nome ficar legível */
  .brand, .status, .lat, .up, .load, .bar > [role='alert'] { background: var(--red); padding: 2px 8px 2px 0; } .vu { position: absolute; left: 0; right: 0; bottom: 0; height: 8px; background: var(--red-2); z-index: 1; }
  .nav { display: flex; gap: 2px; } .nav .flat { width: 54px; padding: 0; display: grid; place-items: center; } .nav svg, .fav svg, .row svg { width: 20px; height: 20px; fill: currentColor; } .nav .flat:disabled { opacity: .45; } .nav .flat:active:not(:disabled) svg { transform: scale(1.3); } .nav svg { transition: transform .12s; }
  .fav { flex: none; width: 48px; height: 48px; padding: 0; border: 0; background: var(--red); display: grid; place-items: center; } .fav svg { width: 26px; height: 26px; fill: none; stroke: #fff; stroke-width: 2; } .fav.on svg { fill: #fff; animation: star .34s cubic-bezier(.3, 1.6, .5, 1); } @keyframes star { from { transform: scale(.2) rotate(-70deg); } }
  .chord { flex: none; margin-left: auto; height: 54px; min-width: 96px; padding: 0 16px; display: grid; place-items: center; background: #fff; color: #0f1b1c; font: 800 30px/1 var(--f); font-stretch: 84%; overflow: hidden; transition: background .3s, color .3s; } .chord:not(.held) { background: var(--red-2); color: #fff; } .chord span { animation: drop .16s cubic-bezier(.2, .9, .3, 1.2); } @keyframes drop { from { transform: translateY(-70%); } }
  .bar { display: flex; align-items: center; gap: 22px; font-weight: 600; } .brand { font: 900 24px/1 var(--f); font-stretch: 125%; letter-spacing: -.02em; }
  .status { background: none; border: 0; padding: 0; font-weight: 700; } button.status { min-height: 44px; text-decoration: underline; text-underline-offset: 4px; } .lat, .load { font-variant-numeric: tabular-nums; } .cfg { margin-left: auto; }
  .panic { min-width: 148px; height: 48px; border: 0; border-radius: 3px; background: var(--bg); color: #fff; font: 800 20px var(--f); } .panic:active { background: #fff; color: var(--bg); }
  .bar .flat { min-height: 48px; } .flat { min-height: 54px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--red-2); font-weight: 700; } .flat:active, .flat[aria-pressed='true'] { background: #fff; color: #b0141e; }
  .title { display: flex; align-items: center; justify-content: space-between; gap: 10px 20px; flex-wrap: wrap; } .clip { overflow: hidden; flex: 1 1 340px; }
  h1 { margin: 0; font: 800 clamp(34px, 4.7vw, 72px)/.95 var(--f); font-stretch: 72%; letter-spacing: -.015em; padding: 0 .14em .06em 0; background: var(--red); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; animation: in .3s cubic-bezier(.2, .8, .2, 1); min-width: 0; }
  .clip { display: flex; align-items: center; gap: 0; position: relative; } .mark { flex: none; box-sizing: content-box; padding-right: clamp(10px, 1.2vw, 18px); background: var(--red); width: clamp(34px, 3.8vw, 56px); aspect-ratio: 1; --hole: var(--red); }
  .bar, .title { position: relative; z-index: 1; }
  .globals { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .globals :global(.st) { grid-template-columns: 5em 48px 52px 48px; } .globals :global(.st > *) { height: 54px; } .globals :global(.lb) { display: grid; align-items: center; }
  .name { display: flex; gap: 2px; } .name input { width: 200px; border: 0; border-radius: 3px 0 0 3px; background: #fff; color: #0f1b1c; padding: 0 14px; font-size: 18px; user-select: text; -webkit-user-select: text; }
  .sel { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; font-size: 15px; } select { height: 54px; background: var(--key); color: var(--ink); border: 0; border-radius: 3px; font-size: 17px; font-weight: 600; padding: 0 12px; }
  .prog { position: absolute; z-index: 2; left: 0; right: 0; bottom: 0; height: 8px; background: #fff; transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s linear, opacity .4s; } .prog.done { opacity: 0; }
  .tap { grid-area: tap; min-height: 54px; border: 0; background: var(--ochre); color: var(--bg); font: 800 20px var(--f); }
  .tabs { grid-area: tabs; display: grid; grid-auto-rows: 1fr; border-right: 1px solid var(--line); } .tabs button { border: 0; background: none; color: var(--mut); font: 700 18px var(--f); } .tabs button { position: relative; transition: color .16s; } .tabs button[aria-pressed='true'] { color: var(--bg); }
  /* um bloco só, que corre até a aba escolhida */
  .tabs { position: relative; } .tabs::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: calc(100% / 6); background: var(--ink); transform: translateY(calc(var(--i) * 100%)); transition: transform .3s cubic-bezier(.3, 1.25, .5, 1); } .tabs.away::before { transform: translateY(calc(var(--i) * 100%)) scaleX(0); }
  .main { grid-area: main; min-height: 0; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; } .main > section { min-height: 100%; animation: show .22s cubic-bezier(.2, .8, .2, 1); } .main { overflow-x: hidden; }
  .presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(184px, 1fr)); grid-template-rows: 48px; grid-auto-rows: minmax(74px, auto); align-content: start; }
  .none { grid-column: 1 / -1; margin: 0; padding: 18px 16px; color: var(--mut); font-size: 18px; }
  .setbar { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 14px; } .setbar p { margin: 0; flex: 1 1 260px; color: var(--mut); font-size: 17px; } .setbar button { min-height: 48px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; } .setbar .go { background: var(--ink); color: var(--bg); } .setbar button:active { background: var(--red); color: #fff; }
  .row { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 56px); min-height: 62px; border-bottom: 1px solid var(--line); position: relative; isolation: isolate; } .row button { border: 0; background: none; color: var(--mut); display: grid; place-items: center; } .row button:disabled { opacity: .25; } .row button:active { background: var(--key); } .row svg { width: 18px; height: 18px; }
  .row .play { grid-template-columns: 64px minmax(0, 1fr); justify-items: start; text-align: left; color: var(--ink); } .play em { justify-self: center; font: 800 26px var(--f); font-variant-numeric: tabular-nums; color: var(--fam); } .play b { font: 700 24px/1.1 var(--f); font-stretch: 80%; } .row::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--fam); transform: scaleX(0); transform-origin: left; transition: transform .3s cubic-bezier(.2, .8, .2, 1); } .row.cur::before { transform: none; } .row.cur button, .row.cur em { color: #0f1b1c; } .row.wait::before { transform: scaleX(.12); }
  /* console ao vivo: quatro faders largos e quatro chaves, sempre no mesmo lugar */
  .live { grid-area: live; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; grid-auto-flow: row; gap: 8px; padding: 10px; border-left: 1px solid var(--line); background: var(--bg); } .slabs { grid-row: 2; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; min-height: 0; }
  .mutes { grid-row: 1; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; } .mutes button { height: 44px; border: 0; background: var(--key); color: var(--mut); display: grid; place-items: center; --hole: var(--key); transition: background .16s; } .mutes i { width: 26px; height: 26px; } .mutes button[aria-pressed='true'] { background: var(--k); color: #0f1b1c; --hole: var(--k); }
  .sw { grid-row: 3; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; } .sw button { min-height: 48px; border: 0; background: var(--key); font: 700 16px var(--f); font-stretch: 88%; position: relative; overflow: hidden; isolation: isolate; display: flex; align-items: center; justify-content: center; gap: 8px; font-variant-numeric: tabular-nums; transition: color .16s; } .sw button::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--ink); transform: scaleY(0); transform-origin: bottom; transition: transform .2s cubic-bezier(.2, .8, .2, 1); } .sw button[aria-pressed='true'] { color: #0f1b1c; } .sw button[aria-pressed='true']::before { transform: none; } .sw .ice::before { background: #a7ccd6; } .sw .rec::before { background: var(--red); } .sw .rec[aria-pressed='true'] { color: #fff; } .rec i { width: 13px; height: 13px; border-radius: 50%; background: var(--red); } .rec[aria-pressed='true'] i { border-radius: 0; background: #fff; animation: blink 1s steps(2) infinite; } @keyframes blink { 50% { opacity: .2; } }
  .fams { grid-column: 1 / -1; display: flex; overflow-x: auto; scrollbar-width: none; background: var(--pan); position: sticky; top: 0; z-index: 2; } .fams button { flex: 1 0 auto; position: relative; isolation: isolate; padding: 0 10px; border: 0; background: none; color: var(--mut); font-weight: 650; font-size: 15px; font-stretch: 82%; white-space: nowrap; transition: color .16s; } .fams button::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--fam, var(--ink)); transform: scaleY(.09); transform-origin: bottom; transition: transform .22s cubic-bezier(.2, .8, .2, 1); } .fams button[aria-pressed='true'] { color: #0f1b1c; } .fams button[aria-pressed='true']::before { transform: none; }
  .pre { padding: 8px 14px; border: 0; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); background: none; text-align: left; position: relative; overflow: hidden; display: grid; align-content: center; gap: 2px; } .pre b { font: 700 20px/1.15 var(--f); font-stretch: 77%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pre small { color: var(--mut); font-size: 13.5px; font-stretch: 80%; line-height: 1.15; }
  .pre { isolation: isolate; padding-right: 54px; } .pre i { position: absolute; right: 12px; top: 50%; width: 32px; height: 32px; margin-top: -16px; color: var(--fam); } .pre small { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
  .pre::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--fam); animation: grow .32s calc(var(--o) * 14ms) cubic-bezier(.2, .8, .2, 1) backwards; } @keyframes grow { from { transform: scaleY(0); } } .pre em { width: 100%; height: 100%; display: grid; place-items: center; font: 800 26px var(--f); }
  .pre::after { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--fam); transform: scaleY(0); transform-origin: bottom; transition: transform .26s cubic-bezier(.2, .8, .2, 1); } .pre:active { background: var(--key); } .pre:active b { transform: translateX(4px); } .pre b { transition: transform .12s; }
  .pre[aria-pressed='true'] { color: #0f1b1c; --hole: var(--fam); } .pre[aria-pressed='true'] small { color: #0f1b1ccc; } .pre[aria-pressed='true'] i { color: #0f1b1c; } .pre[aria-pressed='true']::after { transform: none; } .pre.wait::after { animation: go .9s ease-in-out infinite alternate; }
  .layers { display: flex; align-items: stretch; overflow-x: auto; padding: 14px 0; } .layers > :global(.ly) { flex: 0 0 334px; }
  .side { flex: 1 0 320px; max-width: 520px; padding: 0 18px; display: grid; gap: 18px; align-content: start; } .sum { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; align-content: start; } .sum h2 { grid-column: 1 / -1; margin-bottom: 5px; } .sum button { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 12px; border: 0; background: var(--key); text-align: left; font-weight: 600; font-size: 17px; --hole: var(--key); } .sum i { flex: none; width: 24px; height: 24px; color: var(--fam); } .sum button:active, .sum button.wait { background: var(--fam); color: #0f1b1c; } .sum button:active i, .sum button.wait i { color: #0f1b1c; }
  .more { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; align-content: start; } .more .sel { grid-column: 1 / -1; } .tr { display: none; grid-column: 1 / -1; } .more button, .del { min-height: 54px; padding: 0 16px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; text-align: left; } .more button:disabled { opacity: .45; } .more button.on { background: var(--ochre); color: var(--bg); }
  h2 { margin: 0; font: 700 18px/1.2 var(--f); }
  .fx { padding: 12px 14px; display: grid; gap: 10px; align-content: start; } .who { display: flex; flex-wrap: wrap; gap: 3px; }
  .who button { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px 0 0; border: 0; background: var(--key); font-weight: 600; text-align: left; line-height: 1.1; } .who b { align-self: stretch; width: 42px; display: grid; place-items: center; background: var(--line); font: 800 19px var(--f); } .who button[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .who button[aria-pressed='true'] b { background: var(--k); color: var(--bg); }
  .chain { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 2px; } .chain button { position: relative; isolation: isolate; overflow: hidden; min-height: 50px; padding: 0 8px; border: 0; background: var(--key); font: 700 15px var(--f); font-stretch: 80%; display: flex; align-items: center; gap: 8px; text-align: left; transition: color .16s; } .chain button::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--k); transform: scaleX(0); transform-origin: left; transition: transform .24s cubic-bezier(.2, .8, .2, 1); } .chain i { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--k); } .chain button[aria-pressed='true'] { color: #0f1b1c; } .chain button[aria-pressed='true']::before { transform: none; } .chain button[aria-pressed='true'] i { background: #0f1b1c; }
  .rack { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; } .rack > :global(.p) { flex: 1 1 auto; max-width: 100%; } .rack > :global(.p[aria-label='Reverb']) { flex-basis: 590px; } .rack :global(.wide .seg button) { padding: 0 10px; }
  .wide { flex-basis: 100%; } .rack .wide, .arp { --key: #0f1b1c26; } .rack :global(.wide .seg button[aria-pressed='true']), .rack :global(.col .seg button[aria-pressed='true']), .arp :global(.p .seg button[aria-pressed='true']) { background: #0f1b1c; color: #fff; } .col { --key: #0f1b1c26; align-self: center; }
  .rack :global(.off), .arp :global(.off) { --key: #213435; } .arp :global(.off .bpm) { --mut: #9db0ad; --key: #213435; }
  .bpm { display: grid; gap: 4px; width: 190px; align-self: center; --key: #0f1b1c26; --mut: #0f1b1c; } .bpm :global(.st) { grid-template-columns: 2.8em 44px minmax(3ch, 1fr) 44px; } .tapt { min-height: 46px; border: 0; border-radius: 3px; background: #0f1b1c; color: #fff; font: 700 16px var(--f); } .tapt:active { background: #fff; color: #0f1b1c; }
  .arp { padding: 14px; display: grid; grid-template-columns: minmax(0, 760px) 240px; gap: 20px; align-content: start; } .arp .row { flex-basis: 100%; display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; font: 700 14px var(--f); } .col2 { --key: #213435; display: grid; align-content: start; }
  /* pads e bateria na mesma tela, sem o teclado: o lado da aba aberta fica maior */
  .app.deck { grid-template-columns: 116px minmax(0, 1fr); grid-template-areas: 'slab slab' 'tap tap' 'tabs main'; grid-template-rows: auto auto minmax(0, 1fr); } .app.deck .main > section { height: 100%; }
  .deck.pads { --l: 1.5fr; --kc: 3; } .deck.drums { --l: .5fr; --kc: 4; } section.deck { display: grid; grid-template-columns: minmax(0, var(--l)) minmax(0, 1fr); gap: 14px; padding: 12px; }
  .tones, .hits { display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; gap: 8px; min-height: 0; } .tones .grid { --cols: 3; } .grid { min-height: 0; } .picks { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; } .drums .use { display: none; }
  .tgl { min-height: 40px; border: 0; border-radius: 3px; background: var(--key); font: 700 16px var(--f); font-stretch: 84%; } .tgl[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .vols { display: none; }
  .stop { height: 54px; display: grid; grid-template-columns: 2.2em minmax(0, 1fr) auto; align-items: center; gap: 6px; padding: 0 16px; border: 0; border-radius: 3px; background: var(--pan); text-align: left; font-weight: 600; color: var(--mut); transition: background .2s, color .2s; } .stop b { font: 800 26px/1 var(--f); } .stop i { width: 22px; height: 22px; background: var(--line); } .stop:not(:disabled) { background: var(--red); color: #fff; } .stop:not(:disabled) i { background: #fff; } .stop:active:not(:disabled) { background: var(--red-2); } .stop:disabled { grid-template-columns: 0 minmax(0, 1fr) auto; cursor: default; }
  .mix { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-auto-rows: 46px; gap: 8px 12px; } .pads .mix { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .intro { margin: 0; padding: 14px 18px 0; max-width: 78ch; font-size: 18px; color: var(--mut); } .lay { display: grid; grid-template-rows: auto minmax(0, 1fr); } .more h2 { grid-column: 1 / -1; margin-top: 2px; } .sum .any { grid-column: 1 / -1; justify-content: center; background: none; box-shadow: inset 0 0 0 1px var(--line); } .more .wait { background: var(--ochre); color: var(--bg); }
  .swap { grid-column: 1 / -1; } .swap svg { width: 18px; height: 18px; fill: currentColor; }
  .padbar { grid-area: pads; padding: 3px; border-top: 1px solid var(--line); height: 58px; }
  .picker { padding: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(122px, 1fr)); gap: 16px 10px; align-content: start; } .picker > div { display: grid; gap: 2px; align-content: start; } .picker h2 { margin-bottom: 6px; display: flex; align-items: center; gap: 10px; min-height: 30px; } .picker h2 i { flex: none; width: 24px; height: 24px; color: var(--fam); } .picker button { min-height: 48px; padding: 0 12px; border: 0; background: var(--key); text-align: left; font-weight: 600; font-size: 17px; line-height: 1.1; } .picker button:active, .picker button[aria-pressed='true'] { background: var(--fam); color: var(--bg); }
  .ajustes { padding: 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 24px 60px; align-content: start; } .ajustes > div { display: grid; gap: 18px; align-content: start; } .ajustes p { margin: 0; color: var(--mut); max-width: 70ch; } .del { justify-self: start; } .bk { display: flex; flex-wrap: wrap; gap: 8px; } .bk > * { min-height: 54px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; display: flex; align-items: center; cursor: pointer; } .bk > :active { background: var(--ink); color: var(--bg); } .bk input { position: absolute; opacity: 0; width: 1px; height: 1px; } .bk label:focus-within { outline: 3px solid var(--ochre); outline-offset: 2px; }
  .tg { display: flex; gap: 16px; min-height: 54px; cursor: pointer; } .tg input { appearance: none; flex: none; width: 60px; height: 34px; border-radius: 3px; background: var(--key); position: relative; margin: 2px 0 0; } .tg input::after { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 26px; border-radius: 2px; background: var(--mut); transition: transform .16s cubic-bezier(.2, .8, .2, 1); } .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(28px); background: #fff; } .tg span { display: grid; font-weight: 700; font-size: 18px; } .tg small { color: var(--mut); font-size: 15px; font-weight: 500; }
  .kbd { grid-area: kbd; } .bend { grid-area: bend; min-height: 0; } .dim { opacity: .5; } .bendsel { display: grid; gap: 4px; } .bendsel button { min-height: 44px; padding: 0 14px; border: 0; border-radius: 3px; background: #0f1b1c26; color: #0f1b1c; font-weight: 700; } .bendsel button[aria-pressed='true'] { background: #0f1b1c; color: #fff; }
  @keyframes in { from { transform: translateX(calc(var(--d) * 60%)); opacity: 0; } } @keyframes show { from { transform: translateX(calc(var(--d) * 36px)); } } @keyframes go { from { transform: scaleY(.1); } to { transform: scaleY(.45); } }

  @media (max-width: 1100px) { .fams button { padding: 0 12px; } }
  @media (max-width: 860px) {
    .app { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'slab slab' 'tap tap' 'tabs tabs' 'main bend' 'live live' 'pads pads' 'kbd kbd'; grid-template-rows: auto auto auto minmax(0, 1fr) auto auto clamp(76px, 11vh, 130px); }
    .live { grid-template-rows: 46px 42px; gap: 6px; padding: 6px 8px; border: 0; border-top: 1px solid var(--line); } .slabs { grid-row: 1; } .sw { grid-row: 2; grid-template-columns: repeat(4, 1fr) 46px; } .swap { grid-column: auto; } .swap span { display: none; } .sw button { min-height: 0; } .mutes { display: none; } .padbar { height: 50px !important; } .side { flex: 0 0 100%; } .row { grid-template-columns: minmax(0, 1fr) repeat(3, 46px); } .row .play { grid-template-columns: 46px minmax(0, 1fr); } .play b { font-size: 20px; }
    .slab { padding: max(10px, env(safe-area-inset-top)) 14px 12px; } .bar { gap: 4px 10px; flex-wrap: wrap; } .brand { display: none; } .panic { min-width: 96px; font-size: 18px; } .cfg { margin: 0 0 0 auto; } .flat { padding: 0 11px; }
    .status, .lat, .up, .load, .bar [role='alert'] { font-size: 15px; } .lat { display: none; } .title { gap: 8px; } .globals .flat { padding: 0 9px; font-size: 15px; font-stretch: 80%; } .status { max-width: 44vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .up, .load, .bar [role='alert'] { order: 2; }
    .clip { flex-basis: 100%; } .nav { order: 2; } .nav .flat { width: 44px; height: 46px; min-height: 46px; } .chord { height: 44px; min-width: 70px; font-size: 24px; padding: 0 12px; } .fav { width: 40px; height: 40px; } .globals { order: 3; flex: 1; gap: 6px; } .globals .orig { display: none; } .globals :global(.st) { grid-template-columns: 42px 40px 42px; } .globals :global(.lb) { display: none; } .globals :global(.st > *), .globals .flat { height: 46px; min-height: 46px; }
    .tabs { grid-auto-flow: column; grid-auto-columns: 1fr; grid-auto-rows: 54px; border: 0; border-bottom: 1px solid var(--line); } .tabs button { font-size: 15px; font-stretch: 85%; padding: 0; }
    .presets { grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(72px, auto); } .fams button { flex: none; padding: 0 13px; } .chain { grid-template-columns: repeat(4, 1fr); } .chain button { padding: 0 6px; gap: 6px; font-size: 14px; font-stretch: 72%; } .tabs::before { width: calc(100% / 6); height: 100%; transform: translateX(calc(var(--i) * 100%)); } .tabs.away::before { transform: translateX(calc(var(--i) * 100%)) scaleY(0); } .pre { padding: 6px 48px 6px 12px; } .pre i { right: 9px; width: 30px; height: 30px; margin-top: -15px; } .pre b { font-size: 19px; } .layers > :global(.ly) { flex-basis: 100%; } .rack > :global(.p) { flex: 1 1 auto; } .arp { grid-template-columns: minmax(0, 1fr); } .arp .row { grid-template-columns: 1fr; gap: 4px; } .picker { grid-template-columns: 1fr 1fr; } .padbar { overflow-x: auto; } .padbar :global(.pads) { min-width: 620px; }
    .app.deck { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'slab' 'tap' 'tabs' 'main'; grid-template-rows: auto auto auto minmax(0, 1fr); }
    section.deck { grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 8px; } .deck.pads { --kc: 6; grid-template-rows: minmax(0, 1fr) 108px; } .deck.drums { --kc: 3; grid-template-rows: 96px minmax(0, 1fr); } .pads .hits .picks, .drums .tones .picks, .drums .stop { display: none; } .pads .hits, .drums .tones { grid-template-rows: minmax(0, 1fr); } .drums .tones .grid { --cols: 6; } .drums .tones :global(button) { min-height: 0; font-size: 19px; } .pads .hits .grid :global(button) { padding: 6px; } .pads .hits .grid :global(b) { font-size: 13.5px; font-stretch: 70%; } .pads .hits .grid :global(small) { display: none; }
    .drums .picks { grid-template-columns: 1fr 1fr; } .drums .picks > :global(.k) { grid-column: 1 / -1; } .vols { display: block; } .drums .mix { display: none; grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(38px, 1fr); gap: 6px 14px; min-height: 0; } .drums.mixing .hits .grid { display: none; } .drums.mixing .hits { grid-template-rows: auto minmax(0, 1fr); } .drums.mixing .mix { display: grid; } .pads .mix { grid-template-columns: 1fr 1fr; grid-auto-rows: 42px; }
    .intro { padding: 12px 14px 0; font-size: 16px; }
  }
  /* celular estreito: o cabeçalho cabe em três linhas; nos pads ele encolhe para duas */
  @media (max-width: 400px) { .status { max-width: 34vw; } .flat { padding: 0 9px; } .panic { min-width: 88px; } .nav .flat { width: 38px; } .title { gap: 6px; } .globals :global(.st) { grid-template-columns: 36px 30px 36px; } .globals .flat { padding: 0 6px; font-size: 14px; font-stretch: 76%; } }
  @media (max-width: 860px) and (orientation: portrait) { .app.deck .globals { display: none; } .app.deck .clip { flex-basis: 0; } .app.deck .title { flex-wrap: nowrap; } }
  @media (max-width: 860px) and (max-height: 700px) and (orientation: portrait) {
    .deck.pads { grid-template-rows: minmax(0, 1fr) 84px; } .pads .mix { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 36px; } .stop { height: 40px; } .tones, .hits { gap: 5px; } .pads .tones .grid :global(button) { min-height: 0; } .deck.drums { grid-template-rows: 84px minmax(0, 1fr); } .drums .picks > :global(.k) { height: 44px; }
  }
  @media (max-height: 520px) and (orientation: landscape) {
    .app { grid-template-columns: 92px minmax(0, 1fr) auto auto; grid-template-areas: 'slab slab slab slab' 'tap tap tap tap' 'tabs main live bend' 'pads pads pads pads' 'kbd kbd kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) auto 20dvh; }
    [data-tab='arp']:not(.over) .live { display: none; } .live { width: 176px; grid-template-rows: minmax(0, 1fr) auto; gap: 5px; padding: 6px; border: 0; border-left: 1px solid var(--line); } .slabs { grid-row: 1; gap: 4px; } .sw { grid-row: 2; grid-template-columns: repeat(3, 1fr); gap: 3px; } .rec { grid-column: span 2; } .swap { grid-column: auto; } .swap span { display: none; } .sw button { min-height: 34px; font-size: 14px; } .mutes { display: none; } .live :global(.s) { font-size: 12px; font-stretch: 72%; gap: 3px; } .live :global(.s b) { font-size: 14px; } .live :global(.s u) { height: 8px; }
    .app.deck { grid-template-columns: 92px minmax(0, 1fr); grid-template-areas: 'slab slab' 'tap tap' 'tabs main'; grid-template-rows: auto auto minmax(0, 1fr); }
    section.deck.deck { grid-template-columns: minmax(0, var(--l)) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 8px; padding: 6px; } .deck.pads { --l: 1.5fr; --kc: 3; } .deck.drums { --l: .5fr; --kc: 4; } .tones, .hits { gap: 5px; grid-template-rows: auto minmax(0, 1fr) auto auto !important; } .deck .tones .picks, .deck .hits .picks { display: grid; } .deck .drums .stop, .deck .stop { display: grid; height: 36px; } .deck .tones .grid { --cols: 3; } .deck .grid :global(button) { min-height: 0; }
    .drums .hits .picks { grid-template-columns: 1.3fr 1fr .8fr; } .drums .tones .picks { grid-template-columns: 1fr; } .drums .picks > :global(.k) { grid-column: auto; } .vols { display: block; } .tgl { font-size: 14px; } .drums .mix { display: none; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 5px 10px; min-height: 0; } .drums.mixing .hits .grid { display: none; } .drums.mixing .hits { grid-template-rows: auto minmax(0, 1fr) !important; } .drums.mixing .mix { display: grid; } .pads .mix { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 34px; gap: 8px; }
    .intro { padding: 6px 14px 0; font-size: 14.5px; line-height: 1.2; } .lay { height: 100%; }
    .nav { order: -1; } .nav .flat { width: 42px; height: 42px; min-height: 42px; } .chord { height: 40px; min-width: 62px; font-size: 21px; padding: 0 10px; } .fav { width: 38px; height: 38px; } .up { display: none; } .vu { height: 5px; } .side { overflow: auto; } .tr { display: block !important; } .row { min-height: 48px; } .setbar { padding: 6px 10px; } .setbar p { font-size: 15px; flex-basis: 160px; }
    .slab { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 14px; padding: max(4px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) 9px max(14px, env(safe-area-inset-left)); } .title { order: -1; flex-wrap: nowrap; gap: 10px; } .globals { display: none; } h1 { font-size: 32px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .clip { flex-basis: 0; }
    .bar { flex-wrap: nowrap; gap: 14px; } .brand { display: none; } .status, .lat, .load, .bar [role='alert'] { order: 0; margin: 0; max-width: 18vw; } .panic, .bar .flat { height: 42px; min-height: 42px; }
    .tabs { grid-auto-flow: row; grid-auto-columns: auto; grid-auto-rows: 1fr; border: 0; border-right: 1px solid var(--line); } .tabs button { min-height: 0; }
    .presets { grid-template-columns: repeat(auto-fill, minmax(172px, 1fr)); grid-template-rows: 40px; grid-auto-rows: minmax(58px, auto); } .chain { grid-template-columns: repeat(6, 1fr); } .chain button { min-height: 36px; font-size: 13.5px; gap: 6px; } .fams button { padding: 0 11px; font-size: 14px; } .tabs::before { width: 100%; height: calc(100% / 6); transform: translateY(calc(var(--i) * 100%)); } .tabs.away::before { transform: translateY(calc(var(--i) * 100%)) scaleX(0); } .mark { width: 28px; } .pre small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .layers { --fader-min: 0px; height: 100%; padding: 8px 0; } .layers > :global(.ly) { flex-basis: 480px; grid-template-columns: 150px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); } .layers :global(.ly header) { flex-wrap: wrap; align-content: start; } .layers :global(.nm) { flex: 1 0 calc(100% - 72px); } .layers :global(.ctl) { overflow: auto; }
    .rack > :global(.p) { flex: 0 1 auto; max-width: 100%; } .fx { padding: 6px 8px; } .fx :global(header), .fx :global(header button) { min-height: 34px; } .fx :global(.seg button) { min-height: 38px; } .padbar { height: 44px; } .padbar :global(.pads) { min-width: 0; } .padbar :global(button) { min-height: 0; font-size: 19px; } .arp { grid-template-columns: minmax(0, 1fr) 210px; padding: 8px; } .arp .row { grid-template-columns: 84px minmax(0, 1fr); }
  }
</style>
