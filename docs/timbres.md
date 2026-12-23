# Timbres do Teklas: origem e licença

Todos podem ser redistribuídos dentro do app. Os créditos exigidos pelas licenças CC BY ficam em `public/creditos.txt`, publicado junto com o app, e não aparecem nas telas (pedido do usuário). Não remover esse arquivo.

| Timbre | Origem | Licença |
|---|---|---|
| Headroom Grand, Headroom ambiente | Headroom Piano (Yamaha C3), Bengt Nilsson, mapeado por kinwie | CC BY 4.0 |
| Concert C5 | Salamander Grand Piano V3, Alexander Holm (retune Markus Fiedler) | CC BY 3.0 |
| Concert B | Steinway B, Versilian Community Sample Library | CC0 |
| Upright | Upright Piano KW, FreePats | CC0 |
| CP-80, Wurlitzer | CP-80 e EP200, Greg Sullivan | CC BY 3.0 |
| Rhodes | jRhodes3d, Jeff Learman | CC BY 4.0 |
| DX Piano | TX81Z, Versilian Community Sample Library | CC0 |
| Pipe Organ, Pipe Flutes | Versilian Community Sample Library | CC0 |
| String Section, Harp | VSCO 2 Community Edition | CC0 |
| Frozen Piano, Frozen Strings, Shimmer Pad, Air Voices e pads contínuos | Headroom Piano, VSCO 2 CE, VCSL e Black And Green Guitars esticados (scripts/build-pads.ts) | CC BY 4.0 e CC0 |
| Vibraphone, Marimba | Versilian Community Sample Library | CC0 |
| Flute, Brass Section (trompete, trombone e trompa somados), Upright Bass | VSCO 2 Community Edition | CC0 |
| Pianet T | Hohner Pianet T, Greg Sullivan | CC BY 3.0 |
| Acoustic Guitar | Shinyguitar, Karoryfer Samples | CC0 |
| Bells, Tubular Bells | VCSL: Hand Chimes, Glockenspiel, Tubular Bells 2 | CC0 |
| Electric Bass | Black And Blue Basses, Karoryfer Samples | CC0 |
| Electric Guitar | Black And Green Guitars (Gretsch Anniversary), Karoryfer Samples | CC0 |
| Worship Kit, Mallet Kit | Big Rusty Drums, Karoryfer Samples; palmas, pratos, pandeirola, shaker e carrilhão da VCSL (scripts/build-drums.ts) | CC0 |
| Electronic Kit | Síntese própria, com camadas das duas bibliotecas acima | do projeto e CC0 |
| Órgãos B3 | Síntese própria renderizada (scripts/synth.ts) | do projeto |
| Leads, Analog Pad, PWM Pad, Analog Strings, Synth Brass, Pluck, Synth Bass | Síntese própria em tempo real (src/audio/va.ts) | do projeto |

Descartada: Kalimba da VCSL. A afinação é étnica e cada nota traz outras soando junto; não serve para acordes.

Descartada: Maestro Concert Grand (Yamaha CF-3). O autor, Mats Helgesson, não permite modificar nem publicar sem autorização por escrito.

Descartada: Sonatina Symphonic Orchestra. O próprio autor diz não conhecer a origem de parte dos samples.

## Refazer os sons
1. Clonar as bibliotecas em `work/src` (jlearman.jRhodes3d, GregSullivan.E-Pianos, upright-piano-KW, VCSL, VSCO-2-CE, BengtNilsson.HeadroomPiano).
2. `npx vite-node scripts/build-library.ts work/src [timbre...]`
3. Pads (depois do timbre `cordas`): `npx vite-node scripts/build-pads.ts work/src pads`, `... drones` e `... join`.
4. Bateria (clonar karoryfer.big-rusty-drums): `npx vite-node scripts/build-drums.ts work/src [kit...]`. Nos clones da Karoryfer, antes do checkout: `echo '* -text' > .git/info/attributes`; o .gitattributes deles corrompe os WAV.
5. Nivelar (obrigatório depois de refazer um timbre): `GRAVA=1 npx vite-node tools/nivelar.ts <timbre>` grava no manifest a correção de início, volume, brilho e sustentação de cada nota.
6. Revisar: `npx vite-node tools/review.ts <timbre>` mostra cor, saltos entre teclas, afinação e ataque. Conferir: `npx vite-node tools/measure-mix.ts [preset...]`, `tools/measure-mix.ts teclas` e `tools/measure-loops.ts`.
