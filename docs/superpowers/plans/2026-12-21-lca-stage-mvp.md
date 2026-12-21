# LCA Stage – MVP (etapa 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA instalável que detecta o PSR-E353 por Web MIDI e toca um piano Salamander reduzido com até 4 camadas, até 4 zonas de split, sustain, transpose, curva de velocity e botão Pânico.

**Architecture:** A thread principal só faz a UI e o repasse cru das mensagens MIDI por MessagePort para um AudioWorkletProcessor. O worklet contém o roteador (zonas e camadas), o VoiceManager e as vozes de sampler. Os samples são buscados e cacheados por um Web Worker (IndexedDB), decodificados por `decodeAudioData` (que decodifica fora da thread principal no Chrome) e transferidos ao worklet como Int16.

**Tech Stack:** TypeScript 5, Vite 6, Svelte 5, Vitest, Playwright, ffmpeg (pipeline de assets). Nenhuma dependência de runtime além do Svelte.

**Spec:** `docs/superpowers/specs/2026-12-21-lca-stage-design.md`

## Global Constraints
- Plataformas: Chrome/Edge no Windows e Chrome no Android. No iOS, exibir o aviso "O iPhone não suporta Web MIDI. Use Chrome no Windows ou no Android."
- Nenhuma dependência de runtime além do Svelte. Ferramentas de dev permitidas.
- Todo o processamento de áudio no AudioWorklet ou em nós nativos. Na thread principal, nada além de UI e repasse de MIDI.
- `latencyHint: "interactive"`. Latência exibida na UI = `baseLatency + outputLatency` em ms.
- Troca de preset em até 100 ms, sem cortar notas soando.
- Animar apenas transform e opacity. O canvas do teclado só redesenha quando há mudança.
- Alvos de toque de no mínimo 56 px. Botão Pânico sempre visível.
- Somente o piano Salamander (CC-BY 3.0) embutido, com o crédito exibido em "Sobre" e o arquivo `public/samples/salamander/LICENSE.txt`.
- Textos da UI em português, sem emojis.
- Faixa do PSR-E353: 61 teclas, MIDI 36–96. Aceitar qualquer canal (omni).

## Review Focus
1. Note-on com velocity 0 (o PSR-E353 envia assim o note-off) deve soltar a nota, nunca disparar voz silenciosa. Teste na Task 3.
2. Cabo removido com notas presas: ao desconectar, all notes off imediato. Teste na Task 7.
3. AudioContext suspenso pela política de autoplay: a primeira tecla MIDI ou toque deve retomar o contexto, e a UI mostra "Toque para ativar o som" até isso acontecer. Teste na Task 7.
4. Acorde cheio com pedal acima da polifonia: o roubo de vozes faz fade de 5 ms, sem clique (pico de derivada limitado). Testes nas Tasks 4 e 5.
5. Troca de preset com o pedal pressionado: as notas antigas continuam no release do preset antigo e as novas usam o novo. Teste na Task 6.

---

## Fora deste plano
Streaming de samples e limite de memória configurável (etapa 9), pads, efeitos, importação, setlist e MIDI learn de CC (etapa 6). O MVP carrega o piano inteiro como Int16, cerca de 200 MB de RAM no desktop.

## Estrutura de arquivos
```
src/
  core/types.ts            tipos de Preset, Layer, Zone, mensagens
  core/preset.ts           preset padrão, validação e migração de esquema
  core/router.ts           nota → alvos de camada (puro)
  core/velocity.ts         curvas de velocity (puro)
  audio/voice-manager.ts   alocação e roubo de vozes (puro)
  audio/sampler-voice.ts   render de uma voz de sampler (puro)
  audio/engine.worklet.ts  AudioWorkletProcessor (usa os módulos acima)
  audio/audio-engine.ts    wrapper na thread principal
  midi/midi-service.ts     Web MIDI, hot-plug, repasse
  samples/manifest.ts      tipos e seleção de samples por nota e velocity
  samples/loader.worker.ts fetch + IndexedDB
  samples/sample-loader.ts orquestra worker, decode e transferência
  store/preset-store.ts    IndexedDB de presets e do último preset
  ui/App.svelte, ui/Stage.svelte, ui/Keyboard.svelte (canvas), ui/LayerStrip.svelte,
  ui/PanicButton.svelte, ui/SplitEditor.svelte, ui/IosWarning.svelte
  sw.ts                    Service Worker escrito à mão
scripts/build-salamander.mjs  pipeline de assets
tests/unit/*.test.ts, tests/e2e/*.spec.ts, tests/e2e/fake-midi.ts
docs/testes/roteiro-mvp.md
```

