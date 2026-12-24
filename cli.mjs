// Cliente MCP de terminal, para usar as ferramentas da página sem reiniciar o Claude:
//   node cli.mjs list
//   node cli.mjs call edit_scene '{"upsert":[...]}'     (ou @arquivo.json, ou - para stdin)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import os from 'node:os';

const [cmd, name, raw = '{}'] = process.argv.slice(2);
if (cmd !== 'list' && !(cmd === 'call' && name)) { console.error('uso: node cli.mjs list | call <ferramenta> [json|@arquivo|-]'); process.exit(2); }
const args = JSON.parse(raw === '-' ? readFileSync(0, 'utf8') : raw[0] === '@' ? readFileSync(raw.slice(1), 'utf8') : raw);

const mcp = spawn(process.execPath, [path.join(import.meta.dirname, 'mcp.mjs')], { stdio: ['pipe', 'pipe', 'ignore'] });
const waiting = new Map();
let id = 0;
createInterface({ input: mcp.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
const send = (method, params) => new Promise((ok, no) => {
  const n = ++id;
  waiting.set(n, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
});
const quit = (code) => { mcp.kill(); process.exit(code); };
setTimeout(() => { console.error('tempo esgotado'); quit(1); }, 60000);

try {
  await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acetato-cli', version: '1' } });
  mcp.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  let tools = [];
  for (let i = 0; i < 12 && !tools.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 400));
    tools = (await send('tools/list', {})).tools.filter((t) => /^localhost_4123-|^127_0_0_1_4123-/.test(t.name));
  }
  if (!tools.length) throw new Error('nenhuma página conectada: abra http://localhost:4123');
  if (cmd === 'list') { for (const t of tools) console.log(`${t.name.replace(/^[^-]+-/, '')}: ${t.description}`); quit(0); }
  const tool = tools.find((t) => t.name.endsWith('-' + name));
  if (!tool) throw new Error(`ferramenta não existe: ${name}`);
  const r = await send('tools/call', { name: tool.name, arguments: args });
  for (const c of r.content) {
    if (c.type === 'text') console.log(c.text);
    else { const f = path.join(mkdtempSync(path.join(process.env.ACETATO_OUT || os.tmpdir(), 'look-')), `look.${c.mimeType === 'image/png' ? 'png' : 'jpg'}`); writeFileSync(f, Buffer.from(c.data, 'base64')); console.log(`[imagem] ${f}`); }
  }
  quit(r.isError ? 1 : 0);
} catch (e) { console.error(e.message); quit(1); }
