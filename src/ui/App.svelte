<script lang="ts">
  import { onMount } from 'svelte';
  import Keyboard from './Keyboard.svelte';
  import LayerStrip from './LayerStrip.svelte';
  import Stepper from './Stepper.svelte';
  import Fader from './Fader.svelte';
  import Seg from './Seg.svelte';
  import { AudioEngine } from '../audio/audio-engine';
  import { MidiService, browserMidiAccess, type MidiStatus } from '../midi/midi-service';
  import { PresetStore } from '../store/preset-store';
  import { Library, pickQuality } from '../samples/sample-loader';
  import { INSTRUMENTS } from '../core/instruments';
  import { defaultLayer, defaultPreset, LAYER_COLORS, validatePreset } from '../core/preset';
  import { addSplit, clearSplits } from '../core/split';
  import { parseMidi, route } from '../core/router';
  import { FACTORY } from '../core/factory';
  import type { EchoBeat, Layer, LayerFx, ModType, Preset, SpaceType, VelocityCurve } from '../core/types';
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
  let credits = $state<string[]>([]);
  let loadError = $state('');
  let tab = $state<'presets' | 'camadas' | 'efeitos' | 'ambiente'>(matchMedia('(max-width: 860px), (max-height: 520px)').matches ? 'presets' : 'camadas');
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
    const KEY = 'teklas:factory', V1 = ['palco', 'igreja', 'banda', 'oracao'];
    let done = ''; try { done = localStorage.getItem(KEY) ?? ''; } catch { /* sem armazenamento */ }
    const have = await store.list();
    if (done !== '2') {
      for (const f of FACTORY) if (!(done === '1' && V1.includes(f.id)) && !have.some((p) => p.id === f.id || p.name === f.name)) await store.save(f);
      try { localStorage.setItem(KEY, '2'); } catch { /* sem armazenamento */ }
    }
    presets = await listed();
    if (!presets.length) presets = FACTORY.map((f) => structuredClone(f));
  }

  function commit(p: Preset) {
    preset = validatePreset(p);
    const s = snap();
    lib?.pin(instOf(s));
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
      preset = next; sel = 0; picking = null;
      lib?.pin(instOf(next));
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

  function panic() { engine?.panic(); notes = []; }

  function connectMidi() {
    if (!hasMidi) return;
    // cabo removido: silencia tudo e solta o pedal (o pedal físico também foi desconectado)
    new MidiService(browserMidiAccess).start(onMidi, (s) => (midi = s), () => { panic(); engine?.sendMidi(new Uint8Array([0xb0, 64, 0])); });
  }

  type FxNum = Exclude<keyof LayerFx, 'mod'>;
  const FX: { k: FxNum; label: string; bi?: boolean; max?: number }[] = [
    { k: 'bright', label: 'Brilho', bi: true }, { k: 'body', label: 'Corpo', bi: true }, { k: 'drive', label: 'Drive' },
    { k: 'reverb', label: 'Reverb' }, { k: 'echo', label: 'Eco' }, { k: 'attack', label: 'Ataque', max: 3 },
  ];
  const MODS: [ModType, string][] = [['off', 'Sem'], ['chorus', 'Chorus'], ['phaser', 'Phaser'], ['tremolo', 'Tremolo'], ['rotary', 'Leslie']];
  const ROOMS: [SpaceType, string][] = [['estudio', 'Estúdio'], ['sala', 'Sala'], ['teatro', 'Teatro'], ['placa', 'Placa'], ['igreja', 'Igreja'], ['catedral', 'Catedral'], ['celeste', 'Celeste']];
  const BEAT: [EchoBeat, string][] = [['1/4', '1/4'], ['1/8.', '1/8 pontuada'], ['1/4t', 'Tercina'], ['1/8', '1/8'], ['1/16', '1/16']];
  const cur = $derived(Math.min(sel, preset.layers.length - 1));
  const withFx = (o: Partial<LayerFx>): Preset => ({ ...snap(), layers: snap().layers.map((l, i) => (i === cur ? { ...l, fx: { ...l.fx, ...o } } : l)) });
  /** durante o arrasto só o motor muda; ao soltar, grava */
  const live = (p: Preset) => engine?.setPreset(p);
  let taps: number[] = [];
  function tap() {
    const t = performance.now(); taps = taps.filter((x) => t - x < 3000).concat(t).slice(-6);
    if (taps.length > 2) commit({ ...snap(), bpm: Math.round(60000 / ((t - taps[0]) / (taps.length - 1))) });
  }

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

  /** abre tocando: o som do preset atual primeiro; depois deixa prontos os dos outros presets */
  async function loadSounds() {
    if (!engine) return;
    loadError = ''; progress = 0;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    lib ??= new Library(`${import.meta.env.BASE_URL}samples`, engine.ctx, quality, {
      samples: (n, x) => engine!.loadSamples(n, x), tail: (id, d) => { engine!.sendTail(id, d); stats.tails++; },
      tailFailed: (id) => engine!.tailFailed(id), unload: (n) => engine!.unload(n),
    }, (quality === 'alta' ? 420 : mem <= 2 ? 90 : 130) * 1024 * 1024);
    const l = lib, now = instOf(preset), part = new Map(now.map((i) => [i, 0]));
    engine.needCb = (id) => l.need(id);
    l.onProgress = (i, p) => { if (part.has(i)) { part.set(i, p); let s = 0; for (const v of part.values()) s += v; progress = s / part.size; } };
    l.pin(now);
    try { await l.full(now); progress = 1; credits = l.credits(); } catch (e) { loadError = e instanceof Error ? e.message : String(e); return; }
    for (const p of presets) { if (!l.room) break; await l.full(instOf(p)).catch(() => {}); }
    credits = l.credits();
    void l.prefetch(Object.keys(INSTRUMENTS), (p) => (offline = p), () => performance.now() - lastNote > 3000);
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
      await loadSounds();
    })().catch((e) => (loadError = String(e?.message ?? e)));
    return () => { for (const t of ['pointerdown', 'pointerup', 'keydown'] as const) removeEventListener(t, wakeUp, true); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  });

  const total = $derived(lat.midi + lat.out);
