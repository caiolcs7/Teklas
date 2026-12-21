<script lang="ts">
  import { onMount } from 'svelte';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { loadInstrument, pickQuality } from '../samples/sample-loader';
  import { defaultLayer, defaultPreset, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, clearSplits } from '../core/split';
  import { parseMidi } from '../core/router';
  import type { Layer, Preset, VelocityCurve } from '../core/types';

  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (n: number) => `${NOTE[n % 12]}${Math.floor(n / 12) - 1}`;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasMidi = 'requestMIDIAccess' in navigator;

  let preset = $state<Preset>(defaultPreset());
  let notes = $state<number[]>([]);
  let midi = $state<MidiStatus>({ connected: false, name: null });
  let latency = $state(0);
  let progress = $state(0);
  let needsTap = $state(true);
  let learning = $state(false);
  let credit = $state('');
  let loadError = $state('');
  let engine: AudioEngine | null = null;
  const store = new PresetStore();
  let saveT = 0;

  const snap = () => $state.snapshot(preset) as Preset;

  function commit(p: Preset) {
    preset = validatePreset(p);
    const s = snap();
    engine?.setPreset(s);
    clearTimeout(saveT);
    saveT = window.setTimeout(() => { store.save(s); store.setLast(s.id); }, 300);
  }
  const setLayer = (i: number, l: Layer) => commit({ ...preset, layers: preset.layers.map((x, j) => (j === i ? l : x)) });
  const removeLayer = (i: number) => commit({ ...preset, layers: preset.layers.filter((_, j) => j !== i) });
  const addLayer = () => commit({ ...preset, layers: [...preset.layers, defaultLayer(Math.max(...preset.layers.map((l) => l.id)) + 1)] });

  function zoneLabel(l: Layer) {
    const z = preset.zones.find((z) => z.id === l.zoneId);
    return z ? `${noteName(z.low)} a ${noteName(z.high)}` : 'Teclado inteiro';
  }

  async function activate() {
    if (!engine) return;
    await engine.resume().catch(() => {});
    needsTap = engine.suspended;
    latency = engine.latencyMs();
    requestWake();
  }

  let wake: { release(): Promise<void> } | null = null;
  async function requestWake() {
    try { wake = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<typeof wake> } }).wakeLock?.request('screen') ?? null; } catch { /* sem wake lock */ }
  }

  async function loadPiano() {
    if (!engine) return;
    loadError = ''; progress = 0;
    try {
      const m = await loadInstrument(`${import.meta.env.BASE_URL}samples/salamander`, engine.ctx, pickQuality(),
        (l, t) => (progress = l / t), (s) => engine!.loadSamples('salamander', s));
      credit = m.credit;
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  }

  function panic() { engine?.panic(); notes = []; }

  function onMidi(d: Uint8Array) {
    engine?.sendMidi(d);
    if (engine?.suspended) activate();
    if (learning) {
      const ev = parseMidi(d);
      if (ev?.type === 'noteon') { learning = false; commit(addSplit(snap(), ev.note)); }
    }
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement && e.target.type === 'number')) { e.preventDefault(); panic(); }
    };
    const onVis = () => { if (document.visibilityState === 'visible' && !needsTap) requestWake(); };
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    (async () => {
      engine = await AudioEngine.create();
      engine.onNotes((n) => (notes = n));
      needsTap = engine.suspended;
      latency = engine.latencyMs();
      // contexto suspenso a qualquer momento (ligação no Android, troca de saída de áudio) volta a pedir toque
      engine.ctx.addEventListener('statechange', () => { needsTap = engine!.suspended; latency = engine!.latencyMs(); });
      requestWake();
      navigator.storage?.persist?.().catch(() => {});
      commit(await store.getLast());
      if (hasMidi) new MidiService(browserMidiAccess).start(onMidi, (s) => (midi = s), panic);
      await loadPiano();
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
  });
</script>

