<script lang="ts">
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import Knob from './Knob.svelte';
  import Pedal from './Pedal.svelte';
  import Pads from './Pads.svelte';
  import Drums from './Drums.svelte';
  import Bend from './Bend.svelte';
  import { bendMsg, bendOf } from '../core/bend';
  import Glyph from './Glyph.svelte';
  import Strings from './Strings.svelte';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';
  import { explain } from './help';
  import { vibMsg } from '../core/bend';
  import Pick from './Pick.svelte';
  import Panel from './Panel.svelte';
  import SplitMap from './SplitMap.svelte';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  import Timbres from './Timbres.svelte';
  import EqCurve from './EqCurve.svelte';
  import Ambiente from './Ambiente.svelte';
  import Salvar from './Salvar.svelte';
  import Vu from './Vu.svelte';
  import { DropWatch } from '../audio/drop-watch';
  import { AUX_DEF } from '../audio/output';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { Library, pickQuality } from '../samples/sample-loader';
  import { SUS_SEC, canBend, GROUPS, INSTRUMENTS, KITS } from '../core/instruments';
  import { VA } from '../core/va-patches';
  import { Reverb } from '../audio/reverb';
  import { CHAIN, defaultFx, defaultLayer, defaultPreset, defaultSynth, BEATS, delaySecs, LAYER_COLORS, reorder, validatePreset } from '../core/preset';
  import { addSplit, bassLeft, clearSplits, dropMute, moveCut, splitHands } from '../core/split';
  import { assign, fixPanel, PARAM, plain, sendOn, setSend, type Param } from '../core/panel';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import { blank, copyOf, DRAFT, dropSound, isBlank, nameFor, toggleSound, without, type Draft } from '../core/draft';
  import { EQ_SETS, tidyEq } from '../core/eq';
  import { chordName } from '../core/chord';
  import { addTo, emptySet, move, moveTo, prune, removeAt, step } from '../core/setlist';
  import { makeBackup, readBackup } from '../core/backup';
  import type { ArpMode, Beat, DelayTime, FxKey, Layer, LayerFx, Preset, SpaceType, SynthCfg, VelocityCurve } from '../core/types';
  import { loadDraft, loadDrums, loadFavs, loadPads, loadSet, loadSettings, PAD_EQ, PAD_SOUNDS, PAD_USES, saveDraft, saveDrums, saveFavs, savePads, saveSet, saveSettings, type Settings } from './settings';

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
  let lat = $state({ midi: 0, out: 0, block: 0 });
  let progress = $state(0);
  let offline = $state(0);
  let needsTap = $state(true);
  let learning = $state(false);
  let loadError = $state('');
  let tab = $state<'presets' | 'layers' | 'fx' | 'arp' | 'pads' | 'drums'>('presets');
  let config = $state(false);
  /** ajuste de atraso com que o som abriu; mudar só vale ao reabrir */
  const opened = settings.lowLatency, watch = new DropWatch(), windows = /Windows/.test(navigator.userAgent); let failed = $state(false);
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
    if (done !== '8') {
      // presets refeitos, por versão instalada: se você mexeu num deles, a sua versão continua, com "(seu)" no nome
      const hash = (s: string) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x; };
      const REDONE: Record<string, Record<string, number>> = {
        '3': { 'worship-piano': 1682669011, 'piano-ambiente': 2906250304, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'gospel-lead': 1288879480, 'rock-lead': 1997118707, 'whistle-lead': 3718823147, 'bells': 955296431, 'harp': 3105685911 },
        '4': { 'worship-piano': 1058956083, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'harp': 3105685911, 'gospel-lead': 1094237675, 'fusion-lead': 124985853, 'talk-lead': 3784543998, 'rock-lead': 1997118707, 'whistle-lead': 3718823147, 'bass': 2945545914, 'bass-piano': 2658799091, 'guitar': 820261451 },
        '5': { 'worship-piano': 1058956083, 'suitcase': 3930386055, 'wurli': 3118726029, 'b3-louvor': 2690412581, 'b3-gospel': 1438150856, 'harp': 3105685911, 'fusion-lead': 1235422614, 'rock-lead': 3147942616, 'bass': 2945545914, 'bass-piano': 2658799091, 'guitar': 2819723779, 'guitar-clean': 153355814, 'guitar-ambient': 3108359219, 'guitar-swell': 126121795 },
        '6': { 'worship-piano': 1058956083, 'wurli': 2695139805, 'harp': 3105685911 },
        '7': {},
      };
      // volume refeito na versão 8: iguais em todas as anteriores
      const LEVEL = { 'upright-bass': 3295531564, 'acoustic-guitar': 3841359684 };
      const redone: Record<string, number> = done in REDONE ? { ...REDONE[done], ...LEVEL } : {}, old = !!done && done < '3';
      for (const p of have) if (p.id in redone) { if (hash(JSON.stringify(plain(validatePreset(p)))) !== redone[p.id]) await store.save({ ...p, id: crypto.randomUUID(), name: `${p.name} (seu)` }); await store.remove(p.id); }
      // os presets de fábrica antigos saem (os sons foram refeitos); os que você salvou com outro nome ficam
      if (old) for (const p of have) if (OLD.includes(p.id)) await store.remove(p.id);
      const kept = new Set(have.map((p) => p.id));
      for (const f of FACTORY) if ((old && OLD.includes(f.id)) || !kept.has(f.id) || f.id in redone) await store.save(f);
      try { localStorage.setItem(KEY, '8'); } catch { /* sem armazenamento */ }
    }
    presets = await listed();
    if (!presets.length) presets = FACTORY.map((f) => structuredClone(f));
  }

  function commit(p: Preset) {
    const was = making ? snap() : null;
    preset = validatePreset(p);
    const s = snap();
    pinAll(s);
    engine?.setPreset(s);
    if (was) { if (JSON.stringify(was) !== JSON.stringify(s)) past = [...past.slice(-39), was]; keepDraft(); return; } // em criação nada entra na lista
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

  // ---- criar preset: seis passos sobre um rascunho que já toca nas teclas
  const STEPS = [['pick', 'Sons', 'presets'], ['mix', 'Mistura', 'layers'], ['eq', 'EQ', 'eq'], ['fx', 'Efeitos', 'fx'], ['room', 'Reverb', 'room'], ['save', 'Salvar', 'save']] as const;
  type Step = (typeof STEPS)[number][0];
  /** `back`: preset que volta ao sair; `edit`: id do seu preset que está sendo refeito */
  let making = $state<{ back: string; edit: string } | null>(null), step_ = $state<Step | 'start'>('start'), past = $state.raw<Preset[]>([]);
  let draft = $state.raw<Draft | null>(loadDraft()), draftName = $state(''), toFav = $state(false), toSet = $state(false), fetching = $state<string[]>([]);
  const at_ = $derived(STEPS.findIndex(([k]) => k === step_)), empty = $derived(!!making && isBlank(preset)), own = (id: string) => !FACTORY.some((f) => f.id === id);
  const keepDraft = () => { if (!making || step_ === 'start') return; const p = snap(); draft = isBlank(p) ? null : { p: { ...p, name: draftName }, edit: making.edit, step: step_ }; saveDraft(draft); };
  /** troca o som em edição sem gravar nada */
  function load(p: Preset) { preset = validatePreset(p); pinAll(snap()); engine?.setPreset(snap()); sel = 0; }
  function openCreator(edit = '') {
    if (pending) void flush(); clearTimeout(saveT); past = []; learning = false; stopDemo();
    const p = snap(); build(() => { making = { back: p.id, edit }; tab = 'presets'; config = false; picking = tuning = null; step_ = 'start'; if (edit) begin({ p: { ...copyOf(p), name: p.name }, edit, step: 'pick' }); });
  }
  function begin(d: Draft) {
    const to = validatePreset({ ...d.p, id: DRAFT });
    void when(isBlank(to) ? [] : instOf(to), 'criar', () => { if (!making) return; build(() => { making!.edit = d.edit; draftName = d.p.name; toFav = favs.includes(d.edit); toSet = false; load(to); past = []; step_ = STEPS.some(([k]) => k === d.step) ? (d.step as Step) : 'pick'; }); keepDraft(); });
  }
  function goStep(k: Step) { if (empty && k !== 'pick') return; stopDemo(); build(() => { dir = STEPS.findIndex((s) => s[0] === k) >= at_ ? 1 : -1; step_ = k; config = false; picking = null; }); keepDraft(); }
  /** toque num timbre: carrega se preciso e entra na soma na ordem dos toques, não na ordem em que cada um baixou */
  let queue: Promise<void> = Promise.resolve();
  function sound(id: string) {
    if (!making || fetching.includes(id)) return; const run = making, has = !empty && preset.layers.some((l) => l.instrument === id);
    const go = () => { if (making !== run || step_ === 'start') return; const s = snap(); if (!has && !isBlank(s) && s.layers.length > 3) return; commit(toggleSound(s, id)); if (!has && !midi.connected) demo(); };
    if (has || !lib || (!fetching.length && lib.isReady([id]))) { go(); return; }
    fetching = [...fetching, id]; const got = lib.ensure([id]); got.catch(() => {}); // o erro é tratado na vez dele
    queue = queue.then(() => got).then(go).catch((e) => { loadError = e instanceof Error ? e.message : String(e); }).finally(() => { fetching = fetching.filter((x) => x !== id); });
  }
  function undo() { const p = past.at(-1); if (!p) return; const rest = past.slice(0, -1); void when(isBlank(p) ? [] : instOf(p), 'desfazer', () => { const s = sel; load(p); sel = Math.min(s, p.layers.length - 1); past = rest; if (empty) step_ = 'pick'; keepDraft(); }); }
  function leaveCreator() { if (!making) return; const p = byId(making.back) ?? presets[0]; keepDraft(); stopDemo(); void when(instOf(p), 'sair', () => build(() => { making = null; load(structuredClone($state.snapshot(p)) as Preset); past = []; })); }
  async function saveCreated() {
    if (!making || empty) return; stopDemo(); const id = making.edit && byId(making.edit) ? making.edit : crypto.randomUUID(), name = draftName.trim() || nameFor(snap()), s = snap();
    build(() => { making = null; past = []; commit({ ...s, id, name }); view = 'mine'; }); draft = null; saveDraft(null);
    if (toFav !== favs.includes(id)) toggleFav(); if (toSet) keepSet(addTo($state.snapshot(setl), id));
    clearTimeout(saveT); await flush();
  }
  /** comparar: enquanto segura, toca sem o que este passo acrescentou */
  const PEEK = { eq: ['eq', 'EQ'], fx: ['fx', 'efeitos'], room: ['space', 'reverb'] } as const;
  let peeking = $state(false); const peek = $derived(step_ in PEEK ? PEEK[step_ as keyof typeof PEEK] : null);
  function hold(on: boolean) { if (on === peeking || !peek) return; peeking = on; live(on ? without(snap(), peek[0]) : snap()); }
  /** toca um acorde curto, para ouvir sem o teclado por perto */
  let playing = $state(false), demoT: number[] = []; const CHORD = [48, 55, 60, 64, 67, 72];
  function stopDemo() { demoT.forEach(clearTimeout); demoT = []; if (playing) for (const n of CHORD) onMidi(new Uint8Array([0x80, n, 0]), performance.now()); playing = false; }
  function demo(vel = 84, gap = 130) { stopDemo(); if (engine?.suspended) void activate(); playing = true; CHORD.forEach((n, i) => demoT.push(window.setTimeout(() => onMidi(new Uint8Array([0x90, n, vel]), performance.now()), i * gap))); demoT.push(window.setTimeout(stopDemo, 2600)); }
  const setEq = (eq: LayerFx['eq']): Preset => edit({ fx: { ...snap().layers[cur].fx, eq } });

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
    if (view === 'mine' && !presets.some((p) => own(p.id))) view = 'all'; // o filtro some com o último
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

  function panic() { demoT.forEach(clearTimeout); demoT = []; playing = false; engine?.panic(); notes = []; padKey = null; padWait = null; frozen = false; down.clear(); held = false; }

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
    if (making) return;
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
  const FX: Record<FxKey, string> = { comp: 'Compressor', wah: 'Auto-Wah', drive: 'Drive', phaser: 'Phaser', chorus: 'Chorus', tape: 'Tape', tremolo: 'Tremolo', rotary: 'Rotary', pump: 'Pump' };
  const SENDS = [['delay', 'Delay'], ['reverb', 'Reverb']] as const;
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
  const pinAll = (p: Preset) => lib?.pin([...instOf(p), ...(making ? instOf(byId(making.back) ?? p) : []), ...(drums.keys || drumReady || drumming ? [drums.kit] : [])]);
  function hit(pad: number, vel: number) { if (engine?.suspended) activate(); engine?.hit(pad, vel); flash = { pad, v: vel / 127, n: flash.n + 1 }; lastNote = performance.now(); }
  /** a fita aparece nos presets de solo, sintetizador e guitarra */
  const showBend = $derived(preset.layers.some((l) => canBend(l.instrument) && !['Pads', 'Strings'].includes(INSTRUMENTS[l.instrument].group)));

  const bending = $derived(showBend && !making && !over && (tab === 'presets' || tab === 'layers'));

  /** família de um preset: a do primeiro som */
  const famOf = (p: Preset) => INSTRUMENTS[p.layers[0].instrument]?.group ?? 'Pianos';
  let view = $state<(typeof GROUPS)[number] | 'all' | 'favs' | 'set' | 'mine'>('all');
  const shownPresets = $derived(view === 'mine' ? presets.filter((p) => own(p.id)) : view === 'favs' ? presets.filter((p) => favs.includes(p.id)) : view === 'all' || view === 'set' ? presets : presets.filter((p) => famOf(p) === view)), families = $derived(GROUPS.filter((g) => presets.some((p) => famOf(p) === g)));
  const ALL = [['presets', 'Sons'], ['layers', 'Misturar'], ['fx', 'Efeitos'], ['arp', 'Arpejo'], ['pads', 'Pads'], ['drums', 'Bateria']] as const;
  /** tela simples: só o que se usa sempre. "Mais" mostra tudo e fica guardado */
  /** o que a área central mostra: a aba, ou o passo do criador */
  const screen = $derived(!making ? tab : step_ === 'mix' ? 'layers' : step_);
  const TABS = $derived(settings.full ? ALL : ALL.filter(([k]) => k !== 'fx' && k !== 'arp'));
  function toggleFull() { setSetting('full', !settings.full); if (!settings.full && (tab === 'fx' || tab === 'arp')) openTab('presets'); if (!settings.full) tuning = null; }

  /** Abrir uma tela inteira de uma vez segurava a nota tocada naquele instante em celular lento.
      Ela é montada em fatias: entre uma e outra o navegador pinta e entrega as notas MIDI. */
  const WHOLE = 99; let slice = $state(WHOLE), sliceId = 0;
  function build(change: () => void) {
    const id = ++sliceId; slice = 0; change();
    const next = () => { if (id !== sliceId) return; slice++; if (slice > 12) { slice = WHOLE; return; } requestAnimationFrame(() => setTimeout(next)); };
    requestAnimationFrame(() => setTimeout(next));
  }

  /** ajuda: com ela ligada, tocar num controle explica em vez de acionar */
  let helping = $state(false), tip = $state<{ name: string; text: string } | null>(null), tipEl: Element | null = null;
  function mark(el: Element | null) { tipEl?.removeAttribute('data-tip'); tipEl = el; el?.setAttribute('data-tip', ''); }
  function helpTap(e: Event) {
    const t = e.target as Element; if (!helping || t.closest('[data-ajuda]')) return; e.preventDefault(); e.stopPropagation();
    if (e.type !== 'pointerdown') return; const x = explain(t); mark(x?.el ?? null); tip = x ? { name: x.name, text: x.text } : { name: 'Ajuda', text: 'Este não tem explicação. Toque em outro controle.' };
  }
  function toggleHelp() { helping = !helping; tip = null; mark(null); }
  /** sentido do movimento: a tela e o nome entram do lado para onde você foi */
  let mainEl: HTMLDivElement;
  /** só mexe na rolagem se a tela rolou: escrever nela à toa obriga o navegador a calcular a tela inteira duas vezes */
  let rolled = false;
  $effect(() => { void tab; void config; void picking; void tuning; void view; void step_; if (rolled) { rolled = false; mainEl.scrollTop = 0; } });
  let dir = $state(1), nameDir = $state(1);
  function openTab(k: typeof tab) { const at = (x: string) => ALL.findIndex((t) => t[0] === x); build(() => { dir = at(k) >= at(tab) ? 1 : -1; tab = k; config = false; picking = tuning = null; }); if (k === 'drums') setTimeout(() => void loadKit(), 80); /* a tela primeiro, o kit logo depois */ }

  let taps: number[] = [];
  function tap() {
    const t = performance.now(); taps = taps.filter((x) => t - x < 3000).concat(t).slice(-6);
    if (taps.length > 2) commit({ ...snap(), bpm: Math.round(60000 / ((t - taps[0]) / (taps.length - 1))) });
  }

  let keyBend = false, ribbon = $state<Bend | null>(null);
  /** seta do computador: pela fita, que puxa a nota aos poucos e mostra o movimento */
  const pull = (x: number) => (ribbon ? ribbon.pull(x) : bend(x));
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

  const applySus = () => engine?.setAutoSustain(settings.sus ? SUS_SEC[settings.susLen] : 0);
  function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
    settings[k] = v;
    saveSettings($state.snapshot(settings));
    if (k === 'out' || k === 'aux') engine?.setOut(settings.out, settings.aux);
    if (k === 'mono') engine?.setMono(v as boolean);
    if (k === 'band') engine?.setBand(v as boolean);
    if (k === 'sus' || k === 'susLen') applySus();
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
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && showBend && !e.repeat && !(e.target instanceof HTMLElement && e.target.closest('input, select, [role=slider]'))) { e.preventDefault(); pull(e.key === 'ArrowUp' ? 1 : -1); keyBend = true; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing && presets.length > 1 && !(e.target instanceof HTMLInputElement)) {
        go(e.key === 'ArrowRight' ? 1 : -1);
      }
      if (!typing && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !drumming) { if (e.key.toLowerCase() === 'f') freeze(); else if (e.key.toLowerCase() === 'g') void record(); else if (e.key.toLowerCase() === 's') setSetting('sus', !settings.sus); }
    };
    const offKey = (e: KeyboardEvent) => { if (keyBend && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { keyBend = false; pull(0); } };
    addEventListener('keyup', offKey);
    const onVis = () => { if (document.visibilityState === 'visible' && !needsTap) requestWake(); };
    addEventListener('keydown', onKey);
    // o navegador exige um primeiro gesto para liberar som: qualquer toque ou tecla serve
    const wakeUp = () => { if (needsTap) activate(); };
    for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(t, wakeUp, true);
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (engine) { const block = engine.blockMs(); lat = { midi: Math.max(0.1, engine.midiMs - block / 4), out: engine.outputMs(), block }; } /* a espera pelo bloco já está na saída */ if (recAt) recSecs = Math.floor((Date.now() - recAt) / 1000); }, 1000);
    (async () => {
      engine = await AudioEngine.create({ lowLatency: settings.lowLatency, quality });
      engine.onNotes((n) => (notes = n));
      engine.setPrecise(settings.precise); engine.setMono(settings.mono); engine.setOut(settings.out, settings.aux); engine.setBand(settings.band); applySus();
      // aparelho que falha com o buffer mínimo: o motor já reduz vozes na hora; o buffer seguro vale na próxima abertura
      engine.dropoutCb = () => { if (document.visibilityState === 'visible' && watch.add(performance.now()) && opened && settings.lowLatency) { failed = true; setSetting('lowLatency', false); } };
      needsTap = engine.suspended;
      engine.ctx.addEventListener('statechange', () => { needsTap = engine!.suspended; });
      requestWake();
      navigator.storage?.persist?.().catch(() => {});
      await seed();
      const last = await store.getLast();
      preset = validatePreset($state.snapshot(presets.find((p) => p.id === last.id) ?? presets[0]));
      engine.setPreset(snap());
      connectMidi();
      await loadSounds(); watch.ready(performance.now());
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) removeEventListener(t, wakeUp, true); removeEventListener('keydown', onKey); removeEventListener('keyup', offKey); document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  });

  const total = $derived(lat.out && lat.midi + lat.out), slow = $derived(windows && (lat.block > 6 || total > 30)), ms = (x: number) => x.toFixed(x < 10 ? 1 : 0).replace('.', ',');
