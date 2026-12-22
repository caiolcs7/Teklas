# Timbres do Teklas: origem e licença

Todos podem ser redistribuídos dentro do app. Os créditos aparecem em Ajustes.

| Timbre | Origem | Licença |
|---|---|---|
| Piano de cauda C5 | Salamander Grand Piano V3, Alexander Holm (retune Markus Fiedler) | CC BY 3.0 |
| Piano de cauda B | Steinway B, Versilian Community Sample Library | CC0 |
| Piano vertical | Upright Piano KW, FreePats | CC0 |
| Piano elétrico de cauda, Wurlitzer | CP-80 e EP200, Greg Sullivan | CC BY 3.0 |
| Rhodes | jRhodes3d, Jeff Learman | CC BY 4.0 |
| DX piano | TX81Z, Versilian Community Sample Library | CC0 |
| Órgão de tubos, Órgão de flautas | Versilian Community Sample Library | CC0 |
| Naipe de cordas, Harpa | VSCO 2 Community Edition | CC0 |
| Órgãos louvor, gospel e cheio; pads; cordas analógicas; metais; solo; sinos; pluck; baixo | Síntese própria (scripts/synth.ts) | do projeto |

Descartada: Sonatina Symphonic Orchestra. O próprio autor diz não conhecer a origem de parte dos samples.

## Refazer os sons
1. Clonar as bibliotecas em `work/src` (jlearman.jRhodes3d, GregSullivan.E-Pianos, upright-piano-KW, VCSL, VSCO-2-CE).
2. `npx vite-node scripts/build-library.ts work/src [timbre...]`
3. Conferir: `npx vite-node tools/measure-mix.ts [preset...]`, `tools/measure-mix.ts teclas` e `tools/measure-loops.ts`.
