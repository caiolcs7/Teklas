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
  import SplitMap from './SplitMap.svelte';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  import Vu from './Vu.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { Library, pickQuality } from '../samples/sample-loader';
  import { canBend, GROUPS, INSTRUMENTS, KITS } from '../core/instruments';
  import { VA } from '../core/va-patches';
  import { Reverb } from '../audio/reverb';
  import { CHAIN, defaultFx, defaultLayer, defaultPreset, defaultSynth, BEATS, delaySecs, LAYER_COLORS, reorder, validatePreset } from '../core/preset';
  import { addSplit, bassLeft, clearSplits, dropMute, moveCut, splitHands } from '../core/split';
  import { assign, fixPanel, PARAM, plain, sendOn, setSend, type Param } from '../core/panel';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import { chordName } from '../core/chord';
  import { addTo, emptySet, move, moveTo, prune, removeAt, step } from '../core/setlist';
  import { makeBackup, readBackup } from '../core/backup';
  import type { ArpMode, Beat, DelayTime, FxKey, Layer, LayerFx, Preset, SpaceType, SynthCfg, VelocityCurve } from '../core/types';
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
  let naming = $state(false), extra = $state(false);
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
  /** sobrou um som só: ele volta a tocar no teclado inteiro */
  const removeLayer = (i: number) => { const p = snap(), q = { ...p, layers: p.layers.filter((_, j) => j !== i) }; commit(q.layers.length < 2 ? clearSplits(q) : dropMute(q)); };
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

  /** "Divididos": com dois sons ou mais, um em cada mão; com um só, entra o baixo na esquerda */
  function divide() { if (preset.zones.length) return; if (preset.layers.length > 1) commit(splitHands(snap())); else addBass(); }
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

  const sides = $derived.by((): [string, string][] => { const z = [...preset.zones].sort((x, y) => x.low - y.low); return z.length ? [...z.map((x, i): [string, string] => [`${x.id}`, z.length === 2 ? ['Esquerda', 'Direita'][i] : `${noteName(x.low)} a ${noteName(x.high)}`]), ['', 'Todas']] : []; });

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

  /** celular em pé: os faders do painel ficam deitados */
  const upright = matchMedia('(orientation: portrait) and (max-width: 1000px)'); let lying = $state(upright.matches);
  $effect(() => { const f = () => (lying = upright.matches); upright.addEventListener('change', f); return () => upright.removeEventListener('change', f); });
  /** painel ao vivo: quatro controles, escolhidos por preset */
  let tuning = $state<number | null>(null);
  const panel = $derived(fixPanel(preset, preset.panel));
  const over = $derived(config || picking !== null || tuning !== null), deck = $derived(!over && (tab === 'pads' || tab === 'drums')), drumming = $derived(!over && tab === 'drums');
  function setPanel(x: string[], at: number) { commit({ ...snap(), panel: x }); tuning = at; }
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
  let setl = $state(loadSet()), favs = $state(loadFavs()), adding = $state(false), wiping = $state(false);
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
  const FX: Record<FxKey, [string, string]> = { comp: ['Compressor', '#a7ccd6'], wah: ['Auto-Wah', '#8fc9ae'], drive: ['Drive', '#e3a83b'], phaser: ['Phaser', '#f3b6ae'], chorus: ['Chorus', '#6fb1d6'], tape: ['Tape', '#dcc3a1'], tremolo: ['Tremolo', '#cfd36a'], rotary: ['Rotary', '#dc8f5a'], pump: ['Pump', '#b9a3d8'] };
  /** ordem dos efeitos no sinal da camada em edição */
  const order = $derived(fx.order ?? CHAIN);
  const reFx = (from: FxKey, to: FxKey) => commit(edit({ fx: { ...snap().layers[cur].fx, order: reorder(order, from, to) } }));
  /** período do movimento de cada efeito, para a luz do pedal */
  const pulse = (k: FxKey) => (k === 'phaser' ? 1 / (0.05 * 100 ** fx.phaser.rate) : k === 'chorus' ? 1 / (0.1 * 40 ** fx.chorus.rate) : k === 'tremolo' ? 1 / (0.5 * 24 ** fx.tremolo.rate) : k === 'rotary' ? (fx.rotary.fast ? 0.15 : 1.25) : k === 'pump' ? (60 / preset.bpm) * BEATS[fx.pump.rate] : 0);
  const CURVES: [VelocityCurve, string][] = [['soft', 'Suave'], ['normal', 'Normal'], ['hard', 'Firme'], ['fixed', 'Fixo']];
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
  const pinAll = (p: Preset) => lib?.pin([...instOf(p), ...(drums.keys || drumReady || drumming ? [drums.kit] : [])]);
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
  function openTab(k: typeof tab) { const at = (x: string) => TABS.findIndex((t) => t[0] === x); dir = at(k) >= at(tab) ? 1 : -1; tab = k; config = false; picking = tuning = null; if (k === 'drums') void loadKit(); }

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
    if (learning) { learning = false; const p = snap(); commit(!p.zones.length && p.layers.length > 1 ? moveCut(splitHands(p), 0, ev.note) : addSplit(p, ev.note)); return; }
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
      const dk = !drumming || typing || e.ctrlKey || e.metaKey || e.altKey ? -1 : 'qwerasdfzxcv'.indexOf(e.key.toLowerCase());
      if (dk >= 0 && e.key.length === 1 && !e.repeat) hit(dk, 105);
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && showBend && !e.repeat && !(e.target instanceof HTMLElement && e.target.closest('input, select, [role=slider]'))) { e.preventDefault(); bend(e.key === 'ArrowUp' ? 1 : -1); keyBend = true; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing && presets.length > 1 && !(e.target instanceof HTMLInputElement)) {
        go(e.key === 'ArrowRight' ? 1 : -1);
      }
      if (!typing && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !drumming) { if (e.key.toLowerCase() === 'f') freeze(); else if (e.key.toLowerCase() === 'g') void record(); }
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