</script>

{#if ios || !hasMidi}
  <div class="warn" role="alert">O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android.</div>
{/if}

{#snippet fader(label: string, v: number, bi: boolean, make: (x: number) => Preset)}
  <div class="tone"><Fader value={bi ? (v + 1) / 2 : v} {label} color="var(--lc, var(--ochre))"
      fmt={(x) => (bi ? `${Math.round((x * 2 - 1) * 10) > 0 ? '+' : ''}${Math.round((x * 2 - 1) * 10)}` : `${Math.round(x * 10)}`)}
      oninput={(x) => live(make(bi ? x * 2 - 1 : x))} onchange={(x) => commit(make(bi ? x * 2 - 1 : x))} /><span>{label}</span></div>
{/snippet}

<main class={['app', { over: config || picking !== null }]} data-tab={tab}>
  <header class="slab">
    <div class="bar">
      <span class="brand">Teklas</span>
      {#if midi.blocked}
        <button type="button" class="status" data-testid="midi-status" onclick={connectMidi}>Permitir o teclado MIDI</button>
      {:else}<span class="status" data-testid="midi-status">{midi.connected ? midi.name : 'Conecte o teclado'}</span>{/if}
      <span class="lat" data-testid="latency">{total ? `${total.toFixed(1).replace('.', ',')} ms` : ''}</span>
      {#if loadError}<span role="alert">{loadError} <button type="button" class="flat" onclick={loadSounds}>Tentar de novo</button></span>
      {:else if progress < 1}<span class="load" data-testid="progress">Carregando som {Math.round(progress * 100)}%</span>{/if}
      {#if naming}
        <form class="name" onsubmit={(e) => { e.preventDefault(); saveAsNew(); }}>
          <!-- svelte-ignore a11y_autofocus -->
          <input bind:value={newName} autofocus placeholder="Nome da música" aria-label="Nome do novo preset" />
          <button type="submit" class="flat">Salvar</button>
        </form>
      {:else}<button type="button" class="flat save" onclick={() => { naming = true; newName = ''; }}>Salvar como novo</button>{/if}
      <button type="button" class="flat cfg" aria-pressed={config} onclick={() => { config = !config; picking = null; }}>Ajustes</button>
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
    {#each [['presets', 'Presets'], ['camadas', 'Camadas'], ['efeitos', 'Efeitos'], ['ambiente', 'Ambiente']] as [k, label] (k)}
      <button type="button" class="t-{k}" aria-pressed={!config && picking === null && tab === k} onclick={() => { tab = k as typeof tab; config = false; picking = null; }}>{label}</button>
    {/each}
  </nav>

  <section class="presets" data-panel="presets" aria-label="Presets">
    {#each presets as p (p.id)}
      <button type="button" class={['pre', { wait: waiting === p.id }]} aria-pressed={p.id === preset.id} onclick={() => choose(p)}>{p.name}</button>
    {/each}
  </section>

  <section class="layers" data-panel="camadas" aria-label="Camadas">
    {#each preset.layers as l, i (l.id)}
      <LayerStrip layer={l} index={i} color={LAYER_COLORS[i % 4]} zoneLabel={waiting === `camada ${l.id}` ? 'Carregando o som novo' : zoneLabel(l)} hit={hits[i]} onpick={() => (picking = i)}
        onchange={(x) => setLayer(i, x)} onlive={(vol, pan) => engine?.gain(l.id, vol, pan)} onremove={preset.layers.length > 1 ? () => removeLayer(i) : undefined} />
    {/each}
    {#if preset.layers.length < 4}<button type="button" class="add" onclick={addLayer}>Adicionar camada</button>{/if}
  </section>

  <section class="fx" data-panel="efeitos" aria-label="Efeitos" style="--lc:{LAYER_COLORS[cur % 4]}">
    <div class="who">
      {#each preset.layers as l, i (l.id)}
        <button type="button" aria-pressed={i === cur} style="--k:{LAYER_COLORS[i % 4]}" onclick={() => (sel = i)}><b>{i + 1}</b>{INSTRUMENTS[l.instrument]?.name}</button>
      {/each}
    </div>
    <div class="faders">
      {#each FX as f (f.k)}{@render fader(f.label, preset.layers[cur].fx[f.k] / (f.max ?? 1), !!f.bi, (x) => withFx({ [f.k]: x * (f.max ?? 1) }))}{/each}
    </div>
    <div class="mod">
      <h2>Movimento</h2>
      <Seg label="Movimento" options={MODS} value={preset.layers[cur].fx.mod} onchange={(mod) => commit(withFx({ mod }))} />
      {#if preset.layers[cur].fx.mod === 'rotary'}
        <Seg label="Velocidade da Leslie" options={[['lento', 'Lento'], ['rapido', 'Rápido']]} value={preset.layers[cur].fx.rate >= 0.5 ? 'rapido' : 'lento'} onchange={(v) => commit(withFx({ rate: v === 'rapido' ? 0.8 : 0.2 }))} />
      {/if}
      {#if preset.layers[cur].fx.mod !== 'off'}
        {#each [['depth', 'Intensidade'], ['rate', 'Velocidade']] as const as [k, label] (k)}
          {#if !(k === 'rate' && preset.layers[cur].fx.mod === 'rotary')}
            <label class="hs"><span>{label}</span><input type="range" min="0" max="1" step="0.01" value={preset.layers[cur].fx[k]} oninput={(e) => live(withFx({ [k]: +e.currentTarget.value }))} onchange={(e) => commit(withFx({ [k]: +e.currentTarget.value }))} /></label>
          {/if}
        {/each}
      {/if}
    </div>
  </section>

  <section class="space" data-panel="ambiente" aria-label="Ambiente">
    <div class="block">
      <h2>Reverb</h2>
      <Seg label="Tipo de reverb" options={ROOMS} value={preset.space.type} onchange={(type) => commit({ ...snap(), space: { ...snap().space, type } })} />
      <div class="faders">
        {@render fader('Duração', preset.space.decay, false, (decay) => ({ ...snap(), space: { ...snap().space, decay } }))}
        {@render fader('Volume', preset.space.level, false, (level) => ({ ...snap(), space: { ...snap().space, level } }))}
      </div>
    </div>
    <div class="block">
      <h2>Eco</h2>
      <Seg label="Tempo do eco" options={BEAT} value={preset.echo.beat} onchange={(beat) => commit({ ...snap(), echo: { ...snap().echo, beat } })} />
      <div class="faders">
        {@render fader('Repetições', preset.echo.feedback / 0.85, false, (x) => ({ ...snap(), echo: { ...snap().echo, feedback: x * 0.85 } }))}
        {@render fader('Volume do eco', preset.echo.level, false, (level) => ({ ...snap(), echo: { ...snap().echo, level } }))}
        <div class="bpm"><Stepper label="BPM" value={preset.bpm} min={40} max={220} fmt={(v) => `${v}`} onchange={(bpm) => commit({ ...snap(), bpm })} />
          <button type="button" class="beat" onclick={tap}>Bata o tempo aqui</button></div>
      </div>
    </div>
    <div class="block last">
      <h2>Mesa</h2>
      <div class="faders">{@render fader('Pressão', preset.comp, false, (comp) => ({ ...snap(), comp }))}{@render fader('Geral', preset.masterVolume, false, (masterVolume) => ({ ...snap(), masterVolume }))}</div>
    </div>
  </section>

  {#if picking !== null}
    <section class="sheet picker" aria-label="Escolher som">
      {#each ['Pianos', 'Elétricos', 'Órgãos', 'Cordas', 'Pads', 'Synths'] as g (g)}
        <div><h2>{g}</h2>
          {#each Object.entries(INSTRUMENTS).filter(([, x]) => x.group === g) as [id, x] (id)}
            <button type="button" aria-pressed={preset.layers[picking]?.instrument === id} onclick={() => pick(picking!, id)}>{x.name}</button>
          {/each}</div>
      {/each}
    </section>
  {:else if config}
    <section class="sheet ajustes" aria-label="Ajustes">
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
        <p>{offline >= 1 ? 'Todos os sons salvos. Funciona sem internet.' : `Salvando os sons para uso sem internet: ${Math.floor(offline * 100)}%`}</p>
        <p>Atraso: motor {lat.midi.toFixed(1).replace('.', ',')} ms, saída {lat.out.toFixed(1).replace('.', ',')} ms.</p>
        {#if presets.length > 1}<button type="button" class="del" onclick={() => { config = false; void removePreset(); }}>Excluir o preset {preset.name}</button>{/if}
        {#if credits.length}<p>{credits.join(' ')}</p>{/if}
      </div>
    </section>
  {/if}

  <section class="kbd"><Keyboard {notes} {preset} /></section>
</main>

<style>
  .warn { background: var(--ochre); color: var(--bg); padding: 12px 16px; font-weight: 700; }
  .app { height: 100dvh; overflow: hidden; display: grid; grid-template-columns: 116px minmax(0, 1fr);
    grid-template-areas: 'slab slab' 'tap tap' 'presets presets' 'tabs main' 'kbd kbd';
    grid-template-rows: auto auto auto minmax(0, 1fr) clamp(110px, 19vh, 190px);
    padding-bottom: env(safe-area-inset-bottom); }
  .slab { grid-area: slab; background: var(--red); color: #fff; position: relative; display: grid; gap: 10px; --mut: #fff; --key: var(--red-2); --ink: #fff;
    padding: max(14px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 16px max(20px, env(safe-area-inset-left)); }
  .bar { display: flex; align-items: center; gap: 22px; font-weight: 600; }
  .brand { font: 900 24px/1 var(--f); font-stretch: 125%; letter-spacing: -.02em; }
  .status { background: none; border: 0; padding: 0; font-weight: 700; } button.status { min-height: 44px; text-decoration: underline; text-underline-offset: 4px; }
  .lat, .load { font-variant-numeric: tabular-nums; }
  .save, .name { margin-left: auto; } .name { display: flex; gap: 2px; } .name input { width: 200px; border: 0; border-radius: 3px 0 0 3px; background: #fff; color: #0f1b1c; padding: 0 14px; font-size: 18px; user-select: text; -webkit-user-select: text; }
  .panic { min-width: 148px; height: 56px; border: 0; border-radius: 3px; background: var(--bg); color: #fff; font: 800 20px var(--f); }
  .panic:active { background: #fff; color: var(--bg); }
  .flat { min-height: 56px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--red-2); font-weight: 700; }
  .flat:active, .flat.on, .flat[aria-pressed='true'] { background: #fff; color: #b0141e; }
  .flat:disabled { opacity: .5; }
  .title { display: flex; align-items: end; justify-content: space-between; gap: 14px 28px; flex-wrap: wrap; }
  .clip { overflow: hidden; flex: 1 1 340px; }
  h1 { margin: 0; font: 800 clamp(38px, 5.4vw, 80px)/.95 var(--f); font-stretch: 72%; letter-spacing: -.015em; padding-bottom: .06em; animation: in .24s cubic-bezier(.2, .8, .2, 1); }
  .globals { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .globals :global(.st) { grid-template-columns: 5em 48px 52px 48px; } .globals :global(.st > *) { height: 56px; } .globals :global(.lb) { display: grid; align-items: center; }
  .sel { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; font-size: 15px; }
  select { height: 56px; background: var(--key); color: var(--ink); border: 0; border-radius: 3px; font-size: 17px; font-weight: 600; padding: 0 12px; }
  .prog { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: #fff; transform-origin: left; transform: scaleX(var(--p)); transition: transform .3s linear, opacity .4s; }
  .prog.done { opacity: 0; }
  .tap { grid-area: tap; min-height: 56px; border: 0; background: var(--ochre); color: var(--bg); font: 800 20px var(--f); }
  .tabs { grid-area: tabs; display: grid; grid-auto-rows: 1fr; border-right: 1px solid var(--line); }
  .tabs button { border: 0; background: none; color: var(--mut); font: 700 18px var(--f); }
  .tabs button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .tabs .t-presets { display: none; }
  .presets { grid-area: presets; display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); grid-auto-rows: 52px; max-height: 158px; overflow: auto; scrollbar-width: none; border-bottom: 1px solid var(--line); }
  .pre { padding: 0 14px; border: 0; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); background: none; font: 700 17px/1.1 var(--f); font-stretch: 80%; text-align: left; position: relative; overflow: hidden; }
  .pre::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: var(--red); transform: scaleX(0); transform-origin: left; transition: transform .2s cubic-bezier(.2, .8, .2, 1); }
  .pre:active { background: var(--key); }
  .pre[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .pre[aria-pressed='true']::after { transform: none; }
  .pre.wait::after { transform: scaleX(.35); animation: go 1s linear infinite; }
  [data-panel]:not(.presets) { grid-area: main; visibility: hidden; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
  .app[data-tab='camadas'] [data-panel='camadas'], .app[data-tab='presets'] [data-panel='camadas'], .app[data-tab='efeitos'] [data-panel='efeitos'], .app[data-tab='ambiente'] [data-panel='ambiente'] { visibility: visible; }
  .app.over [data-panel]:not(.presets) { visibility: hidden !important; }
  .layers { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(290px, 1fr); justify-content: start; padding: 16px 0; }
  .layers > :global(.ly) { max-width: 440px; }
  .add { width: 150px; margin: 0 18px; border: 0; background: none; color: var(--mut); font: 600 17px var(--f); text-align: left; align-self: start; min-height: 56px; text-decoration: underline; text-underline-offset: 5px; }
  h2 { margin: 0; font: 700 18px/1.2 var(--f); }
  .fx { display: grid; grid-template-columns: 210px auto minmax(260px, 420px); gap: 28px; padding: 16px 20px; justify-content: start; }
  .who { display: grid; gap: 2px; align-content: start; }
  .who button { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 12px 0 0; border: 0; background: var(--key); font-weight: 600; text-align: left; line-height: 1.1; }
  .who b { align-self: stretch; width: 44px; display: grid; place-items: center; background: var(--line); font: 800 20px var(--f); }
  .who button[aria-pressed='true'] { background: var(--ink); color: var(--bg); } .who button[aria-pressed='true'] b { background: var(--k); color: var(--bg); }
  .faders { display: flex; gap: 10px; min-height: 0; }
  .tone { display: grid; grid-template-rows: minmax(0, 1fr) auto; justify-items: center; gap: 2px; min-width: 70px; --fader-min: 110px; } .tone > span { color: var(--mut); font-size: 15px; text-align: center; line-height: 1.1; }
  .mod { display: grid; gap: 12px; align-content: start; }
  .hs { display: grid; grid-template-columns: 6em minmax(0, 1fr); align-items: center; color: var(--mut); }
  .hs input { appearance: none; background: none; height: 48px; margin: 0; }
  .hs input::-webkit-slider-runnable-track { height: 6px; background: var(--key); } .hs input::-webkit-slider-thumb { appearance: none; width: 16px; height: 34px; margin-top: -14px; border-radius: 2px; background: var(--ink); }
  .space { display: grid; grid-template-columns: minmax(300px, 1.25fr) minmax(320px, 1.35fr) auto; }
  .block { display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: 10px; padding: 14px 20px; border-right: 1px solid var(--line); min-height: 0; } .block.last { border: 0; grid-template-rows: auto minmax(0, 1fr); }
  .space .faders { justify-content: start; gap: 18px; }
  .bpm { display: grid; gap: 8px; align-content: center; flex: 1; max-width: 220px; } .bpm :global(.st) { grid-template-columns: 2.8em 44px minmax(3ch, 1fr) 44px; }
  .beat { min-height: 64px; border: 0; border-radius: 3px; background: var(--ochre); color: var(--bg); font: 700 17px var(--f); } .beat:active { background: #fff; }
  .sheet { grid-area: main; background: var(--bg); z-index: 2; overflow: auto; padding: 18px 20px; }
  .picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 18px 14px; align-content: start; }
  .picker > div { display: grid; gap: 2px; align-content: start; } .picker h2 { margin-bottom: 6px; color: var(--mut); }
  .picker button { min-height: 48px; padding: 0 12px; border: 0; background: var(--key); text-align: left; font-weight: 600; font-size: 17px; line-height: 1.1; } .picker button:active, .picker button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .ajustes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 24px 60px; align-content: start; }
  .ajustes > div { display: grid; gap: 18px; align-content: start; } .ajustes p { margin: 0; color: var(--mut); max-width: 70ch; }
  .del { justify-self: start; min-height: 56px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; }
  .tg { display: flex; gap: 16px; min-height: 56px; cursor: pointer; }
  .tg input { appearance: none; flex: none; width: 60px; height: 34px; border-radius: 3px; background: var(--key); position: relative; margin: 2px 0 0; }
  .tg input::after { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 26px; border-radius: 2px; background: var(--mut); transition: transform .16s cubic-bezier(.2, .8, .2, 1); }
  .tg input:checked { background: var(--red); } .tg input:checked::after { transform: translateX(28px); background: #fff; }
  .tg span { display: grid; font-weight: 700; font-size: 18px; } .tg small { color: var(--mut); font-size: 15px; font-weight: 500; }
  .kbd { grid-area: kbd; }
  @keyframes in { from { transform: translateY(100%); } }
  @keyframes go { from { transform: translateX(-100%) scaleX(.35); } to { transform: translateX(100%) scaleX(.35); } }

  /* celular e tablet em pé: uma seção por vez */
  @media (max-width: 860px) {
    .app { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'slab' 'tap' 'tabs' 'main' 'kbd'; grid-template-rows: auto auto auto minmax(0, 1fr) clamp(90px, 14vh, 150px); }
    .bar { gap: 8px 12px; flex-wrap: wrap; } .brand { flex: 1; } .panic { min-width: 104px; font-size: 18px; } .save { display: none; } .app[data-tab='presets'] .save { display: block; order: 3; margin: 0; min-height: 44px; }
    .status, .lat, .load, .bar [role='alert'] { order: 2; font-size: 15px; } .status { flex: 0 0 auto; margin-right: auto; } .name { order: 3; margin: 0; flex: 1 1 100%; } .name input { flex: 1; } .bar::after { content: ''; order: 1; flex-basis: 100%; }
    .flat { padding: 0 13px; } .clip { flex-basis: 100%; }
    .tabs { grid-auto-flow: column; grid-auto-columns: 1fr; grid-auto-rows: 56px; border: 0; border-bottom: 1px solid var(--line); } .tabs button { font-size: 17px; } .tabs .t-presets { display: block; }
    .presets { grid-area: main; visibility: hidden; max-height: none; grid-template-columns: 1fr 1fr; grid-auto-rows: 64px; border: 0; } .pre { font-size: 20px; }
    .tabs .t-presets { visibility: visible; }
    .app[data-tab='presets'] [data-panel='presets'] { visibility: visible; } .app[data-tab='presets'] [data-panel='camadas'] { visibility: hidden; } .app.over [data-panel] { visibility: hidden !important; }
    .fx, .space { grid-template-columns: minmax(0, 1fr); align-content: start; gap: 18px; padding: 16px 14px; }
    .who { grid-template-columns: 1fr 1fr; } .tone { min-width: 0; flex: 1; } .fx .faders { height: 230px; gap: 0; } .space .faders { height: 200px; }
    .block, .block.last { border: 0; border-bottom: 1px solid var(--line); padding: 0 0 18px; grid-template-rows: none; min-height: auto; } .layers { grid-auto-columns: 100%; }
    .globals { display: none; } .app[data-tab='camadas'] .globals { display: flex; } .picker { grid-template-columns: 1fr 1fr; }
  }
  /* celular deitado, modo palco: preset grande, seções ao lado e teclado sempre à vista */
  @media (max-height: 520px) and (orientation: landscape) {
    .app { grid-template-columns: 108px minmax(0, 1fr); grid-template-areas: 'slab slab' 'tap tap' 'tabs main' 'kbd kbd'; grid-template-rows: auto auto minmax(0, 1fr) 25dvh; }
    .slab { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 14px; padding-top: max(6px, env(safe-area-inset-top)); padding-bottom: 8px; }
    .title { order: -1; } .globals, .app[data-tab='camadas'] .globals { display: none; } .block h2, .mod h2 { display: none; } .block { grid-template-rows: auto minmax(0, 1fr); } .block .faders { --fader-min: 40px; } h1 { font-size: 34px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .clip { flex-basis: 0; }
    .bar { flex-wrap: nowrap; gap: 14px; } .bar::after { display: none; } .brand, .save, .app[data-tab='presets'] .save { display: none; } .status, .lat, .load, .bar [role='alert'] { order: 0; font-size: 15px; margin: 0; }
    .tabs { grid-auto-flow: row; grid-auto-columns: auto; grid-auto-rows: 1fr; border: 0; border-right: 1px solid var(--line); } .tabs button { min-height: 0; padding: 0; } .tabs .t-presets { display: block; }
    .presets { grid-area: main; visibility: hidden; max-height: none; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); grid-auto-rows: 58px; border: 0; } .pre { font-size: 19px; }
    .tabs .t-presets { visibility: visible; }
    .app[data-tab='presets'] [data-panel='presets'] { visibility: visible; } .app[data-tab='presets'] [data-panel='camadas'] { visibility: hidden; } .app.over [data-panel] { visibility: hidden !important; }
    .layers { --fader-min: 0px; padding: 8px 0; grid-auto-columns: minmax(480px, 1fr); } .layers > :global(.ly) { grid-template-columns: 150px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); max-width: none; }
    .layers { grid-template-rows: minmax(0, 1fr); } .layers :global(.ly header) { flex-wrap: wrap; align-content: start; } .layers :global(.nm) { flex: 1 0 calc(100% - 72px); } .layers :global(.ctl) { overflow: auto; }
    .fx, .space { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: max-content; gap: 20px; padding: 8px 14px; align-content: stretch; grid-template-rows: minmax(0, 1fr); } .who { grid-template-columns: 190px; }
    .fx .faders, .space .faders { height: auto; min-height: 0; gap: 8px; } .tone { --fader-min: 60px; min-width: 66px; flex: none; } .mod { width: 330px; } .block { width: 590px; gap: 6px; padding: 0 16px 0 0; border: 0; border-right: 1px solid var(--line); } .block.last { width: auto; grid-template-rows: minmax(0, 1fr); }
  }
</style>
