// Onde projetos e arquivos ficam: na pasta, quando o servidor local está no ar; no navegador, quando o site está hospedado.
import { say } from './i18n.js';

export const TAB = crypto.randomUUID();
const info = await fetch('api/status').then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const LOCAL = info?.app === 'acetato';
export const ROOT = info?.root;

export async function api(method, path, body) {
  const r = await fetch(path, { method, body, headers: { 'X-Tab': TAB } });
  const j = await r.json();
  if (!r.ok) throw new Error(say(j.error));
  return j;
}

const db = LOCAL ? null : await new Promise((ok, no) => {
  const r = indexedDB.open('acetato', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const files = (mode, fn) => new Promise((ok, no) => {
  const tx = db.transaction('files', mode), r = fn(tx.objectStore('files'));
  tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error);
});

// kind: 'projects' (animações) ou 'drawings' (desenhos).
export const listProjects = async (kind = 'projects') => LOCAL ? api('GET', `api/${kind}`)
  : (await files('readonly', (s) => s.getAll(IDBKeyRange.bound(`${kind}/`, `${kind}/\uffff`)))).map(({ name, saved }) => ({ name, saved })).sort((a, b) => b.saved - a.saved);

// Em Blob o texto só é lido ao abrir: listar desenhos de vários megabytes continua rápido.
export const putProject = (name, text, kind = 'projects') => LOCAL ? api('PUT', `${kind}/${encodeURIComponent(name)}`, text)
  : files('readwrite', (s) => s.put({ name, saved: Date.now(), text: new Blob([text]) }, `${kind}/${name}`));

export async function getProject(name, kind = 'projects') {
  if (LOCAL) { const r = await fetch(`${kind}/${encodeURIComponent(name)}`); return r.ok ? r.json() : null; }
  const p = await files('readonly', (s) => s.get(`${kind}/${name}`));
  return p ? JSON.parse(typeof p.text === 'string' ? p.text : await p.text.text()) : null;
}

export const cleanName = (n) => String(n).normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/^\.+/, '').trim().slice(0, 76) || say('Sem título'); // vira nome de arquivo
export async function freeName(name, kind) {
  const used = new Set((await listProjects(kind)).map((p) => p.name));
  name = cleanName(name);
  let n = name;
  for (let i = 2; used.has(n); i++) n = `${name} ${i}`;
  return n;
}

export async function putAsset(file) {
  if (LOCAL) return (await api('PUT', `assets/${encodeURIComponent(file.name)}`, file)).src;
  const src = `assets/${encodeURIComponent(file.name)}`;
  await files('readwrite', (s) => s.put(file, src));
  urls.delete(src);
  return src;
}
const urls = new Map();
export async function resolve(src) {
  src = src.replace(/^\/(?=assets\/)/, '');
  if (LOCAL || !src.startsWith('assets/')) return src;
  if (!urls.has(src)) { const blob = await files('readonly', (s) => s.get(src)); if (!blob) return src; urls.set(src, URL.createObjectURL(blob)); }
  return urls.get(src);
}
