Copy of `@jason.today/webmcp` 0.1.13 (MIT, https://github.com/jasonjmcghee/WebMCP): `index.js` = build/index.js, `../../public/webmcp.js` = src/webmcp.js.

Changes in `index.js`:
1. The MCP client lost its token when reconnecting (`setTimeout(Oi,5e3)` → `setTimeout(()=>Oi(t),5e3)`).
2. The WebSocket listened on every network interface; now only on 127.0.0.1.

Change in `webmcp.js`: the session token was stored in a format the page itself could not read back after a reload.
