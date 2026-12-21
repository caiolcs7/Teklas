# LCA Stage – Design

Data: 2026-12-21. Status: aguardando aprovação.

## 1. Intenção
Transformar um Yamaha PSR-E353 (USB-MIDI class-compliant) em teclado de palco para louvor,
via PWA offline. Uso principal: notebook Windows (Chrome/Edge) ligado ao som da igreja.
Secundário: Android (Chrome) com cabo OTG. O músico precisa trocar de som por música com um
toque, tocar pads por tom e ter timbres próximos do padrão Nord sem pagar bibliotecas.

## 2. Objetivos
- Plug and play: detectar o teclado, carregar o último preset e reconectar sozinho.
- Até 4 camadas e até 4 zonas de split, pads em 12 tons com crossfade, efeitos por camada,
  reverb global, setlist, MIDI learn, importação SFZ/SF2/dspreset/WAV e backup JSON.
- Latência de toque ao som abaixo de 20 ms no Windows (medida e exibida no app).
- Interface a 60 fps, troca de preset em até 100 ms, sem cortar notas soando.

## 3. Não objetivos
- iOS (exibe apenas um aviso).
- Gravação ou multitrack, arranjador ou acompanhamento automático.
- Contas de usuário, nuvem e sincronização.
- Cópia de samples, presets ou assets proprietários (Pad Lab, Stage Lab, Nord, Spitfire).

## 4. Anti-objetivos (falha mesmo que funcione)
- Estalo, corte ou silêncio no meio do culto: troca de preset, reconexão de cabo e pico de
  polifonia não podem gerar clique audível nem travar.
- Interface que exige olhar fixo ou configuração durante a música.
- Aparência genérica de "app de IA" (gradiente roxo, glass, grade de cards iguais).
- Download inicial que impede o uso offline no Android.

## 5. Restrições
- Somente fontes de som com licença que permita redistribuição dentro de um app gratuito.
  O que não permitir fica apenas como importação pelo usuário.
- O usuário não possui bibliotecas comerciais.
- O teste com o teclado real é feito pelo usuário no Windows e no Android, seguindo um roteiro
  entregue em cada etapa. No ambiente de desenvolvimento, os testes usam MIDI simulado.
- Deploy (Vercel ou similar) exige conta: perguntar antes de criar.
- A rede do ambiente de desenvolvimento bloqueia vários sites de bibliotecas. Os downloads
  passam pelo GitHub ou dependem da liberação de hosts.

## 6. Abordagens consideradas
| | Abordagem | Decisão |
|---|---|---|
| A | Motor próprio em TS no AudioWorklet (vozes, samples, síntese), efeitos com nós nativos (Biquad, DynamicsCompressor, Delay, Convolver, WaveShaper) e efeitos em worklet onde não há nó nativo | **Escolhida**: controle total de vozes, latência e crossfade, pacote leve |
| B | Tone.js, smplr ou similares | Descartada: trabalho na thread principal, pouco controle das vozes, som genérico |
| C | DSP em WASM (Faust/Rust) | Reserva: entra só se o benchmark da etapa 9 apontar gargalo no Android |

Decisão do usuário: delegou a escolha técnica ao engenheiro, sem bibliotecas comerciais.

## 7. Fontes de som
### Embutidas (licença verificada na etapa 3)
- Piano de cauda: Salamander Grand Piano (CC-BY). Versão reduzida: 8 camadas de velocity,
  uma amostra a cada terça menor, OPUS. Meta de 60 a 120 MB, baixados em segundo plano.
- Orquestral, cordas, harpa, sopros e órgão de tubos: VSCO 2 CE e Versilian VCSL (CC0),
  Sonatina Symphonic Orchestra (CC Sampling+).
- Upright e felt: candidatos CC0 do acervo sfzinstruments (GitHub), verificados na etapa 3.

### Síntese própria no worklet (sem samples)
- Pads worship (12 tons): wavetable e supersaw com filtro, LFO lento e shimmer.
- Elétricos: Rhodes e Wurlitzer por síntese modal (tine/reed com pickup não linear), DX por FM
  de 4 operadores.
- Órgão: aditivo com 9 drawbars, percussão, key click e Leslie simulado (rotor duplo, Doppler e AM).
- Leads, brass synth, bells, plucks e baixo: subtrativa e FM.

### Importação pelo usuário
Pianobook, LABS (quando exportável) e outras bibliotecas não redistribuíveis entram apenas
por importação local e nunca no pacote publicado.

### Calibração por referência
O REA (reverse-engineer-anything) analisa somente o fluxo e a interface públicos do
Pad Lab e do Stage Lab (relatório de inspiração). A comparação A/B usa gravações de
referência apenas para medir espectro, envelope e decay; nada é extraído.

