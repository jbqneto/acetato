// Ligação com o agente: painel "Conectar", ponte WebMCP e regra de uma janela por vez.
import { say, translate } from './i18n.js';
import { LOCAL, ROOT, TAB, api } from './store.js';
import * as animation from './tools.js';
import * as drawing from './paint-tools.js';

const $ = (q) => document.querySelector(q);
const KEY = 'webmcp_token', SAVED = 'acetato_ponte';
let mcp, seen = false, busy = false;
const PAGES = {
  animacao: { url: './', pt: say('Animação'), kit: animation, title: say('Peça uma animação'), ask: say('Use as ferramentas do Acetato: leia o guide e crie uma abertura de 6 segundos para o meu canal, com efeitos sonoros. Confira o resultado com look antes de responder.') },
  desenho: { url: 'desenho.html', pt: say('Desenho'), kit: drawing, title: say('Peça um desenho'), ask: say('Use as ferramentas de desenho do Acetato: leia o paint_guide e recrie a Mona Lisa em pixel art, num estilo gótico. Confira o resultado com paint_look antes de responder.') },
};
document.body.insertAdjacentHTML('beforeend', `<dialog id="lost"><h2>O estúdio abriu em outra janela</h2><p>Só uma janela por vez recebe os comandos do agente e salva o projeto.</p><button class="primary" onclick="location.reload()">Usar esta janela</button></dialog>
<dialog id="connect" aria-labelledby="connect-title">
  <form method="dialog"><h2 id="connect-title">Conectar um agente</h2><button aria-label="Fechar">✕</button></form>
  <p id="link-state" role="status"></p>
  <ol>
    <li><h3>Adicione ao seu agente</h3>
      <p>No Claude Code, rode no terminal:</p>
      <div class="copy"><code id="cmd"></code><button data-copy="#cmd">Copiar</button></div>
      <details><summary>Claude Desktop, Cursor e outros</summary><p>Junte isto ao arquivo de configuração MCP do aplicativo:</p><div class="copy"><code id="cfg"></code><button data-copy="#cfg">Copiar</button></div></details>
      <p>Depois abra uma conversa nova no agente. <span id="where">Ele precisa estar neste computador, com o Node instalado.</span></p></li>
    <li><h3>Ligue esta página</h3>
      <p id="auto">Já está feito: esta página se liga sozinha enquanto estiver aberta.</p>
      <form id="pair"><p>Peça ao agente:</p><div class="copy"><code id="ask-token"></code><button type="button" data-copy="#ask-token">Copiar</button></div>
        <label for="token">Cole aqui o código que ele responder</label><div class="copy"><input id="token" autocomplete="off" spellcheck="false" required><button class="primary">Conectar</button></div><p id="pair-msg" role="status"></p></form></li>
    <li><h3 id="ask-title"></h3>
      <div class="copy"><code id="ask"></code><button data-copy="#ask">Copiar</button></div></li>
  </ol>
</dialog>`);
translate(document.querySelector('#lost')); translate(document.querySelector('#connect'));

function fill({ title, ask }) {
  const [name, command, args] = LOCAL ? ['acetato', 'node', [`${ROOT}/mcp.mjs`]] : ['webmcp', 'npx', ['-y', '@jason.today/webmcp@0.1.13', '--mcp']];
  const q = (a) => (/[^\w@./-]/.test(a) ? `"${a}"` : a);
  $('#cmd').textContent = `claude mcp add --scope user ${name} -- ${[command, ...args].map(q).join(' ')}`;
  $('#cfg').textContent = JSON.stringify({ mcpServers: { [name]: { command, args } } }, null, 2);
  $('#ask-token').textContent = say('Gere um token do webmcp');
  $('#ask').textContent = ask; $('#ask-title').textContent = title;
  $('#pair').hidden = LOCAL; $('#auto').hidden = !LOCAL; $('#where').hidden = LOCAL;
  for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
    await navigator.clipboard.writeText($(b.dataset.copy).textContent);
    b.textContent = say('Copiado'); setTimeout(() => (b.textContent = say('Copiar')), 1500);
  };
}
function show(state, label) { $('#link').dataset.on = state; $('#link').textContent = label; $('#link-state').textContent = { 2: say('Agente conectado. Pode pedir no chat dele.'), 1: say('A página está pronta. Falta o agente chamar a primeira ferramenta.') }[state] ?? say('Nenhum agente ligado ainda.'); }
const status = () => (mcp.isConnected ? (seen ? show(2, say('Agente conectado')) : show(1, say('Pronto para o agente'))) : show(0, LOCAL ? say('Conectando') : say('Conectar agente')));
function agentSeen() { seen = true; status(); }