---

### Task 1: Scaffold e tipos do núcleo

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `src/core/types.ts`, `src/core/preset.ts`
- Test: `tests/unit/preset.test.ts`

**Interfaces:**
- Produces:
  - `type Zone = { id: number; low: number; high: number; color: string }`
  - `type Layer = { id: number; instrument: string; enabled: boolean; volume: number /*0..1*/; octave: number /*-3..3*/; transpose: number /*-12..12*/; pan: number /*-1..1*/; velMin: number; velMax: number; zoneId: number | null }`
  - `type VelocityCurve = 'soft' | 'normal' | 'hard' | 'fixed'`
  - `type Preset = { schema: 1; id: string; name: string; layers: Layer[] /*1..4*/; zones: Zone[] /*0..4*/; globalTranspose: number; velocityCurve: VelocityCurve; masterVolume: number }`
  - `defaultPreset(): Preset` (1 camada "salamander", sem zonas)
  - `validatePreset(x: unknown): Preset` (limita valores às faixas e lança `Error` em estrutura inválida)

- [ ] **Step 1:** Criar o projeto Vite com Svelte e TS, mais Vitest e Playwright como devDependencies. Scripts: `dev`, `build`, `test` (vitest run), `e2e` (playwright test --trace off).
- [ ] **Step 2: Escrever testes que falham** em `tests/unit/preset.test.ts`:
  - `defaultPreset()` tem `layers.length === 1`, `layers[0].instrument === 'salamander'`, `zones.length === 0` e `schema === 1`.
  - `validatePreset` com `octave: 9` retorna `octave: 3`; com 5 camadas lança erro; com `velMin > velMax` troca os dois.
- [ ] **Step 3:** Rodar `npm test`. Esperado: FAIL.
- [ ] **Step 4:** Implementar `types.ts` e `preset.ts`.
- [ ] **Step 5:** Rodar `npm test`. Esperado: PASS. Commit: "feat: scaffold e modelo de preset".

### Task 2: Curvas de velocity

**Files:** Create `src/core/velocity.ts`; Test `tests/unit/velocity.test.ts`

**Interfaces:** Produces `applyCurve(vel: number /*1..127*/, curve: VelocityCurve): number /*1..127*/` e `velToGain(vel: number): number` (dB = -40·(1 - vel/127)², convertido em linear).

- [ ] **Step 1: Testes:** `applyCurve(64,'normal') === 64`; `applyCurve(64,'soft') > 64`; `applyCurve(64,'hard') < 64`; `applyCurve(x,'fixed') === 100`; saída sempre em 1..127 para todo x de 1 a 127; monotônica em `soft`, `normal` e `hard`; `velToGain(127) === 1`; `velToGain(1) < 0.02`.
- [ ] **Step 2:** Rodar e ver FAIL.
- [ ] **Step 3:** Implementar curvas de potência: `soft` = expoente 0.6, `hard` = 1.6, `normal` = 1.
- [ ] **Step 4:** PASS. Commit.

### Task 3: Roteador de notas (camadas e zonas)

**Files:** Create `src/core/router.ts`; Test `tests/unit/router.test.ts`

**Interfaces:**
- Consumes: `Preset`, `applyCurve`
- Produces:
  - `type Target = { layerId: number; note: number /*nota final tocada*/; velocity: number }`
  - `route(preset: Preset, note: number, velocity: number): Target[]`
  - `parseMidi(data: Uint8Array): MidiEvent | null`, com `type MidiEvent = {type:'noteon',note,vel} | {type:'noteoff',note} | {type:'cc',cc,value} | {type:'pc',program}`

- [ ] **Step 1: Testes:**
  - `parseMidi([0x90,60,0])` → `{type:'noteoff',note:60}` (Review Focus 1).
  - `parseMidi([0x93,60,100])` → noteon (omni).
  - `parseMidi([0xB0,64,127])` → cc 64.
  - Com zonas `{low:36,high:59}` na camada 1 e `{low:60,high:96}` na camada 2, a nota 50 só aciona a camada 1.
  - Camada sem zona responde ao teclado inteiro.
  - `octave:-1`, `transpose:2` e `globalTranspose:1` levam a nota 60 a 51.
  - Velocity fora de `velMin..velMax` não gera alvo.
  - Nota final fora de 0..127 é descartada.
  - Camada com `enabled:false` não gera alvo.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS. Commit.

