// Servidor local do Acetato: página, projetos, imagens, export com ffmpeg e ponte WebMCP. Sem dependências.
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';

const ROOT = import.meta.dirname, PORT = 4123, WEBMCP_PORT = 4797;
const WEBMCP = path.join(ROOT, 'vendor/webmcp/index.js');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', glb: 'model/gltf-binary' };
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];

const portOpen = (port) => new Promise((ok) => {
  const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});

// ---------- WebMCP ----------
let bridge, starting;
// Página e servidor pedem a ponte ao mesmo tempo na subida; sem isto nasceriam duas e uma ficaria órfã.
const ensureBridge = () => (starting ??= startBridge().finally(() => (starting = null)));
async function startBridge() {
  if (await portOpen(WEBMCP_PORT)) return;
  // Um PID antigo reaproveitado por outro processo faria o WebMCP achar que já está rodando.
  const dir = path.join(os.homedir(), '.webmcp'), env = path.join(dir, '.env');
  await fs.rm(path.join(dir, '.webmcp-server.pid'), { force: true });
  // O WebMCP gera o token depois de ler o .env e recusa o Claude na primeira execução; por isso ele nasce aqui.
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  if (!(await fs.readFile(env, 'utf8').catch(() => '')).includes('WEBMCP_SERVER_TOKEN=')) await fs.appendFile(env, `WEBMCP_SERVER_TOKEN=${randomBytes(16).toString('hex')}\n`, { mode: 0o600 });
  bridge = spawn(process.execPath, [WEBMCP, '--foreground'], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await portOpen(WEBMCP_PORT)); i++) await new Promise((r) => setTimeout(r, 100));
}
async function newToken() {
  await ensureBridge();
  const { stdout } = await promisify(execFile)(process.execPath, [WEBMCP, '--new']);
  return stdout.match(/^[A-Za-z0-9+/=]{40,}$/m)[0];
}

// ---------- export ----------
let job = null; // um export por vez
const TRACK = path.join(ROOT, 'exports/.trilha.wav');
function startExport({ name, width, height, fps, format, audio }) {
  if (job) throw fail(409, 'já existe um export em andamento');
  const [w, h, f] = [width, height, fps].map(Number);
  if (![w, h, f].every((n) => n > 0 && n <= 8192) || w % 2 || h % 2) throw fail(400, 'dimensões inválidas');
  const alpha = format === 'webm';
  const file = `${safeName(name)}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${alpha ? 'webm' : 'mp4'}`;
  const out = path.join(ROOT, 'exports', file);
  const codec = alpha
    ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '20', '-b:v', '0', '-row-mt', '1', '-cpu-used', '3', '-auto-alt-ref', '0']
    : ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart'];
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(f), '-i', '-', ...(audio ? ['-f', 'wav', '-protocol_whitelist', 'file', '-i', TRACK, '-map', '0:v', '-map', '1:a', '-c:a', alpha ? 'libopus' : 'aac', '-b:a', '192k'] : []), ...codec, out]);
  const j = (job = { ff, file, out, err: '' });
  ff.stderr.on('data', (d) => (j.err += d));
  ff.stdin.on('error', () => {});
  j.done = new Promise((ok) => { ff.on('error', (e) => { j.err += e.message; ok(1); }); ff.on('close', ok); });
  j.done.then((code) => { j.code = code; });
}
async function endExport(cancel) {
  const j = job;
  if (!j) throw fail(409, 'nenhum export em andamento');
  job = null;
  if (cancel) j.ff.kill('SIGKILL'); else j.ff.stdin.end();
  const code = await j.done;
  await fs.rm(TRACK, { force: true });
  if (cancel || code) { await fs.rm(j.out, { force: true }); if (cancel) return {}; throw fail(500, `ffmpeg falhou: ${j.err.slice(-400)}`); }
  return { file: j.file, path: j.out, url: `exports/${encodeURIComponent(j.file)}` };
}

