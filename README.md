# Acetato

Estúdio de motion graphics operado por conversa. O agente cria e edita a animação pelas ferramentas que a própria página oferece (WebMCP); você vê na hora e ajusta com o mouse.

**Usar online:** https://jbqneto.github.io/acetato/ (clique em **Conectar agente**).

## Usar no computador

1. `node server.mjs` e abra http://localhost:4123. A página se liga sozinha, sem colar token.
2. Ligue o agente: o botão **Conectar agente**, no topo, mostra o comando pronto para copiar. No Claude Code aberto nesta pasta, o `.mcp.json` já faz isso.

Precisa de Node 22+ e, para exportar, de ffmpeg. Não há `npm install`. As fontes vêm do Google Fonts (internet).

Atalhos: Espaço toca, `,` e `.` andam um quadro, Ctrl+Z desfaz, Ctrl+D duplica, Delete exclui, setas movem (Shift = 10 px). O losango ao lado de um campo cria um keyframe no instante do cursor.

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
- `public/app.js`: interface, histórico, projetos.
- `public/sounds.js`: efeitos e mixagem. `public/store.js`: pasta local ou navegador. `public/connect.js`: ligação com o agente.
- `public/tools.js`: as ferramentas do agente e o manual do formato (`guide`).
- `server.mjs`: arquivos, export por ffmpeg e ponte WebMCP. Só atende a própria máquina.
- `mcp.mjs`: entrada MCP; sobe o servidor se preciso. `cli.mjs`: as mesmas ferramentas pelo terminal.
- `projects/` cenas em JSON, `assets/` imagens e áudios, `exports/` vídeos.

Testes: `node --test`.
