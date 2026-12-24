// MCP entry point (stdio) for Claude: makes sure the studio is running and hands the conversation over to WebMCP.
import { spawn } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';

const open = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
if (!(await open(4123))) spawn(process.execPath, [path.join(import.meta.dirname, 'server.mjs')], { detached: true, stdio: 'ignore' }).unref();
for (let i = 0; i < 80 && !(await open(4797)); i++) await new Promise((r) => setTimeout(r, 100));

const entry = path.join(import.meta.dirname, 'vendor/webmcp/index.js');
process.argv = [process.argv[0], entry, '--mcp'];
await import(entry);