## 8. Arquitetura
- TypeScript, Vite e Svelte 5. Sem outras dependências de runtime.
- **MidiService** (thread principal): Web MIDI, hot-plug via `statechange` e repasse cru das
  mensagens ao worklet por MessagePort, sem processamento.
- **AudioEngine** (AudioWorkletProcessor): roteamento MIDI para camadas e zonas, transpose,
  curva de velocity, sustain e pânico.
- **VoiceManager** (no worklet): polifonia adaptativa (32 a 128 vozes conforme o benchmark do
  aparelho). Roubo de vozes nesta ordem: em release mais antigas, depois sustentadas pelo pedal
  e mais antigas, depois mais antigas, sempre com fade de 5 ms.
- **SampleLoader** (Web Worker): decodifica, guarda em cache no IndexedDB e transfere ao worklet.
  Pré-carga dos primeiros 500 ms de cada amostra, com o restante em streaming por blocos.
  Limite de memória configurável.
- **EffectsChain**: por camada, EQ de 3 bandas, compressor, chorus, phaser, tremolo, drive e delay
  sincronizado. Reverb global em send (hall, igreja, plate, shimmer) com IRs geradas por algoritmo
  próprio e Convolver. No modo Performance, FDN leve no worklet. Limiter de segurança no master.
- **SoundLibrary**: catálogo de instrumentos (embutidos, sintetizados e importados).
- **PresetStore / SetlistStore**: IndexedDB e exportação/importação JSON com versão de esquema.
- **UI**: Svelte, teclado virtual em um único canvas com rAF ativo apenas quando há notas ou
  animação.
- Importadores: parsers próprios de SFZ (subconjunto: regions, key/vel ranges, loop, ampeg),
  SF2 (RIFF, samples e generators básicos) e dspreset (XML). WAV avulso vira multi-oitava com
  repitch e envelope.

## 9. Modelo de dados (resumo)
- Preset: nome, camadas[1..4] {instrumento, volume, oitava, transpose, pan, velMin/velMax,
  zona, efeitos}, zonas[1..4] {notaMin, notaMax, cor}, reverb, transpose global, BPM, curva
  de velocity e pad {tom, filtro, brilho, shimmer, volume}.
- Setlist: lista ordenada de {música, presetId, tom, BPM, notas}.
- MidiMap: {CC/canal → parâmetro, faixa}.

## 10. Interface
- Modo Palco (padrão): preset atual grande, próximo da setlist, pads 12 tons, faders das
  camadas e botão Pânico fixo.
- Modo Edição (segundo nível): camadas, zonas, efeitos e biblioteca.
- Notebook: tudo numa tela, com atalhos (setas = setlist, espaço = pânico, 1–9/0/-/= = pads).
- Celular em paisagem: teclado virtual com zonas e abas grandes. Retrato: navegação por abas.
- Identidade inspirada em hardware: painel escuro fosco, display técnico e uma cor de acento
  por camada. Modo noturno e leitura a 1 m de distância.
- Alvos de toque de no mínimo 56 px, touch-action, safe areas e Wake Lock.
- Onboarding: conectar o cabo, tocar uma tecla (calibra a curva de velocity com toques forte e
  fraco) e escolher um preset.

## 11. Metas e medições
- Latência: exibir `baseLatency + outputLatency` e o tempo entre a nota MIDI e o áudio no worklet.
- Desempenho: 60 fps (DevTools e gstack:benchmark), troca de preset ≤ 100 ms, memória sob o limite
  configurado e zero redesenho em repouso.
- Volume: -14 LUFS por preset (medido offline com script) e teto do limiter em -1 dBTP.

## 12. Testes
- Vitest: parsers, roteamento camadas/zonas, roubo de vozes, curvas de velocity e stores.
- DSP testado offline com OfflineAudioContext (ausência de cliques, envelopes, níveis).
- Playwright com MIDI simulado: fluxos de palco, setlist e pânico em 360–1920 px.
- Roteiro manual com o PSR-E353 em cada etapa, executado pelo usuário.

## 13. Etapas
As 10 etapas do pedido original, cada uma com aprovação antes da próxima. O MVP (etapa 5) traz
Web MIDI plug and play, piano Salamander reduzido, camadas, split, pânico e PWA instalável.

## 14. Deixado ao construtor
Estrutura de pastas, algoritmos internos de DSP, formato do cache, valores exatos de tempos de
crossfade e paleta definitiva (validada nos skills de design da etapa 8).

## 15. Pendências com o usuário
- Conta de deploy (etapa 10).
- Liberação de hosts de download, se o GitHub não bastar (etapa 3).
- Registro no Obsidian: o cofre é local. As decisões ficam em `docs/registro.md` para cópia,
  ou o PC é conectado à sessão.
