<script lang="ts">
  import { onMount } from 'svelte';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { loadInstrument, pickQuality, type Instrument } from '../samples/sample-loader';
  import { defaultLayer, defaultPreset, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, clearSplits } from '../core/split';
  import { parseMidi, route } from '../core/router';
  import type { Layer, Preset, VelocityCurve } from '../core/types';
  import { loadSettings, saveSettings, type Settings } from './settings';

  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (n: number) => `${NOTE[n % 12]}${Math.floor(n / 12) - 1}`;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasMidi = 'requestMIDIAccess' in navigator;
  const settings = $state<Settings>(loadSettings());
  const quality = settings.quality === 'auto' ? pickQuality() : settings.quality;

  let preset = $state<Preset>(defaultPreset());
  let presets = $state<Preset[]>([]);
  let notes = $state<number[]>([]);
  let midi = $state<MidiStatus>({ connected: false, name: null });
  let lat = $state({ midi: 0, out: 0 });
  let progress = $state(0);
  let offline = $state(0);
  let needsTap = $state(true);
  let learning = $state(false);
  let credit = $state('');
  let loadError = $state('');
  let tab = $state<'camadas' | 'presets' | 'ajustes'>('camadas');
  let naming = $state(false);
  let newName = $state('');
  let hits = $state<{ n: number; v: number }[]>([0, 1, 2, 3].map(() => ({ n: 0, v: 0 })));
  let engine: AudioEngine | null = null;
  let inst: Instrument | null = null;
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
    presets = await store.list();
  }

  function commit(p: Preset) {
    preset = validatePreset(p);
    const s = snap();
    engine?.setPreset(s);
    // debounce por preset: trocar de preset grava na hora o que estava pendente do anterior
    if (pending && pending.id !== s.id) flush();
    pending = s;
    clearTimeout(saveT);
    saveT = window.setTimeout(flush, 300);
  }
  const setLayer = (i: number, l: Layer) => commit({ ...preset, layers: preset.layers.map((x, j) => (j === i ? l : x)) });
  const removeLayer = (i: number) => commit({ ...preset, layers: preset.layers.filter((_, j) => j !== i) });
  const addLayer = () => commit({ ...preset, layers: [...preset.layers, defaultLayer(Math.max(...preset.layers.map((l) => l.id)) + 1)] });

  /** troca de timbre: só manda o preset ao worklet; notas soando continuam no som antigo */
  function choose(p: Preset) {
    if (p.id === preset.id) return;
    if (pending) flush();
    preset = validatePreset(structuredClone($state.snapshot(p)));
    engine?.setPreset(snap());       // uma mensagem pequena; notas soando seguem no som antigo
    store.setLast(preset.id);        // sem regravar nem recarregar a lista durante a música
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
    presets = await store.list();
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

  function panic() { engine?.panic(); notes = []; }

  let lastNote = 0;
  function onMidi(d: Uint8Array, ts: number) {
    engine?.sendMidi(d, ts);
    lastNote = performance.now();
    if (engine?.suspended) activate();
    const ev = parseMidi(d);
    if (ev?.type !== 'noteon') return;
    if (learning) { learning = false; commit(addSplit(snap(), ev.note)); return; }
    for (const t of route(preset, ev.note, ev.vel)) {
      const i = preset.layers.findIndex((l) => l.id === t.layerId);
      if (i >= 0) hits[i] = { n: hits[i].n + 1, v: t.velocity / 127 };
    }
  }

  function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
    settings[k] = v;
    saveSettings($state.snapshot(settings));
    if (k === 'precise') engine?.setPrecise(v as boolean);
  }

  async function loadPiano() {
    if (!engine) return;
    loadError = ''; progress = 0;
    try {
      inst = await loadInstrument(`${import.meta.env.BASE_URL}samples/salamander`, engine.ctx, quality,
        (l, t) => (progress = l / t), (name, s) => engine!.loadSamples(name, s), (id, data) => { engine!.sendTail(id, data); stats.tails++; });
      engine.needCb = (id) => inst?.tails.need(id);
      inst.tails.onFail = (id) => engine?.tailFailed(id);
      credit = inst.manifest.credit;
      inst.prefetch((d, t) => (offline = d / t), () => performance.now() - lastNote > 3000);
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
      if (e.code === 'Space' && !typing) { e.preventDefault(); panic(); }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing && presets.length > 1 && !(e.target instanceof HTMLInputElement)) {
        const i = presets.findIndex((p) => p.id === preset.id);
        choose(presets[(i + (e.key === 'ArrowRight' ? 1 : presets.length - 1)) % presets.length]);
      }
    };
    const onVis = () => { if (document.visibilityState === 'visible' && !needsTap) requestWake(); };
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (engine) lat = { midi: engine.midiMs, out: engine.outputMs() }; }, 1000);
    (async () => {
      engine = await AudioEngine.create({ lowLatency: settings.lowLatency, quality });
      engine.onNotes((n) => (notes = n));
      engine.setPrecise(settings.precise);
      needsTap = engine.suspended;
      engine.ctx.addEventListener('statechange', () => { needsTap = engine!.suspended; });
      requestWake();
      navigator.storage?.persist?.().catch(() => {});
      const last = await store.getLast();
      presets = await store.list();
      if (!presets.length) { await store.save(last); presets = [last]; }
      commit(last);
      // cabo removido: silencia tudo e solta o pedal (o pedal físico também foi desconectado)
      if (hasMidi) new MidiService(browserMidiAccess).start(onMidi, (s) => (midi = s), () => { panic(); engine?.sendMidi(new Uint8Array([0xb0, 64, 0])); });
      await loadPiano();
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  });

  const total = $derived(lat.midi + lat.out);
