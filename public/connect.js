// Link to the agent: "Connect" panel, WebMCP bridge and the one-window-at-a-time rule.
import { say, translate } from './i18n.js';
import { LOCAL, ROOT, TAB, api } from './store.js';
import * as animation from './tools.js';
import * as drawing from './paint-tools.js';

const $ = (q) => document.querySelector(q);
const KEY = 'webmcp_token', SAVED = 'acetato_bridge';
let mcp, seen = false, busy = false;
const PAGES = {
  animation: { url: './', label: say('Animation'), kit: animation, title: say('Ask for an animation'), ask: say('Use the Acetato tools: read the guide and create a 6-second intro for my channel, with sound effects. Check the result with look before you answer.') },
  drawing: { url: 'drawing.html', label: say('Drawing'), kit: drawing, title: say('Ask for a drawing'), ask: say('Use the Acetato drawing tools: read the paint_guide and recreate the Mona Lisa as pixel art, in a gothic style. Check the result with paint_look before you answer.') },
};
document.body.insertAdjacentHTML('beforeend', `<dialog id="lost"><h2>The studio opened in another window</h2><p>Only one window at a time receives the agent's commands and saves the project.</p><button class="primary" onclick="location.reload()">Use this window</button></dialog>
<dialog id="connect" aria-labelledby="connect-title">
  <form method="dialog"><h2 id="connect-title">Connect an agent</h2><button aria-label="Close">✕</button></form>
  <p id="link-state" role="status"></p>
  <ol>
    <li><h3>Add it to your agent</h3>
      <p>In Claude Code, run in the terminal:</p>
      <div class="copy"><code id="cmd"></code><button data-copy="#cmd">Copy</button></div>
      <details><summary>Claude Desktop, Cursor and others</summary><p>Add this to the app's MCP configuration file:</p><div class="copy"><code id="cfg"></code><button data-copy="#cfg">Copy</button></div></details>
      <p>Then open a new conversation in the agent. <span id="where">It has to be on this computer, with Node installed.</span></p></li>
    <li><h3>Connect this page</h3>
      <p id="auto">Already done: this page connects by itself while it is open.</p>
      <form id="pair"><p>Ask the agent:</p><div class="copy"><code id="ask-token"></code><button type="button" data-copy="#ask-token">Copy</button></div>
        <label for="token">Paste here the code it answers with</label><div class="copy"><input id="token" autocomplete="off" spellcheck="false" required><button class="primary">Connect</button></div><p id="pair-msg" role="status"></p></form></li>
    <li><h3 id="ask-title"></h3>
      <div class="copy"><code id="ask"></code><button data-copy="#ask">Copy</button></div></li>
  </ol>
</dialog>`);
translate(document.querySelector('#lost')); translate(document.querySelector('#connect'));

function fill({ title, ask }) {
  const [name, command, args] = LOCAL ? ['acetato', 'node', [`${ROOT}/mcp.mjs`]] : ['webmcp', 'npx', ['-y', '@jason.today/webmcp@0.1.13', '--mcp']];
  const q = (a) => (/[^\w@./-]/.test(a) ? `"${a}"` : a);
  $('#cmd').textContent = `claude mcp add --scope user ${name} -- ${[command, ...args].map(q).join(' ')}`;
  $('#cfg').textContent = JSON.stringify({ mcpServers: { [name]: { command, args } } }, null, 2);
  $('#ask-token').textContent = say('Generate a webmcp token');
  $('#ask').textContent = ask; $('#ask-title').textContent = title;
  $('#pair').hidden = LOCAL; $('#auto').hidden = !LOCAL; $('#where').hidden = LOCAL;
  for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
    await navigator.clipboard.writeText($(b.dataset.copy).textContent);
    b.textContent = say('Copied'); setTimeout(() => (b.textContent = say('Copy')), 1500);
  };
}
function show(state, label) { $('#link').dataset.on = state; $('#link').textContent = label; $('#link-state').textContent = { 2: say('Agent connected. You can ask in its chat.'), 1: say('The page is ready. The agent still has to call its first tool.') }[state] ?? say('No agent connected yet.'); }
const status = () => (mcp.isConnected ? (seen ? show(2, say('Agent connected')) : show(1, say('Ready for the agent'))) : show(0, LOCAL ? say('Connecting') : say('Connect agent')));
function agentSeen() { seen = true; status(); }