</script>

{#snippet knob(label: string, value: number, make: (x: number) => Preset, def = 0, fmt = pct, min = 0, max = 1)}
  <Knob {label} {value} {def} {fmt} {min} {max} oninput={(x) => live(make(x))} onchange={(x) => commit(make(x))} />
{/snippet}
{#snippet bar(label: string, value: number, def: number, set: (v: number) => void, min = 0, max = 1, fmt = pct, pic = '')}
  <Slab row pic={pic} {label} {value} {def} {min} {max} {fmt} oninput={set} onchange={set} />
{/snippet}
{#snippet who()}
        {#if preset.layers.length > 1}<div class="who" role="group" aria-label="Camada em edição">{#each preset.layers as l, i (l.id)}<button type="button" class="tecla" aria-pressed={i === cur} style="--k:{LAYER_COLORS[i % 4]};--kt:{i % 4 < 2 ? 'var(--paper)' : 'var(--ink)'}" onclick={() => (sel = i)}>{INSTRUMENTS[l.instrument]?.name}</button>{/each}</div>{/if}
{/snippet}
{#snippet arpedal()}
        <Pedal name="Arpeggiator" pulse={(60 / preset.bpm) * BEATS[a.rate]} on={a.on} ontoggle={(on) => commit({ ...snap(), arp: { ...snap().arp, on } })}>
          <div class="opt"><span>Mode</span><Seg label="Modo do arpejador" options={MODES} value={a.mode} onchange={(mode) => commit({ ...snap(), arp: { ...snap().arp, mode } })} /></div>
          <div class="opt"><span>Rate</span><Seg label="Ritmo do arpejador" options={BEAT} value={a.rate} onchange={(rate) => commit({ ...snap(), arp: { ...snap().arp, rate } })} /></div>
          <div class="opt"><span>Octaves</span><Seg label="Oitavas do arpejador" options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} value={`${a.octaves}`} onchange={(o) => commit({ ...snap(), arp: { ...snap().arp, octaves: +o } })} /></div>
          <div class="opt"><span>Hold</span><Seg label="Hold do arpejador" options={[['off', 'Off'], ['on', 'On']]} value={a.hold ? 'on' : 'off'} onchange={(h) => commit({ ...snap(), arp: { ...snap().arp, hold: h === 'on' } })} /></div>
          {@render knob('Gate', a.gate, (gate) => ({ ...snap(), arp: { ...snap().arp, gate } }), 0.6)}{@render knob('Swing', a.swing, (swing) => ({ ...snap(), arp: { ...snap().arp, swing } }))}{@render tempo()}
        </Pedal>
{/snippet}
{#snippet tempo()}
  <div class="bpm"><Stepper label="BPM" value={preset.bpm} min={40} max={220} fmt={(v) => `${v}`} onchange={(bpm) => commit({ ...snap(), bpm })} /><button type="button" class="tecla soft" data-nodrag onclick={tap}>Tap tempo</button></div>
{/snippet}
{#snippet toggle(label: string, help: string, on: boolean, set: (v: boolean) => void)}
  <label class="tg"><span>{label}<small>{help}</small></span><input type="checkbox" role="switch" aria-label={label} checked={on} onchange={(e) => set(e.currentTarget.checked)} /></label>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions a11y_click_events_have_key_events -->
<main onpointerdowncapture={helpTap} onclickcapture={helpTap} class={['app', { over, deck, tuning: tuning !== null, tudo: settings.full, puxa: bending, ajudando: helping, comchip: padKey !== null, criando: making }]} data-tab={making ? 'criar' : tab}>
  <header>
    <div class="bar">
      <div class="info">
        {#if midi.blocked}<button type="button" class="tecla status off" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
        {:else}<span class={['status', { off: !midi.connected }]} data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
        <span class={['lat', { oculto: !settings.full }]} data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
        {#if loadError}<span class="err" role="alert">{loadError} <button type="button" onclick={loadSounds}>Tentar de novo</button></span>
        {:else if progress < 1}<span class="load" data-testid="progress">Carregando som {Math.round(progress * 100)}%</span>{/if}
      </div>
      <span class="brand">Teklas</span>
      <div class="acts">
        {#if padKey !== null}<button type="button" class="tecla cheia chip" aria-label="Parar o pad em {NOTE[padKey]}" title="O pad contínuo está tocando. Toque para parar." onclick={() => padKey !== null && void padPress(padKey)}>Pad {NOTE[padKey]}<i></i></button>{/if}
        <button type="button" class="tecla round ajuda" data-ajuda aria-pressed={helping} aria-label="Ajuda" title="Ajuda: toque e depois toque num controle para saber o que ele faz" onclick={toggleHelp}><Icon name="help" bold /></button>
        <button type="button" class="tecla round" aria-pressed={config} aria-label="Ajustes" title="Ajustes" onclick={() => build(() => { config = !config; picking = tuning = null; })}><Icon name="gear" /></button>
        <button type="button" class="tecla cheia panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo" title="Corta na hora tudo o que está soando: nota presa, pad, Freeze">Pânico</button>
      </div>
    </div>
    <div class={['hero', { extra }]}>
      <Strings {notes} light={quality === 'leve'} />
      <button type="button" class="tecla round prev" aria-label="Preset anterior" disabled={inSet && setl.pos === 0} onclick={() => go(-1)}><Icon name="left" bold /></button>
      <button type="button" class="tecla round next" aria-label="Próximo preset" disabled={inSet && !nextUp} onclick={() => go(1)}><Icon name="right" bold /></button>
      <div class="name">{#key preset.id}<i class="mark"><Glyph group={famOf(preset)} play live={held && quality === 'alta'} /></i><div style="--d:{nameDir}"><h1 data-testid="preset-name">{making ? step_ === 'start' ? 'Novo preset' : draftName || nameFor(preset) || 'Novo preset' : preset.name}</h1>{#if making}{#if at_ >= 0}<small>{making.edit ? 'Editando' : 'Criando'}, passo {at_ + 1} de {STEPS.length}</small>{/if}{:else if inSet}<small data-testid="next-up">{setl.pos + 1} de {setl.ids.length}{nextUp ? `, a seguir ${nextUp}` : ''}</small>{/if}</div>{/key}
        {#if chord}<output class={['chord', { held }]} data-testid="chord" aria-label="Acorde">{#key chord}<span>{chord}</span>{/key}</output>{/if}</div>
      <button type="button" class={['tecla round fav', { on: favs.includes(preset.id) }]} aria-pressed={favs.includes(preset.id)} aria-label="Favorito" onclick={toggleFav}><Icon name="star" /></button>
      <button type="button" class="tecla round dots" aria-expanded={extra} aria-label="Transpose e salvar" onclick={() => (extra = !extra)}><Icon name="more" /></button>
      <div class="globals">
        <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
        {#if changed}<button type="button" class="tecla" onclick={restore}>Voltar ao original</button>{/if}
        {#if naming}
          <form onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
            <!-- svelte-ignore a11y_autofocus -->
            <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" /><button type="submit" class="tecla">Salvar</button><button type="button" class="tecla" aria-label="Cancelar" onclick={() => (naming = false)}><Icon name="x" /></button>
          </form>
        {:else}<button type="button" class="tecla" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>{/if}
      </div>
      <div class="vu"><Vu read={() => engine?.level() ?? 0} wake={`${wake} ${padKey} ${flash.n}`} /></div>
      <i class={['prog', { done: progress >= 1 }]} style="--p:{progress}"></i>
    </div>
    {#if ios || !hasMidi}<div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>{/if}
    {#if needsTap}<button type="button" class="tecla tap" data-testid="tap" onclick={activate}>Toque na tela uma vez para ligar o som</button>{/if}
    {#if helping}<aside class="dica" data-ajuda aria-live="polite">{#key tip}<div><b>{tip?.name ?? 'Ajuda ligada'}</b><p>{tip?.text ?? 'Toque em qualquer botão ou controle para saber o que ele faz. Nada muda no som.'}</p></div>{/key}<button type="button" class="tecla cheia" onclick={toggleHelp}>Entendi</button></aside>{/if}
  </header>

  {#if making}<nav class="tabs" aria-label="Passos">
    <div class="trilho" style="--n:{STEPS.length};--i:{Math.max(0, at_)}"><i class={{ fora: over || at_ < 0 }}></i>
      {#each STEPS as [k, label, pic] (k)}<button type="button" aria-pressed={!over && step_ === k} aria-label="Passo {label}" disabled={at_ < 0 || (empty && k !== 'pick')} onclick={() => goStep(k)}><Icon name={pic} /><span>{label}</span></button>{/each}
    </div>
    <button type="button" class="mais" aria-label="Sair do criador" onclick={leaveCreator}><Icon name="x" bold /><span>Sair</span></button>
  </nav>{:else}<nav class="tabs" aria-label="Seções">
    <div class="trilho" style="--n:{TABS.length};--i:{TABS.findIndex(([k]) => k === tab)}"><i class={{ fora: over }}></i>
      {#each TABS as [k, label] (k)}<button type="button" aria-pressed={!over && tab === k} onclick={() => openTab(k)}><Icon name={k} /><span>{label}</span></button>{/each}
    </div>
    <button type="button" class="mais" aria-expanded={settings.full} onclick={toggleFull}><Icon name={settings.full ? 'less' : 'plus'} bold /><span>{settings.full ? 'Menos' : 'Mais'}</span></button>
  </nav>{/if}

  <div class="main" bind:this={mainEl} onscroll={() => (rolled = true)} style="--d:{dir}">
    {#if picking !== null}
      <section class="picker" aria-label="Escolher som">
        <header class="head"><h2>Escolha o som {picking + 1}</h2><button type="button" class="tecla round" aria-label="Fechar" onclick={() => build(() => (picking = null))}><Icon name="x" /></button></header>
        {#each GROUPS.slice(0, slice * 2) as g (g)}
          <div class="fam"><h3><i><Glyph group={g} /></i>{g}</h3><div>{#each Object.entries(INSTRUMENTS).filter(([, x]) => x.group === g) as [id, x] (id)}<button type="button" class="tecla" aria-pressed={preset.layers[picking]?.instrument === id} onclick={() => pick(picking!, id)}>{x.name}</button>{/each}</div></div>
        {/each}
      </section>
    {:else if tuning !== null}
      <Panel {slice} {preset} {panel} slot={tuning} show={(id) => short(PARAM[id], PARAM[id].get(preset))} onchange={setPanel} ondone={() => build(() => (tuning = null))} />
    {:else if config}
      <section class="ajustes" aria-label="Ajustes">
        <header class="head"><h2>Ajustes</h2><button type="button" class="tecla round" aria-label="Fechar" onclick={() => build(() => (config = false))}><Icon name="x" /></button></header>
        <div>
          <h3>Som</h3>
          <div class="group">
            <div class="saida"><span>Por onde o som sai</span><Seg label="Por onde o som sai" options={[['line', 'Interface ou caixa'], ['aux', 'Cabo no teclado']]} value={settings.out} onchange={(v) => setSetting('out', v)} />
              {#if settings.out === 'aux'}<small>Para o cabo P2 do computador na entrada AUX do teclado. Baixa o nível e tira o grave profundo, que estouram essa entrada e as caixas dele.</small>
                <div class="nivel">{@render bar('Nível no cabo', settings.aux, AUX_DEF, (v) => setSetting('aux', v))}<button type="button" class="tecla soft" onclick={() => (playing ? stopDemo() : demo(118, 0))}>{playing ? 'Parar' : 'Tocar um acorde forte'}</button></div>
                <small>Deixe o volume do Windows em 50%. Toque o acorde forte: se estourar, baixe o nível aqui. O volume final fica no botão do teclado.</small>{/if}
            </div>
            {@render toggle('Saída mono', 'Ligue se o som vai para uma caixa só ou por um cabo mono.', settings.mono, (v) => setSetting('mono', v))}
            {@render toggle('Com banda', 'Tira o grave que briga com o baixo e o bumbo. É o mesmo botão Banda do painel.', settings.band, (v) => setSetting('band', v))}
            <div class="saida sus">{@render toggle('Sustain automático', 'Para tocar sem pedal: ao soltar a tecla, a nota some devagar. É o botão Sustain do painel.', settings.sus, (v) => setSetting('sus', v))}
              {#if settings.sus}<Seg label="Duração do sustain" options={[['curto', 'Curto'], ['medio', 'Médio'], ['longo', 'Longo']]} value={settings.susLen} onchange={(v) => setSetting('susLen', v)} /><small>Vale para pianos, cordas, pads, guitarras, sopros e sinos. Órgão, baixo, solo e bateria continuam parando na hora. O pedal, se houver, funciona junto.</small>{/if}
            </div>
            {@render toggle('Atraso mínimo', failed ? 'O som falhou três vezes em um minuto. Ao reabrir, entra o modo mais seguro.' : 'O som responde o mais rápido que o aparelho consegue. Desligue só se ouvir estalos.', settings.lowLatency, (v) => { failed = false; setSetting('lowLatency', v); })}
            {#if settings.lowLatency !== opened}<button type="button" onclick={() => location.reload()}><span>Reabrir agora<small>A mudança no atraso vale ao reabrir.</small></span></button>{/if}
            {#if settings.full}{@render toggle('Tempo preciso', 'Ritmo exato do toque em troca de 2,7 ms fixos a mais.', settings.precise, (v) => setSetting('precise', v))}{/if}
            <label class="tg"><span>Samples<small>{offline >= 1 ? 'Todos os sons salvos. Funciona sem internet.' : `Salvando os sons para uso sem internet: ${Math.floor(offline * 100)}%`}</small></span><select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}><option value="auto">Automático ({quality === 'alta' ? 'completo' : 'leve'})</option><option value="alta">Completo</option><option value="leve">Leve</option></select></label>
          </div>
          {#if lat.out}<p data-testid="atraso">Atraso agora: {ms(total)} ms. {ms(lat.midi)} do aplicativo, {ms(lat.block)} do bloco do driver, {ms(Math.max(0, lat.out - lat.block))} do {windows ? 'Windows e da placa de som' : 'sistema e da placa de som'}.{opened ? '' : ' O Atraso mínimo estava desligado quando o app abriu.'}</p>{/if}
          {#if slow}<details class="group"><summary>Como diminuir o atraso no Windows</summary><ol>
            <li>Notebook na tomada, com o modo de energia em Melhor desempenho.</li>
            <li>Configurações, Sistema, Som, clique na saída em uso: em Aprimoramentos de áudio, escolha Desativado. Feche também o programa de efeitos de som do notebook (DTS, Dolby ou parecido).</li>
            <li>Feche e abra o Teklas e veja o número acima. O total acompanha o bloco: se ele continuar em 10 ms, siga para a troca do driver.</li>
            <li>Gerenciador de Dispositivos, Controladores de som: clique com o botão direito no áudio (Realtek), Atualizar driver, Procurar drivers no meu computador, Permitir que eu escolha. Marque Dispositivo de High Definition Audio e reinicie.</li>
            <li>Se algo piorar, volte pelo mesmo caminho e escolha Realtek.</li></ol></details>{/if}
        </div>
        <div>
          <h3>Seus dados</h3>
          <div class="group">
            <button type="button" onclick={exportAll}><span>Exportar backup<small>Presets, repertório, favoritos e ajustes num arquivo.</small></span></button>
            <label class="file"><span>Importar backup<small>Um preset do arquivo substitui o de mesma origem.</small></span><input type="file" accept=".json,application/json" onchange={(e) => importAll(e.currentTarget.files?.[0])} /></label>
            {#if changed}<button type="button" onclick={restore}><span>Desfazer as mudanças em {preset.name}</span></button>{/if}
            {#if presets.length > 1 && !making}<button type="button" class="del" onclick={() => { if (wiping) { config = false; void removePreset(); } wiping = !wiping; }} onblur={() => (wiping = false)}><span>{wiping ? `Toque de novo para excluir ${preset.name}` : `Excluir o preset ${preset.name}`}</span></button>{/if}
          </div>
          <p>Teclas do computador: setas trocam o preset, 1 a = ligam os pads, F congela, S liga o sustain, G grava, espaço silencia tudo.</p>
          <p>Pânico corta na hora tudo o que está soando: nota presa, pad contínuo ou Freeze. Não apaga nem muda nada.</p>
        </div>
      </section>
    {:else if making && step_ === 'start'}
      <section class="inicio" aria-label="Como começar">
        <h2>Como você quer começar?</h2>
        {#if draft}<p>Há um preset começado. Escolher "Do zero" ou "A partir de" apaga esse rascunho.</p>{/if}
        <div>
          {#if draft}<button type="button" class={['tecla cheia', { wait: waiting === 'criar' }]} onclick={() => draft && begin(draft)}><i><Icon name="edit" /></i><b>Continuar o que comecei</b><small>{draft.p.name || nameFor(draft.p)}</small></button>{/if}
          <button type="button" class="tecla" onclick={() => begin({ p: blank(), edit: '', step: 'pick' })}><i><Icon name="plus" /></i><b>Do zero</b><small>Escolha os timbres, um a um</small></button>
          <button type="button" class="tecla" onclick={() => begin({ p: copyOf(snap()), edit: '', step: 'pick' })}><i><Glyph group={famOf(preset)} /></i><b>A partir de {preset.name}</b><small>Uma cópia para mudar à vontade. O original fica como está</small></button>
        </div>
      </section>
    {:else if screen === 'pick'}<Timbres {preset} {slice} {hits} loading={fetching} ontoggle={sound} ondrop={(i) => commit(dropSound(snap(), i))} />
    {:else if screen === 'eq'}
      <section class="fx" aria-label="Equalizador">
        <div class="topo">{@render who()}
        <div class="sets" role="group" aria-label="Pontos de partida">{#each EQ_SETS as s (s.name)}<button type="button" class="tecla" aria-pressed={JSON.stringify(tidyEq(s.eq, s.eq)) === JSON.stringify(fx.eq)} onclick={() => commit(setEq({ ...s.eq }))}>{s.name}</button>{/each}</div></div>
        {#if slice > 0}<EqCurve eq={fx.eq} name={INSTRUMENTS[preset.layers[cur].instrument]?.name ?? ''} spectrum={(o) => engine?.spectrum(o) ?? 1} {wake} oninput={(e) => live(setEq(e))} onchange={(e) => commit(setEq(e))} />{/if}
      </section>
    {:else if screen === 'room'}<Ambiente {preset} {slice} delays={DELAYS} {tempo} oninput={live} onchange={commit} />
    {:else if screen === 'save'}<Salvar {preset} bind:name={draftName} bind:fav={toFav} bind:set={toSet} fxNames={FX} rooms={ROOMS} curves={CURVES} onsave={saveCreated} oninput={live} onchange={commit} />
    {:else if screen === 'presets'}
      <section class="presets" aria-label="Presets">
        <div class="fams" role="group" aria-label="Família">
          <button type="button" class="tecla" aria-pressed={view === 'all'} onclick={() => build(() => (view = 'all'))}>Todos</button>
          <button type="button" class="tecla" aria-pressed={view === 'favs'} onclick={() => (view = 'favs')}>Favoritos</button>
          <button type="button" class="tecla" aria-pressed={view === 'set'} onclick={() => { view = 'set'; adding = false; }}>Repertório</button>
          {#if presets.some((p) => own(p.id))}<button type="button" class="tecla" aria-pressed={view === 'mine'} onclick={() => build(() => (view = 'mine'))}>Meus</button>{/if}
          {#each families as g (g)}<button type="button" class="tecla" aria-pressed={view === g} onclick={() => build(() => (view = view === g ? 'all' : g))}>{g}</button>{/each}
        </div>
        {#if view === 'set'}
          <div class="setbar">
            {#if adding}<p>Toque nos presets na ordem do culto.</p><button type="button" class="tecla cheia go" onclick={() => (adding = false)}>Pronto</button>
            {:else}<p>{setl.ids.length ? 'As setas do topo seguem esta ordem. Arraste pela alça para mudar.' : 'Monte aqui a ordem do culto e passe de um som para o outro com um toque.'}</p><button type="button" class="tecla cheia go" onclick={() => (adding = true)}>Adicionar presets</button>{#if setl.ids.length}<button type="button" class="tecla soft" onclick={() => { if (wiping) keepSet(emptySet()); wiping = !wiping; }} onblur={() => (wiping = false)}>{wiping ? 'Apagar a lista?' : 'Limpar'}</button>{/if}{/if}
          </div>
        {/if}
        {#if view === 'favs' && !shownPresets.length}<p class="none">Toque na estrela ao lado do nome do preset para guardá-lo aqui.</p>{/if}
        {#if view === 'set' && !adding}
          <div class="list">{#each rows as { p, i, k } (k)}
            <div class={['row', { cur: setl.pos === i, wait: waiting === p.id && setl.pos !== i }]} animate:flip={{ duration: 220 }} data-drop="set:{i}" {@attach drag(() => ({ id: `${i}`, group: 'set', ondrop: (to) => keepSet(moveTo($state.snapshot(setl), i, +to)) }))}>
              <span class="grip" data-grip><Icon name="grip" /></span><button type="button" class="play" aria-pressed={setl.pos === i} onclick={() => playSet(i)}><em>{i + 1}</em><b>{p.name}</b></button>
              <button type="button" class="mini" aria-label="Subir {p.name}" disabled={i === 0} onclick={() => keepSet(move($state.snapshot(setl), i, -1))}><Icon name="up" /></button><button type="button" class="mini" aria-label="Descer {p.name}" disabled={i === setl.ids.length - 1} onclick={() => keepSet(move($state.snapshot(setl), i, 1))}><Icon name="down" /></button><button type="button" class="mini" aria-label="Tirar {p.name} do repertório" onclick={() => keepSet(removeAt($state.snapshot(setl), i))}><Icon name="x" /></button>
            </div>
          {/each}</div>
        {:else}
          <div class="cards">{#if view === 'all' || view === 'mine'}<button type="button" class="tecla pre novo" onclick={() => openCreator()}><b>Criar preset</b><small>{draft ? 'Você tem um começado' : 'Monte o seu, do zero'}</small><i><Icon name="plus" bold /></i></button>{/if}{#each shownPresets.slice(0, slice * 6) as p (p.id)}{const meu = $derived(p.id === preset.id && own(p.id) && !adding)}
            <div class={['par', { meu }]}><button type="button" class={['tecla pre', { wait: waiting === p.id }]} aria-pressed={adding && view === 'set' ? setl.ids.includes(p.id) : p.id === preset.id} onclick={() => (adding && view === 'set' ? keepSet(addTo($state.snapshot(setl), p.id)) : choose(p))}><b>{p.name}</b><small>{p.layers.map((l) => INSTRUMENTS[l.instrument]?.name).join(' + ')}</small><i>{#if adding && view === 'set' && setl.ids.includes(p.id)}<em>{setl.ids.lastIndexOf(p.id) + 1}</em>{:else}<Glyph group={famOf(p)} play={p.id === preset.id} />{/if}</i></button>{#if meu}<button type="button" class="tecla edita" aria-label="Editar {p.name}" title="Abrir no criador de presets" onclick={() => openCreator(p.id)}><Icon name="edit" /></button>{/if}</div>
          {/each}</div>
        {/if}
      </section>
    {:else if screen === 'layers'}
      <section class="lay" aria-label="Layers">
        {#if slice > 0}<div class="how">
          <div role="group" aria-label="Como os sons tocam">
            <button type="button" class="tecla" aria-pressed={!preset.zones.length} onclick={() => preset.zones.length && commit(clearSplits(snap()))}><svg viewBox="0 0 60 26" aria-hidden="true"><rect x="0" y="1" width="60" height="7" rx="3.500" /><rect x="0" y="12" width="60" height="7" rx="3.500" class="b" /></svg><span>Juntos<small>Cada tecla toca todos os sons</small></span></button>
            <button type="button" class={['tecla', { wait: waiting === 'baixo' }]} aria-pressed={preset.zones.length > 0} onclick={divide}><svg viewBox="0 0 60 26" aria-hidden="true"><rect x="0" y="12" width="28" height="7" rx="3.500" class="b" /><rect x="32" y="1" width="28" height="7" rx="3.500" /></svg><span>Divididos<small>{preset.layers.length > 1 || preset.zones.length ? 'Um som em cada mão' : 'Põe um baixo na mão esquerda'}</small></span></button>
          </div>
          {#if preset.layers.length > 1}<SplitMap {preset} {noteName} onlive={(i, n) => live(moveCut(snap(), i, n))} onmove={(i, n) => commit(moveCut(snap(), i, n))} />{/if}
          <div class="cutbar"><p>{preset.zones.length ? 'Arraste a marca branca para mudar onde o teclado se divide.' : preset.layers.length > 1 ? `Os ${preset.layers.length} sons tocam ao mesmo tempo. Dose cada um no volume.` : 'Este preset tem um som só. Some outro abaixo, como piano com cordas.'}</p>
            <button type="button" class={['tecla soft', { on: learning }]} data-testid="split-learn" disabled={preset.zones.length >= 4 || (preset.zones.length > 0 && preset.layers.length > 3)} onclick={() => (learning = !learning)}>{learning ? 'Toque agora a tecla onde divide' : preset.zones.length ? 'Dividir mais uma vez' : 'Dividir tocando uma tecla'}</button></div>
        </div>{/if}
        <div class="layers">
        {#each preset.layers.slice(0, Math.max(0, slice - 1)) as l, i (l.id)}
          <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} note={waiting === `camada ${l.id}` ? 'Carregando o som novo' : zoneLabel(l)} {sides} hit={hits[i]} easy={!settings.full && !making} onpick={() => build(() => (picking = i))}
            onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
        {/each}
        {#if preset.layers.length < 4 && slice > preset.layers.length + 1}<div class="sum" role="group" aria-label="Somar um som"><h2>Somar um som</h2><div>{#each PARTNERS.filter((x) => !preset.layers.some((l) => l.instrument === x)).slice(0, 7) as x (x)}<button type="button" class={['tecla', { wait: waiting === `soma ${x}` }]} onclick={() => addSound(x)}><i><Glyph group={INSTRUMENTS[x].group} /></i>{INSTRUMENTS[x].name}</button>{/each}<button type="button" class="tecla" onclick={addLayer}><i><Icon name="plus" /></i>Ver todos</button></div></div>{/if}
        </div>
        {#if settings.full && !making}<div class="touch"><span>Força do toque</span><Seg label="Força do toque" options={CURVES} value={preset.velocityCurve} onchange={(v) => commit({ ...snap(), velocityCurve: v })} /></div>{/if}
      </section>
    {:else if screen === 'fx'}
      <section class="fx" aria-label="Effects">
        {@render who()}
        <div class="path">
          <div class="chain" role="group" aria-label="Efeitos, na ordem do sinal">{#each order as k (k)}<button type="button" class="tecla" aria-pressed={fx[k].on} aria-label="{FX[k]}: {fx[k].on ? 'desligar' : 'ligar'}" animate:flip={{ duration: 220 }} data-drop="fx:{k}" {@attach drag(() => ({ id: k, group: 'fx', ondrop: (to) => reFx(k, to as FxKey) }))} onclick={() => commit(withFx(k, { on: !fx[k].on }))}><span class="grip" data-grip><Icon name="grip" /></span>{FX[k]}</button>{/each}{#each making ? [] : SENDS as [k, name] (k)}<button type="button" class="tecla end" aria-pressed={sendOn(preset, k)} aria-label="{name}: {sendOn(preset, k) ? 'desligar' : 'ligar'}" onclick={() => commit(setSend(snap(), k, !sendOn(preset, k)))}>{name}</button>{/each}</div>
          <p>Toque para ligar. Arraste para mudar a ordem em que o som passa pelos efeitos.{#if fx.order} <button type="button" onclick={() => commit(edit({ fx: { ...snap().layers[cur].fx, order: undefined } }))}>Voltar à ordem original</button>{/if}</p>
        </div>
        <div class="rack">
          {#each order.filter((k) => fx[k].on).slice(0, Math.max(0, slice - 1)) as k (k)}<div class="cell" animate:flip={{ duration: 220 }}><Pedal name={FX[k]} act="Tirar {FX[k]}" pulse={pulse(k)} ontoggle={(on) => commit(withFx(k, { on }))} move={{ id: k, to: (to) => reFx(k, to as FxKey) }}>
            {#if k === 'comp'}{@render knob('Amount', fx.comp.amount, (amount) => withFx('comp', { amount }), D.comp.amount)}
            {:else if k === 'wah'}{@render knob('Sens', fx.wah.sens, (sens) => withFx('wah', { sens }), D.wah.sens)}{@render knob('Peak', fx.wah.peak, (peak) => withFx('wah', { peak }), D.wah.peak)}{@render knob('Mix', fx.wah.mix, (mix) => withFx('wah', { mix }), D.wah.mix)}
            {:else if k === 'drive'}{@render knob('Drive', fx.drive.drive, (drive) => withFx('drive', { drive }), D.drive.drive)}{@render knob('Tone', fx.drive.tone, (tone) => withFx('drive', { tone }), D.drive.tone)}{@render knob('Mix', fx.drive.mix, (mix) => withFx('drive', { mix }), 1)}
            {:else if k === 'phaser'}{@render knob('Rate', fx.phaser.rate, (rate) => withFx('phaser', { rate }), D.phaser.rate, (v) => Hz(0.05 * 100 ** v))}{@render knob('Depth', fx.phaser.depth, (depth) => withFx('phaser', { depth }), D.phaser.depth)}{@render knob('Feedback', fx.phaser.feedback, (feedback) => withFx('phaser', { feedback }), D.phaser.feedback)}{@render knob('Mix', fx.phaser.mix, (mix) => withFx('phaser', { mix }), D.phaser.mix)}
            {:else if k === 'chorus'}{@render knob('Rate', fx.chorus.rate, (rate) => withFx('chorus', { rate }), D.chorus.rate, (v) => Hz(0.1 * 40 ** v))}{@render knob('Depth', fx.chorus.depth, (depth) => withFx('chorus', { depth }), D.chorus.depth)}{@render knob('Mix', fx.chorus.mix, (mix) => withFx('chorus', { mix }), D.chorus.mix)}
            {:else if k === 'tape'}{@render knob('Wow', fx.tape.wow, (wow) => withFx('tape', { wow }), D.tape.wow)}{@render knob('Age', fx.tape.age, (age) => withFx('tape', { age }), D.tape.age)}
            {:else if k === 'tremolo'}{@render knob('Rate', fx.tremolo.rate, (rate) => withFx('tremolo', { rate }), D.tremolo.rate, (v) => Hz(0.5 * 24 ** v))}{@render knob('Depth', fx.tremolo.depth, (depth) => withFx('tremolo', { depth }), D.tremolo.depth)}{@render knob('Spread', fx.tremolo.spread, (spread) => withFx('tremolo', { spread }), 1)}
            {:else if k === 'rotary'}<div class="col"><Seg label="Velocidade da Rotary" options={[['slow', 'Slow'], ['fast', 'Fast']]} value={fx.rotary.fast ? 'fast' : 'slow'} onchange={(v) => commit(withFx('rotary', { fast: v === 'fast' }))} /></div>{@render knob('Mix', fx.rotary.mix, (mix) => withFx('rotary', { mix }), 1)}
            {:else}<div class="wide"><Seg label="Ritmo do Pump" options={BEAT.filter(([b]) => ['1/2', '1/4', '1/8', '1/16'].includes(b))} value={fx.pump.rate} onchange={(rate) => commit(withFx('pump', { rate }))} /></div>{@render knob('Amount', fx.pump.amount, (amount) => withFx('pump', { amount }), D.pump.amount)}{@render tempo()}{/if}
          </Pedal></div>{/each}
          {#if slice > 2 && !making}<Pedal name="Reverb" on={sendOn(preset, 'reverb')} act={sendOn(preset, 'reverb') ? 'Desligar o Reverb' : 'Ligar o Reverb'} ontoggle={(on) => commit(setSend(snap(), 'reverb', on))}>
            <div class="wide"><Seg label="Tipo de reverb" options={ROOMS} value={preset.reverb.type} onchange={(type) => commit({ ...snap(), reverb: { ...snap().reverb, type } })} /></div>
            {@render knob('Send', fx.reverb, (x) => waken('reverb', x), 0.4)}{@render knob('Decay', preset.reverb.decay, (decay) => ({ ...snap(), reverb: { ...snap().reverb, decay } }), 0.45, (v) => `${Reverb.seconds(preset.reverb.type, v).toFixed(1)} s`)}{@render knob('Pre-delay', preset.reverb.predelay, (predelay) => ({ ...snap(), reverb: { ...snap().reverb, predelay } }), 0.1, (v) => `${Math.round(1 + v * 200)} ms`)}
            {@render knob('Damp', preset.reverb.damp, (damp) => ({ ...snap(), reverb: { ...snap().reverb, damp } }), 0.4)}{@render knob('Low cut', preset.reverb.lowcut, (lowcut) => ({ ...snap(), reverb: { ...snap().reverb, lowcut } }), 0.4, (v) => Hz(40 * 16 ** v))}{@render knob('Mix', preset.reverb.mix, (mix) => ({ ...snap(), reverb: { ...snap().reverb, mix } }), 0.6)}
            <p class="tip">Vale só para o som das teclas. Pads e Bateria têm o Reverb deles.</p>
          </Pedal>{/if}
          {#if slice > 3 && !making}<Pedal name="Delay" on={sendOn(preset, 'delay')} act={sendOn(preset, 'delay') ? 'Desligar o Delay' : 'Ligar o Delay'} ontoggle={(on) => commit(setSend(snap(), 'delay', on))} pulse={fx.delay > 0 ? delaySecs(preset.delay.time, preset.bpm) : 0}>
            <div class="wide"><Seg label="Tempo do delay" options={DELAYS} value={preset.delay.time} onchange={(time) => commit({ ...snap(), delay: { ...snap().delay, time } })} /></div>
            {@render knob('Send', fx.delay, (x) => waken('delay', x))}{@render knob('Feedback', preset.delay.feedback, (feedback) => ({ ...snap(), delay: { ...snap().delay, feedback } }), 0.35)}{@render knob('Tone', preset.delay.tone, (tone) => ({ ...snap(), delay: { ...snap().delay, tone } }), 0.5)}{@render knob('Mix', preset.delay.mix, (mix) => ({ ...snap(), delay: { ...snap().delay, mix } }), 0.6)}{@render tempo()}
          </Pedal>{/if}
          {#if slice > 4}{#if !making}<Pedal name="EQ">{@render knob('Low', fx.eq.low, (low) => withFx('eq', { low }), 0, dB, -12, 12)}{@render knob('Mid', fx.eq.mid, (mid) => withFx('eq', { mid }), 0, dB, -12, 12)}{@render knob('High', fx.eq.high, (high) => withFx('eq', { high }), 0, dB, -12, 12)}</Pedal>{/if}
          <Pedal name={VA[preset.layers[cur].instrument] ? 'Synth' : 'Envelope'}>
            {#if VA[preset.layers[cur].instrument]}
              {@render knob('Cutoff', syn.cutoff, (cutoff) => withSyn({ cutoff }), 0, bip, -1, 1)}{@render knob('Resonance', syn.reso, (reso) => withSyn({ reso }), 0, bip, -1, 1)}
              {@render knob('Release', syn.release, (release) => withSyn({ release }), 0.5)}{@render knob('Glide', syn.glide, (glide) => withSyn({ glide }))}{@render knob('Vibrato', syn.vibrato, (vibrato) => withSyn({ vibrato }))}
            {/if}
            {@render knob('Attack', syn.attack, (attack) => withSyn({ attack }), 0, (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(1)} s`), 0, 3)}
          </Pedal>{/if}
          {#if slice > 5}{#if canBend(preset.layers[cur].instrument)}<Pedal name="Bend"><div class="col bendsel"><button type="button" class={['tecla soft', { on: preset.bend.keys }]} aria-pressed={preset.bend.keys} onclick={() => commit({ ...snap(), bend: { ...snap().bend, keys: !preset.bend.keys } })}>Teclas graves</button><button type="button" class={['tecla soft', { on: preset.bend.pedal }]} aria-pressed={preset.bend.pedal} onclick={() => commit({ ...snap(), bend: { ...snap().bend, pedal: !preset.bend.pedal } })}>Pedal sobe 1 tom</button></div></Pedal>{/if}
          <Pedal name="Master">{@render knob('Tone', preset.tone, (tone) => ({ ...snap(), tone }), 0, bip, -1, 1)}{@render knob('Glue', preset.comp, (comp) => ({ ...snap(), comp }), 0.4)}{@render knob('Volume', preset.masterVolume, (masterVolume) => ({ ...snap(), masterVolume }), 0.9)}</Pedal>{/if}
        </div>
        {#if making && slice > 6}{@render arpedal()}{/if}
      </section>
    {:else if screen === 'arp'}
      <section class="arp" aria-label="Arp">
        {@render arpedal()}
        {#if preset.layers.length > 1}<div class="group arpwho"><h2>Quais sons o arpejador toca</h2>{#each preset.layers as l, i (l.id)}{@render toggle(INSTRUMENTS[l.instrument]?.name ?? '', '', l.arp, (v) => setLayer(i, { ...l, arp: v }))}{/each}</div>{/if}
      </section>
    {:else if screen === 'pads'}
      <section class="deckp" aria-label="Pads">
        <div class="keys">{#if slice > 0}<Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} />{/if}</div>
        <div class="desk">{#if slice > 1}
          <div class="now"><span><b>{padKey === null ? 'Escolha um tom' : `Tocando em ${NOTE[padKey]}`}</b><small>{padWait !== null ? `Carregando ${NOTE[padWait]}` : padKey === null ? 'Toque um dos quadrados.' : 'Toque outro tom para mudar.'}</small></span><button type="button" class={['tecla', { cheia: padKey !== null }]} aria-label="Parar o pad" disabled={padKey === null} onclick={() => padKey !== null && void padPress(padKey)}>Parar</button></div>
          <div class="esc"><h2>Som</h2><Seg label="Som do pad" options={PAD_SOUNDS} value={pads.sound} onchange={padSound} /></div>
          {/if}{#if slice > 2}<div class="esc uso"><h2>Quando usar</h2><Seg label="Uso do pad" options={PAD_USES} value={pads.use} onchange={(u) => { pads.use = u; sendPad(); }} /></div>{/if}
          <div class="group mix">{#if slice > 3}
            {@render bar('Volume', pads.vol, 0.65, (v) => { pads.vol = v; sendPad(); }, 0, 1, pct, 'volume')}{@render bar('Reverb', pads.reverb, 0.2, (v) => { pads.reverb = v; sendPad(); }, 0, 1, pct, 'reverb')}
            {@render bar('High', pads.tone, 0, (v) => { pads.tone = v; sendPad(); }, -12, 12, dB, 'tone')}{@render bar('Fade', pads.fade, 3, (v) => { pads.fade = v; sendPad(); }, 0.5, 8, (v) => `${v.toFixed(1)} s`, 'fade')}
          {/if}</div>
        </div>
      </section>
    {:else}
      <section class={['deckd', { mixing, ok: drumReady }]} aria-label="Drums">
        <div class="hits" aria-busy={!drumReady}>{#if slice > 0}<Drums kit={drums.kit} {flash} onhit={hit} />{/if}</div>
        <div class="desk">
          <Pick label="Kit de bateria" note={drumReady ? "" : "Carregando o kit"} options={KITS.map((k) => [k, INSTRUMENTS[k].name.replace(' Kit', '')] as const)} value={drums.kit} onchange={(k) => { drums.kit = k; void loadKit(); }} />
          <div class="tgls"><button type="button" class={['tecla soft', { on: drums.keys }]} aria-pressed={drums.keys} title="A oitava mais grave do teclado vira bateria; o resto continua com o seu som" onclick={() => { drums.keys = !drums.keys; void loadKit(); }}>Tocar nas teclas</button><button type="button" class={['tecla soft vols', { on: mixing }]} aria-pressed={mixing} onclick={() => (mixing = !mixing)}>Volumes</button></div>
          <div class="group mix">
            {#if slice > 1}{@render bar('Kit', drums.vol, 0.8, (v) => { drums.vol = v; sendDrums(); }, 0, 1, pct, 'volume')}{@render bar('Reverb', drums.reverb, 0.15, (v) => { drums.reverb = v; sendDrums(); }, 0, 1, pct, 'reverb')}{/if}
            {#each (INSTRUMENTS[drums.kit]?.kit?.pads ?? []).slice(0, Math.max(0, slice - 2) * 4) as n, i (i)}{@render bar(n, levels[i], 1, (v) => setLevel(i, v))}{/each}
          </div>
        </div>
      </section>
    {/if}
  </div>

  {#if making && step_ !== 'start'}<footer class="passo">
    <button type="button" class="tecla ico" aria-label="Passo anterior" disabled={at_ < 1} onclick={() => goStep(STEPS[at_ - 1][0])}><Icon name="left" bold /></button>
    <button type="button" class={['tecla ouvir', { on: playing }]} aria-label={playing ? 'Parar' : 'Ouvir'} disabled={empty} onclick={() => (playing ? stopDemo() : demo())}><Icon name="play" /><span>{playing ? 'Parar' : 'Ouvir'}</span></button>
    {#if peek}<button type="button" class={['tecla segura', { on: peeking }]} title="Enquanto você segura, o som toca sem {peek[1]}" onpointerdown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(true); }} onpointerup={() => hold(false)} onpointercancel={() => hold(false)} oncontextmenu={(e) => e.preventDefault()} onkeydown={(e) => { if (e.key === 'Enter') hold(true); }} onkeyup={() => hold(false)} onblur={() => hold(false)}><span>Segure:</span> sem {peek[1]}</button>{/if}
    <button type="button" class="tecla ico desf" aria-label="Desfazer" title="Desfazer a última mudança" disabled={!past.length} onclick={undo}><Icon name="undo" /></button>
    {#if step_ === 'save'}<button type="button" class="tecla cheia prox" onclick={saveCreated}>{making.edit ? 'Salvar mudanças' : 'Salvar preset'}</button>
    {:else}<button type="button" class="tecla cheia prox" aria-label="Próximo passo: {STEPS[at_ + 1][1]}" disabled={empty} onclick={() => goStep(STEPS[at_ + 1][0])}>{STEPS[at_ + 1][1]}<Icon name="right" bold /></button>{/if}
  </footer>{/if}

  {#if !deck}{#if !making}<section class="live" aria-label="Ao vivo">
    {#if preset.layers.length > 1 && tuning === null}<div class={['mutes', { muitas: preset.layers.length > 2 }]}>{#each preset.layers as l, i (l.id)}<button type="button" class="tecla" aria-pressed={l.enabled} style="--k:{LAYER_COLORS[i % 4]};--kt:{i % 4 < 2 ? 'var(--paper)' : 'var(--ink)'}" aria-label="{INSTRUMENTS[l.instrument]?.name}: {l.enabled ? 'silenciar' : 'ligar'}" onclick={() => setLayer(i, { ...l, enabled: !l.enabled })}><i><Glyph group={INSTRUMENTS[l.instrument]?.group ?? 'Pianos'} live={held && l.enabled && quality === 'alta'} /></i><span>{INSTRUMENTS[l.instrument]?.name}</span></button>{/each}</div>{/if}
    <div class="slabs">
      {#each panel.map((id) => PARAM[id]) as x, i (i)}
        {#if tuning !== null}<button type="button" class="tecla slot" aria-pressed={tuning === i} aria-label="{i + 1}º controle: {x.label}" data-drop="slot:{i}" {@attach drag(() => ({ id: `${i}`, group: 'slot', ondrop: (to) => setPanel(assign(panel, +to, x.id), +to) }))} onclick={() => (tuning = i)}><Icon name="grip" /><b>{x.label}</b><em>{short(x, x.get(preset))}</em></button>
        {:else}<Slab pic={x.id} row={lying} label={x.label} delay={i * 40} min={x.min} max={x.max} def={home(x)} value={x.get(preset)} fmt={(v) => short(x, v)} oninput={(v) => live(x.set(snap(), v, orig))} onchange={(v) => commit(x.set(snap(), v, orig))} />{/if}
      {/each}
    </div>
    {#if tuning === null}<div class={['sw', { seis: settings.full }]}>
      <button type="button" class="tecla ice" aria-pressed={frozen} onclick={freeze}>Freeze</button>
      <button type="button" class="tecla" aria-pressed={settings.sus} title="Sustain automático: ao soltar a tecla, a nota some devagar, como com pedal" onclick={() => setSetting('sus', !settings.sus)}>Sustain</button>
      {#if settings.full}<button type="button" class="tecla arpa" aria-pressed={preset.arp.on} onclick={() => commit({ ...snap(), arp: { ...snap().arp, on: !preset.arp.on } })}>Arp</button>{/if}
      <button type="button" class="tecla" aria-pressed={settings.band} title="Tira o grave do seu som para não brigar com o baixo e o bumbo da banda" onclick={() => setSetting('band', !settings.band)}>Banda</button>
      {#if settings.full}<button type="button" class="tecla rec" aria-pressed={recAt > 0} aria-label={recAt ? 'Parar a gravação' : 'Gravar'} onclick={record}><i></i>{recAt ? clock(recSecs) : 'Gravar'}</button>
      <button type="button" class="tecla swap" aria-label="Trocar controles" title="Escolher quais controles ficam nos faders" onclick={() => build(() => { tuning = 0; config = false; picking = null; })}><Icon name="swap" /><span>Trocar</span></button>{/if}
    </div>{/if}
  </section>{/if}

  {#if bending}<section class="dobra"><Bend bind:this={ribbon} onbend={bend} onvib={(x) => engine?.sendMidi(vibMsg(x))} /></section>{/if}
  <section class="kbd"><Keyboard {notes} {preset} drums={drums.keys} onnote={(n, v) => { if (engine?.suspended) void activate(); onMidi(new Uint8Array([v ? 0x90 : 0x80, n, v]), performance.now()); }} /></section>{/if}
</main>

<style>
  /* ---- base: barra, faixa do som, abas, tela, painel ao vivo, dobrar a nota, teclado ---- */
  .app { height: 100dvh; display: grid; grid-template: 'top top top' auto 'tabs main live' minmax(0, 1fr) 'tabs dobra live' auto 'tabs kbd kbd' auto / 96px minmax(0, 1fr) 330px; gap: 12px 14px; overflow: hidden;
    padding: max(10px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); background: var(--bg); }
  .app > header { grid-area: top; display: grid; gap: 10px; } .warn, .tap, .dica { grid-column: 1 / -1; order: 2; } .tabs { grid-area: tabs; } .main { grid-area: main; } .live { grid-area: live; } .dobra { grid-area: dobra; height: 82px; } .kbd { grid-area: kbd; height: clamp(92px, 17dvh, 160px); }
  .bar { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px; min-height: 48px; padding-bottom: 4px; }
  .brand { font: 750 24px/1 var(--fd); font-stretch: 125%; color: var(--red); } .info { display: flex; align-items: center; gap: 14px; } .acts { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
  .status { display: flex; align-items: center; gap: 9px; white-space: nowrap; font-weight: 650; font-size: 16px; } .status::before { content: ''; flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--ok); } .status.off::before { background: var(--warn); } button.status { min-height: 44px; padding: 0 16px; }
  .lat, .load { color: var(--mut); font-size: 15px; font-variant-numeric: tabular-nums; white-space: nowrap; } .oculto { display: none; } .err { font-size: 15px; font-weight: 600; color: var(--red-2); } .err button { text-decoration: underline; font-weight: 700; min-height: 32px; }
  .round { flex: none; width: 48px; height: 44px; display: grid; place-items: center; } .panic { min-height: 44px; padding: 0 20px; }
  .chip { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; white-space: nowrap; animation: pop .24s var(--spring); } .chip i { width: 12px; height: 12px; background: var(--paper); border-radius: 2px; }
  @keyframes pop { from { transform: scale(.85); opacity: 0; } }

  .hero { position: relative; isolation: isolate; display: flex; align-items: center; gap: 10px; min-height: 84px; padding: 12px 16px; border-radius: var(--rp); background: var(--key); box-shadow: inset 0 0 0 1px var(--edge), 0 1px 2px var(--shade); } .hero > :global(.st) { z-index: -1; }
  .name { flex: 1; display: flex; align-items: center; gap: 14px; overflow: hidden; padding: 2px 4px; } .name > div { display: grid; padding: 0 8px 0 2px; background: var(--key); /* a corda não risca o nome */ animation: slip .26s var(--ease); } @keyframes slip { from { transform: translateX(calc(var(--d) * 36px)); opacity: 0; } }
  .mark { flex: none; width: 34px; height: 34px; color: var(--red); } h1 { margin: 0; font: 700 34px/1.1 var(--fd); font-stretch: 112%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .name small { font-size: 15.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chord { flex: none; margin-left: auto; min-width: 66px; padding: 7px 14px; border-radius: var(--rk); background: var(--rose); color: var(--red-2); font: 700 24px/1.1 var(--fd); text-align: center; opacity: .75; transition: opacity .3s; } .chord.held { opacity: 1; } .chord span { display: block; animation: pop .16s var(--ease); }
  .fav { --fill: none; } .fav.on { --fill: var(--red); --face: var(--key); --fg: var(--red); --rim: var(--edge); } .dots { display: none; }
  .globals { display: flex; align-items: center; gap: 10px; --sh: 46px; } .deck .globals { display: none; }
  .globals > button, .globals form button { min-height: 44px; padding: 0 16px; white-space: nowrap; } form { display: flex; gap: 8px; } form input { width: 190px; height: 46px; border: 0; border-radius: var(--rk); padding: 0 14px; background: var(--paper); box-shadow: inset 0 0 0 1px var(--mut); color: var(--ink); font-weight: 600; user-select: text; -webkit-user-select: text; }
  .vu { position: absolute; left: 24px; right: 24px; bottom: 6px; height: 3px; overflow: hidden; pointer-events: none; }
  .prog { position: absolute; left: 24px; right: 24px; top: 0; height: 3px; background: var(--red); transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s, opacity .4s; pointer-events: none; } .prog.done { opacity: 0; }
  .tap { --face: var(--red); --fg: var(--paper); --rim: transparent; --hov: var(--red-2); min-height: 54px; font-weight: 650; font-size: 18px; } .warn { padding: 12px 16px; border-radius: var(--rk); background: var(--rose); font-weight: 600; }
  .dica { display: flex; align-items: center; gap: 16px; padding: 12px 14px 14px 18px; border-radius: var(--rk-l); background: var(--wine); color: var(--paper); animation: enter .2s var(--ease); } .dica div { flex: 1; min-height: 46px; animation: pop .16s var(--ease); } .dica b { font: 700 18px/1.2 var(--fd); } .dica p { font-size: 16.5px; line-height: 1.3; } .dica button { min-height: 46px; padding: 0 18px; } .app :global([data-tip]) { outline: 3px solid var(--ink) !important; outline-offset: 2px; } .ajudando :is(.main, .live, .hero, .tabs, .dobra, .kbd) { cursor: help; }

  /* o marcador vinho corre até a aba escolhida */
  .tabs { --g: 4px; display: flex; flex-direction: column; gap: 8px; } .trilho { position: relative; flex: 0 1 calc(var(--n) * 92px); display: grid; grid-auto-rows: minmax(0, 1fr); gap: var(--g); min-height: 0; }
  .trilho i { position: absolute; inset: 0 0 auto; height: calc((100% - (var(--n) - 1) * var(--g)) / var(--n)); border-radius: var(--rk-l); background: var(--wine); transform: translateY(calc(var(--i) * (100% + var(--g)))); transition: transform .28s var(--ease), opacity .16s; } .trilho .fora { opacity: 0; }
  .tabs button { position: relative; display: grid; place-content: center; justify-items: center; gap: 5px; font-size: 14.5px; font-weight: 600; color: var(--mut); border-radius: var(--rk-l); transition: transform .14s var(--ease), color .2s; } .tabs button:active { transform: scale(.96); } .tabs button[aria-pressed='true'] { color: var(--paper); } .tabs :global(svg) { width: 25px; height: 25px; } .tabs .mais { height: 58px; flex: none; margin-top: auto; } .tabs .mais :global(svg) { width: 18px; height: 18px; }
  @media (hover: hover) and (pointer: fine) { .tabs button:hover:not([aria-pressed='true']) { color: var(--ink); } }

  .main { overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--well) transparent; } .main > section { padding-bottom: 6px; animation: enter .22s var(--ease); } @keyframes enter { from { transform: translateX(calc(var(--d, 0) * 22px)); opacity: 0; } }

  .live { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 14px; padding: 14px 14px 18px; border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); }
  .slabs { grid-row: 2; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; min-height: 0; } .mutes { display: flex; gap: 8px; } .mutes button { --on: var(--key); --ond: var(--press); --onfg: var(--ink); --rim: var(--edge) !important; flex: 1; display: flex; align-items: center; gap: 8px; min-height: 46px; padding: 0 10px; font-size: 14.5px; line-height: 1.1; text-align: left; } .mutes i { flex: none; width: 28px; height: 28px; padding: 6px; border-radius: var(--rs); background: var(--k); color: var(--kt); transition: background-color .16s; } .mutes button[aria-pressed='false'] { --face: transparent; color: var(--mut); } .mutes button[aria-pressed='false'] i { background: var(--well); color: var(--mut); } .mutes span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .muitas span { display: none; } .muitas button { justify-content: center; }
  .sw { grid-row: 3; display: flex; flex-wrap: wrap; gap: 11px 8px; } .sw button { flex: 1 1 auto; min-width: 44px; min-height: 48px; padding: 0 10px; font-size: 15.5px; display: flex; align-items: center; justify-content: center; gap: 8px; }
  .seis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; } .seis button { padding: 0 4px; } .rec i { width: 13px; height: 13px; border-radius: 50%; background: var(--red); } .rec[aria-pressed='true'] i { background: var(--paper); animation: blink 1s steps(2) infinite; } @keyframes blink { 50% { opacity: .2; } }
  .slot { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; height: 100%; touch-action: none; cursor: grab; border-radius: var(--rk-l); } .slot b { font: 650 14.5px/1.1 var(--f); } .slot em { font: 700 15px var(--fd); }
  .app[data-tab='pads'].deck .chip { display: none; }
  .tuning.app { grid-template: 'top top top' auto 'tabs main live' minmax(0, 1fr) / 96px minmax(0, 1fr) 330px; } .tuning .kbd { display: none; }
  .deck.app { grid-template: 'top top' auto 'tabs main' minmax(0, 1fr) / 96px minmax(0, 1fr); }

  /* ---- peças comuns ---- */
  h2 { font: 700 22px/1.2 var(--fd); } .soft, .go { min-height: 46px; padding: 0 18px; font-size: 16px; }
  .head { display: flex; align-items: center; justify-content: space-between; position: sticky; top: 0; z-index: 2; background: var(--bg); padding-bottom: 8px; }
  .group { border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--edge); overflow: hidden; } .main p { font-size: 16px; color: var(--mut); }
  .wait { animation: wait .7s ease-in-out infinite alternate; } @keyframes wait { to { opacity: .45; } }
  .tg, .group > button, .file { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; min-height: 60px; padding: 10px 16px; text-align: left; font-weight: 650; font-size: 16.5px; cursor: pointer; } .group > * + :is(.tg, button, .file) { border-top: 1px solid var(--line); } .group > button:active, .file:active { background: var(--well); } .tg span, .group > button span, .file span { flex: 1; } .group small { display: block; color: var(--mut); font-weight: 500; font-size: 15px; line-height: 1.3; } .group small:empty { display: none; }
  .sus > :global(.tg) { padding: 0; min-height: 44px; }
  .saida { display: grid; gap: 10px; padding: 14px 16px; font-weight: 650; font-size: 16.5px; } .nivel { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 10px 16px; } details.group summary { min-height: 52px; padding: 14px 16px; font-weight: 650; cursor: pointer; } details.group ol { margin: 0; padding: 0 16px 14px 36px; display: grid; gap: 9px; color: var(--mut); font-size: 15.5px; line-height: 1.4; }
  .group select { height: 44px; border: 0; border-radius: var(--rk); padding: 0 12px; background: var(--key); box-shadow: inset 0 0 0 1px var(--edge); font-weight: 600; } .file { position: relative; } .file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; } .del { color: var(--red-2); }

  /* ---- sons e repertório ---- */
  .presets { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-content: start; } .fams { display: flex; flex-wrap: wrap; gap: 11px 7px; } .fams button { flex: none; min-height: 42px; padding: 0 15px; font-size: 15.5px; white-space: nowrap; --on: var(--wine); --ond: var(--ink); }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(236px, 1fr)); gap: 14px 10px; }
  .pre { display: grid; grid-template: 'i b' auto 'i s' auto / 52px minmax(0, 1fr); align-content: center; column-gap: 13px; min-height: 78px; padding: 10px 14px 10px 11px; border-radius: var(--rk-l); text-align: left; animation: nasce .2s var(--ease); } @keyframes nasce { from { opacity: 0; } }
  .pre b { grid-area: b; font: 650 18px/1.2 var(--fd); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pre small { grid-area: s; line-height: 1.2; color: var(--mut); font-size: 14.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pre i { grid-area: i; align-self: center; width: 52px; height: 52px; padding: 11px; border-radius: var(--rk-l); background: var(--tile); color: var(--wine); } .pre em { font: 700 24px/30px var(--fd); display: block; text-align: center; }
  .pre[aria-pressed='true'] small { color: var(--paper); } .pre[aria-pressed='true'] i { background: var(--paper); color: var(--red); }
  .setbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; } .setbar p { flex: 1 1 260px; } .none { padding: 24px 4px; } .list { display: grid; gap: 9px; }
  .row { display: flex; align-items: center; gap: 4px; min-height: 60px; padding: 0 8px 0 0; border-radius: var(--rk-l); background: var(--key); box-shadow: inset 0 0 0 1px var(--edge); } :global(.row.ghost), :global(.chain .ghost) { background: var(--key); } .grip { flex: none; width: 42px; align-self: stretch; display: grid; place-items: center; touch-action: none; cursor: grab; } .play { flex: 1; display: flex; align-items: center; gap: 12px; min-height: 60px; text-align: left; } .play em { width: 38px; height: 38px; border-radius: var(--rk); background: var(--tile); color: var(--wine); font: 700 17px/38px var(--fd); text-align: center; } .play b { font: 650 18px/1.2 var(--fd); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .mini { width: 44px; height: 44px; border-radius: 10px; display: grid; place-items: center; } .mini :global(svg) { width: 19px; height: 19px; } .mini:active { background: var(--well); } .mini:disabled { opacity: .25; } .row.cur { background: var(--red); color: var(--paper); box-shadow: none; } .row.cur .play em { background: var(--paper); color: var(--red); } .row.cur .mini:active { background: var(--red-2); }

  /* ---- escolher som ---- */
  .picker { display: grid; gap: 16px; } .fam { display: grid; gap: 9px; } .fam h3, .ajustes h3 { display: flex; align-items: center; gap: 10px; font: 700 17px var(--f); } .fam h3 i { width: 30px; height: 30px; padding: 6px; border-radius: var(--rs); background: var(--tile); color: var(--wine); } .fam > div { display: flex; flex-wrap: wrap; gap: 12px 8px; padding-bottom: 4px; } .fam button { min-height: 48px; padding: 0 16px; }
  .ajustes { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 18px; align-items: start; } .ajustes .head { grid-column: 1 / -1; } .ajustes > div { display: grid; gap: 9px; }

  /* ---- misturar ---- */
  .lay { display: grid; gap: 14px; } .how { display: grid; gap: 16px; } .how > div:first-child { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .how > div:first-child button { display: flex; align-items: center; gap: 16px; min-height: 72px; padding: 8px 18px; border-radius: var(--rk-l); text-align: left; font: 700 18px/1.2 var(--fd); --on: var(--wine); --ond: var(--ink); } .how small { display: block; font: 500 15px/1.25 var(--f); } .how svg { flex: none; width: 64px; height: 26px; } .how rect { fill: var(--red); } .how .b { fill: var(--wine); } .how button[aria-pressed='true'] rect { fill: var(--paper); } .how button[aria-pressed='true'] .b { fill: var(--paper); opacity: .55; }
  .cutbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding-bottom: 4px; } .cutbar p { flex: 1 1 260px; }
  .layers { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; align-items: start; } .sum { padding: 2px 0 6px; display: grid; gap: 10px; } .sum h2 { font-size: 19px; } .sum div { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px 8px; } .sum button { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 5px 12px 5px 7px; text-align: left; font-size: 15.5px; line-height: 1.15; } .sum i { flex: none; width: 38px; height: 38px; padding: 8px; border-radius: var(--rs); background: var(--tile); color: var(--wine); display: grid; place-items: center; }
  .touch { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; font-weight: 650; } .touch :global(.seg) { flex: 0 1 420px; }

  /* ---- efeitos e arpejo ---- */
  .fx { display: grid; gap: 14px; } .who { display: flex; flex-wrap: wrap; gap: 11px 8px; } .who button { min-height: 46px; padding: 0 18px; --on: var(--k); --onfg: var(--kt); --ond: var(--k); }
  .path { display: grid; gap: 10px; } .path p { font-size: 15.5px; } .path p button { color: var(--ink); text-decoration: underline; font-weight: 650; min-height: 32px; } .chain { display: flex; flex-wrap: wrap; gap: 12px 8px; } .chain button { display: flex; align-items: center; min-height: 46px; padding: 0 16px 0 2px; font-size: 16px; touch-action: pan-y; } .chain .grip { width: 32px; } .chain .end { padding-left: 16px; }
  .rack { display: grid; grid-template-columns: repeat(auto-fill, minmax(346px, 1fr)); gap: 14px; align-items: stretch; } .cell { display: grid; } .wide { flex: 1 1 100%; } .col { display: grid; gap: 8px; align-self: center; min-width: 160px; } .bendsel { width: 100%; grid-template-columns: 1fr; } .bendsel .tecla { --on: var(--red); } .main .tip { flex: 1 1 100%; font-size: 15px; color: var(--ink); } .bpm { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; }
  .arp { display: grid; gap: 14px; align-items: start; } .opt { flex: 1 1 100%; display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 10px; font-weight: 650; font-size: 16px; } .opt :global(.seg) { justify-self: start; } .arpwho h2 { font-size: 18px; padding: 14px 16px 8px; }

  /* ---- pads e bateria: as duas colunas começam e terminam na mesma linha ---- */
  .main > .deckp, .main > .deckd { display: grid; grid-template-columns: minmax(0, 1fr) clamp(340px, 34%, 520px); gap: 16px; height: 100%; padding-bottom: 0; } .keys, .hits { min-height: 0; } .desk { min-height: 0; display: grid; gap: 14px; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: var(--well) transparent; }
  .deckp .desk { grid-template-rows: auto auto auto minmax(212px, 1fr); } .deckd .desk { grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; } .mix { padding: 14px 16px; display: grid; grid-auto-rows: minmax(44px, 64px); gap: 6px; align-content: space-evenly; } .deckd .mix { grid-template-columns: 1fr 1fr; gap: 4px 18px; overflow: hidden auto; }
  .esc { display: grid; gap: 7px; } .esc h2 { font: 700 16px/1.2 var(--f); } .esc :global(.seg button) { flex: 1 0 22%; padding: 0 6px; min-height: 46px; }
  .now { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 60px; } .now b { display: block; font: 700 22px/1.15 var(--fd); } .now small { display: block; font-size: 15px; color: var(--mut); font-weight: 550; } .now button { min-width: 96px; min-height: 54px; font-size: 17px; margin-bottom: 4px; }
  .tgls { display: grid; gap: 12px; padding-bottom: 4px; } .vols { display: none; } .hits { transition: opacity .2s; } .deckd:not(.ok) .hits { opacity: .45; }

  /* ---- criador de presets: os passos ocupam o lugar das abas ---- */
  .criando.app { grid-template: 'top top' auto 'tabs main' minmax(0, 1fr) 'tabs passo' auto 'tabs kbd' auto / 96px minmax(0, 1fr); } .criando :is(.prev, .next, .fav, .dots, .globals) { display: none; } .criando .tabs button:disabled { opacity: .45; }
  .passo { grid-area: passo; display: flex; align-items: center; gap: 10px; } .passo button { min-height: 52px; padding: 0 18px; font-size: 16.5px; white-space: nowrap; display: flex; align-items: center; justify-content: center; gap: 9px; } .passo .segura { gap: 5px; } .passo :global(svg) { width: 19px; height: 19px; } .passo .ico { width: 54px; padding: 0; } .ouvir { min-width: 118px; } .segura { touch-action: none; --on: var(--wine); --ond: var(--wine); } .prox { margin-left: auto; min-width: 180px; font-weight: 700; } .prox:disabled { --face: var(--well); --fg: var(--mut); }
  .inicio { display: grid; gap: 16px; align-content: center; min-height: 100%; max-width: 1080px; margin: 0 auto; } .inicio h2 { font-size: 28px; } .inicio > div { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; } .inicio button { display: grid; align-content: start; gap: 7px; padding: 20px; min-height: 190px; text-align: left; border-radius: var(--rp); } .inicio i { width: 54px; height: 54px; padding: 13px; margin-bottom: 12px; border-radius: var(--rk-l); background: var(--tile); color: var(--red); } .inicio b { font: 700 21px/1.2 var(--fd); } .inicio small { font-size: 15.5px; line-height: 1.3; font-weight: 500; color: var(--mut); } .inicio .cheia small { color: var(--paper); } .inicio .cheia i { background: var(--paper); }
  .topo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 24px; }
  .sets { display: flex; flex-wrap: wrap; gap: 8px 7px; } .sets button { flex: none; min-height: 42px; padding: 0 15px; font-size: 15.5px; --on: var(--wine); --ond: var(--ink); }
  .novo i { background: var(--red); color: var(--paper); padding: 15px; } .par { display: grid; } .par .pre { width: 100%; } .par.meu { grid-template-columns: minmax(0, 1fr) 52px; gap: 6px; } .edita { display: grid; place-items: center; border-radius: var(--rk-l); } .edita :global(svg) { width: 22px; height: 22px; }

  /* ---- celular em pé ---- */
  @media (orientation: portrait) and (max-width: 1000px) {
    .app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'live' auto 'kbd' auto 'tabs' auto / minmax(0, 1fr); gap: 10px; padding-left: 10px; padding-right: 10px; padding-bottom: max(6px, env(safe-area-inset-bottom)); }
    /* só as faixas que aparecem: faixa vazia deixa um vão */
    .puxa.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'live' auto 'dobra' auto 'tabs' auto / minmax(0, 1fr); } .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) { grid-template: 'top' auto 'main' minmax(0, 1fr) 'tabs' auto / minmax(0, 1fr); } .puxa.app[data-tab='layers']:not(.over) { grid-template: 'top' auto 'main' minmax(0, 1fr) 'dobra' auto 'tabs' auto / minmax(0, 1fr); }
    .deck.app, .over.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'tabs' auto / minmax(0, 1fr); } .tuning.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'live' auto 'tabs' auto / minmax(0, 1fr); }
    .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) :is(.live, .kbd), .over:not(.tuning) :is(.live, .kbd), .tuning .kbd { display: none; } .app > header { gap: 8px; }
    .bar { gap: 8px; min-height: 44px; } .info { flex-wrap: wrap; gap: 0 10px; } .status { overflow: hidden; font-size: 14.5px; } .status:is(span) { max-width: 100%; } button.status { padding: 0 10px; white-space: normal; text-align: left; line-height: 1.1; } .lat, .load { font-size: 13.5px; } .load { overflow: hidden; text-overflow: ellipsis; } .brand { font-size: 20px; } .acts { gap: 7px; } .panic { padding: 0 12px; min-height: 42px; } .round { width: 44px; height: 42px; } .chip { min-height: 42px; padding: 0 10px; gap: 6px; font-size: 14.5px; }
    .bar { grid-template-columns: minmax(0, 1fr) auto; } .brand { display: none; } .comchip .status:is(span) { font-size: 0; gap: 0; }
    .hero { min-height: 62px; padding: 9px 10px 13px; gap: 7px; border-radius: var(--rp); flex-wrap: wrap; } .name { gap: 1px; flex: 1 1 0; flex-direction: column; align-items: flex-start; justify-content: center; } .name > div { max-width: 100%; } .mark { display: none; } .fav { display: none; order: 2; } .extra .fav { display: grid; align-self: flex-start; } .extra { padding-bottom: 18px; } h1 { font-size: 22px; } .name small { font-size: 13.5px; } .next { order: 1; } .dots { display: grid; } .deck .dots { display: none; } .chord { margin: 0; min-width: 0; padding: 0; background: none; color: var(--red-2); font-size: 16px; } .criando .chord { display: none; }
    .globals { display: none; order: 2; flex: 1 1 calc(100% - 50px); flex-wrap: wrap; } .extra .name { flex-basis: calc(100% - 160px); } .extra .globals { display: flex; } .deck .extra .globals { display: none; } .globals :global(.st) { flex: 1 1 100%; justify-content: space-between; } .globals > button { flex: 1; padding: 0 10px; font-size: 15.5px; } .globals form { flex: 1 1 100%; } .globals form input { flex: 1; }
    .dica { padding: 10px 10px 14px 14px; gap: 10px; } .dica p { font-size: 15.5px; }
    .tabs { flex-direction: row; gap: 4px; } .trilho { flex: 1 1 0; grid-auto-rows: auto; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); } .trilho i { inset: 0 auto 0 0; height: auto; width: calc((100% - (var(--n) - 1) * var(--g)) / var(--n)); transform: translateX(calc(var(--i) * (100% + var(--g)))); } .tabs button { height: 54px; gap: 3px; font-size: 13px; } .tabs .mais { height: 54px; margin: 0; flex: 0 0 46px; } .tabs :global(svg) { width: 22px; height: 22px; } .tudo .tabs { --g: 2px; gap: 2px; } .tudo .tabs button { font-size: 11.5px; } .tudo .tabs .mais { flex-basis: 40px; }
    .live { padding: 10px 12px 15px; gap: 11px; border-radius: var(--rp); grid-template-rows: none; } .slabs, .sw { grid-row: auto; } .slabs { grid-template-columns: 1fr 1fr; gap: 8px 16px; } .slabs > :global(.s) { height: 46px; } .mutes button { min-height: 42px; } .sw { display: flex; flex-wrap: nowrap; gap: 6px; } .arpa { display: none !important; } .sw button { min-height: 44px; font-size: 14px; padding: 0 3px; } .swap { flex: 0 0 44px !important; } .swap span { display: none; } .slot { flex-direction: row; min-height: 52px; padding: 0 12px 0 8px; } .slot b { flex: 1; text-align: left; }
    .kbd { height: clamp(64px, 11dvh, 120px); } .dobra { height: 86px; } .dobra + .kbd { display: none; } .app[data-tab='pads'].deck .chip { display: flex; } .deckp .now { display: none; }
    .cards { grid-template-columns: 1fr 1fr; gap: 12px 8px; } .pre { grid-template-columns: 40px minmax(0, 1fr); column-gap: 9px; min-height: 66px; padding: 8px 9px 8px 8px; border-radius: var(--rk-l); } .pre i { width: 40px; height: 40px; padding: 8px; } .pre b { font-size: 15.5px; white-space: normal; line-height: 1.1; } .pre small { font-size: 13px; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
    .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 5px; } .presets { gap: 11px; }
    .ajustes, .layers, .rack { grid-template-columns: minmax(0, 1fr); } .how > div:first-child button { flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; } .opt { grid-template-columns: minmax(0, 1fr); gap: 5px; } .opt :global(.seg) { justify-self: stretch; }
    .nivel { grid-template-columns: minmax(0, 1fr); }
    .grip { width: 36px; } .mini { width: 40px; } .group select { max-width: 148px; }
    .main > .deckp, .main > .deckd { grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); gap: 14px; } .deckp .desk { grid-template-rows: none; } .desk { gap: 11px; overflow: visible; } .mix { grid-template-columns: 1fr 1fr; grid-auto-rows: 44px; gap: 5px 16px; padding: 10px 12px; } .esc h2 { display: none; } .esc :global(.seg) { gap: 9px 6px; } .esc :global(.seg button) { min-height: 42px; font-size: 14.5px; } .now { min-height: 48px; } .now b { font-size: 19px; } .now small { font-size: 14px; } .now button { min-height: 44px; }
    .deckd { --kc: 3; } .tgls { grid-template-columns: 1fr 1fr; } .vols { display: block; } .deckd .desk { grid-template-rows: auto; } .deckd .mix { display: none; } .deckd.mixing { grid-template-rows: auto minmax(0, 1fr) !important; } .deckd.mixing .hits { display: none; } .deckd.mixing .desk { overflow: hidden; grid-template-rows: auto auto minmax(0, 1fr); grid-row: 1 / -1; } .deckd.mixing .mix { display: grid; }
  }
  @media (orientation: portrait) and (max-width: 1000px) {
    .criando.app { grid-template: 'top' auto 'main' minmax(0, 1fr) 'passo' auto 'tabs' auto / minmax(0, 1fr); } .criando .kbd { display: none; } .criando .tabs button { font-size: 12px; } .criando .tabs { gap: 2px; }
    .passo { gap: 7px; } .passo button { min-height: 48px; padding: 0 12px; font-size: 15px; } .passo .ico { width: 44px; } .passo .prox { min-width: 0; flex: 1 1 auto; } .ouvir { min-width: 0; } .passo:has(.segura) .ouvir span { display: none; } .passo .segura { display: grid; justify-items: start; align-content: center; gap: 0; line-height: 1.15; font-size: 14px; padding: 0 11px; }
    .inicio { align-content: start; } .inicio h2 { font-size: 23px; } .inicio > div { grid-template-columns: minmax(0, 1fr); gap: 10px; } .inicio button { grid-template-columns: 48px minmax(0, 1fr); gap: 3px 14px; min-height: 92px; padding: 14px; align-content: center; } .inicio i { grid-row: 1 / 3; width: 48px; height: 48px; margin: 0; padding: 11px; } .inicio b { font-size: 18px; align-self: end; } .inicio small { font-size: 14.5px; }
    .topo { display: grid; } .sets, .criando .who { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .criando .who button { flex: none; } .par.meu { grid-template-columns: minmax(0, 1fr) 44px; } .novo i { padding: 11px; }
  }
  @media (orientation: portrait) and (max-height: 700px) { .mutes { display: none; } .tabs button, .tabs .mais { height: 48px; } .app[data-tab='presets']:not(.over, .puxa) { grid-template: 'top' auto 'main' minmax(0, 1fr) 'live' auto 'tabs' auto / minmax(0, 1fr); } .app .kbd { display: none; } .esc :global(.seg) { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .esc :global(.seg button) { flex: 1 0 auto; padding: 0 13px; } .deckp .mix { grid-auto-rows: 40px; } }
  @media (orientation: portrait) and (min-width: 600px) and (max-width: 1000px) { .cards, .layers { grid-template-columns: repeat(auto-fill, minmax(236px, 1fr)); } .rack { grid-template-columns: 1fr 1fr; } }

  /* tela baixa: o espaço do teclado vai para os controles; o acorde do Ouvir faz a vez dele */
  @media (orientation: landscape) and (max-height: 800px) { .criando.app { grid-template: 'top top' auto 'tabs main' minmax(0, 1fr) 'tabs passo' auto / 96px minmax(0, 1fr); } .criando .kbd { display: none; } }
  @media (orientation: landscape) and (max-width: 1100px) and (min-height: 521px) { .main > .deckp, .main > .deckd { grid-template-columns: minmax(0, 1fr) 270px; } }
  /* ---- PC com janela baixa ---- */
  @media (orientation: landscape) and (max-height: 780px) and (min-height: 521px) { .hero { min-height: 72px; padding: 8px 16px 12px; } h1 { font-size: 31px; } .deckp .desk, .deckd .desk { gap: 10px; } .now { min-height: 52px; } .mix { padding: 8px 16px; } .deckp .desk { grid-template-rows: auto auto auto minmax(190px, 1fr); } .esc :global(.seg button) { min-height: 42px; } }

  /* ---- celular deitado ---- */
  @media (orientation: landscape) and (max-height: 520px) {
    .app { grid-template: 'top top top top' auto 'tabs main main live' minmax(0, 1fr) 'tabs dobra kbd kbd' auto / 74px 286px minmax(0, 1fr) 264px; gap: 8px; padding-top: max(6px, env(safe-area-inset-top)); padding-bottom: max(6px, env(safe-area-inset-bottom)); } .app:not(.puxa) .kbd { grid-column-start: dobra; } .deck.app, .over.app:not(.tuning) { grid-template: 'top top' auto 'tabs main' minmax(0, 1fr) / 74px minmax(0, 1fr); } .tuning.app { grid-template: 'top top top' auto 'tabs main live' minmax(0, 1fr) / 74px minmax(0, 1fr) 264px; } .over:not(.tuning) :is(.live, .kbd), .tuning .kbd { display: none; }
    .app > header { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; } .bar { order: 1; display: flex; gap: 8px; min-height: 0; } .brand, .lat { display: none; } .status:is(span) { font-size: 0; gap: 0; } .status.off:is(span) { font-size: 13.5px; gap: 6px; } button.status { min-height: 38px; max-width: 136px; padding: 0 10px; white-space: normal; text-align: left; font-size: 13px; line-height: 1.1; } .load { font-size: 13px; max-width: 74px; line-height: 1.1; } .round { width: 42px; height: 38px; } .panic, .chip { min-height: 38px; padding: 0 12px; }
    .hero { min-height: 48px; padding: 4px 8px 9px; gap: 6px; border-radius: var(--rk-l); flex-wrap: wrap; } h1 { font-size: 20px; } .mark { width: 24px; height: 24px; } .name { gap: 9px; flex: 1 1 0; } .name small { font-size: 13px; line-height: 1.1; } .chord { font-size: 16px; padding: 5px 9px; min-width: 44px; } .dots { display: grid; } .deck .dots { display: none; } .globals { display: none; flex: 1 1 100%; --sh: 40px; } .extra .globals { display: flex; } .globals > button, .globals form button, form input { min-height: 38px; height: 38px; }
    .dica { padding: 6px 8px 10px 14px; } .dica div { min-height: 0; } .dica p { font-size: 14.5px; line-height: 1.2; } .dica button { min-height: 38px; } .ajudando .kbd { display: none; }
    .tabs { --g: 2px; gap: 2px; } .trilho { flex: 1 1 0; } .tabs button { font-size: 12.5px; gap: 1px; border-radius: var(--rk); } .trilho i { border-radius: var(--rk); } .tabs :global(svg) { width: 20px; height: 20px; } .tabs .mais { height: 34px; grid-auto-flow: column; gap: 4px; align-items: center; } .tabs .mais :global(svg) { width: 14px; height: 14px; } .tudo .tabs button:not(.mais) :global(svg) { display: none; }
    .live { padding: 8px 10px 12px; gap: 9px; border-radius: var(--rk-l); } .slabs { gap: 8px; } .slabs > :global(.s) { font-size: 13px; gap: 3px; } .mutes button { min-height: 34px; } .mutes span { display: none; } .mutes button { justify-content: center; } .sw { display: flex; flex-wrap: nowrap; gap: 5px; } .arpa { display: none !important; } .sw button { min-height: 38px; font-size: 12.5px; gap: 3px; padding: 0 2px; } .rec:not([aria-pressed='true']) i { display: none; } .rec i { width: 9px; height: 9px; } .swap { flex: 0 0 34px !important; } .swap span { display: none; } .slot { gap: 4px; } .slot b { font-size: 13px; }
    .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) { grid-template-areas: 'top top top top' 'tabs main main main' 'tabs dobra kbd kbd'; } .app:is([data-tab='layers'], [data-tab='fx'], [data-tab='arp']):not(.over) :is(.live, .kbd) { display: none; }
    .criando.app { grid-template: 'top top' auto 'tabs main' minmax(0, 1fr) 'tabs passo' auto / 74px minmax(0, 1fr); } .criando .kbd { display: none; } .criando .tabs button:not(.mais) :global(svg) { display: none; } .passo button { min-height: 40px; font-size: 14.5px; } .inicio { align-content: start; gap: 8px; } .inicio h2 { font-size: 18px; } .inicio > div { grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; } .inicio button { min-height: 0; padding: 12px; } .inicio i { width: 34px; height: 34px; padding: 8px; margin-bottom: 4px; } .inicio b { font-size: 16px; } .inicio small { font-size: 13.5px; } .topo { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; justify-content: start; } .topo > :global(*) { flex: none; flex-wrap: nowrap; } .sets button, .criando .who button { min-height: 38px; } .novo i { padding: 11px; }
    .kbd, .dobra { height: 84px; } .how > div:first-child button { min-height: 54px; padding: 6px 12px; } .cards { grid-template-columns: repeat(auto-fill, minmax(178px, 1fr)); gap: 11px 7px; } .pre { grid-template-columns: 38px minmax(0, 1fr); min-height: 52px; padding: 6px 10px 6px 7px; column-gap: 9px; border-radius: var(--rk-l); } .pre i { width: 38px; height: 38px; padding: 8px; } .pre b { font-size: 15px; } .pre small { font-size: 13px; } .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 5px; } .fams button { min-height: 38px; } .presets { gap: 9px; } .rack, .layers { grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); }
    .main > .deckp, .main > .deckd { grid-template-columns: minmax(0, 1fr) 316px; gap: 12px; } .deckp .desk { grid-template-rows: auto minmax(0, 1fr); gap: 8px; } .deckp :is(.now, .uso), .esc h2 { display: none; } .app[data-tab='pads'].deck .chip { display: flex; } .esc :global(.seg) { gap: 7px 5px; } .esc :global(.seg button) { min-height: 38px; font-size: 14px; } .mix { grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(40px, 50px); padding: 6px 12px; gap: 2px 14px; } .mix :global(em) { display: none; } .deckd .desk { gap: 8px; } .tgls .soft { min-height: 38px; } .deckd { --kc: 4; }
  }
</style>
