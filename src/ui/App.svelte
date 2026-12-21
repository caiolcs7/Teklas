<script lang="ts">
  import { onMount } from 'svelte';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import Fader from './Fader.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { loadInstrument, pickQuality, type Instrument } from '../samples/sample-loader';
  import { defaultLayer, defaultPreset, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, clearSplits } from '../core/split';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import type { Layer, Preset, Tone, VelocityCurve } from '../core/types';
  import { loadSettings, saveSettings, type Settings } from './settings';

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
  let credit = $state('');
  let loadError = $state('');
  let tab = $state<'presets' | 'camadas' | 'som'>('presets');
  let config = $state(false);
  let drops = $state(0);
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
    presets = await listed();
  }
  /** ordem de fábrica primeiro, depois os seus por nome */
  async function listed() {
    const at = (p: Preset) => { const i = FACTORY.findIndex((f) => f.id === p.id); return i < 0 ? 99 : i; };
    return (await store.list()).sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name));
  }
  /** primeira abertura: grava os presets de fábrica uma única vez (apagar um deles é definitivo) */
  async function seed() {
    const KEY = 'teklas:factory';
    let done = false; try { done = localStorage.getItem(KEY) === '1'; } catch { /* sem armazenamento */ }
    const have = await store.list();
    if (!done) {
      for (const f of FACTORY) if (!have.some((p) => p.id === f.id || p.name === f.name)) await store.save(f);
      try { localStorage.setItem(KEY, '1'); } catch { /* sem armazenamento */ }
    }
    presets = await listed();
    if (!presets.length) presets = FACTORY.map((f) => structuredClone(f));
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

  function panic() { engine?.panic(); notes = []; }

  function connectMidi() {
    if (!hasMidi) return;
    // cabo removido: silencia tudo e solta o pedal (o pedal físico também foi desconectado)
    new MidiService(browserMidiAccess).start(onMidi, (s) => (midi = s), () => { panic(); engine?.sendMidi(new Uint8Array([0xb0, 64, 0])); });
  }

  /** knobs de som: durante o arrasto só o motor muda; ao soltar, grava */
  const TONES: { k: keyof Tone; label: string; bi: boolean }[] = [
    { k: 'bright', label: 'Brilho', bi: true }, { k: 'body', label: 'Corpo', bi: true },
    { k: 'room', label: 'Ambiente', bi: false }, { k: 'size', label: 'Espaço', bi: false }, { k: 'comp', label: 'Pressão', bi: false },
  ];
  const toneOf = (k: keyof Tone, bi: boolean, v: number): Preset => ({ ...snap(), tone: { ...snap().tone, [k]: bi ? v * 2 - 1 : v } });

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
    if (k === 'mono') engine?.setMono(v as boolean);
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
      await loadPiano();
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) removeEventListener(t, wakeUp, true); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  });

  const total = $derived(lat.midi + lat.out);
</script>