const lost = () => { mcp.disconnect(); show(0, say('In another window')); if (!$('#lost').open) $('#lost').showModal(); };
const connecting = () => mcp.socket?.readyState === 0;
async function claim() {
  const { token } = await api('POST', 'api/claim', TAB);
  sessionStorage.removeItem(KEY);
  await mcp.connect(token);
}
async function watch() {
  if (busy || $('#lost').open) return;
  busy = true;
  try {
    if (LOCAL) {
      const st = await (await fetch(`api/status?tab=${TAB}`)).json();
      if (!st.owner && st.open) return void lost();
      if (!st.owner || (!mcp.isConnected && !connecting())) await claim();
    } else if (mcp.isConnected) sessionStorage.setItem(SAVED, sessionStorage.getItem(KEY));
    else if (!connecting() && sessionStorage.getItem(SAVED)) { // the agent closed and came back: try the same session
      sessionStorage.setItem(KEY, sessionStorage.getItem(SAVED));
      await mcp.connect(JSON.parse(sessionStorage.getItem(SAVED)).token);
    }
    status();
  } catch { show(0, LOCAL ? say('Server stopped') : say('Connect agent')); } finally { busy = false; }
}
const blocked = () => Promise.any(['loopback-network', 'local-network-access'].map((name) => navigator.permissions.query({ name }))).then((p) => p.state === 'denied', () => false);
async function pair(e) {
  e.preventDefault();
  const input = $('#token'), out = $('#pair-msg'), token = input.value.trim();
  let ok = false;
  try { ok = /^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(JSON.parse(atob(token)).server); } catch {}
  if (!ok) return void (out.textContent = say('That does not look like a token. Copy the whole code the agent showed you.'));
  out.textContent = say('Connecting. If the browser asks to access apps on this computer, click Allow.');
  mcp.disconnect(); sessionStorage.removeItem(SAVED);
  busy = true;
  let answered = false;
  mcp.connect(token).finally(() => (answered = true)); // stays pending while the permission prompt is open
  for (let i = 0; i < 20 && !mcp.isConnected; i += +answered) await new Promise((r) => setTimeout(r, 250));
  busy = false;
  out.textContent = mcp.isConnected ? say('Page connected.') : (await blocked()) ? say('The browser blocked access to this computer. Allow it in the site permissions, in the icon next to the address, and try again.') : say('Could not connect. Each token works only once: ask for a new one and check that the agent is open.');
  if (mcp.isConnected) input.value = '';
  watch();
}

// Both tabs offer the same list, so the agent does not lose tools when switching; the other tab's tools open its page.
function register(app, page) {
  for (const [id, { url, label, kit }] of Object.entries(PAGES)) {
    if (id === page) kit.use(app);
    for (const [name, [about, properties, run, required = []]] of Object.entries(kit.TOOLS)) {
      const description = say(about), inputSchema = { type: 'object', properties: JSON.parse(JSON.stringify(properties), (k, v) => (k === 'description' ? say(v) : v)), required }, here = id === page || name.endsWith('guide');
      const execute = async (args) => {
        agentSeen();
        if (here) return { content: await run(args || {}) };
        await app.leave();
        setTimeout(() => location.assign(url), 300); // the answer leaves before the page changes
        return { content: [{ type: 'text', text: say`Nothing was done yet: "${name}" belongs to the ${label} tab, which I am opening now. Wait 3 seconds and repeat the call.` }] };
      };
      mcp.registerTool(name, description, inputSchema, execute);
      // W3C draft under trial in Chrome: agents built into the browser see the same tools.
      try { (document.modelContext ?? navigator.modelContext)?.registerTool?.({ name, description, inputSchema, execute }); } catch (e) { console.warn('modelContext', e); }
    }
  }
}
export async function link(app, page) {
  if (LOCAL) for (const k of Object.keys(sessionStorage)) if (k.startsWith('webmcp_')) sessionStorage.removeItem(k); // in local mode the token is renewed on every load
  mcp = new WebMCP({ inactivityTimeout: 2 ** 31 - 1 });
  register(app, page);
  fill(PAGES[page]); status();
  for (const a of document.querySelectorAll('.tabs a[data-page]')) a.onclick = async (e) => { e.preventDefault(); try { await app.leave(); location.assign(a.href); } catch (err) { app.toast(err.message); } };
  $('#link').onclick = () => $('#connect').showModal();
  $('#pair').onsubmit = pair;
  if (LOCAL) await claim();
  else { const ch = new BroadcastChannel('acetato'); ch.onmessage = lost; ch.postMessage(TAB); }
  setInterval(watch, 2000);
}