### Task 4: VoiceManager

**Files:** Create `src/audio/voice-manager.ts`; Test `tests/unit/voice-manager.test.ts`

**Interfaces:**
- Produces: `class VoiceManager { constructor(maxVoices: number); noteOn(key: string /*`${layerId}:${note}`*/, t: number): {voice: number; stolen: number | null}; noteOff(key: string): number[]; setSustain(on: boolean): number[] /*vozes a liberar*/; markFree(voice: number): void; allNotesOff(): number[]; state(voice): 'free'|'held'|'sustained'|'release' }`

- [ ] **Step 1: Testes:**
  - Com `maxVoices=4`, 5 noteOn roubam a voz mais antiga.
  - Prioridade de roubo: `release` mais antiga, depois `sustained` mais antiga, depois `held` mais antiga.
  - noteOff com sustain ligado deixa a voz em `sustained`; `setSustain(false)` retorna essas vozes.
  - A mesma tecla repetida com sustain reusa uma voz nova e a antiga vai para `release`.
  - `allNotesOff` retorna todas as vozes ocupadas.
- [ ] **Step 2–4:** FAIL, implementar, PASS. Commit.

### Task 5: Voz de sampler

**Files:** Create `src/audio/sampler-voice.ts`, `src/samples/manifest.ts`; Test `tests/unit/sampler-voice.test.ts`

**Interfaces:**
- Produces:
  - `type SampleRef = { id: string; root: number; velLow: number; velHigh: number; data: Int16Array[] /*L,R*/; rate: number }`
  - `pickSample(samples: SampleRef[], note: number, vel: number): SampleRef` (raiz mais próxima dentro da faixa de velocity)
  - `class SamplerVoice { start(s: SampleRef, note: number, gain: number, pan: number, ctxRate: number): void; release(timeSec: number): void; steal(): void /*fade de 5 ms*/; render(outL: Float32Array, outR: Float32Array): boolean /*false = terminou*/ }`
- Interpolação: Hermite de 4 pontos. Release: exponencial com tempo padrão de 0,35 s. Pan de potência constante.

- [ ] **Step 1: Testes:**
  - `pickSample` escolhe raiz a até 1 semitom e meio da nota.
  - Senoide de 440 Hz tocada uma oitava acima (`note = root+12`) mede ~880 Hz por cruzamentos de zero (±1%).
  - Após `steal()`, a voz termina em ≤ 5 ms + 1 bloco, e a maior diferença entre amostras consecutivas é < 0,05 (Review Focus 4).
  - `render` devolve false ao fim do sample.
  - Pan -1 deixa o canal R em silêncio.
- [ ] **Step 2–4:** FAIL, implementar, PASS. Commit.

### Task 6: Worklet e AudioEngine

**Files:** Create `src/audio/engine.worklet.ts`, `src/audio/audio-engine.ts`; Test `tests/unit/engine-core.test.ts` (núcleo do processador exportado como `EngineCore`, testável sem AudioWorkletGlobalScope)

**Interfaces:**
- Consumes: `route`, `parseMidi`, `VoiceManager`, `SamplerVoice`, `pickSample`, `velToGain`
- Produces:
  - Protocolo MessagePort (principal → worklet): `{t:'midi', d:Uint8Array} | {t:'preset', p:Preset} | {t:'samples', instrument:string, s:SampleRef[]} | {t:'panic'}`. Worklet → principal: `{t:'notes', on:number[]}` a cada 2 blocos, só quando muda.
  - `class EngineCore { constructor(sampleRate:number, maxVoices:number); message(m): void; process(outL, outR): void; activeNotes(): number[] }`
  - `class AudioEngine { static create(): Promise<AudioEngine>; resume(): Promise<void>; sendMidi(d: Uint8Array): void; setPreset(p: Preset): void; loadSamples(instrument: string, s: SampleRef[]): void; panic(): void; latencyMs(): number; onNotes(cb:(notes:number[])=>void): void; readonly suspended: boolean }`
  - Polifonia: 64 vozes no desktop e 32 quando `navigator.hardwareConcurrency <= 4`.
  - Saída: `DynamicsCompressorNode` como limiter (threshold -1 dB, ratio 20, attack 0,001 s, release 0,1 s).

