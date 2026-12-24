# Acetato

Estúdio de animação e desenho operado por conversa. O agente cria e edita pelas ferramentas que a própria página oferece (WebMCP); você vê na hora e ajusta com o mouse. O seletor no topo troca entre **Animação** e **Desenho**; na primeira visita, a apresentação (`public/boas-vindas.json`) toca sozinha, e o navegador guarda que ela já foi vista.

**Usar online:** https://jbqneto.github.io/acetato/ (clique em **Conectar agente**).

## Usar no computador

1. `node server.mjs` e abra http://localhost:4123. A página se liga sozinha, sem colar token.
2. Ligue o agente: o botão **Conectar agente**, no topo, mostra o comando pronto para copiar. No Claude Code aberto nesta pasta, o `.mcp.json` já faz isso.

Precisa de Node 22+ e, para exportar, de ffmpeg. Não há `npm install`. As fontes vêm do Google Fonts (internet).

Atalhos: Espaço toca, `,` e `.` andam um quadro, Ctrl+Z desfaz, Ctrl+D duplica, Delete exclui, setas movem (Shift = 10 px). O losango ao lado de um campo cria um keyframe no instante do cursor.

## Efeitos

Peça pelo nome: fade in, fade out, slide, pop, blur, mask, stagger, typewriter, wave, bounce, squash & stretch, anticipation, overshoot, follow through, easing, float, wiggle, morph, trim path e parallax. A apresentação mostra todos (menu de projetos, **Ver a apresentação**), e as receitas ficam no manual do agente (`guide`).

No painel da camada, **Elasticidade** estica e achata conforme a velocidade. Em camada presa a outra (`parent`), **Atraso** dá inércia e **Parallax** dá profundidade.

## Idiomas

A página, os avisos, as ferramentas do agente e a apresentação estão em português e inglês. A primeira visita segue o idioma do navegador; **PT | EN**, no topo, troca e guarda a escolha. Para mandar um link já em inglês, use `?lang=en`. Nomes e textos que você escreveu não são traduzidos.

## 3D

Botão **3D**: caixa, esfera, cilindro, cone, anel, texto e desenho SVG com volume, feitos com o [three.js](https://threejs.org). **Arquivo** aceita modelos `.glb`, com a animação deles. Arraste a esfera no meio do objeto para girar; **Girar**, **Tombar**, profundidade, material, luz e sombra ficam no painel e aceitam keyframes.

O objeto vira uma camada como as outras: entradas, saídas, máscara, desfoque, repetição e exportação valem igual. O agente também monta objetos de várias peças e os desmonta. Exemplo de pedido: “mostre um celular girando e depois se abrindo, peça por peça, com o nome de cada uma”.

Precisa de WebGL. Modelos com compressão Draco, Meshopt ou KTX2 não abrem; exporte o `.glb` sem compressão. As fontes do texto 3D vêm do Fontsource (internet).

## Desenho

Tela com camadas, 8 pincéis, seleção, balde, degradê, texto, ajustes e pixel art. O agente pinta na mesma tela, traço a traço, com desfazer em comum. Exemplo de pedido: “recrie a Mona Lisa pixel a pixel, num estilo gótico”.

Para mandar uma imagem de base, solte o arquivo no painel **Referência**. No modo local o agente também pode copiar o arquivo para `assets/`. Uma imagem anexada só no chat não chega à página sozinha.

Atalhos: B pincel, E borracha, V mover, M seleção, L laço, G balde, I conta-gotas, U formas, T texto; `[` e `]` mudam o tamanho, X troca as cores, Ctrl+roda dá zoom, Ctrl+V cola uma imagem.

## Som

Botão **Som** (12 efeitos sintetizados, sem arquivos) ou **Arquivo** (mp3, wav, ogg, m4a, flac). O áudio do preview é o mesmo que vai para o vídeo.

## Hospedar

Cada push na `main` testa e publica a pasta `public/` no GitHub Pages (`.github/workflows/pages.yml`). Ela serve em qualquer hospedagem estática com HTTPS, inclusive em subpasta. Sem o `server.mjs`, a página muda sozinha para o modo hospedado:

- projetos e arquivos ficam no navegador de cada visitante; nada vai para um servidor seu;
- o visitante liga o próprio agente pelo botão **Conectar agente**: roda `npx @jason.today/webmcp` no computador dele e cola um token;
- o export grava em tempo real no navegador, com a aba visível. O codec do áudio no MP4 depende do navegador (AAC ou Opus).

O pacote do npm escuta a porta 4797 em todas as interfaces de rede (protegida por token); a cópia em `vendor/`, usada no modo local, só em 127.0.0.1.

## Partes

- `public/engine.js`: motor. `render(ctx, cena, t)` é o mesmo no preview, no `look` e no export.
- `public/tres.js`: camadas 3D. `public/three.js`: three.js e opentype.js num arquivo só, baixado apenas quando a cena tem 3D. Para gerar de novo, numa pasta vazia: `npm i three@0.188.0 opentype.js@1.3.4 esbuild`, copie `vendor/three/entry.js` para ela e rode `npx esbuild entry.js --bundle --minify --format=esm --legal-comments=none --outfile=three.js`.
- `public/app.js`: interface, histórico, projetos.
- `public/i18n.js`: idiomas. A frase em português é a chave do dicionário. Texto novo na interface passa por `say()` ou vai direto no HTML, e a tradução entra nesse arquivo; `node --test` acusa a que faltar.
- `public/sounds.js`: efeitos e mixagem. `public/store.js`: pasta local ou navegador. `public/connect.js`: ligação com o agente.
- `public/tools.js`: as ferramentas do agente e o manual do formato (`guide`).
- `public/desenho.html`, `public/draw.js`: a aba Desenho. `public/paint.js`: motor de pintura. `public/paint-tools.js`: ferramentas `paint_*` e o manual (`paint_guide`).
- `server.mjs`: arquivos, export por ffmpeg e ponte WebMCP. Só atende a própria máquina.
- `mcp.mjs`: entrada MCP; sobe o servidor se preciso. `cli.mjs`: as mesmas ferramentas pelo terminal.
- `projects/` cenas em JSON, `drawings/` desenhos (fora do git), `assets/` imagens, áudios e modelos, `exports/` vídeos.

Testes: `node --test`.