{#if ios || !hasMidi}
  <div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>
{/if}

<main class={['app', { config }]} data-tab={tab}>
  <header class="slab">
    <div class="bar">
      <span class="brand">Teklas</span>
      {#if midi.blocked}
        <button type="button" class="status" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
      {:else}<span class="status" data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
      <span class="lat" data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
      {#if loadError}<span role="alert">{loadError} <button type="button" class="flat" onclick={loadPiano}>Tentar de novo</button></span>
      {:else if progress < 1}<span class="load" data-testid="progress">Carregando piano {Math.round(progress * 100)}%</span>{/if}
      <button type="button" class="flat cfg" aria-pressed={config} onclick={() => (config = !config)}>Ajustes</button>
      <button type="button" class="panic" data-testid="panic" onclick={panic} aria-label="Pânico: silenciar tudo">Pânico</button>
    </div>
    <div class="title">
      <div class="clip">{#key preset.id}<h1 data-testid="preset-name">{preset.name}</h1>{/key}</div>
      <div class="globals">
        <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(v) => commit({ ...preset, globalTranspose: v })} />
        <label class="sel"><span>Toque</span>
          <select value={preset.velocityCurve} onchange={(e) => commit({ ...preset, velocityCurve: e.currentTarget.value as VelocityCurve })}>
            <option value="soft">Suave</option><option value="normal">Normal</option>
            <option value="hard">Firme</option><option value="fixed">Fixo</option>
          </select></label>
        <button type="button" class={['flat', { on: learning }]} data-testid="split-learn" disabled={preset.zones.length >= 4}
          onclick={() => (learning = !learning)}>{learning ? 'Toque a tecla da divisão' : 'Definir divisão'}</button>
        {#if preset.zones.length}<button type="button" class="flat" onclick={() => commit(clearSplits(snap()))}>Remover divisões</button>{/if}
      </div>
    </div>
    <i class={['prog', { done: progress >= 1 }]} style="--p:{progress}"></i>
  </header>

  {#if needsTap}<button type="button" class="tap" data-testid="tap" onclick={activate}>Toque na tela uma vez para ligar o som</button>{/if}

  <nav class="tabs" aria-label="Seções">
    {#each [['presets', 'Presets'], ['camadas', 'Camadas'], ['som', 'Som']] as [k, label] (k)}
      <button type="button" aria-pressed={!config && tab === k} onclick={() => { tab = k as typeof tab; config = false; }}>{label}</button>
    {/each}
  </nav>

  <section class="presets" data-panel="presets" aria-label="Presets">
    {#each presets as p (p.id)}
      <button type="button" class="pre" aria-pressed={p.id === preset.id} onclick={() => choose(p)}>{p.name}</button>
    {/each}
    {#if naming}
      <form onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
        <!-- svelte-ignore a11y_autofocus -->
        <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" />
        <button type="submit" class="pre act">Salvar</button>
      </form>
    {:else}
      <button type="button" class="pre act" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>
      {#if presets.length > 1}<button type="button" class="pre act" onclick={removePreset}>Excluir este</button>{/if}
    {/if}
  </section>

  <section class="layers" data-panel="camadas" aria-label="Camadas">
    {#each preset.layers as l, i (l.id)}
      <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={zoneLabel(l)} hit={hits[i]}
        onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
    {/each}
    {#if preset.layers.length < 4}<button type="button" class="add" onclick={addLayer}>Adicionar camada</button>{/if}
  </section>

  <section class="som" data-panel="som" aria-label="Som">
    {#each TONES as t (t.k)}
      <div class="tone"><Fader value={t.bi ? (preset.tone[t.k] + 1) / 2 : preset.tone[t.k]} label={t.label} color="var(--ochre)" fmt={(x) => (t.bi ? `${Math.round((x * 2 - 1) * 10) > 0 ? '+' : ''}${Math.round((x * 2 - 1) * 10)}` : `${Math.round(x * 10)}`)}
        oninput={(x) => engine?.setPreset(toneOf(t.k, t.bi, x))} onchange={(x) => commit(toneOf(t.k, t.bi, x))} /><span>{t.label}</span></div>
    {/each}
  </section>

  {#if config}
    <section class="ajustes" aria-label="Ajustes">
      <div>
        <label class="tg"><input type="checkbox" checked={settings.mono} onchange={(e) => setSetting('mono', e.currentTarget.checked)} />
          <span>Saída mono<small>Ligue se o som vai para uma caixa só ou por um cabo mono.</small></span></label>
        <label class="tg"><input type="checkbox" checked={settings.lowLatency} onchange={(e) => setSetting('lowLatency', e.currentTarget.checked)} />
          <span>Atraso mínimo<small>{drops >= 3 ? 'Este aparelho falhou com o menor buffer. O buffer seguro entra na próxima abertura.' : 'Usa o menor buffer do aparelho. Mudança vale ao reabrir.'}</small></span></label>
        <label class="tg"><input type="checkbox" checked={settings.precise} onchange={(e) => setSetting('precise', e.currentTarget.checked)} />
          <span>Tempo preciso<small>Ritmo exato do toque em troca de 2,7 ms fixos a mais.</small></span></label>
      </div>
      <div>
        <label class="sel"><span>Piano</span>
          <select value={settings.quality} onchange={(e) => setSetting('quality', e.currentTarget.value as Settings['quality'])}>
            <option value="auto">Automático ({quality === 'alta' ? '16 camadas' : '8 camadas'})</option>
            <option value="alta">Completo, 16 camadas</option><option value="leve">Leve, 8 camadas</option>
          </select></label>
        <p>{offline >= 1 ? 'Piano completo salvo. Funciona sem internet.' : `Salvando o piano para uso sem internet: ${Math.round(offline * 100)}%`}</p>
        <p>Atraso: motor {lat.midi.toFixed(1).replace('.', ',')} ms, saída {lat.out.toFixed(1).replace('.', ',')} ms.</p>
        {#if credit}<p>{credit}</p>{/if}
      </div>
    </section>
  {/if}

  <section class="kbd"><Keyboard {notes} {preset} /></section>
</main>

<style>
  .warn { background: var(--ochre); color: var(--bg); padding: 12px 16px; font-weight: 700; }
  .app { height: 100dvh; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'slab slab' 'tap tap' 'presets presets' 'layers som' 'kbd kbd';
    grid-template-rows: auto auto auto minmax(0, 1fr) clamp(120px, 21vh, 200px);
    padding-bottom: env(safe-area-inset-bottom); }
  .slab { grid-area: slab; background: var(--red); color: #fff; position: relative; display: grid; gap: 10px; --mut: #fff; --key: var(--red-2); --ink: #fff;
    padding: max(14px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 16px max(20px, env(safe-area-inset-left)); }
  .bar { display: flex; align-items: center; gap: 22px; font-weight: 600; }
  .brand { font: 900 24px/1 var(--f); font-stretch: 125%; letter-spacing: -.02em; }
  .status { background: none; border: 0; padding: 0; font-weight: 700; } button.status { min-height: 44px; text-decoration: underline; text-underline-offset: 4px; }
  .lat, .load { font-variant-numeric: tabular-nums; }
  .cfg { margin-left: auto; }
  .panic { min-width: 148px; height: 56px; border: 0; border-radius: 3px; background: var(--bg); color: #fff; font: 800 20px var(--f); }
  .panic:active { background: #fff; color: var(--bg); }
  .flat { min-height: 56px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--red-2); font-weight: 700; }
  .flat:active, .flat.on, .flat[aria-pressed='true'] { background: #fff; color: #b0141e; }
  .flat:disabled { opacity: .5; }
  .title { display: flex; align-items: end; justify-content: space-between; gap: 14px 28px; flex-wrap: wrap; }
  .clip { overflow: hidden; flex: 1 1 340px; }
  h1 { margin: 0; font: 800 clamp(38px, 6.4vw, 88px)/.95 var(--f); font-stretch: 72%; letter-spacing: -.015em; padding-bottom: .06em; animation: in .24s cubic-bezier(.2, .8, .2, 1); }
  .globals { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .globals :global(.st) { grid-template-columns: 5em 48px 52px 48px; } .globals :global(.st > *) { height: 56px; } .globals :global(.lb) { display: grid; align-items: center; }
  .sel { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; font-size: 15px; }
  select { height: 56px; background: var(--key); color: var(--ink); border: 0; border-radius: 3px; font-size: 17px; font-weight: 600; padding: 0 12px; }
  .prog { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: #fff; transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s linear, opacity .4s; }
  .prog.done { opacity: 0; }
  .tap { grid-area: tap; min-height: 56px; border: 0; background: var(--ochre); color: var(--bg); font: 800 20px var(--f); }
  .tabs { display: none; }
  .presets { grid-area: presets; display: flex; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--line); }
  .pre { flex: 1 0 auto; min-height: 68px; padding: 0 22px; border: 0; border-right: 1px solid var(--line); background: none; font: 700 19px var(--f); font-stretch: 88%; text-align: left; position: relative; }
  .pre::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: var(--red); transform: scaleX(0); transform-origin: left; transition: transform .2s cubic-bezier(.2, .8, .2, 1); }
  .pre:active { background: var(--key); }
  .pre[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .pre[aria-pressed='true']::after { transform: none; }
  .act { flex: 0 0 auto; color: var(--mut); font-weight: 600; font-size: 17px; }
  .presets form { display: flex; flex: 0 0 auto; }
  .presets input { width: 220px; border: 0; background: var(--key); padding: 0 16px; font-size: 18px; min-height: 68px; border-radius: 0; user-select: text; -webkit-user-select: text; }
  .layers { grid-area: layers; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(290px, 1fr); justify-content: start; overflow: auto; padding: 18px 0; }
  .layers > :global(.ly) { max-width: 440px; }
  .add { width: 150px; margin: 0 18px; border: 0; background: none; color: var(--mut); font: 600 17px var(--f); text-align: left; align-self: start; min-height: 56px; text-decoration: underline; text-underline-offset: 5px; }
  .som { grid-area: som; display: flex; gap: 14px; padding: 18px 24px; border-left: 1px solid var(--line); overflow: hidden; }
  .tone { display: grid; grid-template-rows: minmax(0, 1fr) auto; justify-items: center; gap: 2px; min-width: 66px; } .tone > span { color: var(--mut); font-size: 15px; }
  .ajustes { grid-row: 3 / 5; grid-column: 1 / -1; background: var(--bg); z-index: 2; overflow: auto; padding: 26px 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 24px 60px; align-content: start; }
  .ajustes > div { display: grid; gap: 20px; align-content: start; } .ajustes p { margin: 0; color: var(--mut); max-width: 60ch; }
  .tg { display: flex; gap: 16px; min-height: 56px; cursor: pointer; }
  .tg input { appearance: none; flex: none; width: 60px; height: 34px; border-radius: 3px; background: var(--key); position: relative; margin: 2px 0 0; }
  .tg input::after { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 26px; border-radius: 2px; background: var(--mut); transition: transform .16s cubic-bezier(.2, .8, .2, 1); }
  .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(28px); background: #fff; }
  .tg span { display: grid; font-weight: 700; font-size: 18px; } .tg small { color: var(--mut); font-size: 15px; font-weight: 500; }
  .kbd { grid-area: kbd; }
  @keyframes in { from { transform: translateY(100%); } }

  /* celular e tablet em pé: uma seção por vez */
  @media (max-width: 860px) {
    .app { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'slab' 'tap' 'tabs' 'main' 'kbd'; grid-template-rows: auto auto auto minmax(0, 1fr) clamp(96px, 15vh, 150px); }
    .bar { gap: 8px 12px; flex-wrap: wrap; } .brand { flex: 1; } .panic { min-width: 104px; font-size: 18px; } .cfg { margin: 0; }
    .status, .lat, .load, .bar [role='alert'] { order: 2; font-size: 15px; } .status { flex: 0 0 auto; margin-right: auto; } .bar::after { content: ''; order: 1; flex-basis: 100%; }
    .clip { flex-basis: 100%; }
    .tabs { grid-area: tabs; display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 1px solid var(--line); }
    .tabs button { min-height: 56px; border: 0; background: none; color: var(--mut); font: 700 18px var(--f); }
    .tabs button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
    [data-panel] { grid-area: main; visibility: hidden; border: 0; }
    .app[data-tab='presets'] [data-panel='presets'], .app[data-tab='camadas'] [data-panel='camadas'], .app[data-tab='som'] [data-panel='som'] { visibility: visible; }
    .ajustes { grid-area: main; }
    .presets { flex-direction: column; overflow: auto; } .pre { flex: 0 0 auto; border-right: 0; border-bottom: 1px solid var(--line); font-size: 22px; } .presets form { width: 100%; } .presets input { flex: 1; }
    .som { justify-content: space-between; gap: 4px; padding: 18px 12px; } .tone { min-width: 0; }
  }
  /* celular deitado, modo palco: preset grande, seções ao lado e teclado sempre à vista */
  @media (max-height: 520px) and (orientation: landscape) {
    .app { grid-template-columns: 116px minmax(0, 1fr); grid-template-areas: 'slab slab' 'tap tap' 'tabs main' 'kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) 30dvh; }
    .slab { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 14px; padding-top: max(6px, env(safe-area-inset-top)); padding-bottom: 8px; }
    .title { order: -1; } .globals { display: none; } h1 { font-size: 34px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .clip { flex-basis: 0; }
    .bar { flex-wrap: nowrap; gap: 14px; } .bar::after { display: none; } .brand { display: none; } .status, .lat, .load, .bar [role='alert'] { order: 0; font-size: 15px; } .cfg { margin: 0; }
    .tabs { grid-area: tabs; display: grid; grid-template-columns: 1fr; border: 0; border-right: 1px solid var(--line); }
    .tabs button { min-height: 0; border: 0; background: none; color: var(--mut); font: 700 18px var(--f); }
    .tabs button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
    [data-panel] { grid-area: main; visibility: hidden; border: 0; --fader-min: 0px; }
    .app[data-tab='presets'] [data-panel='presets'], .app[data-tab='camadas'] [data-panel='camadas'], .app[data-tab='som'] [data-panel='som'] { visibility: visible; }
    .ajustes { grid-area: main; padding: 14px 18px; }
    .presets { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: minmax(60px, 1fr); overflow: auto; flex-direction: initial; } .pre { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); font-size: 21px; min-height: 60px; }
    .layers { padding: 8px 0; } .layers > :global(.ly) { grid-template-columns: 150px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); max-width: none; } .layers { grid-auto-columns: minmax(480px, 1fr); }
    .layers :global(.ly header) { flex-wrap: wrap; align-content: start; } .layers :global(.ctl) { overflow: auto; }
    .som { padding: 8px 20px; justify-content: space-around; }
  }
</style>