- [ ] **Step 1: Testes do EngineCore:**
  - Após noteon, `process` gera sinal diferente de zero.
  - `panic` silencia em ≤ 1 bloco + 5 ms e esvazia `activeNotes`.
  - Troca de preset com notas soando mantém as vozes antigas no próprio release, e nenhuma voz é cortada abruptamente (diferença máxima < 0,05; Review Focus 5).
  - CC 64 ≥ 64 liga o sustain; CC 123 e CC 120 executam pânico.
- [ ] **Step 2–4:** FAIL, implementar (worklet carregado por `audioWorklet.addModule` com URL do Vite `?worker&url` ou `new URL(..., import.meta.url)`), PASS. Commit.

### Task 7: MidiService (plug and play)

**Files:** Create `src/midi/midi-service.ts`, `tests/e2e/fake-midi.ts`; Test `tests/unit/midi-service.test.ts`

**Interfaces:**
- Produces: `class MidiService { constructor(access: () => Promise<MIDIAccess>); start(onData:(d:Uint8Array)=>void, onStatus:(s:{connected:boolean; name:string|null})=>void, onDisconnect:()=>void): Promise<void> }`. Conecta a todas as entradas, prefere nomes que contenham "PSR" ou "Digital Keyboard" para exibir, escuta `statechange` e chama `onDisconnect` quando uma entrada em uso some.
- Integração em `main.ts`: `onDisconnect` → `engine.panic()`; qualquer `onData` com `engine.suspended` → `engine.resume()`.

- [ ] **Step 1: Testes com MIDIAccess falso:**
  - Entrada já presente é conectada e o status vem com o nome.
  - Entrada adicionada depois (statechange) é conectada sem recarregar.
  - Remoção dispara `onDisconnect` uma única vez (Review Focus 2).
  - Sem permissão (promise rejeitada), o status fica `connected:false` e não lança erro.
- [ ] **Step 2–4:** FAIL, implementar, PASS.
- [ ] **Step 5:** Teste e2e `tests/e2e/autoplay.spec.ts`: com fake MIDI injetado via `page.addInitScript`, o aviso "Toque para ativar o som" aparece e some após o primeiro toque (Review Focus 3). Commit.

### Task 8: Pipeline do Salamander e SampleLoader

**Files:** Create `scripts/build-salamander.mjs`, `src/samples/loader.worker.ts`, `src/samples/sample-loader.ts`, `public/samples/salamander/LICENSE.txt`; Test `tests/unit/sample-loader.test.ts`

**Interfaces:**
- Produces:
  - Script: `node scripts/build-salamander.mjs <pasta-do-clone>` lê o SFZ do repositório `github.com/sfzinstruments/SalamanderGrandPiano`. Mantém as camadas de velocity 1, 4, 8, 12 e 16 (5 camadas) e todas as raízes (a cada terça menor). Corta a duração em 10 s abaixo do Dó3 e em 6 s acima, com fade de 200 ms. Exporta OPUS a 128 kbps estéreo em `public/samples/salamander/*.opus` e `manifest.json` (`{id, file, root, velLow, velHigh}[]`, com a versão do conjunto).
  - `loadInstrument(name: string, manifestUrl: string, onProgress:(loaded:number,total:number)=>void): Promise<SampleRef[]>`. O worker faz o fetch com cache no IndexedDB (chave = versão + arquivo); a thread principal chama `decodeAudioData` e converte para Int16; a ordem de carga é primeiro a camada de velocity do meio e depois as demais.
- O clone do repositório é feito fora de `src/`, numa pasta de trabalho, e não é versionado. Só a saída processada é versionada.

- [ ] **Step 1: Testes:** a ordem de carga começa pela camada de velocity do meio; um item cacheado não refaz o fetch (fetch mockado, `fake-indexeddb` como devDependency); o progresso chega a `total`.
- [ ] **Step 2–4:** FAIL, implementar, PASS.
- [ ] **Step 5:** Rodar o script. Esperado: `manifest.json` com 150 entradas e pasta com menos de 120 MB (`du -sh`). Registrar o tamanho real no commit. Commit.

### Task 9: PresetStore e último preset

**Files:** Create `src/store/preset-store.ts`; Test `tests/unit/preset-store.test.ts`

**Interfaces:** Produces `class PresetStore { list(): Promise<Preset[]>; save(p: Preset): Promise<void>; remove(id: string): Promise<void>; getLast(): Promise<Preset>; setLast(id: string): Promise<void> }`. `getLast` devolve `defaultPreset()` quando vazio ou quando o IndexedDB está indisponível (try/catch).

