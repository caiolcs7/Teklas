# Timbres do Teklas: origem e licença

Todos podem ser redistribuídos dentro do app. Os créditos aparecem em Ajustes.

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
| Frozen Piano, Frozen Strings, Shimmer Pad, Air Voices e pads contínuos | Headroom Piano, VSCO 2 CE e VCSL esticados (scripts/build-pads.ts) | CC BY 4.0 e CC0 |
| Bells, Tubular Bells | VCSL: Hand Chimes, Glockenspiel, Tubular Bells 2 | CC0 |
| Electric Bass | Black And Blue Basses, Karoryfer Samples | CC0 |
| Electric Guitar | Black And Green Guitars (Gretsch Anniversary), Karoryfer Samples | CC0 |
| Órgãos B3 | Síntese própria renderizada (scripts/synth.ts) | do projeto |
| Leads, Analog Pad, PWM Pad, Analog Strings, Synth Brass, Pluck, Synth Bass | Síntese própria em tempo real (src/audio/va.ts) | do projeto |

Descartada: Maestro Concert Grand (Yamaha CF-3). O autor, Mats Helgesson, não permite modificar nem publicar sem autorização por escrito.

Descartada: Sonatina Symphonic Orchestra. O próprio autor diz não conhecer a origem de parte dos samples.

## Refazer os sons
1. Clonar as bibliotecas em `work/src` (jlearman.jRhodes3d, GregSullivan.E-Pianos, upright-piano-KW, VCSL, VSCO-2-CE, BengtNilsson.HeadroomPiano).
2. `npx vite-node scripts/build-library.ts work/src [timbre...]`
3. Pads (depois do timbre `cordas`): `npx vite-node scripts/build-pads.ts work/src pads`, `... drones` e `... join`.
4. Conferir: `npx vite-node tools/measure-mix.ts [preset...]`, `tools/measure-mix.ts teclas` e `tools/measure-loops.ts`.
