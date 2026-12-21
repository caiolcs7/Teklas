# Registro – LCA Stage

- 2026-12-21: sem bibliotecas comerciais; embutir só sons redistribuíveis (Salamander, VSCO2 CE, VCSL, Sonatina); pads/EP/órgão/synths por síntese própria; demais bibliotecas apenas por importação.
- 2026-12-21: REA usado só para inspiração de fluxo/UI e medição de referências; nada extraído.
- 2026-12-21: motor próprio em AudioWorklet + efeitos nativos; WASM só se benchmark exigir.
- 2026-12-21: prioridades do projeto: fluidez da PWA e som de nível profissional.
- 2026-12-21: piano Salamander V3 (CC-BY) com 8 camadas de velocity (4 em aparelhos com ≤ 4 GB), afinação revisada de Fiedler, Opus 192 kbps, amp_veltrack 73% do SFZ original.
- 2026-12-21: release do abafador por nota; acima de F6 sem abafador, como no piano real.
- 2026-12-21: notas cortadas em 10/8/6/4 s (graves → agudos) até o streaming da etapa 9.
- 2026-12-21: Service Worker não duplica os samples (ficam no IndexedDB); ignoreVary necessário para servir o cache.
- 2026-12-21: nome do sistema: Teklas.
- 2026-12-21: identidade: vermelho #FF2B45 principal sobre vinho #1B0B10; champanhe #E7C27D, periwinkle #8E9BFF e verde-água #7ED6C0 por camada; tipos Unbounded (títulos) e Barlow Semi Condensed (controles), embutidos.
- 2026-12-21: piano em 16 camadas (8 no modo leve), duração natural com streaming cabeça (1 s) + cauda sob demanda, silêncio inicial cortado (~6,6 ms a menos), Opus 256 kbps, sons de soltura de tecla e de pedal.
- 2026-12-21: faders agem em notas soando (bus por camada); trocar de preset não altera notas que já soam.
- 2026-12-21: latência mínima ligada por padrão (latencyHint 0); "tempo preciso" opcional (+2,7 ms fixos, sem variação).
