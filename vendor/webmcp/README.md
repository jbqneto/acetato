Cópia de `@jason.today/webmcp` 0.1.13 (MIT, https://github.com/jasonjmcghee/WebMCP): `index.js` = build/index.js, `../../public/webmcp.js` = src/webmcp.js.

Ajustes em `index.js`:
1. A reconexão do cliente MCP perdia o token (`setTimeout(Oi,5e3)` → `setTimeout(()=>Oi(t),5e3)`).
2. O WebSocket escutava em todas as interfaces; agora só em 127.0.0.1.

Ajuste em `webmcp.js`: o token de sessão era guardado num formato que a própria página não conseguia reler após recarregar.