{#snippet knob(label: string, value: number, make: (x: number) => Preset, def = 0, fmt = pct, min = 0, max = 1)}
  <Knob {label} {value} {def} {fmt} {min} {max} oninput={(x) => live(make(x))} onchange={(x) => commit(make(x))} />
{/snippet}
{#snippet bar(label: string, color: string, value: number, def: number, set: (v: number) => void, min = 0, max = 1, fmt = pct)}
  <Slab row {label} {color} {value} {def} {min} {max} {fmt} oninput={set} onchange={set} />
{/snippet}
{#snippet tempo()}
  <div class="bpm"><Stepper label="BPM" value={preset.bpm} min={40} max={220} fmt={(v) => `${v}`} onchange={(bpm) => commit({ ...snap(), bpm })} /><button type="button" class="soft" data-nodrag onclick={tap}>Tap tempo</button></div>
{/snippet}
{#snippet toggle(label: string, help: string, on: boolean, set: (v: boolean) => void)}
  <label class="tg"><span>{label}<small>{help}</small></span><input type="checkbox" role="switch" aria-label={label} checked={on} onchange={(e) => set(e.currentTarget.checked)} /></label>
{/snippet}

<main class={['app', { over, deck, tuning: tuning !== null }]} data-tab={tab}>
  <header>
    <div class="bar">
      <div class="info">
        {#if midi.blocked}<button type="button" class="status off" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
        {:else}<span class={['status', { off: !midi.connected }]} data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
        <span class="lat" data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
        {#if loadError}<span class="err" role="alert">{loadError} <button type="button" onclick={loadSounds}>Tentar de novo</button></span>
        {:else if progress < 1}<span class="load" data-testid="progress">Carregando som {Math.round(progress * 100)}%</span>{/if}
      </div>
      <span class="brand">Teklas</span>
      <div class="acts">
        {#if padKey !== null && tab !== 'pads'}<button type="button" class="chip" aria-label="Parar o pad em {NOTE[padKey]}" title="O pad contínuo está tocando. Toque para parar." onclick={() => padKey !== null && void padPress(padKey)}>Pad {NOTE[padKey]}<i></i></button>{/if}
        <button type="button" class="round" aria-pressed={config} aria-label="Ajustes" title="Ajustes" onclick={() => { config = !config; picking = tuning = null; }}><Icon name="gear" /></button>
        <button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo" title="Corta na hora tudo o que está soando: nota presa, pad, Freeze">Pânico</button>
      </div>
    </div>
    <div class={['hero', { extra }]}>
      <Strings {notes} light={quality === 'leve'} />
      <button type="button" class="round prev" aria-label="Preset anterior" disabled={inSet && setl.pos === 0} onclick={() => go(-1)}><Icon name="left" bold /></button>
      <button type="button" class="round next" aria-label="Próximo preset" disabled={inSet && !nextUp} onclick={() => go(1)}><Icon name="right" bold /></button>
      <div class="name">{#key preset.id}<i class="mark"><Glyph group={famOf(preset)} play live={held && quality === 'alta'} /></i><div style="--d:{nameDir}"><h1 data-testid="preset-name">{preset.name}</h1>{#if inSet}<small data-testid="next-up">{setl.pos + 1} de {setl.ids.length}{nextUp ? `, a seguir ${nextUp}` : ''}</small>{/if}</div>{/key}
        {#if chord}<output class={['chord', { held }]} data-testid="chord" aria-label="Acorde">{#key chord}<span>{chord}</span>{/key}</output>{/if}</div>
      <button type="button" class={['round fav', { on: favs.includes(preset.id) }]} aria-pressed={favs.includes(preset.id)} aria-label="Favorito" onclick={toggleFav}><Icon name="star" /></button>
      <button type="button" class="round dots" aria-expanded={extra} aria-label="Transpose e salvar" onclick={() => (extra = !extra)}><Icon name="more" /></button>
      <div class="globals">
        <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
        {#if changed}<button type="button" onclick={restore}>Voltar ao original</button>{/if}
        {#if naming}
          <form onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
            <!-- svelte-ignore a11y_autofocus -->
            <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" /><button type="submit">Salvar</button><button type="button" aria-label="Cancelar" onclick={() => (naming = false)}><Icon name="x" /></button>
          </form>
        {:else}<button type="button" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>{/if}
      </div>
      <div class="vu"><Vu read={() => engine?.level() ?? 0} wake={`${wake} ${padKey} ${flash.n}`} /></div>
      <i class={['prog', { done: progress >= 1 }]} style="--p:{progress}"></i>
    </div>
    {#if ios || !hasMidi}<div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>{/if}
    {#if needsTap}<button type="button" class="tap" data-testid="tap" onclick={activate}>Toque na tela uma vez para ligar o som</button>{/if}
  </header>

  <nav class="tabs" aria-label="Seções">
    {#each TABS as [k, label] (k)}
      <button type="button" aria-pressed={!over && tab === k} onclick={() => openTab(k)}><Icon name={k} /><span>{label}</span></button>
    {/each}
  </nav>

  <div class="main" bind:this={mainEl} style="--d:{dir}">
    {#if picking !== null}
      <section class="picker" aria-label="Escolher som">
        <header class="head"><h2>Escolha o som {picking + 1}</h2><button type="button" class="round" aria-label="Fechar" onclick={() => (picking = null)}><Icon name="x" /></button></header>
        {#each GROUPS as g (g)}
          <div class="fam" style="--fam:{FAMILY[g]}"><h3><i><Glyph group={g} /></i>{g}</h3><div>{#each Object.entries(INSTRUMENTS).filter(([, x]) => x.group === g) as [id, x] (id)}<button type="button" aria-pressed={preset.layers[picking]?.instrument === id} onclick={() => pick(picking!, id)}>{x.name}</button>{/each}</div></div>
        {/each}
      </section>
    {:else if tuning !== null}
      <Panel {preset} {panel} slot={tuning} show={(id) => short(PARAM[id], PARAM[id].get(preset))} onchange={setPanel} ondone={() => (tuning = null)} />
    {:else if config}
      <section class="ajustes" aria-label="Ajustes">
        <header class="head"><h2>Ajustes</h2><button type="button" class="round" aria-label="Fechar" onclick={() => (config = false)}><Icon name="x" /></button></header>
        <div>
          <h3>Som</h3>
          <div class="group">
            {@render toggle('Saída mono', 'Ligue se o som vai para uma caixa só ou por um cabo mono.', settings.mono, (v) => setSetting('mono', v))}
            {@render toggle('Com banda', 'Tira o grave que briga com o baixo e o bumbo. É o mesmo botão Banda do painel.', settings.band, (v) => setSetting('band', v))}
            {@render toggle('Atraso mínimo', drops >= 3 ? 'Este aparelho falhou com o menor buffer. O buffer seguro entra na próxima abertura.' : 'Usa o menor buffer do aparelho. Mudança vale ao reabrir.', settings.lowLatency, (v) => setSetting('lowLatency', v))}
            {@render toggle('Tempo preciso', 'Ritmo exato do toque em troca de 2,7 ms fixos a mais.', settings.precise, (v) => setSetting('precise', v))}
            <label class="tg"><span>Samples<small>{offline >= 1 ? 'Todos os sons salvos. Funciona sem internet.' : `Salvando os sons para uso sem internet: ${Math.floor(offline * 100)}%`}</small></span><select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}><option value="auto">Automático ({quality === 'alta' ? 'completo' : 'leve'})</option><option value="alta">Completo</option><option value="leve">Leve</option></select></label>
          </div>
          <p>Atraso: motor {lat.midi.toFixed(1).replace('.', ',')} ms, saída {lat.out.toFixed(1).replace('.', ',')} ms.</p>
        </div>
        <div>
          <h3>Seus dados</h3>
          <div class="group">
            <button type="button" onclick={exportAll}><span>Exportar backup<small>Presets, repertório, favoritos e ajustes num arquivo.</small></span></button>
            <label class="file"><span>Importar backup<small>Um preset do arquivo substitui o de mesma origem.</small></span><input type="file" accept=".json,application/json" onchange={(e) => importAll(e.currentTarget.files?.[0])} /></label>
            {#if changed}<button type="button" onclick={restore}><span>Desfazer as mudanças em {preset.name}</span></button>{/if}
            {#if presets.length > 1}<button type="button" class="del" onclick={() => { if (wiping) { config = false; void removePreset(); } wiping = !wiping; }} onblur={() => (wiping = false)}><span>{wiping ? `Toque de novo para excluir ${preset.name}` : `Excluir o preset ${preset.name}`}</span></button>{/if}
          </div>
          <p>Teclas do computador: setas trocam o preset, 1 a = ligam os pads, F congela, G grava, espaço silencia tudo.</p>
          <p>Pânico corta na hora tudo o que está soando: nota presa, pad contínuo ou Freeze. Não apaga nem muda nada.</p>
        </div>
      </section>
    {:else if tab === 'presets'}
      <section class="presets" aria-label="Presets">
        <div class="fams" role="group" aria-label="Família">
          <button type="button" aria-pressed={view === 'all'} onclick={() => (view = 'all')}>Todos</button>
          <button type="button" aria-pressed={view === 'favs'} onclick={() => (view = 'favs')}>Favoritos</button>
          <button type="button" aria-pressed={view === 'set'} onclick={() => { view = 'set'; adding = false; }}>Repertório</button>
          {#each families as g (g)}<button type="button" aria-pressed={view === g} onclick={() => (view = view === g ? 'all' : g)}>{g}</button>{/each}
        </div>
        {#if view === 'set'}
          <div class="setbar">
            {#if adding}<p>Toque nos presets na ordem do culto.</p><button type="button" class="go" onclick={() => (adding = false)}>Pronto</button>
            {:else}<p>{setl.ids.length ? 'As setas do topo seguem esta ordem. Arraste pela alça para mudar.' : 'Monte aqui a ordem do culto e passe de um som para o outro com um toque.'}</p><button type="button" class="go" onclick={() => (adding = true)}>Adicionar presets</button>{#if setl.ids.length}<button type="button" class="soft" onclick={() => { if (wiping) keepSet(emptySet()); wiping = !wiping; }} onblur={() => (wiping = false)}>{wiping ? 'Apagar a lista?' : 'Limpar'}</button>{/if}{/if}
          </div>
        {/if}
        {#if view === 'favs' && !shownPresets.length}<p class="none">Toque na estrela ao lado do nome do preset para guardá-lo aqui.</p>{/if}
        {#if view === 'set' && !adding}
          <div class="list">{#each rows as { p, i, k } (k)}
            <div class={['row', { cur: setl.pos === i, wait: waiting === p.id && setl.pos !== i }]} style="--fam:{FAMILY[famOf(p)]}" animate:flip={{ duration: 220 }} data-drop="set:{i}" {@attach drag(() => ({ id: `${i}`, group: 'set', ondrop: (to) => keepSet(moveTo($state.snapshot(setl), i, +to)) }))}>
              <span class="grip" data-grip><Icon name="grip" /></span><button type="button" class="play" aria-pressed={setl.pos === i} onclick={() => playSet(i)}><em>{i + 1}</em><b>{p.name}</b></button>
              <button type="button" class="mini" aria-label="Subir {p.name}" disabled={i === 0} onclick={() => keepSet(move($state.snapshot(setl), i, -1))}><Icon name="up" /></button><button type="button" class="mini" aria-label="Descer {p.name}" disabled={i === setl.ids.length - 1} onclick={() => keepSet(move($state.snapshot(setl), i, 1))}><Icon name="down" /></button><button type="button" class="mini" aria-label="Tirar {p.name} do repertório" onclick={() => keepSet(removeAt($state.snapshot(setl), i))}><Icon name="x" /></button>
            </div>
          {/each}</div>
        {:else}
          <div class="cards">{#each shownPresets as p (p.id)}
            <button type="button" style="--fam:{FAMILY[famOf(p)]}" class={['pre', { wait: waiting === p.id }]} aria-pressed={adding && view === 'set' ? setl.ids.includes(p.id) : p.id === preset.id} onclick={() => (adding && view === 'set' ? keepSet(addTo($state.snapshot(setl), p.id)) : choose(p))}><b>{p.name}</b><small>{p.layers.map((l) => INSTRUMENTS[l.instrument]?.name).join(' + ')}</small><i>{#if adding && view === 'set' && setl.ids.includes(p.id)}<em>{setl.ids.lastIndexOf(p.id) + 1}</em>{:else}<Glyph group={famOf(p)} play={p.id === preset.id} />{/if}</i></button>
          {/each}</div>
        {/if}
      </section>
    {:else if tab === 'layers'}
      <section class="lay" aria-label="Layers">
        <div class="how">
          <div role="group" aria-label="Como os sons tocam">
            <button type="button" aria-pressed={!preset.zones.length} onclick={() => preset.zones.length && commit(clearSplits(snap()))}><svg viewBox="0 0 60 26" aria-hidden="true"><rect x="0" y="1" width="60" height="7" rx="3.500" /><rect x="0" y="12" width="60" height="7" rx="3.500" class="b" /></svg><span>Juntos<small>Cada tecla toca todos os sons</small></span></button>
            <button type="button" class={{ wait: waiting === 'baixo' }} aria-pressed={preset.zones.length > 0} onclick={divide}><svg viewBox="0 0 60 26" aria-hidden="true"><rect x="0" y="12" width="28" height="7" rx="3.500" class="b" /><rect x="32" y="1" width="28" height="7" rx="3.500" /></svg><span>Divididos<small>{preset.layers.length > 1 || preset.zones.length ? 'Um som em cada mão' : 'Põe um baixo na mão esquerda'}</small></span></button>
          </div>
          {#if preset.layers.length > 1}<SplitMap {preset} {noteName} onlive={(i, n) => live(moveCut(snap(), i, n))} onmove={(i, n) => commit(moveCut(snap(), i, n))} />{/if}
          <div class="cutbar"><p>{preset.zones.length ? 'Arraste a marca branca para mudar onde o teclado se divide.' : preset.layers.length > 1 ? `Os ${preset.layers.length} sons tocam ao mesmo tempo. Dose cada um no volume.` : 'Este preset tem um som só. Some outro abaixo, como piano com cordas.'}</p>
            <button type="button" class={['soft', { on: learning }]} data-testid="split-learn" disabled={preset.zones.length >= 4 || (preset.zones.length > 0 && preset.layers.length > 3)} onclick={() => (learning = !learning)}>{learning ? 'Toque agora a tecla onde divide' : preset.zones.length ? 'Dividir mais uma vez' : 'Dividir tocando uma tecla'}</button></div>
        </div>
        <div class="layers">
        {#each preset.layers as l, i (l.id)}
          <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} note={waiting === `camada ${l.id}` ? 'Carregando o som novo' : zoneLabel(l)} {sides} hit={hits[i]} onpick={() => (picking = i)}
            onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
        {/each}
        {#if preset.layers.length < 4}<div class="sum" role="group" aria-label="Somar um som"><h2>Somar um som</h2><div>{#each PARTNERS.filter((x) => !preset.layers.some((l) => l.instrument === x)).slice(0, 7) as x (x)}<button type="button" class={{ wait: waiting === `soma ${x}` }} style="--fam:{FAMILY[INSTRUMENTS[x].group]}" onclick={() => addSound(x)}><i><Glyph group={INSTRUMENTS[x].group} /></i>{INSTRUMENTS[x].name}</button>{/each}<button type="button" onclick={addLayer}><i><Icon name="plus" /></i>Ver todos</button></div></div>{/if}
        </div>
        <div class="touch"><span>Força do toque</span><Seg label="Força do toque" options={CURVES} value={preset.velocityCurve} onchange={(v) => commit({ ...snap(), velocityCurve: v })} /></div>
      </section>
    {:else if tab === 'fx'}
      <section class="fx" aria-label="Effects">
        {#if preset.layers.length > 1}<div class="who" role="group" aria-label="Camada em edição">{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={i === cur} style="--k:{LAYER_COLORS[i % 4]}" onclick={() => (sel = i)}>{INSTRUMENTS[l.instrument]?.name}</button>{/each}</div>{/if}
        <div class="path">
          <div class="chain" role="group" aria-label="Efeitos, na ordem do sinal">{#each order as k (k)}<button type="button" style="--k:{FX[k][1]}" aria-pressed={fx[k].on} aria-label="{FX[k][0]}: {fx[k].on ? 'desligar' : 'ligar'}" animate:flip={{ duration: 220 }} data-drop="fx:{k}" {@attach drag(() => ({ id: k, group: 'fx', ondrop: (to) => reFx(k, to as FxKey) }))} onclick={() => commit(withFx(k, { on: !fx[k].on }))}><span class="grip" data-grip><Icon name="grip" /></span>{FX[k][0]}</button>{/each}{#each [['delay', 'Delay', '#8fc9ae'], ['reverb', 'Reverb', '#f26a66']] as const as [k, name, color] (k)}<button type="button" class="end" style="--k:{color}" aria-pressed={sendOn(preset, k)} aria-label="{name}: {sendOn(preset, k) ? 'desligar' : 'ligar'}" onclick={() => commit(setSend(snap(), k, !sendOn(preset, k)))}>{name}</button>{/each}</div>
          <p>Toque para ligar. Arraste para mudar a ordem em que o som passa pelos efeitos.{#if fx.order} <button type="button" onclick={() => commit(edit({ fx: { ...snap().layers[cur].fx, order: undefined } }))}>Voltar à ordem original</button>{/if}</p>
        </div>
        <div class="rack">
          {#each order.filter((k) => fx[k].on) as k (k)}<div class="cell" animate:flip={{ duration: 220 }}><Pedal name={FX[k][0]} color={FX[k][1]} act="Tirar {FX[k][0]}" pulse={pulse(k)} ontoggle={(on) => commit(withFx(k, { on }))} move={{ id: k, to: (to) => reFx(k, to as FxKey) }}>
            {#if k === 'comp'}{@render knob('AMOUNT', fx.comp.amount, (amount) => withFx('comp', { amount }), D.comp.amount)}
            {:else if k === 'wah'}{@render knob('SENS', fx.wah.sens, (sens) => withFx('wah', { sens }), D.wah.sens)}{@render knob('PEAK', fx.wah.peak, (peak) => withFx('wah', { peak }), D.wah.peak)}{@render knob('MIX', fx.wah.mix, (mix) => withFx('wah', { mix }), D.wah.mix)}
            {:else if k === 'drive'}{@render knob('DRIVE', fx.drive.drive, (drive) => withFx('drive', { drive }), D.drive.drive)}{@render knob('TONE', fx.drive.tone, (tone) => withFx('drive', { tone }), D.drive.tone)}{@render knob('MIX', fx.drive.mix, (mix) => withFx('drive', { mix }), 1)}
            {:else if k === 'phaser'}{@render knob('RATE', fx.phaser.rate, (rate) => withFx('phaser', { rate }), D.phaser.rate, (v) => Hz(0.05 * 100 ** v))}{@render knob('DEPTH', fx.phaser.depth, (depth) => withFx('phaser', { depth }), D.phaser.depth)}{@render knob('FEEDBACK', fx.phaser.feedback, (feedback) => withFx('phaser', { feedback }), D.phaser.feedback)}{@render knob('MIX', fx.phaser.mix, (mix) => withFx('phaser', { mix }), D.phaser.mix)}
            {:else if k === 'chorus'}{@render knob('RATE', fx.chorus.rate, (rate) => withFx('chorus', { rate }), D.chorus.rate, (v) => Hz(0.1 * 40 ** v))}{@render knob('DEPTH', fx.chorus.depth, (depth) => withFx('chorus', { depth }), D.chorus.depth)}{@render knob('MIX', fx.chorus.mix, (mix) => withFx('chorus', { mix }), D.chorus.mix)}
            {:else if k === 'tape'}{@render knob('WOW', fx.tape.wow, (wow) => withFx('tape', { wow }), D.tape.wow)}{@render knob('AGE', fx.tape.age, (age) => withFx('tape', { age }), D.tape.age)}
            {:else if k === 'tremolo'}{@render knob('RATE', fx.tremolo.rate, (rate) => withFx('tremolo', { rate }), D.tremolo.rate, (v) => Hz(0.5 * 24 ** v))}{@render knob('DEPTH', fx.tremolo.depth, (depth) => withFx('tremolo', { depth }), D.tremolo.depth)}{@render knob('SPREAD', fx.tremolo.spread, (spread) => withFx('tremolo', { spread }), 1)}
            {:else if k === 'rotary'}<div class="col"><Seg label="Velocidade da Rotary" options={[['slow', 'Slow'], ['fast', 'Fast']]} value={fx.rotary.fast ? 'fast' : 'slow'} onchange={(v) => commit(withFx('rotary', { fast: v === 'fast' }))} /></div>{@render knob('MIX', fx.rotary.mix, (mix) => withFx('rotary', { mix }), 1)}
            {:else}<div class="wide"><Seg label="Ritmo do Pump" options={BEAT.filter(([b]) => ['1/2', '1/4', '1/8', '1/16'].includes(b))} value={fx.pump.rate} onchange={(rate) => commit(withFx('pump', { rate }))} /></div>{@render knob('AMOUNT', fx.pump.amount, (amount) => withFx('pump', { amount }), D.pump.amount)}{@render tempo()}{/if}
          </Pedal></div>{/each}
          <Pedal name="Reverb" color="#f26a66" on={sendOn(preset, 'reverb')} act={sendOn(preset, 'reverb') ? 'Desligar o Reverb' : 'Ligar o Reverb'} ontoggle={(on) => commit(setSend(snap(), 'reverb', on))}>
            <div class="wide"><Seg label="Tipo de reverb" options={ROOMS} value={preset.reverb.type} onchange={(type) => commit({ ...snap(), reverb: { ...snap().reverb, type } })} /></div>
            {@render knob('SEND', fx.reverb, (x) => waken('reverb', x), 0.4)}{@render knob('DECAY', preset.reverb.decay, (decay) => ({ ...snap(), reverb: { ...snap().reverb, decay } }), 0.45, (v) => `${Reverb.seconds(preset.reverb.type, v).toFixed(1)} s`)}{@render knob('PRE-DELAY', preset.reverb.predelay, (predelay) => ({ ...snap(), reverb: { ...snap().reverb, predelay } }), 0.1, (v) => `${Math.round(1 + v * 200)} ms`)}
            {@render knob('DAMP', preset.reverb.damp, (damp) => ({ ...snap(), reverb: { ...snap().reverb, damp } }), 0.4)}{@render knob('LOW CUT', preset.reverb.lowcut, (lowcut) => ({ ...snap(), reverb: { ...snap().reverb, lowcut } }), 0.4, (v) => Hz(40 * 16 ** v))}{@render knob('MIX', preset.reverb.mix, (mix) => ({ ...snap(), reverb: { ...snap().reverb, mix } }), 0.6)}
            <p class="tip">Vale só para o som das teclas. Pads e Drums têm o REVERB deles.</p>
          </Pedal>
          <Pedal name="Delay" on={sendOn(preset, 'delay')} act={sendOn(preset, 'delay') ? 'Desligar o Delay' : 'Ligar o Delay'} ontoggle={(on) => commit(setSend(snap(), 'delay', on))} pulse={fx.delay > 0 ? delaySecs(preset.delay.time, preset.bpm) : 0} color="#8fc9ae">
            <div class="wide"><Seg label="Tempo do delay" options={DELAYS} value={preset.delay.time} onchange={(time) => commit({ ...snap(), delay: { ...snap().delay, time } })} /></div>
            {@render knob('SEND', fx.delay, (x) => waken('delay', x))}{@render knob('FEEDBACK', preset.delay.feedback, (feedback) => ({ ...snap(), delay: { ...snap().delay, feedback } }), 0.35)}{@render knob('TONE', preset.delay.tone, (tone) => ({ ...snap(), delay: { ...snap().delay, tone } }), 0.5)}{@render knob('MIX', preset.delay.mix, (mix) => ({ ...snap(), delay: { ...snap().delay, mix } }), 0.6)}{@render tempo()}
          </Pedal>
          <Pedal name="EQ" color="#dcc3bd">{@render knob('LOW', fx.eq.low, (low) => withFx('eq', { low }), 0, dB, -12, 12)}{@render knob('MID', fx.eq.mid, (mid) => withFx('eq', { mid }), 0, dB, -12, 12)}{@render knob('HIGH', fx.eq.high, (high) => withFx('eq', { high }), 0, dB, -12, 12)}</Pedal>
          <Pedal name={VA[preset.layers[cur].instrument] ? 'Synth' : 'Envelope'} color="#b9a3d8">
            {#if VA[preset.layers[cur].instrument]}
              {@render knob('CUTOFF', syn.cutoff, (cutoff) => withSyn({ cutoff }), 0, bip, -1, 1)}{@render knob('RESONANCE', syn.reso, (reso) => withSyn({ reso }), 0, bip, -1, 1)}
              {@render knob('RELEASE', syn.release, (release) => withSyn({ release }), 0.5)}{@render knob('GLIDE', syn.glide, (glide) => withSyn({ glide }))}{@render knob('VIBRATO', syn.vibrato, (vibrato) => withSyn({ vibrato }))}
            {/if}
            {@render knob('ATTACK', syn.attack, (attack) => withSyn({ attack }), 0, (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(1)} s`), 0, 3)}
          </Pedal>
          {#if canBend(preset.layers[cur].instrument)}<Pedal name="Bend" color="#e3a83b"><div class="col bendsel"><button type="button" class={['soft', { on: preset.bend.keys }]} aria-pressed={preset.bend.keys} onclick={() => commit({ ...snap(), bend: { ...snap().bend, keys: !preset.bend.keys } })}>Teclas graves</button><button type="button" class={['soft', { on: preset.bend.pedal }]} aria-pressed={preset.bend.pedal} onclick={() => commit({ ...snap(), bend: { ...snap().bend, pedal: !preset.bend.pedal } })}>Pedal sobe 1 tom</button></div></Pedal>{/if}
          <Pedal name="Master" color="#ffe9e2">{@render knob('TONE', preset.tone, (tone) => ({ ...snap(), tone }), 0, bip, -1, 1)}{@render knob('GLUE', preset.comp, (comp) => ({ ...snap(), comp }), 0.4)}{@render knob('VOLUME', preset.masterVolume, (masterVolume) => ({ ...snap(), masterVolume }), 0.9)}</Pedal>
        </div>
      </section>
    {:else if tab === 'arp'}
      <section class="arp" aria-label="Arp">
        <Pedal name="Arpeggiator" pulse={(60 / preset.bpm) * BEATS[a.rate]} color="#e3a83b" on={a.on} ontoggle={(on) => commit({ ...snap(), arp: { ...snap().arp, on } })}>
          <div class="opt"><span>MODE</span><Seg label="Modo do arpejador" options={MODES} value={a.mode} onchange={(mode) => commit({ ...snap(), arp: { ...snap().arp, mode } })} /></div>
          <div class="opt"><span>RATE</span><Seg label="Ritmo do arpejador" options={BEAT} value={a.rate} onchange={(rate) => commit({ ...snap(), arp: { ...snap().arp, rate } })} /></div>
          <div class="opt"><span>OCTAVES</span><Seg label="Oitavas do arpejador" options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} value={`${a.octaves}`} onchange={(o) => commit({ ...snap(), arp: { ...snap().arp, octaves: +o } })} /></div>
          <div class="opt"><span>HOLD</span><Seg label="Hold do arpejador" options={[['off', 'Off'], ['on', 'On']]} value={a.hold ? 'on' : 'off'} onchange={(h) => commit({ ...snap(), arp: { ...snap().arp, hold: h === 'on' } })} /></div>
          {@render knob('GATE', a.gate, (gate) => ({ ...snap(), arp: { ...snap().arp, gate } }), 0.6)}{@render knob('SWING', a.swing, (swing) => ({ ...snap(), arp: { ...snap().arp, swing } }))}{@render tempo()}
        </Pedal>
        {#if preset.layers.length > 1}<div class="group arpwho"><h2>Quais sons o arpejador toca</h2>{#each preset.layers as l, i (l.id)}{@render toggle(INSTRUMENTS[l.instrument]?.name ?? '', '', l.arp, (v) => setLayer(i, { ...l, arp: v }))}{/each}</div>{/if}
      </section>
    {:else if tab === 'pads'}
      <section class="deckp" aria-label="Pads">
        <div class="keys"><Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} /></div>
        <div class="desk">
          <Pick label="Som do pad" options={PAD_SOUNDS} value={pads.sound} onchange={padSound} />
          <Seg label="Uso do pad" options={PAD_USES} value={pads.use} onchange={(u) => { pads.use = u; sendPad(); }} />
          <div class={['now', { on: padKey !== null }]}><b>{padKey === null ? '' : NOTE[padKey]}</b><span>{padWait !== null ? `Carregando ${NOTE[padWait]}` : padKey === null ? 'Toque um tom para começar' : `Tocando ${PAD_SOUNDS.find(([k]) => k === pads.sound)?.[1]}`}</span><button type="button" aria-label="Parar o pad" disabled={padKey === null} onclick={() => padKey !== null && void padPress(padKey)}><i></i></button></div>
          <div class="group mix">
            {@render bar('VOLUME', '#e3242f', pads.vol, 0.65, (v) => { pads.vol = v; sendPad(); })}{@render bar('REVERB', '#f26a66', pads.reverb, 0.2, (v) => { pads.reverb = v; sendPad(); })}
            {@render bar('HIGH', '#ffd9d2', pads.tone, 0, (v) => { pads.tone = v; sendPad(); }, -12, 12, dB)}{@render bar('FADE', '#f2b04a', pads.fade, 3, (v) => { pads.fade = v; sendPad(); }, 0.5, 8, (v) => `${v.toFixed(1)} s`)}
          </div>
        </div>
      </section>
    {:else}
      <section class={['deckd', { mixing, ok: drumReady }]} aria-label="Drums">
        <div class="hits" aria-busy={!drumReady}><Drums kit={drums.kit} {flash} onhit={hit} /></div>
        <div class="desk">
          <Pick label="Kit de bateria" note={drumReady ? "" : "Carregando o kit"} options={KITS.map((k) => [k, INSTRUMENTS[k].name.replace(' Kit', '')] as const)} value={drums.kit} onchange={(k) => { drums.kit = k; void loadKit(); }} />
          <div class="tgls"><button type="button" class={['soft', { on: drums.keys }]} aria-pressed={drums.keys} title="A oitava mais grave do teclado vira bateria; o resto continua com o seu som" onclick={() => { drums.keys = !drums.keys; void loadKit(); }}>Tocar nas teclas</button><button type="button" class={['soft vols', { on: mixing }]} aria-pressed={mixing} onclick={() => (mixing = !mixing)}>Volumes</button></div>
          <div class="group mix">
            {@render bar('KIT', '#e3242f', drums.vol, 0.8, (v) => { drums.vol = v; sendDrums(); })}{@render bar('REVERB', '#f26a66', drums.reverb, 0.15, (v) => { drums.reverb = v; sendDrums(); })}
            {#each INSTRUMENTS[drums.kit]?.kit?.pads ?? [] as n, i (i)}{@render bar(n, HUE[i], levels[i], 1, (v) => setLevel(i, v))}{/each}
          </div>
        </div>
      </section>
    {/if}
  </div>

  {#if !deck}<section class="live" aria-label="Ao vivo">
    {#if preset.layers.length > 1 && tuning === null}<div class="mutes">{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={l.enabled} style="--k:{LAYER_COLORS[i % 4]}" aria-label="{INSTRUMENTS[l.instrument]?.name}: {l.enabled ? 'silenciar' : 'ligar'}" onclick={() => setLayer(i, { ...l, enabled: !l.enabled })}><i><Glyph group={INSTRUMENTS[l.instrument]?.group ?? 'Pianos'} live={held && l.enabled && quality === 'alta'} /></i><span>{INSTRUMENTS[l.instrument]?.name}</span></button>{/each}</div>{/if}
    <div class="slabs">
      {#each panel.map((id) => PARAM[id]) as x, i (i)}
        {#if tuning !== null}<button type="button" class="slot" style="--k:{x.color}" aria-pressed={tuning === i} aria-label="{i + 1}º controle: {x.label}" data-drop="slot:{i}" {@attach drag(() => ({ id: `${i}`, group: 'slot', ondrop: (to) => setPanel(assign(panel, +to, x.id), +to) }))} onclick={() => (tuning = i)}><Icon name="grip" /><b>{x.label}</b><em>{short(x, x.get(preset))}</em></button>
        {:else}<Slab row={lying} label={x.label} color={x.color} delay={i * 40} min={x.min} max={x.max} def={home(x)} value={x.get(preset)} fmt={(v) => short(x, v)} oninput={(v) => live(x.set(snap(), v, orig))} onchange={(v) => commit(x.set(snap(), v, orig))} />{/if}
      {/each}
    </div>
    {#if tuning === null}<div class="sw">
      <button type="button" class="ice" aria-pressed={frozen} onclick={freeze}>Freeze</button>
      <button type="button" aria-pressed={preset.arp.on} onclick={() => commit({ ...snap(), arp: { ...snap().arp, on: !preset.arp.on } })}>Arp</button>
      <button type="button" aria-pressed={settings.band} title="Tira o grave do seu som para não brigar com o baixo e o bumbo da banda" onclick={() => setSetting('band', !settings.band)}>Banda</button>
      <button type="button" class="rec" aria-pressed={recAt > 0} aria-label={recAt ? 'Parar a gravação' : 'Gravar'} onclick={record}><i></i>{recAt ? clock(recSecs) : 'Gravar'}</button>
      <button type="button" class="swap" aria-label="Trocar controles" title="Escolher quais controles ficam nos faders" onclick={() => { tuning = 0; config = false; picking = null; }}><Icon name="swap" /><span>Trocar controles</span></button>
    </div>{/if}
  </section>

  {#if showBend && tab !== 'fx' && !over}<section class="bend"><Bend onbend={bend} /></section>{/if}
  <section class="kbd"><Keyboard {notes} {preset} drums={drums.keys} onnote={(n, v) => { if (engine?.suspended) void activate(); onMidi(new Uint8Array([v ? 0x90 : 0x80, n, v]), performance.now()); }} /></section>{/if}
</main>

<style>
  /* ---- base: barra, cartão do preset, abas, tela, painel ao vivo, teclado ---- */
  .app { height: 100dvh; display: grid; grid-template: 'top top top top' auto 'tabs main main live' minmax(0, 1fr) 'tabs bend kbd kbd' auto / 88px auto minmax(0, 1fr) 316px; gap: 12px; overflow: hidden;
    padding: max(10px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); background: linear-gradient(150deg, #571420 0%, #35101b 34%, #1c0c15 68%, #14101a 100%); }
  .app > header { grid-area: top; display: grid; gap: 10px; } .warn, .tap { grid-column: 1 / -1; order: 2; } .tabs { grid-area: tabs; } .main { grid-area: main; } .live { grid-area: live; } .bend { grid-area: bend; } .kbd { grid-area: kbd; }
  .bar { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px; min-height: 44px; }
  .brand { font: 800 21px/1 var(--f); font-stretch: 112%; } .info { display: flex; align-items: center; gap: 12px; } .acts { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
  .status { display: flex; align-items: center; gap: 8px; white-space: nowrap; font-weight: 600; font-size: 15px; } .status::before { content: ''; flex: none; width: 9px; height: 9px; border-radius: 50%; background: #5fd08c; } .status.off::before { background: var(--ochre); }
  .lat, .load { color: var(--mut); font-size: 14px; font-variant-numeric: tabular-nums; white-space: nowrap; } .err { font-size: 14px; color: #ffc9bf; } .err button { text-decoration: underline; font-weight: 700; min-height: 32px; }
  .round { flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--key); display: grid; place-items: center; transition: transform .14s var(--ease), background .16s; } .round:active:not(:disabled) { transform: scale(.9); } .round:disabled { opacity: .35; } .round[aria-pressed='true'] { background: var(--ink); color: var(--dark); }
  .panic { min-height: 44px; padding: 0 20px; border-radius: 22px; background: var(--red); font-weight: 750; transition: transform .14s var(--ease); } .panic:active { transform: scale(.94); background: #fff; color: var(--red); }
  .chip { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 8px 0 16px; border-radius: 22px; background: var(--key); font-weight: 650; white-space: nowrap; animation: pop .24s var(--spring); } .chip i { width: 28px; height: 28px; border-radius: 50%; background: var(--red); position: relative; } .chip i::after, .now button i::after { content: ''; position: absolute; inset: 32%; border-radius: 2px; background: #fff; }
  @keyframes pop { from { transform: scale(.7); opacity: 0; } }

  .hero { position: relative; isolation: isolate; display: flex; align-items: center; gap: 10px; min-height: 80px; padding: 12px 16px; border-radius: 24px; background: var(--red); } .hero > :global(.st) { z-index: -1; }
  .hero .round { background: var(--red-2); } .hero .round:active:not(:disabled) { background: var(--dark); }
  .name { flex: 1; display: flex; align-items: center; gap: 14px; overflow: hidden; padding: 2px 4px; } .name > div { display: grid; animation: slip .28s var(--ease); } @keyframes slip { from { transform: translateX(calc(var(--d) * 36px)); opacity: 0; } }
  .mark { flex: none; width: 34px; height: 34px; } h1 { margin: 0; font: 800 34px/1.1 var(--f); font-stretch: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .name small { font-size: 14.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chord { flex: none; margin-left: auto; min-width: 62px; padding: 7px 14px; border-radius: 14px; background: var(--dark); font: 750 22px/1.1 var(--f); text-align: center; opacity: .55; transition: opacity .3s; } .chord.held { opacity: 1; } .chord span { display: block; animation: pop .16s var(--ease); }
  .fav { --fill: none; } .fav.on { --fill: #fff; } .dots { display: none; }
  .globals { display: flex; align-items: center; gap: 8px; --sh: 44px; } .globals :global(.lb) { color: #fff; font-weight: 600; } .globals :global(.st > div) { background: var(--red-2); }
  .globals > button, .globals form button { min-height: 44px; padding: 0 16px; border-radius: 14px; background: var(--red-2); font-weight: 650; white-space: nowrap; } .globals > button:active { background: var(--dark); } form { display: flex; gap: 6px; } form input { width: 190px; height: 44px; border: 0; border-radius: 14px; padding: 0 14px; background: #fff; color: var(--dark); font-weight: 600; user-select: text; -webkit-user-select: text; }
  .vu { position: absolute; left: 24px; right: 24px; bottom: 4px; height: 4px; border-radius: 2px; overflow: hidden; pointer-events: none; }
  .prog { position: absolute; left: 24px; right: 24px; top: 4px; height: 4px; border-radius: 2px; background: #fff; transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s, opacity .4s; pointer-events: none; } .prog.done { opacity: 0; }
  .tap { min-height: 50px; border-radius: 16px; background: #fff; color: var(--dark); font-weight: 750; font-size: 17px; } .warn { padding: 12px 16px; border-radius: 16px; background: var(--ochre); color: var(--dark); font-weight: 650; }

  .tabs { display: flex; flex-direction: column; gap: 6px; } .tabs button { flex: 1; max-height: 86px; display: grid; place-content: center; justify-items: center; gap: 5px; border-radius: 20px; color: var(--mut); font-weight: 600; font-size: 14px; transition: background .2s, color .2s, transform .14s var(--ease); } .tabs :global(svg) { width: 26px; height: 26px; }
  .tabs button[aria-pressed='true'] { background: #ffffff1f; color: #fff; } .tabs button[aria-pressed='true'] :global(svg) { color: #ff5a62; } .tabs button:active { transform: scale(.94); }

  .main { overflow: hidden auto; overscroll-behavior: contain; border-radius: var(--r3); scrollbar-width: thin; scrollbar-color: #ffffff38 transparent; } .main > section { animation: enter .24s var(--ease); } @keyframes enter { from { transform: translateX(calc(var(--d) * 22px)); opacity: 0; } }

  .live { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 12px; padding: 14px; border-radius: 24px; background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); }
  .slabs { grid-row: 2; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; min-height: 0; } .mutes { display: flex; gap: 6px; } .mutes button { flex: 1; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 10px; border-radius: 14px; background: var(--key); color: var(--mut); font-weight: 600; font-size: 13.5px; line-height: 1.1; text-align: left; } .mutes i { flex: none; width: 22px; height: 22px; } .mutes span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .mutes button[aria-pressed='true'] { color: #fff; } .mutes button[aria-pressed='true'] i { color: var(--k); }
  .mutes:has(button:nth-child(3)) span { display: none; } .mutes:has(button:nth-child(3)) button { justify-content: center; } .mutes button:not([aria-pressed='true']) { opacity: .5; }
  .sw { grid-row: 3; display: grid; grid-template-columns: 1fr .75fr 1fr 1.25fr; gap: 6px; } .sw button { min-width: 36px; min-height: 46px; border-radius: 14px; background: var(--key); font-weight: 650; font-size: 14.5px; display: flex; align-items: center; justify-content: center; gap: 7px; transition: background .18s, transform .14s var(--ease); } .sw button:active { transform: scale(.94); } .sw button[aria-pressed='true'] { background: var(--red); }
  .swap { grid-column: 1 / -1; color: var(--mut); } .rec i { width: 11px; height: 11px; border-radius: 50%; background: #ff5a62; } .rec[aria-pressed='true'] i { background: #fff; animation: blink 1s steps(2) infinite; } @keyframes blink { 50% { opacity: .2; } }
  .slot { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; height: 100%; border-radius: 18px; background: color-mix(in srgb, var(--k) 16%, var(--solid)); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--k) 45%, transparent); touch-action: none; cursor: grab; transition: background .18s; } .slot :global(svg) { color: var(--k); } .slot b { font: 750 13.5px/1.1 var(--f); font-stretch: 74%; } .slot em { font: 600 14px var(--f); color: var(--mut); } .slot[aria-pressed='true'] { background: var(--k); color: var(--dark); } .slot[aria-pressed='true'] :global(svg), .slot[aria-pressed='true'] em { color: var(--dark); }
  .app:not(.deck):not(:has(.bend)) .kbd { grid-column-start: bend; } .kbd { height: clamp(96px, 19dvh, 170px); } .bend { height: clamp(96px, 19dvh, 170px); }
  .deck.app { grid-template-areas: 'top top top top' 'tabs main main main' 'tabs main main main'; }

  /* ---- peças comuns ---- */
  h2 { font: 700 20px/1.2 var(--f); } .soft, .go { min-height: 46px; padding: 0 18px; border-radius: var(--r2); background: var(--key); font-weight: 650; font-size: 15px; transition: transform .14s var(--ease), background .18s; } .soft:active, .go:active { transform: scale(.95); } .soft:disabled { opacity: .4; } .go, .soft.on { background: var(--red); color: #fff; }
  .head { display: flex; align-items: center; justify-content: space-between; position: sticky; top: 0; z-index: 2; }
  .group { border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); overflow: hidden; } .main p { color: var(--mut); font-size: 15px; }
  .wait { animation: wait .7s ease-in-out infinite alternate; } @keyframes wait { to { opacity: .45; } }
  .tg, .group > button, .file { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; min-height: 58px; padding: 10px 16px; text-align: left; font-weight: 620; cursor: pointer; } .group > * + :is(.tg, button, .file) { border-top: 1px solid var(--line); } .group > button:active, .file:active { background: var(--key); } .tg span, .group > button span, .file span { flex: 1; } .group small { display: block; color: var(--mut); font-weight: 500; font-size: 14px; line-height: 1.3; } .group small:empty { display: none; }
  .tg input { appearance: none; flex: none; width: 50px; height: 30px; margin: 0; border-radius: 15px; background: #ffffff2b; position: relative; cursor: pointer; transition: background .18s; } .tg input::after { content: ''; position: absolute; left: 3px; top: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; transition: transform .22s var(--spring); } .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(20px); } .group select { height: 42px; border: 0; border-radius: 12px; padding: 0 12px; background: #00000040; font-weight: 600; } option { background: var(--solid); } .file { position: relative; } .file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; } .del { color: #ff9c95; }

  /* ---- presets e repertório ---- */
  .presets { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-content: start; } .fams { display: flex; flex-wrap: wrap; gap: 7px; } .fams button { flex: none; min-height: 40px; padding: 0 15px; border-radius: 20px; background: var(--key); font-weight: 600; font-size: 14.5px; white-space: nowrap; transition: background .18s, transform .14s var(--ease); } .fams button:active { transform: scale(.94); } .fams button[aria-pressed='true'] { background: #fff; color: var(--dark); }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(218px, 1fr)); gap: 10px; }
  .pre { display: grid; grid-template: 'i b' auto 'i s' auto / 46px minmax(0, 1fr); align-content: center; column-gap: 12px; min-height: 72px; padding: 10px 14px 10px 11px; border-radius: var(--r3); text-align: left; background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); transition: background .18s, transform .14s var(--ease); } .pre:active { transform: scale(.97); }
  .pre b { grid-area: b; font: 680 16.5px/1.2 var(--f); font-stretch: 86%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pre small { grid-area: s; color: var(--mut); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pre i { grid-area: i; align-self: center; width: 46px; height: 46px; padding: 12px; border-radius: 14px; background: color-mix(in srgb, var(--fam) 17%, transparent); color: var(--fam); } .pre em { font: 800 18px/22px var(--f); display: block; text-align: center; }
  .pre[aria-pressed='true'] { background: var(--red); box-shadow: none; } .pre[aria-pressed='true'] small { color: #fff; } .pre[aria-pressed='true'] i { background: var(--red-2); color: #fff; }
  .setbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .setbar p { flex: 1 1 260px; } .none { padding: 24px 4px; } .list { display: grid; gap: 8px; }
  .row { display: flex; align-items: center; gap: 4px; min-height: 60px; padding: 0 8px 0 0; border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); } :global(.row.ghost), :global(.chain .ghost) { background: var(--solid); } .grip { flex: none; width: 42px; align-self: stretch; display: grid; place-items: center; color: var(--mut); touch-action: none; cursor: grab; } .play { flex: 1; display: flex; align-items: center; gap: 12px; min-height: 60px; text-align: left; } .play em { width: 34px; height: 34px; border-radius: 50%; background: color-mix(in srgb, var(--fam) 22%, transparent); color: var(--fam); font: 750 16px/34px var(--f); text-align: center; } .play b { font: 680 17px/1.2 var(--f); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .mini { width: 42px; height: 44px; border-radius: 12px; display: grid; place-items: center; color: var(--mut); } .mini :global(svg) { width: 18px; height: 18px; } .mini:active { background: var(--key); } .mini:disabled { opacity: .25; } .row.cur { background: var(--red); } .row.cur .play em { background: #fff; color: var(--red); } .row.cur .mini, .row.cur .grip { color: #ffd9d6; }

  /* ---- escolher som ---- */
  .picker { display: grid; gap: 14px; } .fam { display: grid; gap: 8px; } .fam h3, .ajustes h3 { display: flex; align-items: center; gap: 9px; font: 650 15.5px var(--f); color: var(--mut); } .fam h3 i { width: 20px; height: 20px; color: var(--fam); } .fam > div { display: flex; flex-wrap: wrap; gap: 8px; } .fam button { min-height: 46px; padding: 0 16px; border-radius: 16px; background: color-mix(in srgb, var(--fam) 13%, var(--solid)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fam) 30%, transparent); font-weight: 600; transition: transform .14s var(--ease); } .fam button:active { transform: scale(.95); } .fam button[aria-pressed='true'] { background: var(--red); box-shadow: none; }
  .ajustes { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; align-items: start; } .ajustes .head { grid-column: 1 / -1; } .ajustes > div { display: grid; gap: 8px; }

  /* ---- layers ---- */
  .lay { display: grid; gap: 12px; } .how { display: grid; gap: 14px; padding: 14px; border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); } .how > div:first-child { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .how > div:first-child button { display: flex; align-items: center; gap: 14px; min-height: 62px; padding: 8px 16px; border-radius: 16px; background: var(--key); text-align: left; font-weight: 700; font-size: 16.5px; transition: background .18s, transform .14s var(--ease); } .how button:active { transform: scale(.97); } .how small { display: block; font-weight: 500; font-size: 14px; line-height: 1.25; color: var(--mut); } .how svg { flex: none; width: 60px; height: 20px; } .how rect { fill: #ff7d80; } .how .b { fill: var(--ochre); } .how > div:first-child button[aria-pressed='true'] { background: var(--red); } .how button[aria-pressed='true'] small { color: #fff; } .how button[aria-pressed='true'] rect { fill: #fff; } .how button[aria-pressed='true'] .b { fill: #ffd289; }
  .cutbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; } .cutbar p { flex: 1 1 260px; }
  .layers { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; align-items: start; } .sum { padding: 14px; border-radius: var(--r3); box-shadow: inset 0 0 0 1px var(--line); display: grid; gap: 10px; } .sum h2 { font-size: 17px; } .sum div { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .sum button { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; border-radius: 14px; background: var(--key); text-align: left; font-weight: 600; font-size: 15px; line-height: 1.15; transition: transform .14s var(--ease); } .sum button:active { transform: scale(.96); background: var(--red); } .sum i { flex: none; width: 22px; height: 22px; color: var(--fam, var(--mut)); display: grid; place-items: center; }
  .touch { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; font-weight: 620; } .touch :global(.seg) { flex: 0 1 420px; }

  /* ---- effects e arp ---- */
  .fx { display: grid; gap: 12px; } .who { display: flex; flex-wrap: wrap; gap: 8px; } .who button { min-height: 44px; padding: 0 18px; border-radius: 22px; background: var(--key); font-weight: 650; } .who button[aria-pressed='true'] { background: var(--k); color: var(--dark); } .who button:first-child[aria-pressed='true'] { color: #fff; }
  .path { display: grid; gap: 8px; } .path p { font-size: 14.5px; } .path p button { color: var(--ink); text-decoration: underline; font-weight: 600; min-height: 32px; } .chain { display: flex; flex-wrap: wrap; gap: 8px; } .chain button { display: flex; align-items: center; min-height: 46px; padding: 0 16px 0 2px; border-radius: 23px; background: var(--key); color: var(--mut); font-weight: 640; font-size: 15px; touch-action: pan-y; transition: background .18s, color .18s; } .chain .grip { width: 32px; } .chain .end { padding-left: 16px; } .chain button[aria-pressed='true'] { background: var(--k); color: var(--dark); } .chain button[aria-pressed='true'] .grip { color: var(--dark); }
  .rack { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 12px; align-items: stretch; } .cell { display: grid; } .wide { flex: 1 1 100%; } .col { display: grid; gap: 8px; align-self: center; min-width: 160px; } .bendsel { width: 100%; grid-template-columns: 1fr 1fr; } .tip { flex: 1 1 100%; font-size: 14px !important; } .bpm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .arp { display: grid; gap: 12px; align-items: start; } .opt { flex: 1 1 100%; display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 10px; color: var(--mut); font-weight: 650; font-size: 14px; } .opt :global(.seg) { justify-self: start; } .arpwho h2 { font-size: 16px; padding: 14px 16px 8px; }

  /* ---- pads e drums ---- */
  .deckp, .deckd { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; height: 100%; } .desk { display: grid; gap: 12px; align-content: start; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: #ffffff38 transparent; } .deckp { --cols: 4; } .mix { padding: 14px 16px; display: grid; gap: 10px; } .mix > :global(.s) { height: 46px; } .deckd .desk { grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; } .deckd .mix { overflow: hidden auto; align-content: space-between; } .deckd .mix > :global(.s) { height: 42px; } .deckd .mix { grid-template-columns: 1fr 1fr; gap: 8px 18px; }
  .now { display: grid; grid-template-columns: minmax(52px, auto) minmax(0, 1fr) 56px; align-items: center; gap: 12px; min-height: 80px; padding: 12px 14px 12px 18px; border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); } .now b { font: 800 36px/1 var(--f); } .now:not(.on) { grid-template-columns: 0 minmax(0, 1fr) 56px; } .now span { color: var(--mut); font-weight: 600; } .now button { width: 56px; height: 56px; border-radius: 50%; background: var(--red); display: grid; place-items: center; transition: transform .14s var(--ease), opacity .2s; } .now button i { position: relative; width: 48px; height: 48px; } .now button:disabled { opacity: .3; } .now button:active { transform: scale(.9); }
  .tgls { display: grid; gap: 8px; } .vols { display: none; } .hits { transition: opacity .2s; } .deckd:not(.ok) .hits { opacity: .45; }

  /* ---- celular em pé ---- */
  @media (orientation: portrait) and (max-width: 1000px) {
    .app { grid-template: 'top top' auto 'main main' minmax(0, 1fr) 'live live' auto 'bend kbd' auto 'tabs tabs' auto / auto minmax(0, 1fr); gap: 10px; padding-left: 10px; padding-right: 10px; padding-bottom: max(6px, env(safe-area-inset-bottom)); } .deck.app, .over.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'tabs' auto / minmax(0, 1fr); } .tuning.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'live' auto 'tabs' auto / minmax(0, 1fr); }
    .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) { grid-template: 'top top' auto 'main main' minmax(0, 1fr) 'bend kbd' auto 'tabs tabs' auto / auto minmax(0, 1fr); } .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) .live { display: none; }
    .over:not(.tuning) :is(.live, .kbd), .tuning .kbd { display: none; } .app > header { gap: 8px; }
    .bar { gap: 8px; min-height: 40px; } .info { flex-wrap: wrap; gap: 0 10px; } .status { overflow: hidden; font-size: 14px; } .status:is(span) { max-width: 100%; } .lat { font-size: 13px; } .brand { font-size: 19px; } .acts { gap: 6px; } .panic { padding: 0 14px; min-height: 40px; } .bar .round { width: 40px; height: 40px; } .chip { min-height: 40px; padding: 0 6px 0 12px; gap: 6px; font-size: 14px; } .chip i { width: 26px; height: 26px; }
    .bar:has(.chip, .status.off) { grid-template-columns: minmax(0, 1fr) auto; } .bar:has(.chip, .status.off) .brand { display: none; }
    .hero { min-height: 62px; padding: 9px 10px; gap: 6px; border-radius: 20px; flex-wrap: wrap; } .name { gap: 1px; flex: 1 1 0; flex-direction: column; align-items: flex-start; justify-content: center; } .name > div { max-width: 100%; } .mark { display: none; } .fav { display: none; order: 2; } .extra .fav { display: grid; align-self: flex-start; } .extra { padding-bottom: 16px; } h1 { font-size: 22px; font-stretch: 90%; } .name small { font-size: 13px; } .hero .round { width: 40px; height: 40px; } .next { order: 1; } .dots { display: grid; } .chord { margin: 0; min-width: 0; padding: 0; background: none; font-size: 15px; opacity: .8; }
    .globals { display: none; order: 2; flex: 1 1 calc(100% - 50px); flex-wrap: wrap; } .extra .name { flex-basis: calc(100% - 150px); } .extra .globals { display: flex; } .globals :global(.st) { flex: 1 1 100%; justify-content: space-between; } .globals > button { flex: 1; padding: 0 10px; font-size: 15px; } .globals form { flex: 1 1 100%; } .globals form input { flex: 1; }
    .tabs { flex-direction: row; gap: 2px; padding: 4px; border-radius: 22px; background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); } .tabs button { height: 52px; gap: 3px; font-size: 12.5px; border-radius: 18px; } .tabs :global(svg) { width: 23px; height: 23px; }
    .live { padding: 10px 12px; gap: 9px; border-radius: 20px; grid-template-rows: none; } .slabs, .sw { grid-row: auto; } .slabs { grid-template-columns: 1fr 1fr; gap: 6px 16px; } .slabs > :global(.s) { height: 44px; } .mutes button { min-height: 38px; } .sw { grid-template-columns: 1fr .75fr 1fr 1.25fr 42px; gap: 5px; } .sw button { min-height: 42px; font-size: 14px; } .swap { grid-column: auto; } .swap span { display: none; } .slot { flex-direction: row; min-height: 52px; padding: 0 12px 0 8px; } .slot b { flex: 1; text-align: left; }
    .kbd { height: clamp(72px, 13dvh, 130px); } .bend { height: clamp(72px, 13dvh, 130px); } .bend :global(.bd) { width: 54px; }
    .cards { grid-template-columns: 1fr 1fr; gap: 8px; } .pre { grid-template-columns: 38px minmax(0, 1fr); column-gap: 9px; min-height: 60px; padding: 8px 10px 8px 8px; border-radius: 17px; } .pre i { width: 38px; height: 38px; padding: 9px; border-radius: 12px; } .pre b { font-size: 15px; font-stretch: 84%; } .pre small { font-size: 12.5px; }
    .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-right: -10px; padding-right: 10px; } .presets { gap: 10px; }
    .ajustes, .layers, .rack { grid-template-columns: minmax(0, 1fr); } .how > div:first-child button { flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; } .opt { grid-template-columns: minmax(0, 1fr); gap: 4px; } .opt :global(.seg) { justify-self: stretch; }
    .grip { width: 36px; } .mini { width: 38px; }
    .deckp { --cols: 3; } .deckp, .deckd { grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); gap: 10px; } .deckp .keys { min-height: 200px; } .desk { gap: 8px; overflow: visible; } .mix { grid-template-columns: 1fr 1fr; gap: 4px 18px; padding: 10px 14px; } .now { min-height: 60px; padding: 6px 8px 6px 16px; } .now b { font-size: 28px; } .now button { width: 46px; height: 46px; } .now button i { width: 40px; height: 40px; }
    .deckd { --kc: 3; } .tgls { grid-template-columns: 1fr 1fr; } .vols { display: block; } .deckd .desk { grid-template-rows: auto; } .deckd .mix { display: none; } .deckd.mixing { grid-template-rows: auto minmax(0, 1fr); } .deckd.mixing .hits { display: none; } .deckd.mixing .desk { overflow: hidden; grid-template-rows: auto auto minmax(0, 1fr); grid-row: 1 / -1; } .deckd.mixing .mix { display: grid; }
  }
  @media (max-width: 380px) { .pre b { font-size: 15px; font-stretch: 78%; } }
  @media (orientation: portrait) and (max-height: 700px) { .deckp .now, .mutes { display: none; } .mix > :global(.s) { height: 40px; } .tabs button { height: 46px; } }
  @media (orientation: portrait) and (min-width: 600px) and (max-width: 1000px) { .cards, .layers { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); } .rack { grid-template-columns: 1fr 1fr; } }

  /* ---- celular deitado ---- */
  @media (orientation: landscape) and (max-height: 520px) {
    .app { grid-template-columns: 62px auto minmax(0, 1fr) 252px; gap: 8px; padding-top: max(6px, env(safe-area-inset-top)); padding-bottom: max(6px, env(safe-area-inset-bottom)); } .over:not(.tuning) .live { display: none; } .over:not(.tuning) .kbd { display: none; } .over.app:not(.tuning) { grid-template-areas: 'top top top top' 'tabs main main main' 'tabs main main main'; } .tuning .kbd { display: none; } .tuning.app { grid-template-areas: 'top top top top' 'tabs main main live' 'tabs main main live'; }
    .app > header { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; } .bar { order: 1; display: flex; gap: 8px; min-height: 0; } .brand, .lat { display: none; } .status:is(span) { font-size: 0; gap: 0; } .status.off:is(span) { font-size: 13px; gap: 6px; } .load { font-size: 12.5px; } .bar .round { width: 38px; height: 38px; } .panic { min-height: 38px; padding: 0 14px; } .chip { min-height: 38px; } .chip i { width: 24px; height: 24px; }
    .hero { min-height: 46px; padding: 4px 8px; gap: 6px; border-radius: 18px; flex-wrap: wrap; } .hero .round { width: 38px; height: 38px; } h1 { font-size: 20px; } .mark { width: 22px; height: 22px; } .name { gap: 9px; flex: 1 1 0; } .name small { font-size: 12.5px; line-height: 1.1; } .chord { font-size: 16px; padding: 5px 9px; min-width: 44px; } .dots { display: grid; } .globals { display: none; flex: 1 1 100%; --sh: 38px; } .extra .globals { display: flex; } .globals > button, .globals form button, form input { min-height: 38px; height: 38px; }
    .tabs { gap: 2px; } .tabs button { font-size: 11.5px; gap: 1px; border-radius: 14px; } .tabs :global(svg) { width: 20px; height: 20px; }
    .live { padding: 8px; gap: 7px; border-radius: 18px; } .slabs { gap: 7px; } .slabs > :global(.s) { font-size: 11.5px; gap: 3px; } .mutes button { min-height: 32px; } .mutes span { display: none; } .mutes button { justify-content: center; } .sw { grid-template-columns: repeat(4, 1fr) 34px; gap: 4px; } .sw button { min-height: 36px; font-size: 12px; font-stretch: 80%; gap: 4px; border-radius: 11px; } .rec i { width: 8px; height: 8px; } .swap { grid-column: auto; } .swap span { display: none; } .slot { gap: 4px; border-radius: 14px; } .slot b { font-size: 12px; }
    .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) { grid-template-areas: 'top top top top' 'tabs main main main' 'tabs bend kbd kbd'; } .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) .live { display: none; }
    .kbd, .bend { height: 84px; } .desk :global(.seg button) { flex: 1 1 auto; padding: 0 5px; font-size: 13.5px; } .how > div:first-child button { min-height: 52px; padding: 6px 12px; } .cards { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 7px; } .pre { grid-template-columns: 34px minmax(0, 1fr); min-height: 50px; padding: 6px 10px 6px 7px; column-gap: 9px; border-radius: 15px; } .pre i { width: 34px; height: 34px; padding: 8px; border-radius: 11px; } .pre b { font-size: 14.5px; font-stretch: 86%; } .pre small { font-size: 12px; } .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .fams button { min-height: 36px; } .presets { gap: 8px; } .rack, .layers { grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); }
    .deckp, .deckd { grid-template-columns: minmax(0, 1fr) 246px; gap: 10px; } .deckp { --cols: 6; } .desk { gap: 7px; } .deckp .now { display: none; } .mix { padding: 8px 12px; gap: 4px; } .deckd .mix { grid-template-columns: 1fr; gap: 4px; } .mix > :global(.s), .deckd .mix > :global(.s) { height: 40px; } .tgls { grid-template-columns: 1fr; } .tgls .soft { min-height: 40px; } .deckd { --kc: 4; }
  }
</style>
