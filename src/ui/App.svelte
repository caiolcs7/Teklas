<script lang="ts">
  import { onMount } from 'svelte';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import Knob from './Knob.svelte';
  import Pedal from './Pedal.svelte';
  import Pads from './Pads.svelte';
  import Drums from './Drums.svelte';
  import Bend from './Bend.svelte';
  import { bendMsg, bendOf } from '../core/bend';
  import Glyph, { FAMILY } from './Glyph.svelte';
  import Strings from './Strings.svelte';
  import Seg from './Seg.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { Library, pickQuality } from '../samples/sample-loader';
  import { canBend, GROUPS, INSTRUMENTS, KITS } from '../core/instruments';
  import { VA } from '../core/va-patches';
  import { Reverb } from '../audio/reverb';
  import { defaultFx, defaultLayer, defaultPreset, defaultSynth, BEATS, delaySecs, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, clearSplits } from '../core/split';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import type { ArpMode, Beat, DelayTime, Layer, LayerFx, Preset, SpaceType, SynthCfg, VelocityCurve } from '../core/types';
  import { loadDrums, loadPads, loadSettings, PAD_EQ, PAD_SOUNDS, PAD_USES, saveDrums, savePads, saveSettings, type Settings } from './settings';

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
  let credits = $state<string[]>([]);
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
    if (done !== '6') {
      // presets refeitos, por versão instalada: se você mexeu num deles, a sua versão continua, com "(seu)" no nome
      const hash = (s: string) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x; };
      const REDONE: Record<string, Record<string, number>> = {
        '3': { 'worship-piano': 2776152293, 'piano-ambiente': 2074889054, 'suitcase': 1196992537, 'wurli': 1650909171, 'b3-louvor': 1729191291, 'b3-gospel': 3316286646, 'gospel-lead': 3472858214, 'rock-lead': 497541229, 'whistle-lead': 701049877, 'bells': 222612313 },
        '4': { 'suitcase': 1196992537, 'wurli': 1650909171, 'b3-louvor': 1729191291, 'b3-gospel': 3316286646, 'gospel-lead': 2992375285, 'fusion-lead': 666794691, 'talk-lead': 492235008, 'rock-lead': 497541229, 'whistle-lead': 701049877, 'bass': 811472516, 'bass-piano': 3242134213, 'guitar': 2492079029 },
        '5': { 'suitcase': 1196992537, 'wurli': 1650909171, 'b3-louvor': 1729191291, 'b3-gospel': 3316286646, 'fusion-lead': 4009650920, 'rock-lead': 332349958, 'bass': 811472516, 'bass-piano': 3242134213, 'guitar': 3061729117, 'guitar-clean': 2397407768, 'guitar-ambient': 1650150829, 'guitar-swell': 469675965 },
      }, redone = REDONE[done] ?? {}, old = !!done && done < '3';
      for (const p of have) if (p.id in redone) { if (hash(JSON.stringify(validatePreset(p))) !== redone[p.id]) await store.save({ ...p, id: crypto.randomUUID(), name: `${p.name} (seu)` }); await store.remove(p.id); }
      // os presets de fábrica antigos saem (os sons foram refeitos); os que você salvou com outro nome ficam
      if (old) for (const p of have) if (OLD.includes(p.id)) await store.remove(p.id);
      const kept = new Set(have.map((p) => p.id));
      for (const f of FACTORY) if ((old && OLD.includes(f.id)) || !kept.has(f.id) || f.id in redone) await store.save(f);
      try { localStorage.setItem(KEY, '6'); } catch { /* sem armazenamento */ }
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

  /** troca de preset: uma mensagem pequena; as notas soando terminam no som antigo */
  function choose(p: Preset) {
    if (p.id === preset.id) { waiting = null; return; }
    const next = validatePreset(structuredClone($state.snapshot(p)));
    void when(instOf(next), next.id, () => {
      if (pending) flush();
      const at = (id: string) => presets.findIndex((q) => q.id === id); nameDir = at(next.id) >= at(preset.id) ? 1 : -1;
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
    presets = await listed();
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

  function panic() { engine?.panic(); notes = []; padKey = null; padWait = null; }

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
  const withSyn = (o: Partial<SynthCfg>): Preset => edit({ synth: { ...snap().layers[cur].synth, ...o } });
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
  let drumReady = $state(false), flash = $state({ pad: 0, v: 0, n: 0 });
  function sendDrums() { engine?.drums(drums.kit, drums.vol, { ...defaultFx(), reverb: drums.reverb }, drums.keys); saveDrums($state.snapshot(drums)); }
  async function loadKit() { if (!lib) return; const k = drums.kit; drumReady = lib.isReady([k]); sendDrums(); pinAll(snap()); try { await lib.ensure([k]); if (k === drums.kit) drumReady = true; } catch (e) { loadError = e instanceof Error ? e.message : String(e); } }
  const pinAll = (p: Preset) => lib?.pin([...instOf(p), ...(drums.keys || drumReady || tab === 'drums' ? [drums.kit] : [])]);
  function hit(pad: number, vel: number) { if (engine?.suspended) activate(); engine?.hit(pad, vel); flash = { pad, v: vel / 127, n: flash.n + 1 }; lastNote = performance.now(); }
  /** a fita aparece nos presets de solo, sintetizador e guitarra */
  const showBend = $derived(preset.layers.some((l) => canBend(l.instrument) && !['Pads', 'Strings'].includes(INSTRUMENTS[l.instrument].group)));

  /** família de um preset: a do primeiro som */
  const famOf = (p: Preset) => INSTRUMENTS[p.layers[0].instrument]?.group ?? 'Pianos';
  let family = $state<(typeof GROUPS)[number] | null>(null);
  const shownPresets = $derived(family ? presets.filter((p) => famOf(p) === family) : presets), families = $derived(GROUPS.filter((g) => presets.some((p) => famOf(p) === g)));
  const TABS = [['presets', 'Presets'], ['layers', 'Layers'], ['fx', 'Effects'], ['arp', 'Arp'], ['pads', 'Pads'], ['drums', 'Drums']] as const;
  /** sentido do movimento: a tela e o nome entram do lado para onde você foi */
  let mainEl: HTMLDivElement;
  $effect(() => { void tab; void config; void picking; void family; mainEl.scrollTop = 0; });
  let dir = $state(1), nameDir = $state(1);
  function openTab(k: typeof tab) { const at = (x: string) => TABS.findIndex((t) => t[0] === x); dir = at(k) >= at(tab) ? 1 : -1; tab = k; config = false; picking = null; if (k === 'drums') void loadKit(); }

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
    const ev = parseMidi(d);
    if (ev?.type !== 'noteon') return;
    if (drums.keys && ev.note >= 36 && ev.note < 48) { flash = { pad: ev.note - 36, v: ev.vel / 127, n: flash.n + 1 }; return; }
    if (preset.bend.keys && bendOf(ev.note, drums.keys) !== null) return;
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
    try { if (now.length) await l.full(now); progress = 1; credits = l.credits(); } catch (e) { loadError = e instanceof Error ? e.message : String(e); return; }
    if (drums.keys) await loadKit(); else sendDrums();
    for (const p of presets) { if (!l.room) break; await l.full(instOf(p)).catch(() => {}); }
    credits = l.credits();
    void l.prefetch([...Object.keys(INSTRUMENTS).filter((i) => !(i in VA)), 'drone'], (p) => (offline = p), () => performance.now() - lastNote > 3000);
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
      if (e.code === 'Space' && !typing) { e.preventDefault(); panic(); }
      const pk = typing || e.ctrlKey || e.metaKey || e.altKey ? -1 : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='].indexOf(e.key);
      if (pk >= 0 && !e.repeat) void padPress(pk);
      const dk = tab !== 'drums' || typing || e.ctrlKey || e.metaKey || e.altKey ? -1 : 'qwerasdfzxcv'.indexOf(e.key.toLowerCase());
      if (dk >= 0 && e.key.length === 1 && !e.repeat) hit(dk, 105);
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && showBend && !e.repeat && !(e.target instanceof HTMLElement && e.target.closest('input, select, [role=slider]'))) { e.preventDefault(); bend(e.key === 'ArrowUp' ? 1 : -1); keyBend = true; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing && presets.length > 1 && !(e.target instanceof HTMLInputElement)) {
        const i = presets.findIndex((p) => p.id === preset.id);
        choose(presets[(i + (e.key === 'ArrowRight' ? 1 : presets.length - 1)) % presets.length]);
      }
    };
    const offKey = (e: KeyboardEvent) => { if (keyBend && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { keyBend = false; bend(0); } };
    addEventListener('keyup', offKey);
    const onVis = () => { if (document.visibilityState === 'visible' && !needsTap) requestWake(); };
    addEventListener('keydown', onKey);
    // o navegador exige um primeiro gesto para liberar som: qualquer toque ou tecla serve
    const wakeUp = () => { if (needsTap) activate(); };
    for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(t, wakeUp, true);
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (engine) lat = { midi: engine.midiMs, out: engine.outputMs() }; }, 1000);
    (async () => {
      engine = await AudioEngine.create({ lowLatency: settings.lowLatency, quality });
      engine.onNotes((n) => (notes = n));
      engine.setPrecise(settings.precise); engine.setMono(settings.mono);
      // aparelho que falha com o buffer mínimo: o motor já reduz vozes na hora; o buffer seguro vale na próxima abertura
      engine.dropoutCb = (n) => { drops = n; if (n === 3 && settings.lowLatency) setSetting('lowLatency', false); };
      needsTap = engine.suspended;
      engine.ctx.addEventListener('statechange', () => { needsTap = engine!.suspended; });
      requestWake();
      navigator.storage?.persist?.().catch(() => {});
      await seed();
      const last = await store.getLast();
      preset = structuredClone($state.snapshot(presets.find((p) => p.id === last.id) ?? presets[0])) as Preset;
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
{#snippet tempo()}
  <div class="bpm"><Stepper label="BPM" value={preset.bpm} min={40} max={220} fmt={(v) => `${v}`} onchange={(bpm) => commit({ ...snap(), bpm })} /><button type="button" class="tapt" onclick={tap}>Tap tempo</button></div>
{/snippet}

<main class={['app', { over: config || picking !== null }]} data-tab={tab}>
  <header class="slab">
    <Strings {notes} light={quality === 'leve'} />
    <div class="bar">
      <span class="brand">Teklas</span>
      {#if midi.blocked}<button type="button" class="status" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
      {:else}<span class="status" data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
      <span class="lat" data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
      {#if loadError}<span role="alert">{loadError} <button type="button" class="flat" onclick={loadSounds}>Tentar de novo</button></span>
      {:else if progress < 1}<span class="load" data-testid="progress">Carregando som {Math.round(progress * 100)}%</span>{/if}
      <button type="button" class="flat cfg" aria-pressed={config} onclick={() => { config = !config; picking = null; }}>Ajustes</button>
      <button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo">Pânico</button>
    </div>
    <div class="title">
      <div class="clip">{#key preset.id}<i class="mark"><Glyph group={famOf(preset)} play /></i><h1 style="--d:{nameDir}" data-testid="preset-name">{preset.name}</h1>{/key}</div>
      <div class="globals">
        <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
        <button type="button" class={['flat', { on: preset.arp.on }]} aria-pressed={preset.arp.on} onclick={() => commit({ ...snap(), arp: { ...snap().arp, on: !preset.arp.on } })}>Arp</button>
        {#if naming}
          <form class="name" onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
            <!-- svelte-ignore a11y_autofocus -->
            <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" /><button type="submit" class="flat">Salvar</button>
          </form>
        {:else}<button type="button" class="flat" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>{/if}
      </div>
    </div>
    <i class={['prog', { done: progress >= 1 }]} style="--p:{progress}"></i>
  </header>

  {#if needsTap}<button type="button" class="tap" data-testid="tap" onclick={activate}>Toque na tela uma vez para ligar o som</button>{/if}

  <nav class={['tabs', { away: config || picking !== null }]} style="--i:{TABS.findIndex((t) => t[0] === tab)}" aria-label="Seções">
    {#each TABS as [k, label] (k)}
      <button type="button" aria-pressed={!config && picking === null && tab === k} onclick={() => openTab(k)}>{label}</button>
    {/each}
  </nav>

  <div class="main" bind:this={mainEl} style="--d:{dir}">
    {#if picking !== null}
      <section class="picker" aria-label="Escolher som">
        {#each GROUPS as g (g)}
          <div style="--fam:{FAMILY[g]}"><h2><i><Glyph group={g} /></i>{g}</h2>{#each Object.entries(INSTRUMENTS).filter(([, x]) => x.group === g) as [id, x] (id)}<button type="button" aria-pressed={preset.layers[picking]?.instrument === id} onclick={() => pick(picking!, id)}>{x.name}</button>{/each}</div>
        {/each}
      </section>
    {:else if config}
      <section class="ajustes" aria-label="Ajustes">
        <div>
          <label class="tg"><input type="checkbox" checked={settings.mono} onchange={(e) => setSetting('mono', e.currentTarget.checked)} /><span>Saída mono<small>Ligue se o som vai para uma caixa só ou por um cabo mono.</small></span></label>
          <label class="tg"><input type="checkbox" checked={settings.lowLatency} onchange={(e) => setSetting('lowLatency', e.currentTarget.checked)} /><span>Atraso mínimo<small>{drops >= 3 ? 'Este aparelho falhou com o menor buffer. O buffer seguro entra na próxima abertura.' : 'Usa o menor buffer do aparelho. Mudança vale ao reabrir.'}</small></span></label>
          <label class="tg"><input type="checkbox" checked={settings.precise} onchange={(e) => setSetting('precise', e.currentTarget.checked)} /><span>Tempo preciso<small>Ritmo exato do toque em troca de 2,7 ms fixos a mais.</small></span></label>
        </div>
        <div>
          <label class="sel"><span>Samples</span><select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}><option value="auto">Automático ({quality === 'alta' ? 'completo' : 'leve'})</option><option value="alta">Completo</option><option value="leve">Leve</option></select></label>
          <p>{offline >= 1 ? 'Todos os sons salvos. Funciona sem internet.' : `Salvando os sons para uso sem internet: ${Math.floor(offline * 100)}%`}</p>
          <p>Atraso: motor {lat.midi.toFixed(1).replace('.', ',')} ms, saída {lat.out.toFixed(1).replace('.', ',')} ms.</p>
          {#if presets.length > 1}<button type="button" class="del" onclick={() => { config = false; void removePreset(); }}>Excluir o preset {preset.name}</button>{/if}
          {#if credits.length}<p>{credits.join(' ')}</p>{/if}
        </div>
      </section>
    {:else if tab === 'presets'}
      <section class="presets" aria-label="Presets">
        <div class="fams" role="group" aria-label="Família">
          <button type="button" aria-pressed={family === null} onclick={() => (family = null)}>Todos</button>
          {#each families as g (g)}<button type="button" aria-pressed={family === g} style="--fam:{FAMILY[g]}" onclick={() => (family = family === g ? null : g)}><i><Glyph group={g} play={family === g} /></i>{g}</button>{/each}
        </div>
        {#each shownPresets as p (p.id)}
          <button type="button" style="--fam:{FAMILY[famOf(p)]}" class={['pre', { wait: waiting === p.id }]} aria-pressed={p.id === preset.id} onclick={() => choose(p)}><b>{p.name}</b><small>{p.layers.map((l) => INSTRUMENTS[l.instrument]?.name).join(' + ')}</small><i><Glyph group={famOf(p)} play={p.id === preset.id} /></i></button>
        {/each}
      </section>
    {:else if tab === 'layers'}
      <section class="layers" aria-label="Layers">
        {#each preset.layers as l, i (l.id)}
          <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={waiting === `camada ${l.id}` ? 'Carregando o som novo' : zoneLabel(l)} hit={hits[i]} onpick={() => (picking = i)}
            onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
        {/each}
        <div class="more">
          {#if preset.layers.length < 4}<button type="button" onclick={addLayer}>Adicionar camada</button>{/if}
          <button type="button" class={{ on: learning }} data-testid="split-learn" disabled={preset.zones.length >= 4} onclick={() => (learning = !learning)}>{learning ? 'Toque a tecla da divisão' : 'Definir divisão'}</button>
          {#if preset.zones.length}<button type="button" onclick={() => commit(clearSplits(snap()))}>Remover divisões</button>{/if}
          <label class="sel"><span>Toque</span><select value={preset.velocityCurve} onchange={(e) => commit({ ...preset, velocityCurve: e.currentTarget.value as VelocityCurve })}><option value="soft">Suave</option><option value="normal">Normal</option><option value="hard">Firme</option><option value="fixed">Fixo</option></select></label>
        </div>
      </section>
    {:else if tab === 'fx'}
      <section class="fx" aria-label="Effects">
        {#if preset.layers.length > 1}<div class="who" role="group" aria-label="Camada em edição">{#each preset.layers as l, i (l.id)}<button type="button" aria-pressed={i === cur} style="--k:{LAYER_COLORS[i % 4]}" onclick={() => (sel = i)}><b>{i + 1}</b>{INSTRUMENTS[l.instrument]?.name}</button>{/each}</div>{/if}
        <div class="rack">
          <Pedal name="Reverb" color="#f26a66">
            <div class="wide"><Seg label="Tipo de reverb" options={ROOMS} value={preset.reverb.type} onchange={(type) => commit({ ...snap(), reverb: { ...snap().reverb, type } })} /></div>
            {@render knob('SEND', fx.reverb, (x) => withFx('reverb', x), 0.4)}{@render knob('DECAY', preset.reverb.decay, (decay) => ({ ...snap(), reverb: { ...snap().reverb, decay } }), 0.45, (v) => `${Reverb.seconds(preset.reverb.type, v).toFixed(1)} s`)}{@render knob('PRE-DELAY', preset.reverb.predelay, (predelay) => ({ ...snap(), reverb: { ...snap().reverb, predelay } }), 0.1, (v) => `${Math.round(1 + v * 200)} ms`)}
            {@render knob('DAMP', preset.reverb.damp, (damp) => ({ ...snap(), reverb: { ...snap().reverb, damp } }), 0.4)}{@render knob('LOW CUT', preset.reverb.lowcut, (lowcut) => ({ ...snap(), reverb: { ...snap().reverb, lowcut } }), 0.4, (v) => Hz(40 * 16 ** v))}{@render knob('MIX', preset.reverb.mix, (mix) => ({ ...snap(), reverb: { ...snap().reverb, mix } }), 0.6)}
          </Pedal>
          <Pedal name="Delay" pulse={fx.delay > 0 ? delaySecs(preset.delay.time, preset.bpm) : 0} color="#8fc9ae">
            <div class="wide"><Seg label="Tempo do delay" options={DELAYS} value={preset.delay.time} onchange={(time) => commit({ ...snap(), delay: { ...snap().delay, time } })} /></div>
            {@render knob('SEND', fx.delay, (x) => withFx('delay', x))}{@render knob('FEEDBACK', preset.delay.feedback, (feedback) => ({ ...snap(), delay: { ...snap().delay, feedback } }), 0.35)}{@render knob('TONE', preset.delay.tone, (tone) => ({ ...snap(), delay: { ...snap().delay, tone } }), 0.5)}{@render knob('MIX', preset.delay.mix, (mix) => ({ ...snap(), delay: { ...snap().delay, mix } }), 0.6)}{@render tempo()}
          </Pedal>
          <Pedal name="EQ" color="#c8d4d1">{@render knob('LOW', fx.eq.low, (low) => withFx('eq', { low }), 0, dB, -12, 12)}{@render knob('MID', fx.eq.mid, (mid) => withFx('eq', { mid }), 0, dB, -12, 12)}{@render knob('HIGH', fx.eq.high, (high) => withFx('eq', { high }), 0, dB, -12, 12)}</Pedal>
          <Pedal name={VA[preset.layers[cur].instrument] ? 'Synth' : 'Envelope'} color="#edf1ec">
            {#if VA[preset.layers[cur].instrument]}
              {@render knob('CUTOFF', syn.cutoff, (cutoff) => withSyn({ cutoff }), 0, bip, -1, 1)}{@render knob('RESONANCE', syn.reso, (reso) => withSyn({ reso }), 0, bip, -1, 1)}
              {@render knob('RELEASE', syn.release, (release) => withSyn({ release }), 0.5)}{@render knob('GLIDE', syn.glide, (glide) => withSyn({ glide }))}{@render knob('VIBRATO', syn.vibrato, (vibrato) => withSyn({ vibrato }))}
            {/if}
            {@render knob('ATTACK', syn.attack, (attack) => withSyn({ attack }), 0, (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(1)} s`), 0, 3)}
          </Pedal>
          {#if canBend(preset.layers[cur].instrument)}<Pedal name="Bend" color="#e3a83b"><div class="col bendsel"><button type="button" aria-pressed={preset.bend.keys} onclick={() => commit({ ...snap(), bend: { ...snap().bend, keys: !preset.bend.keys } })}>Teclas graves</button><button type="button" aria-pressed={preset.bend.pedal} onclick={() => commit({ ...snap(), bend: { ...snap().bend, pedal: !preset.bend.pedal } })}>Pedal sobe 1 tom</button></div></Pedal>{/if}
          <Pedal name="Chorus" pulse={1 / (0.1 * 40 ** fx.chorus.rate)} color="#6fb1d6" on={fx.chorus.on} ontoggle={(on) => commit(withFx('chorus', { on }))}>{@render knob('RATE', fx.chorus.rate, (rate) => withFx('chorus', { rate }), D.chorus.rate, (v) => Hz(0.1 * 40 ** v))}{@render knob('DEPTH', fx.chorus.depth, (depth) => withFx('chorus', { depth }), D.chorus.depth)}{@render knob('MIX', fx.chorus.mix, (mix) => withFx('chorus', { mix }), D.chorus.mix)}</Pedal>
          <Pedal name="Tremolo" pulse={1 / (0.5 * 24 ** fx.tremolo.rate)} color="#cfd36a" on={fx.tremolo.on} ontoggle={(on) => commit(withFx('tremolo', { on }))}>{@render knob('RATE', fx.tremolo.rate, (rate) => withFx('tremolo', { rate }), D.tremolo.rate, (v) => Hz(0.5 * 24 ** v))}{@render knob('DEPTH', fx.tremolo.depth, (depth) => withFx('tremolo', { depth }), D.tremolo.depth)}{@render knob('SPREAD', fx.tremolo.spread, (spread) => withFx('tremolo', { spread }), 1)}</Pedal>
          <Pedal name="Drive" color="#e3a83b" on={fx.drive.on} ontoggle={(on) => commit(withFx('drive', { on }))}>{@render knob('DRIVE', fx.drive.drive, (drive) => withFx('drive', { drive }), D.drive.drive)}{@render knob('TONE', fx.drive.tone, (tone) => withFx('drive', { tone }), D.drive.tone)}{@render knob('MIX', fx.drive.mix, (mix) => withFx('drive', { mix }), 1)}</Pedal>
          <Pedal name="Phaser" pulse={1 / (0.05 * 100 ** fx.phaser.rate)} color="#f3b6ae" on={fx.phaser.on} ontoggle={(on) => commit(withFx('phaser', { on }))}>{@render knob('RATE', fx.phaser.rate, (rate) => withFx('phaser', { rate }), D.phaser.rate, (v) => Hz(0.05 * 100 ** v))}{@render knob('DEPTH', fx.phaser.depth, (depth) => withFx('phaser', { depth }), D.phaser.depth)}{@render knob('FEEDBACK', fx.phaser.feedback, (feedback) => withFx('phaser', { feedback }), D.phaser.feedback)}{@render knob('MIX', fx.phaser.mix, (mix) => withFx('phaser', { mix }), D.phaser.mix)}</Pedal>
          <Pedal name="Rotary" pulse={fx.rotary.fast ? 0.15 : 1.25} color="#dc8f5a" on={fx.rotary.on} ontoggle={(on) => commit(withFx('rotary', { on }))}><div class="col"><Seg label="Velocidade da Rotary" options={[['slow', 'Slow'], ['fast', 'Fast']]} value={fx.rotary.fast ? 'fast' : 'slow'} onchange={(v) => commit(withFx('rotary', { fast: v === 'fast' }))} /></div>{@render knob('MIX', fx.rotary.mix, (mix) => withFx('rotary', { mix }), 1)}</Pedal>
          <Pedal name="Compressor" color="#a7ccd6" on={fx.comp.on} ontoggle={(on) => commit(withFx('comp', { on }))}>{@render knob('AMOUNT', fx.comp.amount, (amount) => withFx('comp', { amount }), D.comp.amount)}</Pedal>
          <Pedal name="Master" color="#edf1ec">{@render knob('GLUE', preset.comp, (comp) => ({ ...snap(), comp }), 0.4)}{@render knob('VOLUME', preset.masterVolume, (masterVolume) => ({ ...snap(), masterVolume }), 0.9)}</Pedal>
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
    {:else if tab === 'drums'}
      <section class={['padpage drumpage', { ok: drumReady }]} aria-label="Drums">
        <div class={['grid', { dim: !drumReady }]}><Drums kit={drums.kit} {flash} onhit={hit} /></div>
        <div class="padctl">
          <Seg label="Kit" options={KITS.map((k) => [k, INSTRUMENTS[k].name.replace(' Kit', '')])} value={drums.kit} onchange={(k) => { drums.kit = k; void loadKit(); }} />
          <div class="ks"><Knob label="VOLUME" value={drums.vol} def={0.8} onchange={(v) => { drums.vol = v; sendDrums(); }} oninput={(v) => { drums.vol = v; sendDrums(); }} /><Knob label="REVERB" value={drums.reverb} def={0.15} onchange={(v) => { drums.reverb = v; sendDrums(); }} oninput={(v) => { drums.reverb = v; sendDrums(); }} /></div>
          <label class="tg"><input type="checkbox" checked={drums.keys} onchange={(e) => { drums.keys = e.currentTarget.checked; void loadKit(); }} /><span>Tocar nas teclas<small>A oitava mais grave vira bateria; o resto continua com o seu som.</small></span></label>
          <p>{drumReady ? 'Toque mais embaixo na peça para bater mais forte.' : 'Carregando o kit.'}</p>
        </div>
      </section>
    {:else}
      <section class="padpage" aria-label="Pads">
        <div class="grid"><Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} /></div>
        <div class="padctl">
          <Seg label="Uso do pad" options={PAD_USES} value={pads.use} onchange={(u) => { pads.use = u; sendPad(); }} />
          <Seg label="Som do pad" options={PAD_SOUNDS} value={pads.sound} onchange={padSound} />
          <div class="ks"><Knob label="VOLUME" value={pads.vol} def={0.65} onchange={(v) => { pads.vol = v; sendPad(); }} oninput={(v) => { pads.vol = v; sendPad(); }} /><Knob label="HIGH" value={pads.tone} min={-12} max={12} fmt={dB} onchange={(v) => { pads.tone = v; sendPad(); }} oninput={(v) => { pads.tone = v; sendPad(); }} />
            <Knob label="REVERB" value={pads.reverb} def={0.2} onchange={(v) => { pads.reverb = v; sendPad(); }} oninput={(v) => { pads.reverb = v; sendPad(); }} /><Knob label="FADE" value={pads.fade} min={0.5} max={8} def={3} fmt={(v) => `${v.toFixed(1)} s`} onchange={(v) => { pads.fade = v; sendPad(); }} /></div>
          <p>{padKey === null ? 'Toque um tom para começar. Ele segue tocando enquanto você troca de preset.' : 'Toque outro tom para passar com fade, ou o mesmo para encerrar.'}</p>
        </div>
      </section>
    {/if}
  </div>

  {#if showBend && tab !== 'drums' && tab !== 'fx'}<section class="bend"><Bend onbend={bend} /></section>{/if}
  {#if tab !== 'pads' && tab !== 'drums' || config || picking !== null}<section class="padbar"><Pads active={padKey} loading={padWait} fade={pads.fade} onkey={padPress} /></section>{/if}
  <section class="kbd"><Keyboard {notes} {preset} drums={drums.keys} /></section>
</main>

<style>
  .warn { background: var(--ochre); color: var(--bg); padding: 12px 16px; font-weight: 700; }
  .app { height: 100dvh; overflow: hidden; display: grid; grid-template-columns: 116px minmax(0, 1fr) auto; grid-template-areas: 'slab slab slab' 'tap tap tap' 'tabs main bend' 'pads pads pads' 'kbd kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) auto clamp(96px, 16vh, 170px); padding-bottom: env(safe-area-inset-bottom); }
  .slab { grid-area: slab; background: var(--red); color: #fff; position: relative; display: grid; gap: 6px; --mut: #fff; --key: var(--red-2); --ink: #fff; padding: max(12px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 14px max(20px, env(safe-area-inset-left)); }
  .bar { display: flex; align-items: center; gap: 22px; font-weight: 600; } .brand { font: 900 24px/1 var(--f); font-stretch: 125%; letter-spacing: -.02em; }
  .status { background: none; border: 0; padding: 0; font-weight: 700; } button.status { min-height: 44px; text-decoration: underline; text-underline-offset: 4px; } .lat, .load { font-variant-numeric: tabular-nums; } .cfg { margin-left: auto; }
  .panic { min-width: 148px; height: 54px; border: 0; border-radius: 3px; background: var(--bg); color: #fff; font: 800 20px var(--f); } .panic:active { background: #fff; color: var(--bg); }
  .flat { min-height: 54px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--red-2); font-weight: 700; } .flat:active, .flat.on, .flat[aria-pressed='true'] { background: #fff; color: #b0141e; }
  .title { display: flex; align-items: end; justify-content: space-between; gap: 12px 28px; flex-wrap: wrap; } .clip { overflow: hidden; flex: 1 1 340px; }
  h1 { margin: 0; font: 800 clamp(38px, 5.6vw, 84px)/.95 var(--f); font-stretch: 72%; letter-spacing: -.015em; padding-bottom: .06em; animation: in .3s cubic-bezier(.2, .8, .2, 1); min-width: 0; }
  .clip { display: flex; align-items: center; gap: clamp(12px, 1.6vw, 24px); position: relative; } .mark { flex: none; width: clamp(34px, 4.4vw, 66px); aspect-ratio: 1; --hole: var(--red); }
  .bar, .title { position: relative; z-index: 1; }
  .globals { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .globals :global(.st) { grid-template-columns: 5em 48px 52px 48px; } .globals :global(.st > *) { height: 54px; } .globals :global(.lb) { display: grid; align-items: center; }
  .name { display: flex; gap: 2px; } .name input { width: 200px; border: 0; border-radius: 3px 0 0 3px; background: #fff; color: #0f1b1c; padding: 0 14px; font-size: 18px; user-select: text; -webkit-user-select: text; }
  .sel { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; font-size: 15px; } select { height: 54px; background: var(--key); color: var(--ink); border: 0; border-radius: 3px; font-size: 17px; font-weight: 600; padding: 0 12px; }
  .prog { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: #fff; transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s linear, opacity .4s; } .prog.done { opacity: 0; }
  .tap { grid-area: tap; min-height: 54px; border: 0; background: var(--ochre); color: var(--bg); font: 800 20px var(--f); }
  .tabs { grid-area: tabs; display: grid; grid-auto-rows: 1fr; border-right: 1px solid var(--line); } .tabs button { border: 0; background: none; color: var(--mut); font: 700 18px var(--f); } .tabs button { position: relative; transition: color .16s; } .tabs button[aria-pressed='true'] { color: var(--bg); }
  /* um bloco só, que corre até a aba escolhida */
  .tabs { position: relative; } .tabs::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: calc(100% / 6); background: var(--ink); transform: translateY(calc(var(--i) * 100%)); transition: transform .3s cubic-bezier(.3, 1.25, .5, 1); } .tabs.away::before { transform: translateY(calc(var(--i) * 100%)) scaleX(0); }
  .main { grid-area: main; min-height: 0; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; } .main > section { min-height: 100%; animation: show .22s cubic-bezier(.2, .8, .2, 1); } .main { overflow-x: hidden; }
  .presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(184px, 1fr)); grid-template-rows: 50px; grid-auto-rows: minmax(74px, 1fr); }
  .fams { grid-column: 1 / -1; display: flex; overflow-x: auto; scrollbar-width: none; background: var(--pan); position: sticky; top: 0; z-index: 2; } .fams button { flex: 1 0 auto; display: flex; align-items: center; justify-content: center; gap: 9px; padding: 0 14px; border: 0; background: none; color: var(--mut); font-weight: 650; white-space: nowrap; --hole: var(--pan); } .fams i { width: 20px; height: 20px; color: var(--fam); } .fams button[aria-pressed='true'] { background: var(--fam, var(--ink)); color: #0f1b1c; --hole: var(--fam); } .fams button[aria-pressed='true'] i { color: #0f1b1c; }
  .pre { padding: 8px 14px; border: 0; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); background: none; text-align: left; position: relative; overflow: hidden; display: grid; align-content: center; gap: 2px; } .pre b { font: 700 20px/1.1 var(--f); font-stretch: 82%; } .pre small { color: var(--mut); font-size: 13.5px; font-stretch: 80%; line-height: 1.15; }
  .pre { isolation: isolate; padding-right: 62px; } .pre i { position: absolute; right: 14px; top: 50%; width: 36px; height: 36px; margin-top: -18px; color: var(--fam); } .pre small { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
  .pre::after { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--fam); transform: scaleY(0); transform-origin: bottom; transition: transform .26s cubic-bezier(.2, .8, .2, 1); } .pre:active { background: var(--key); } .pre:active b { transform: translateX(4px); } .pre b { transition: transform .12s; }
  .pre[aria-pressed='true'] { color: #0f1b1c; --hole: var(--fam); } .pre[aria-pressed='true'] small { color: #0f1b1ccc; } .pre[aria-pressed='true'] i { color: #0f1b1c; } .pre[aria-pressed='true']::after { transform: none; } .pre.wait::after { animation: go .9s ease-in-out infinite alternate; }
  .layers { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(290px, 400px); justify-content: start; padding: 14px 0; } .layers > :global(.ly) { max-width: 420px; }
  .more { width: 220px; padding: 0 18px; display: grid; gap: 8px; align-content: start; } .more button, .del { min-height: 54px; padding: 0 16px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; text-align: left; } .more button:disabled { opacity: .45; } .more button.on { background: var(--ochre); color: var(--bg); }
  h2 { margin: 0; font: 700 18px/1.2 var(--f); }
  .fx { padding: 12px 14px; display: grid; gap: 10px; align-content: start; } .who { display: flex; flex-wrap: wrap; gap: 3px; }
  .who button { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px 0 0; border: 0; background: var(--key); font-weight: 600; text-align: left; line-height: 1.1; } .who b { align-self: stretch; width: 42px; display: grid; place-items: center; background: var(--line); font: 800 19px var(--f); } .who button[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .who button[aria-pressed='true'] b { background: var(--k); color: var(--bg); }
  .rack { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; } .rack > :global(.p) { flex: 0 1 auto; max-width: min(100%, 596px); } .rack :global(.wide .seg button) { padding: 0 10px; }
  .wide { flex-basis: 100%; } .rack .wide, .arp { --key: #0f1b1c26; } .rack :global(.wide .seg button[aria-pressed='true']), .rack :global(.col .seg button[aria-pressed='true']), .arp :global(.p .seg button[aria-pressed='true']) { background: #0f1b1c; color: #fff; } .col { --key: #0f1b1c26; align-self: center; }
  .rack :global(.off), .arp :global(.off) { --key: #213435; } .arp :global(.off .bpm) { --mut: #9db0ad; --key: #213435; }
  .bpm { display: grid; gap: 4px; width: 190px; align-self: center; --key: #0f1b1c26; --mut: #0f1b1c; } .bpm :global(.st) { grid-template-columns: 2.8em 44px minmax(3ch, 1fr) 44px; } .tapt { min-height: 46px; border: 0; border-radius: 3px; background: #0f1b1c; color: #fff; font: 700 16px var(--f); } .tapt:active { background: #fff; color: #0f1b1c; }
  .arp { padding: 14px; display: grid; grid-template-columns: minmax(0, 760px) 240px; gap: 20px; align-content: start; } .arp .row { flex-basis: 100%; display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; font: 700 14px var(--f); } .col2 { --key: #213435; display: grid; align-content: start; }
  .padpage { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 18px; padding: 14px; } .padpage .grid { --cols: 4; min-height: 230px; } .padctl { display: grid; gap: 16px; align-content: start; --arc: var(--red); --rail: var(--line); --cap: var(--key); } .padctl p { margin: 0; color: var(--mut); } .ks { display: flex; gap: 8px; }
  .padbar { grid-area: pads; padding: 3px; border-top: 1px solid var(--line); height: 58px; }
  .picker { padding: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(122px, 1fr)); gap: 16px 10px; align-content: start; } .picker > div { display: grid; gap: 2px; align-content: start; } .picker h2 { margin-bottom: 6px; display: flex; align-items: center; gap: 10px; min-height: 30px; } .picker h2 i { flex: none; width: 24px; height: 24px; color: var(--fam); } .picker button { min-height: 48px; padding: 0 12px; border: 0; background: var(--key); text-align: left; font-weight: 600; font-size: 17px; line-height: 1.1; } .picker button:active, .picker button[aria-pressed='true'] { background: var(--fam); color: var(--bg); }
  .ajustes { padding: 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 24px 60px; align-content: start; } .ajustes > div { display: grid; gap: 18px; align-content: start; } .ajustes p { margin: 0; color: var(--mut); max-width: 70ch; } .del { justify-self: start; }
  .tg { display: flex; gap: 16px; min-height: 54px; cursor: pointer; } .tg input { appearance: none; flex: none; width: 60px; height: 34px; border-radius: 3px; background: var(--key); position: relative; margin: 2px 0 0; } .tg input::after { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 26px; border-radius: 2px; background: var(--mut); transition: transform .16s cubic-bezier(.2, .8, .2, 1); } .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(28px); background: #fff; } .tg span { display: grid; font-weight: 700; font-size: 18px; } .tg small { color: var(--mut); font-size: 15px; font-weight: 500; }
  .kbd { grid-area: kbd; } .bend { grid-area: bend; min-height: 0; } .dim { opacity: .5; } .bendsel { display: grid; gap: 4px; } .bendsel button { min-height: 44px; padding: 0 14px; border: 0; border-radius: 3px; background: #0f1b1c26; color: #0f1b1c; font-weight: 700; } .bendsel button[aria-pressed='true'] { background: #0f1b1c; color: #fff; }
  @keyframes in { from { transform: translateX(calc(var(--d) * 60%)); opacity: 0; } } @keyframes show { from { transform: translateX(calc(var(--d) * 36px)); } } @keyframes go { from { transform: scaleY(.1); } to { transform: scaleY(.45); } }

  @media (max-width: 860px) {
    .app { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'slab slab' 'tap tap' 'tabs tabs' 'main bend' 'pads pads' 'kbd kbd'; grid-template-rows: auto auto auto minmax(0, 1fr) auto clamp(80px, 12vh, 130px); }
    .slab { padding: max(10px, env(safe-area-inset-top)) 14px 12px; } .bar { gap: 8px 12px; flex-wrap: wrap; } .brand { flex: 1; } .panic { min-width: 104px; font-size: 18px; } .cfg { margin: 0; } .flat { padding: 0 13px; }
    .status, .lat, .load, .bar [role='alert'] { order: 2; font-size: 15px; } .status { margin-right: auto; } .bar::after { content: ''; order: 1; flex-basis: 100%; }
    .clip { flex-basis: 100%; } .globals { gap: 6px; } .globals :global(.st) { grid-template-columns: 44px 44px 44px; } .globals :global(.lb) { display: none; } .globals :global(.st > *), .globals .flat { height: 46px; min-height: 46px; }
    .tabs { grid-auto-flow: column; grid-auto-columns: 1fr; grid-auto-rows: 54px; border: 0; border-bottom: 1px solid var(--line); } .tabs button { font-size: 15px; font-stretch: 85%; padding: 0; }
    .presets { grid-template-columns: 1fr 1fr; grid-auto-rows: 78px; } .tabs::before { width: calc(100% / 6); height: 100%; transform: translateX(calc(var(--i) * 100%)); } .tabs.away::before { transform: translateX(calc(var(--i) * 100%)) scaleY(0); } .pre { padding: 6px 48px 6px 12px; } .pre i { right: 9px; width: 30px; height: 30px; margin-top: -15px; } .pre b { font-size: 19px; } .layers { grid-auto-columns: 100%; } .rack > :global(.p) { flex: 1 1 auto; } .arp, .padpage { grid-template-columns: minmax(0, 1fr); } .arp .row { grid-template-columns: 1fr; gap: 4px; } .padpage .grid { --cols: 3; min-height: 250px; } .picker { grid-template-columns: 1fr 1fr; } .padbar { overflow-x: auto; } .padbar :global(.pads) { min-width: 620px; }
  }
  @media (max-height: 520px) and (orientation: landscape) {
    .app { grid-template-columns: 96px minmax(0, 1fr) auto; grid-template-areas: 'slab slab slab' 'tap tap tap' 'tabs main bend' 'pads pads pads' 'kbd kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) auto 20dvh; }
    .slab { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 14px; padding: max(5px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) 7px max(14px, env(safe-area-inset-left)); } .title { order: -1; } .globals { display: none; } h1 { font-size: 32px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .clip { flex-basis: 0; }
    .bar { flex-wrap: nowrap; gap: 14px; } .bar::after, .brand { display: none; } .status, .lat, .load, .bar [role='alert'] { order: 0; margin: 0; } .panic, .flat { height: 46px; min-height: 46px; }
    .tabs { grid-auto-flow: row; grid-auto-columns: auto; grid-auto-rows: 1fr; border: 0; border-right: 1px solid var(--line); } .tabs button { min-height: 0; }
    .presets { grid-template-columns: repeat(auto-fill, minmax(172px, 1fr)); grid-template-rows: 42px; grid-auto-rows: 58px; } .fams button { padding: 0 11px; font-size: 15px; } .tabs::before { width: 100%; height: calc(100% / 6); transform: translateY(calc(var(--i) * 100%)); } .tabs.away::before { transform: translateY(calc(var(--i) * 100%)) scaleX(0); } .mark { width: 28px; } .pre small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .layers { --fader-min: 0px; grid-auto-columns: minmax(480px, 1fr); grid-template-rows: minmax(0, 1fr); height: 100%; padding: 8px 0; } .layers > :global(.ly) { grid-template-columns: 150px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); max-width: none; } .layers :global(.ly header) { flex-wrap: wrap; align-content: start; } .layers :global(.nm) { flex: 1 0 calc(100% - 72px); } .layers :global(.ctl) { overflow: auto; }
    .rack > :global(.p) { flex: 0 1 auto; max-width: 100%; } .fx { padding: 6px 8px; } .padpage.drumpage { grid-template-columns: minmax(0, 1fr) 236px; } .drumpage :global(.seg button) { padding: 0 8px; } .drumpage .tg small, .drumpage.ok .padctl p { display: none; } .fx :global(header), .fx :global(header button) { min-height: 34px; } .fx :global(.seg button) { min-height: 38px; } .padbar { height: 44px; } .padbar :global(.pads) { min-width: 0; } .padbar :global(button) { min-height: 0; font-size: 19px; } .padpage { grid-template-columns: minmax(0, 1fr) 330px; padding: 8px; height: 100%; min-height: 0; } .padpage .grid { --cols: 6; min-height: 0; } .padctl { gap: 6px; overflow: auto; } .arp { grid-template-columns: minmax(0, 1fr) 210px; padding: 8px; } .arp .row { grid-template-columns: 84px minmax(0, 1fr); }
  }
</style>