{#if ios || !hasMidi}
  <div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>
{/if}

<main class="stage">
  <header class="bar">
    <span class="brand">LCA<b>STAGE</b></span>
    <span class={["chip", { ok: midi.connected }]} data-testid="midi-status">
      <i></i>{midi.connected ? midi.name : 'Conecte o teclado'}
    </span>
    <span class="meta" data-testid="latency">{latency ? `${latency.toFixed(1)} ms` : ''}</span>
    {#if loadError}
      <span class="err" role="alert">{loadError} <button type="button" class="btn" onclick={loadPiano}>Tentar de novo</button></span>
    {:else if progress < 1}<span class="meta" data-testid="progress">Carregando piano {Math.round(progress * 100)}%</span>{/if}
  </header>

  <section class="head">
    <h1 data-testid="preset-name">{preset.name}</h1>
    <div class="globals">
      <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
      <label class="sel">
        <span>Toque</span>
        <select value={preset.velocityCurve} onchange={(e) => commit({ ...preset, velocityCurve: e.currentTarget.value as VelocityCurve })}>
          <option value="soft">Suave</option><option value="normal">Normal</option>
          <option value="hard">Firme</option><option value="fixed">Fixo</option>
        </select>
      </label>
      <div class="split">
        <button type="button" class={["btn", { on: learning }]} data-testid="split-learn" disabled={preset.zones.length >= 4}
          onclick={() => (learning = !learning)}>{learning ? 'Toque a tecla da divisão' : 'Definir divisão'}</button>
        {#if preset.zones.length}<button type="button" class="btn ghost" onclick={() => commit(clearSplits(snap()))}>Remover divisões</button>{/if}
      </div>
    </div>
  </section>

  <section class="layers">
    {#each preset.layers as l, i (l.id)}
      <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={zoneLabel(l)}
        onchange={(x) => setLayer(i, x)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
    {/each}
    {#if preset.layers.length < 4}
      <button type="button" class="add" onclick={addLayer}>Adicionar camada</button>
    {/if}
  </section>

  <section class="kbd"><Keyboard {notes} {preset} /></section>

  {#if credit}<footer class="credit">{credit}</footer>{/if}
</main>

<button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo">PÂNICO</button>

{#if needsTap}
  <button type="button" class="tap" data-testid="tap" onclick={activate}>Toque para ativar o som</button>
{/if}

<style>
  :global(:root) {
    --bg: #111214; --panel: #17181b; --panel2: #1c1e21; --key: #24262a; --line: #2c2f34;
    --ink: #ebe7df; --muted: #8d9198; --hot: #ff4d3d;
    --display: 'Bahnschrift', 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', system-ui, sans-serif;
    color-scheme: dark;
  }
  :global(*) { box-sizing: border-box; min-width: 0; -webkit-tap-highlight-color: transparent; }
  :global(html, body) { margin: 0; height: 100%; background: var(--bg); color: var(--ink);
    font: 16px/1.4 system-ui, 'Segoe UI', Roboto, sans-serif; overscroll-behavior: none; }
  :global(button) { font: inherit; cursor: pointer; user-select: none; -webkit-user-select: none; touch-action: manipulation; }
  :global(:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }
  .warn { background: var(--hot); color: #fff; padding: 12px 16px; font-weight: 600; }
  .stage { min-height: 100dvh; display: grid; grid-template-rows: auto auto 1fr clamp(120px, 24vh, 220px) auto; gap: clamp(10px, 2vw, 18px);
    padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) calc(88px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
  .brand { font: 700 18px var(--display); letter-spacing: .02em; } .brand b { color: var(--hot); margin-left: 4px; }
  .chip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: var(--panel2);
    border: 1px solid var(--line); color: var(--muted); font-size: 14px; }
  .chip i { width: 8px; height: 8px; border-radius: 50%; background: #555; }
  .chip.ok { color: var(--ink); } .chip.ok i { background: #4ade80; box-shadow: 0 0 8px #4ade80; }
  .meta { color: var(--muted); font-size: 14px; font-variant-numeric: tabular-nums; }
  .head { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
  h1 { margin: 0; font: 600 clamp(32px, 6vw, 56px)/1.05 var(--display); }
  .globals { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); align-items: center; }
  .sel { display: grid; grid-template-columns: 1fr 2fr; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; }
  select { height: 44px; background: var(--key); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; font-size: 16px; padding: 0 10px; }
  .split { display: flex; gap: 8px; flex-wrap: wrap; }
  .btn { min-height: 56px; padding: 0 18px; border-radius: 10px; background: var(--key); color: var(--ink); border: 1px solid var(--line); font: 600 16px var(--display); }
  .btn.on { background: var(--ink); color: var(--bg); }
  .btn.ghost { background: none; color: var(--muted); }
  .layers { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); align-content: start; }
  .add { min-height: 56px; border: 1px dashed var(--line); border-radius: 12px; background: none; color: var(--muted); font: 600 16px var(--display); }
  .kbd { background: #0a0a0b; border-radius: 12px; padding: 8px; border: 1px solid var(--line); }
  .err { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; color: var(--hot); font-weight: 600; }
  .credit { color: var(--muted); font-size: 13px; }
  .panic { position: fixed; right: max(12px, env(safe-area-inset-right)); bottom: max(12px, env(safe-area-inset-bottom));
    min-width: 132px; height: 64px; border-radius: 14px; border: 0; background: var(--hot); color: #fff;
    font: 700 20px var(--display); letter-spacing: .06em; box-shadow: 0 6px 20px rgba(255, 77, 61, .35); z-index: 5; }
  .panic:active { transform: scale(.97); }
  .tap { position: fixed; inset: 0; z-index: 10; border: 0; background: rgba(10, 10, 11, .88); color: var(--ink);
    font: 600 clamp(24px, 5vw, 40px) var(--display); }
  @media (prefers-reduced-motion: reduce) { :global(*) { transition: none !important; } }
</style>
