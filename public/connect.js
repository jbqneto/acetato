// Ligação com o agente: painel "Conectar", ponte WebMCP e regra de uma janela por vez.
import { LOCAL, ROOT, TAB, api } from './store.js';
import { registerTools } from './tools.js';

const $ = (q) => document.querySelector(q);
const KEY = 'webmcp_token', SAVED = 'acetato_ponte';
let mcp, seen = false, busy = false;

function fill() {
  const [name, command, args] = LOCAL ? ['acetato', 'node', [`${ROOT}/mcp.mjs`]] : ['webmcp', 'npx', ['-y', '@jason.today/webmcp@0.1.13', '--mcp']];
  const q = (a) => (/[^\w@./-]/.test(a) ? `"${a}"` : a);
  $('#cmd').textContent = `claude mcp add --scope user ${name} -- ${[command, ...args].map(q).join(' ')}`;
  $('#cfg').textContent = JSON.stringify({ mcpServers: { [name]: { command, args } } }, null, 2);
  $('#ask-token').textContent = 'Gere um token do webmcp';
  $('#ask').textContent = `Use as ferramentas do Acetato: leia o guide e crie uma abertura de 6 segundos para o meu canal, com efeitos sonoros. Confira o resultado com look antes de responder.`;
  $('#pair').hidden = LOCAL; $('#auto').hidden = !LOCAL; $('#where').hidden = LOCAL;
  for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
    await navigator.clipboard.writeText($(b.dataset.copy).textContent);
    b.textContent = 'Copiado'; setTimeout(() => (b.textContent = 'Copiar'), 1500);
  };
}
function show(state, label) { $('#link').dataset.on = state; $('#link').textContent = label; $('#link-state').textContent = { 2: 'Agente conectado. Pode pedir no chat dele.', 1: 'A página está pronta. Falta o agente chamar a primeira ferramenta.' }[state] ?? 'Nenhum agente ligado ainda.'; }
const status = () => (mcp.isConnected ? (seen ? show(2, 'Agente conectado') : show(1, 'Pronto para o agente')) : show(0, LOCAL ? 'Conectando' : 'Conectar agente'));
export function agentSeen() { seen = true; status(); }

const lost = () => { mcp.disconnect(); show(0, 'Em outra janela'); if (!$('#lost').open) $('#lost').showModal(); };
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
  } catch { show(0, LOCAL ? 'Servidor parado' : 'Conectar agente'); } finally { busy = false; }
}
const blocked = () => Promise.any(['loopback-network', 'local-network-access'].map((name) => navigator.permissions.query({ name }))).then((p) => p.state === 'denied', () => false);
async function pair(e) {
  e.preventDefault();
  const input = $('#token'), out = $('#pair-msg'), token = input.value.trim();
  let ok = false;
  try { ok = /^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(JSON.parse(atob(token)).server); } catch {}
  if (!ok) return void (out.textContent = 'Isso não parece um token. Copie o código inteiro que o agente mostrou.');
  out.textContent = 'Conectando. Se o navegador pedir para acessar apps deste computador, clique em Permitir.';
  mcp.disconnect(); sessionStorage.removeItem(SAVED);
  busy = true;
  let answered = false;
  mcp.connect(token).finally(() => (answered = true)); // fica pendente enquanto o aviso de permissão está aberto
  for (let i = 0; i < 20 && !mcp.isConnected; i += +answered) await new Promise((r) => setTimeout(r, 250));
  busy = false;
  out.textContent = mcp.isConnected ? 'Página ligada.' : (await blocked()) ? 'O navegador bloqueou o acesso a este computador. Libere nas permissões do site, no ícone ao lado do endereço, e tente de novo.' : 'Não conectou. Cada token vale uma vez só: peça outro e confira se o agente está aberto.';
  if (mcp.isConnected) input.value = '';
  watch();
}

export async function link() {
  if (LOCAL) for (const k of Object.keys(sessionStorage)) if (k.startsWith('webmcp_')) sessionStorage.removeItem(k); // no modo local o token é renovado a cada abertura
  mcp = new WebMCP({ inactivityTimeout: 2 ** 31 - 1 });
  registerTools(mcp);
  fill(); status();
  $('#link').onclick = () => $('#connect').showModal();
  $('#pair').onsubmit = pair;
  if (LOCAL) await claim();
  else { const ch = new BroadcastChannel('acetato'); ch.onmessage = lost; ch.postMessage(TAB); }
  setInterval(watch, 2000);
}
