# Roteiro de teste do Teklas com o PSR-E353

Faça uma vez no notebook Windows (Chrome ou Edge) e outra no Android (Chrome, cabo OTG).
Antes: teclado ligado e cabo USB conectado ao PC ou ao celular. Volume do sistema em 50%.

| # | Ação | Resultado esperado | Windows | Android |
|---|---|---|---|---|
| 1 | Abrir o app com o cabo já conectado | Status mostra o nome do teclado em até 2 s. No navegador, tocar na tela ativa o som; no app instalado o Chrome pode liberar o som direto | | |
| 2 | Tocar uma escala de pianíssimo a fortíssimo | Dinâmica contínua, sem saltos bruscos de volume ou de timbre | | |
| 3 | Acorde de 10 notas com o pedal pressionado, repetido várias vezes | Sem estalos nem cortes | | |
| 4 | Pedal de sustain | Segura as notas e solta ao tirar o pé | | |
| 5 | Tirar o cabo enquanto toca | Silêncio imediato; status "Conecte o teclado" | | |
| 6 | Recolocar o cabo | Volta sozinho, sem recarregar | | |
| 7 | "Definir divisão" e tocar B3 | Duas camadas; cada lado do teclado toca a sua | | |
| 8 | Barra de espaço (PC) ou botão PÂNICO | Tudo silencia | | |
| 9 | Instalar (ícone na barra do navegador), fechar, ligar o modo avião e abrir | Abre e toca normalmente | | |
| 10 | Ver a latência no topo (total, MIDI e saída) | Total menor que 20 ms no Windows | | |
| 11 | Segurar um acorde com pedal por 20 s | Decai até o fim natural, sem cortar | | |
| 12 | Trocar de preset (setas do PC ou botão) com notas soando | Notas antigas continuam iguais; as novas saem no som novo, sem atraso | | |
| 13 | Mexer no fader com um acorde segurado | O volume muda suave, sem estalo | | |
| 14 | Tocar todas as teclas uma a uma com a mesma força | Volume igual de uma tecla para a outra | | |
| 15 | Ligar numa caixa só (mono), com "Saída mono" em Ajustes | Nenhuma nota some ou fica fraca | | |
| 16 | Celular antigo: 5 minutos com pedal e acordes cheios | Sem estalos (o app reduz vozes sozinho) | | |
| 17 | Passar por todos os presets tocando o mesmo trecho | Volumes parecidos; anotar os timbres que não agradarem | | |
| 18 | B3 Gospel: Effects, Rotary, alternar Slow e Fast segurando um acorde | A rotação acelera e desacelera aos poucos | | |
| 19 | Segurar um pad por 1 minuto | Som contínuo, sem emenda audível | | |
| 20 | Trocar o tipo de reverb com o pedal pressionado | A cauda anterior termina naturalmente | | |
| 21 | Soul Lead, Fusion Lead e Rock Lead: frases ligadas e soltas | Notas ligadas deslizam; o vibrato entra depois; soltar volta à nota anterior presa | | |
| 22 | Pluck Arp com HOLD, mudando o BPM | Segue no tempo, sem tropeço | | |
| 23 | Pad contínuo em D, trocar para G e trocar de preset | Passagem suave, sem buraco; o pad não para na troca de preset | | |
| 24 | Soul Lead: segurar um B4 e apertar E1 fraco, depois forte | Sobe um tom devagar, depois rápido; soltar volta ao tom | | |
| 25 | Drive Guitar: acorde na mão direita, C#1 na esquerda | Vibrato; o acorde soa palhetado, com reverb e delay audíveis | | |
| 26 | Drums: tocar rápido na tela, depois com "Tocar nas teclas" | Resposta imediata; peça mais forte embaixo; as outras teclas seguem no preset | | |
| 27 | Pad contínuo Foundation em Pregação, com alguém falando | A fala continua clara por cima do pad | | |
| 28 | Pad Guitar em Com banda, com baixo e bateria reais | O pad preenche sem embolar o grave | | |
| 29 | Worship Piano sozinho e depois com banda (chave Banda) | Sozinho: cheio sem embolar. Com banda: o baixo e o bumbo ficam livres | | |
| 30 | Pad ou piano: segurar um acorde, Freeze, soltar e solar por cima | O acorde fica parado e limpo; o solo soa normal; Freeze de novo solta suave | | |
| 31 | Repertório com 5 presets, trocar pelas setas durante uma música | Ordem certa, nome do próximo no topo, sem corte no som | | |
| 32 | Gravar 1 minuto tocando com pedal e abrir o arquivo no celular | Som igual ao ouvido, sem falhas | | |
| 33 | Pump Pad com o BPM da música (Tap tempo) | O volume respira no tempo; o primeiro acorde entra inteiro | | |
| 34 | Exportar backup no notebook e importar no celular | Presets, repertório e favoritos iguais | | |

Anote valores e problemas em cada célula. Se o item 10 passar de 20 ms no Windows, informe o modelo da
placa de som ou interface: o próximo passo é testar com uma interface de áudio USB.
