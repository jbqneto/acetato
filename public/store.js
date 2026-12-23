// Onde projetos e arquivos ficam: na pasta, quando o servidor local está no ar; no navegador, quando o site está hospedado.
export const TAB = crypto.randomUUID();
const info = await fetch('api/status').then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const LOCAL = info?.app === 'acetato';
export const ROOT = info?.root;

export async function api(method, path, body) {
  const r = await fetch(path, { method, body, headers: { 'X-Tab': TAB } });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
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

export const listProjects = async () => LOCAL ? api('GET', 'api/projects')
  : (await files('readonly', (s) => s.getAll(IDBKeyRange.bound('projects/', 'projects/\uffff')))).map(({ name, saved }) => ({ name, saved })).sort((a, b) => b.saved - a.saved);

export const putProject = (name, text) => LOCAL ? api('PUT', `projects/${encodeURIComponent(name)}`, text)
  : files('readwrite', (s) => s.put({ name, saved: Date.now(), text }, `projects/${name}`));

export async function getProject(name) {
  if (LOCAL) { const r = await fetch(`projects/${encodeURIComponent(name)}`); return r.ok ? r.json() : null; }
  const p = await files('readonly', (s) => s.get(`projects/${name}`));
  return p ? JSON.parse(p.text) : null;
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