// ---------- HTTP ----------
const fail = (status, message) => Object.assign(new Error(message), { status });
const safeName = (n) => {
  const s = String(n || '').normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/^\.+/, '').trim().slice(0, 80);
  if (!s) throw fail(400, 'nome inválido');
  return s;
};
const body = async (req, max = 5e6) => {
  const parts = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > max) throw fail(413, 'conteúdo grande demais'); parts.push(c); }
  return Buffer.concat(parts);
};
async function sendFile(req, res, file) {
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) throw fail(404, 'não encontrado');
  const type = MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';
  const head = { 'Content-Type': type.startsWith('text') || type.includes('json') ? `${type}; charset=utf-8` : type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' };
  if (file.startsWith(path.join(ROOT, 'assets') + path.sep)) head['Content-Security-Policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'"; // SVG enviado não roda script na origem do estúdio
  const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  const start = r ? +r[1] : 0, end = r && r[2] ? Math.min(+r[2], st.size - 1) : st.size - 1;
  if (r && start > end) throw fail(416, 'intervalo inválido');
  if (r) head['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  res.writeHead(r ? 206 : 200, { ...head, 'Content-Length': st.size ? end - start + 1 : 0 });
  if (!st.size) return res.end();
  await pipeline(createReadStream(file, { start, end }), res).catch(() => {});
}
const KINDS = ['projects', 'drawings'];
const listProjects = async (kind) => {
  const dir = path.join(ROOT, kind);
  const all = await Promise.all((await fs.readdir(dir)).filter((f) => f.endsWith('.json')).map(async (f) => ({ name: f.slice(0, -5).normalize('NFC'), saved: (await fs.stat(path.join(dir, f))).mtimeMs })));
  return all.sort((a, b) => b.saved - a.saved);
};

let owner = null; // só uma janela por vez comanda o estúdio
async function route(req, res) {
  const url = new URL(req.url, `http://${HOSTS[0]}`), [, area, ...rest] = decodeURIComponent(url.pathname).split('/'), item = rest.join('/');
  const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET') {
    if (area === 'api' && item === 'status') return json({ app: 'acetato', root: ROOT, owner: owner === url.searchParams.get('tab'), open: !!owner });
    if (area === 'api' && KINDS.includes(item)) return json(await listProjects(item));
    if (KINDS.includes(area)) return sendFile(req, res, path.join(ROOT, area, safeName(item) + '.json'));
    if (area === 'assets' || area === 'exports') return sendFile(req, res, path.join(ROOT, area, safeName(item)));
    const file = path.normalize(path.join(ROOT, 'public', url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
    if (!file.startsWith(path.join(ROOT, 'public') + path.sep)) throw fail(404, 'não encontrado');
    return sendFile(req, res, file);
  }
  if (req.method === 'POST' && area === 'api' && item === 'claim') { owner = String((await body(req)).toString()); return json({ token: await newToken() }); }
  if (req.headers['x-tab'] !== owner) throw fail(409, 'outra janela está no comando');
  if (req.method === 'PUT' && KINDS.includes(area)) {
    const text = (await body(req, area === 'drawings' ? 3e8 : 5e6)).toString(); JSON.parse(text);
    const file = path.join(ROOT, area, safeName(item) + '.json');
    await fs.writeFile(file + '.tmp', text); await fs.rename(file + '.tmp', file); // troca atômica: queda no meio não corrompe o projeto
    return json({ ok: true });
  }
  if (req.method === 'PUT' && area === 'assets') {
    const name = safeName(item);
    if (!/\.(png|jpe?g|webp|gif|svg|mp3|wav|ogg|m4a|flac|glb)$/i.test(name)) throw fail(415, 'formato de arquivo não suportado');
    await pipeline(req, createWriteStream(path.join(ROOT, 'assets', name)));
    return json({ src: `assets/${encodeURIComponent(name)}` });
  }
  if (req.method === 'POST' && area === 'export') {
    if (item === 'audio') { if (job) throw fail(409, 'já existe um export em andamento'); await pipeline(req, createWriteStream(TRACK)); return json({ ok: true }); }
    if (item === 'start') { startExport(JSON.parse(await body(req))); return json({ ok: true }); }
    if (item === 'frame') {
      const j = job;
      if (!j || j.code !== undefined) throw fail(500, `export interrompido: ${j?.err.slice(-400) || ''}`);
      for await (const c of req) if (!j.ff.stdin.write(c)) await Promise.race([once(j.ff.stdin, 'drain'), j.done]);
      return json({ ok: true });
    }
    if (item === 'end' || item === 'cancel') return json(await endExport(item === 'cancel'));
  }
  throw fail(404, 'não encontrado');
}

for (const d of [...KINDS, 'assets', 'exports']) await fs.mkdir(path.join(ROOT, d), { recursive: true });
const server = http.createServer(async (req, res) => {
  try {
    // Só a própria página pode falar com o servidor (barra outros sites e DNS rebinding).
    if (!HOSTS.includes(req.headers.host) || (req.headers.origin && !HOSTS.includes(req.headers.origin.replace('http://', '')))) throw fail(403, 'origem não permitida');
    await route(req, res);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    res.writeHead(e.status || (e instanceof SyntaxError || e instanceof URIError ? 400 : 500), { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso. O Acetato já está aberto?` : e); process.exit(1); });
server.listen(PORT, '127.0.0.1', async () => {
  await ensureBridge();
  console.log(`Acetato em http://localhost:${PORT}`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { job?.ff.kill('SIGKILL'); bridge?.kill(); process.exit(0); });