- [ ] **Step 1: Testes:** salvar e listar; `getLast` após `setLast`; `getLast` com o IndexedDB lançando erro devolve o padrão; um preset salvo inválido passa por `validatePreset` ao ser lido.
- [ ] **Step 2–4:** FAIL, implementar, PASS. Commit.

### Task 10: UI de palco do MVP

**Files:** Create `src/ui/*.svelte`; Test `tests/e2e/stage.spec.ts`

**Interfaces:** Consumes `AudioEngine`, `MidiService`, `PresetStore`, `loadInstrument`.
- `Keyboard.svelte`: um canvas de 61 teclas (36–96) com as zonas como faixas coloridas e as notas ativas acesas. Redesenha só quando `onNotes` muda ou o tamanho muda, via ResizeObserver + rAF único.
- `LayerStrip.svelte`: para cada camada, liga/desliga, fader de volume, oitava ±, transpose ±, pan e faixa de velocity. Máximo de 4 camadas, com botão "Adicionar camada".
- `SplitEditor.svelte`: botão "Definir divisão" → a próxima tecla MIDI tocada vira o limite (MIDI learn de nota), criando ou ajustando até 4 zonas.
- `PanicButton.svelte`: fixo, ≥ 56 px, com tecla Espaço como atalho.
- Controles globais: transpose global (-12..12) e seletor de curva de velocity (suave, normal, firme, fixa).
- Barra de status: nome do teclado ou "Conecte o teclado", latência em ms e progresso de carga dos samples.
- `IosWarning.svelte`: aparece quando `!('requestMIDIAccess' in navigator)` e o user agent é iOS.
- Cada alteração vai para `engine.setPreset` e `store.save` com debounce de 300 ms.

- [ ] **Step 1: Testes e2e com fake MIDI:**
  - Enviar note-on 60 acende a tecla (pixel do canvas muda de cor).
  - "Definir divisão" seguido da nota 59 cria duas zonas, com limite visível.
  - Espaço chama pânico e apaga as teclas.
  - Recarregar a página restaura o último preset.
  - Larguras de 360, 800 e 1920 px sem rolagem horizontal.
- [ ] **Step 2–4:** FAIL, implementar, PASS. Commit.

### Task 11: PWA instalável e offline

**Files:** Create `public/manifest.webmanifest`, `public/icons/*`, `src/sw.ts`; Modify `vite.config.ts`, `index.html`; Test `tests/e2e/offline.spec.ts`

**Interfaces:** O SW é escrito à mão. Ele faz pré-cache do shell (lista gerada no build com hash), usa cache-first para `/samples/**` com o nome `samples-v{versão do manifest}` e apaga caches de versões antigas no `activate`. O manifest usa `display: "standalone"`, `orientation: "any"`, tema escuro e ícones de 192 e 512 px (maskable). Wake Lock é pedido ao tocar e renovado em `visibilitychange`.

- [ ] **Step 1: Teste e2e:** após a primeira carga e com `context.setOffline(true)`, recarregar abre o app e um note-on gera áudio (medido pela atividade do worklet via `onNotes`).
- [ ] **Step 2–4:** FAIL, implementar, PASS. Verificar o build com `npm run build && npx vite preview`. Commit.

### Task 12: Roteiro com o teclado real e entrega do MVP

**Files:** Create `docs/testes/roteiro-mvp.md`; Modify `docs/registro.md`

- [ ] **Step 1:** Escrever o roteiro com o PSR-E353 em 10 checagens, cada uma com o resultado esperado:
  1. Conectar o cabo com o app aberto: detecta em até 2 s.
  2. Tocar uma escala piano–forte: a dinâmica soa.
  3. Acorde cheio de 10 notas com pedal: sem cliques.
  4. Pedal sustain: funciona.
  5. Remover o cabo durante notas: silêncio imediato.
  6. Reconectar o cabo: volta sozinho.
  7. Split na nota B3: cada lado com sua camada.
  8. Pânico.
  9. Instalar o app e abrir em modo avião.
  10. Latência exibida: menor que 20 ms no Windows.

  Repetir no Android com OTG.
- [ ] **Step 2:** `npm test && npm run e2e && npm run build`. Esperado: tudo passa. Registrar as decisões no `docs/registro.md`. Commit e push.