const lost = () => { mcp.disconnect(); show(0, say('Em outra janela')); if (!$('#lost').open) $('#lost').showModal(); };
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
    else if (!connecting() && sessionStorage.getItem(SAVED)) { // o agente fechou e voltou: tenta a mesma sessão
      sessionStorage.setItem(KEY, sessionStorage.getItem(SAVED));
      await mcp.connect(JSON.parse(sessionStorage.getItem(SAVED)).token);
    }
    status();
  } catch { show(0, LOCAL ? say('Servidor parado') : say('Conectar agente')); } finally { busy = false; }
}
const blocked = () => Promise.any(['loopback-network', 'local-network-access'].map((name) => navigator.permissions.query({ name }))).then((p) => p.state === 'denied', () => false);
async function pair(e) {
  e.preventDefault();
  const input = $('#token'), out = $('#pair-msg'), token = input.value.trim();
  let ok = false;
  try { ok = /^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(JSON.parse(atob(token)).server); } catch {}
  if (!ok) return void (out.textContent = say('Isso não parece um token. Copie o código inteiro que o agente mostrou.'));
  out.textContent = say('Conectando. Se o navegador pedir para acessar apps deste computador, clique em Permitir.');
  mcp.disconnect(); sessionStorage.removeItem(SAVED);
  busy = true;
  let answered = false;
  mcp.connect(token).finally(() => (answered = true)); // fica pendente enquanto o aviso de permissão está aberto
  for (let i = 0; i < 20 && !mcp.isConnected; i += +answered) await new Promise((r) => setTimeout(r, 250));
  busy = false;
  out.textContent = mcp.isConnected ? say('Página ligada.') : (await blocked()) ? say('O navegador bloqueou o acesso a este computador. Libere nas permissões do site, no ícone ao lado do endereço, e tente de novo.') : say('Não conectou. Cada token vale uma vez só: peça outro e confira se o agente está aberto.');
  if (mcp.isConnected) input.value = '';
  watch();
}

// As duas abas oferecem a mesma lista, para o agente não perder ferramentas ao trocar; as da outra aba abrem a página dela.
function register(app, page) {
  for (const [id, { url, pt, kit }] of Object.entries(PAGES)) {
    if (id === page) kit.use(app);
    for (const [name, [about, properties, run, required = []]] of Object.entries(kit.TOOLS)) {
      const description = say(about), inputSchema = { type: 'object', properties: JSON.parse(JSON.stringify(properties), (k, v) => (k === 'description' ? say(v) : v)), required }, here = id === page || name.endsWith('guide');
      const execute = async (args) => {
        agentSeen();
        if (here) return { content: await run(args || {}) };
        await app.leave();
        setTimeout(() => location.assign(url), 300); // a resposta sai antes de a página trocar
        return { content: [{ type: 'text', text: say`Nada foi feito ainda: "${name}" é da aba ${pt}, que estou abrindo agora. Espere 3 segundos e repita a chamada.` }] };
      };
      mcp.registerTool(name, description, inputSchema, execute);
      // Padrão W3C em teste no Chrome: agentes embutidos no navegador enxergam as mesmas ferramentas.
      try { (document.modelContext ?? navigator.modelContext)?.registerTool?.({ name, description, inputSchema, execute }); } catch (e) { console.warn('modelContext', e); }
    }
  }
}
export async function link(app, page) {
  if (LOCAL) for (const k of Object.keys(sessionStorage)) if (k.startsWith('webmcp_')) sessionStorage.removeItem(k); // no modo local o token é renovado a cada abertura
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
