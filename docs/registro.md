# Registro – LCA Stage

- 2026-12-21: sem bibliotecas comerciais; embutir só sons redistribuíveis (Salamander, VSCO2 CE, VCSL, Sonatina); pads/EP/órgão/synths por síntese própria; demais bibliotecas apenas por importação.
- 2026-12-21: REA usado só para inspiração de fluxo/UI e medição de referências; nada extraído.
- 2026-12-21: motor próprio em AudioWorklet + efeitos nativos; WASM só se benchmark exigir.
- 2026-12-21: prioridades do projeto: fluidez da PWA e som de nível profissional.
- 2026-12-21: piano Salamander V3 (CC-BY) com 8 camadas de velocity (4 em aparelhos com ≤ 4 GB), afinação revisada de Fiedler, Opus 192 kbps, amp_veltrack 73% do SFZ original.
- 2026-12-21: release do abafador por nota; acima de F6 sem abafador, como no piano real.
- 2026-12-21: notas cortadas em 10/8/6/4 s (graves → agudos) até o streaming da etapa 9.
- 2026-12-21: Service Worker não duplica os samples (ficam no IndexedDB); ignoreVary necessário para servir o cache.