</script>

{#if ios || !hasMidi}
  <div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>
{/if}

<main class="app" data-tab={tab}>
  <header class="top">
    <span class="brand" aria-label="Teklas">Teklas</span>
    <span class="now" aria-hidden="true">{preset.name}</span>
    <span class={['chip', { ok: midi.connected }]} data-testid="midi-status"><i></i>{midi.connected ? midi.name : 'Conecte o teclado'}</span>
    <span class="lat" data-testid="latency" title="MIDI até o motor {lat.midi.toFixed(1)} ms; saída de áudio {lat.out.toFixed(1)} ms">
      {#if total}<b>{total.toFixed(1)}</b> ms<small>motor {lat.midi.toFixed(1)} + saída {lat.out.toFixed(1)}</small>{/if}
    </span>
    {#if loadError}
      <span class="err" role="alert">{loadError} <button type="button" class="btn" onclick={loadPiano}>Tentar de novo</button></span>
    {:else if progress < 1}
      <span class="load" data-testid="progress">Carregando piano {Math.round(progress * 100)}%<i style="--p:{progress}"></i></span>
    {/if}
    <button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo">Pânico</button>
  </header>

  <section class="hero">
    {#key preset.id}<h1 data-testid="preset-name">{preset.name}</h1>{/key}
    <div class="globals">
      <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
      <label class="sel"><span>Toque</span>
        <select value={preset.velocityCurve} onchange={(e) => commit({ ...preset, velocityCurve: e.currentTarget.value as VelocityCurve })}>
          <option value="soft">Suave</option><option value="normal">Normal</option>
          <option value="hard">Firme</option><option value="fixed">Fixo</option>
        </select>
      </label>
      <button type="button" class={['btn', { on: learning }]} data-testid="split-learn" disabled={preset.zones.length >= 4}
        onclick={() => (learning = !learning)}>{learning ? 'Toque a tecla da divisão' : 'Definir divisão'}</button>
      {#if preset.zones.length}<button type="button" class="btn ghost" onclick={() => commit(clearSplits(snap()))}>Remover divisões</button>{/if}
    </div>
  </section>

  <nav class="tabs" aria-label="Seções">
    {#each [['camadas', 'Camadas'], ['presets', 'Presets'], ['ajustes', 'Ajustes']] as [k, label] (k)}
      <button type="button" aria-pressed={tab === k} onclick={() => (tab = k as typeof tab)}>{label}</button>
    {/each}
  </nav>

  <section class="panel layers" data-panel="camadas">
    {#each preset.layers as l, i (l.id)}
      <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={zoneLabel(l)} hit={hits[i]}
        onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
    {/each}
    {#if preset.layers.length < 4}<button type="button" class="add" onclick={addLayer}>Adicionar camada</button>{/if}
  </section>

  <aside class="panel side" data-panel="presets">
    <h2>Presets</h2>
    <div class="plist">
      {#each presets as p (p.id)}
        <button type="button" class="pre" aria-pressed={p.id === preset.id} onclick={() => choose(p)}>{p.name}</button>
      {/each}
    </div>
    {#if naming}
      <form class="name" onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
        <input bind:value={newName} placeholder="Nome da música ou do som" aria-label="Nome do novo preset" />
        <button type="submit" class="btn on">Salvar</button>
      </form>
    {:else}
      <div class="row">
        <button type="button" class="btn" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>
        {#if presets.length > 1}<button type="button" class="btn ghost" onclick={removePreset}>Excluir este</button>{/if}
      </div>
    {/if}
  </aside>

  <aside class="panel side" data-panel="ajustes">
    <h2>Ajustes</h2>
    <label class="tg"><input type="checkbox" checked={settings.lowLatency} onchange={(e) => setSetting('lowLatency', e.currentTarget.checked)} />
      <span>Latência mínima<small>Menor buffer do aparelho. Se ouvir estalos, desligue. Vale ao reabrir.</small></span></label>
    <label class="tg"><input type="checkbox" checked={settings.precise} onchange={(e) => setSetting('precise', e.currentTarget.checked)} />
      <span>Tempo preciso<small>Notas no ritmo exato do toque, com um atraso fixo de um bloco de áudio (≈ 2,7 ms). Desligado: atraso mínimo.</small></span></label>
    <label class="sel"><span>Qualidade</span>
      <select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}>
        <option value="auto">Automática ({quality === 'alta' ? '16 camadas' : '8 camadas'})</option>
        <option value="alta">Alta: 16 camadas</option><option value="leve">Leve: 8 camadas</option>
      </select></label>
    <p class="meta">Uso offline: {offline >= 1 ? 'piano completo salvo' : `baixando ${Math.round(offline * 100)}%`}</p>
    {#if credit}<p class="meta">{credit}</p>{/if}
  </aside>

  <section class="kbd"><Keyboard {notes} {preset} /></section>
</main>

{#if needsTap}
  <button type="button" class="tap" data-testid="tap" onclick={activate}><span>Toque para ativar o som</span></button>
{/if}

<style>
  .warn { background: var(--red); color: var(--night); padding: 12px 16px; font-weight: 600; }
  .app { height: 100dvh; overflow: hidden; display: grid; gap: 14px;
    grid-template-columns: minmax(0, 1fr) minmax(260px, 320px);
    grid-template-areas: 'top top' 'hero hero' 'layers presets' 'layers ajustes' 'kbd kbd';
    grid-template-rows: auto auto auto minmax(0, 1fr) clamp(130px, 22vh, 210px);
    padding: max(14px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); }
  .top { grid-area: top; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
  .brand { font: 800 26px/1 var(--display); letter-spacing: -.04em; color: var(--red); text-shadow: 0 0 24px rgba(255, 43, 69, .45); }
  .chip { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; background: var(--merlot);
    box-shadow: inset 0 0 0 1px var(--line); color: var(--dust); }
  .chip i { width: 9px; height: 9px; border-radius: 50%; background: var(--line); }
  .chip.ok { color: var(--porcelain); } .chip.ok i { background: var(--seaglass); box-shadow: 0 0 10px var(--seaglass); animation: beat 2.4s ease-in-out infinite; }
  .lat { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; color: var(--dust); line-height: 1.1; font-variant-numeric: tabular-nums; }
  .lat small { margin-left: 6px; }
  .lat b { color: var(--porcelain); font: 700 20px var(--ui); } .lat small { font-size: 12px; }
  .load { display: grid; gap: 4px; color: var(--dust); font-size: 14px; min-width: 150px; }
  .load i { height: 4px; border-radius: 2px; background: var(--line); position: relative; overflow: hidden; }
  .load i::after { content: ''; position: absolute; inset: 0; background: var(--red); transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s var(--out); }
  .err { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; color: var(--red); font-weight: 600; }
  .panic { margin-left: auto; min-width: 140px; height: 60px; border: 0; border-radius: 18px; color: #fff;
    background: linear-gradient(180deg, var(--red), var(--red-deep)); font: 700 18px var(--display); letter-spacing: -.01em;
    box-shadow: 0 10px 30px rgba(255, 43, 69, .35), inset 0 1px 0 rgba(255,255,255,.25); position: relative; transition: transform .12s var(--out); }
  .panic:active { transform: scale(.95); }
  .panic:active::after { content: ''; position: absolute; inset: -6px; border-radius: 22px; border: 2px solid var(--red); animation: ring .5s var(--out) forwards; }
  .hero { grid-area: hero; display: grid; gap: 14px; }
  h1 { margin: 0; font: 700 clamp(30px, 5.6vw, 64px)/1 var(--display); letter-spacing: -.045em; animation: rise .42s var(--spring); }
  .globals { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; }
  .globals :global(.st) { width: min(100%, 280px); }
  .sel { display: grid; grid-template-columns: 4.5em 1fr; align-items: center; gap: 8px; color: var(--dust); font-size: 14px; min-width: 200px; }
  select { height: 48px; background: var(--merlot-2); border: 0; box-shadow: inset 0 0 0 1px var(--line); border-radius: 14px; font-size: 16px; padding: 0 12px; }
  .btn { min-height: 56px; padding: 0 20px; border-radius: 16px; border: 0; background: var(--merlot-2); box-shadow: inset 0 0 0 1px var(--line);
    font: 600 17px var(--ui); transition: transform .12s var(--out), background .2s var(--out), color .2s; }
  .btn:active { transform: scale(.96); }
  .btn.on { background: var(--porcelain); color: var(--night); }
  .btn.ghost { background: none; color: var(--dust); }
  .tabs { display: none; }
  .panel { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
  .now { display: none; }
  .layers { grid-area: layers; display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); align-content: start; }
  .add { min-height: 80px; border-radius: 22px; border: 1.5px dashed var(--line); background: none; color: var(--dust); font: 600 15px var(--display); transition: border-color .2s, color .2s; }
  .add:hover { border-color: var(--red); color: var(--porcelain); }
  .side { background: var(--merlot); border-radius: 22px; padding: 16px; display: grid; gap: 12px; align-content: start; box-shadow: inset 0 0 0 1px var(--line); }
  [data-panel='presets'] { grid-area: presets; } [data-panel='ajustes'] { grid-area: ajustes; }
  h2 { margin: 0; font: 600 15px var(--display); color: var(--dust); }
  .plist { display: grid; gap: 8px; }
  .pre { min-height: 56px; text-align: left; padding: 0 16px; border: 0; border-radius: 16px; background: var(--merlot-2); font: 600 17px var(--ui);
    box-shadow: inset 0 0 0 1px var(--line); transition: background .25s var(--out), color .25s, transform .12s var(--out); }
  .pre:active { transform: scale(.97); }
  .pre[aria-pressed='true'] { background: linear-gradient(90deg, var(--red), var(--red-deep)); color: #fff; box-shadow: 0 8px 22px rgba(255, 43, 69, .3); }
  .row, .name { display: flex; flex-wrap: wrap; gap: 8px; }
  .name input { flex: 1; min-width: 160px; height: 56px; border: 0; border-radius: 16px; padding: 0 14px; background: var(--night); box-shadow: inset 0 0 0 1px var(--line); font-size: 16px; }
  .tg { display: flex; gap: 12px; align-items: flex-start; min-height: 56px; cursor: pointer; }
  .tg input { appearance: none; flex: none; width: 52px; height: 30px; border-radius: 15px; background: var(--merlot-2); box-shadow: inset 0 0 0 1px var(--line); position: relative; margin: 2px 0 0; transition: background .25s var(--out); }
  .tg input::after { content: ''; position: absolute; top: 4px; left: 4px; width: 22px; height: 22px; border-radius: 50%; background: var(--dust); transition: transform .35s var(--spring), background .25s; }
  .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(22px); background: #fff; }
  .tg span { display: grid; } .tg small { color: var(--dust); font-size: 13px; }
  .meta { margin: 0; color: var(--dust); font-size: 13px; }
  .kbd { grid-area: kbd; background: #0d0407; border-radius: 18px; padding: 8px; box-shadow: inset 0 0 0 1px var(--line), 0 -10px 40px rgba(255, 43, 69, .06); }
  .tap { position: fixed; inset: 0; z-index: 10; border: 0; background: rgba(27, 11, 16, .9); display: grid; place-items: center; }
  .tap span { display: grid; place-items: center; width: min(78vw, 340px); aspect-ratio: 1; border-radius: 50%; text-align: center; padding: 40px;
    background: radial-gradient(circle, var(--red), var(--red-deep)); color: #fff; font: 700 clamp(20px, 4vw, 28px)/1.15 var(--display);
    box-shadow: 0 0 0 0 rgba(255, 43, 69, .5); animation: pulse 1.8s var(--out) infinite; }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(255, 43, 69, .45); } 100% { box-shadow: 0 0 0 40px rgba(255, 43, 69, 0); } }
  @keyframes rise { from { transform: translateY(14px); opacity: 0; } }
  @keyframes ring { to { transform: scale(1.12); opacity: 0; } }
  @keyframes beat { 50% { opacity: .55; } }

  /* tablet e celular em retrato: uma coluna, abas para presets e ajustes */
  @media (max-width: 860px) {
    .app { gap: 10px; grid-template-columns: minmax(0, 1fr); grid-template-areas: 'top' 'hero' 'tabs' 'panel' 'kbd'; grid-template-rows: auto auto auto minmax(0, 1fr) clamp(110px, 18vh, 170px); }
    .lat small { display: none; }
    .panic { min-width: 104px; height: 52px; font-size: 15px; border-radius: 16px; }
    .top { gap: 8px 12px; }
    .load { min-width: 120px; }
    .globals { gap: 8px; } .sel { min-width: 0; flex: 1; }
    .tabs { grid-area: tabs; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: var(--merlot); border-radius: 18px; padding: 5px; box-shadow: inset 0 0 0 1px var(--line); }
    .tabs button { min-height: 52px; border: 0; border-radius: 14px; background: none; color: var(--dust); font: 600 16px var(--ui); transition: background .25s var(--out), color .2s; }
    .tabs button[aria-pressed='true'] { background: var(--red); color: #fff; }
    .panel { grid-area: panel; display: none; }
    .app[data-tab='camadas'] [data-panel='camadas'], .app[data-tab='presets'] [data-panel='presets'], .app[data-tab='ajustes'] [data-panel='ajustes'] { display: grid; animation: rise .3s var(--out); }
  }
  /* celular em paisagem (modo palco): tudo numa tela, teclado sempre visível embaixo */
  @media (max-height: 520px) and (orientation: landscape) {
    .app { height: 100dvh; min-height: 0; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
      grid-template-areas: 'top top' 'tabs panel' 'kbd kbd'; grid-template-rows: auto minmax(0, 1fr) 36dvh; overflow: hidden; }
    .app { grid-template-columns: 120px minmax(0, 1fr); }
    .now { display: block; font: 700 17px var(--display); letter-spacing: -.03em; max-width: 30vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chip { padding: 6px 10px; font-size: 14px; }
    .layers :global(.ly) { height: 100%; grid-template-rows: auto minmax(0, 1fr); padding: 10px; gap: 8px; }
    .layers :global(.body) { min-height: 0; --fader-min: 0px; }
    .layers :global(.ctl) { overflow: auto; }
    .layers :global(.pw) { width: 48px; height: 48px; }
    .hero { display: none; }
    .brand { font-size: 20px; } .panic { height: 48px; min-width: 110px; font-size: 15px; } .lat small { display: none; }
    .tabs { display: grid; grid-area: tabs; grid-template-columns: 1fr; align-content: start; gap: 6px; background: none; padding: 0; box-shadow: none; }
    .tabs button { min-height: 48px; border: 0; border-radius: 14px; background: var(--merlot); box-shadow: inset 0 0 0 1px var(--line); color: var(--dust); font: 600 16px var(--ui); }
    .tabs button[aria-pressed='true'] { background: var(--red); color: #fff; }
    .panel { grid-area: panel; display: none; overflow: auto; overscroll-behavior: contain; }
    .app[data-tab='camadas'] [data-panel='camadas'], .app[data-tab='presets'] [data-panel='presets'], .app[data-tab='ajustes'] [data-panel='ajustes'] { display: grid; }
    .layers { grid-auto-flow: column; grid-template-columns: none; grid-auto-columns: minmax(260px, 1fr); overflow-x: auto; scroll-snap-type: x mandatory; }
    .layers > :global(*) { scroll-snap-align: start; }
    .kbd { padding: 4px; }
  }
</style>
