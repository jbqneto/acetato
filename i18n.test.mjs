import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ATTRS, EN, say } from './public/i18n.js';
import { SFX } from './public/sounds.js';
import { BLENDS, BRUSHES } from './public/paint.js';
import { TOOLS } from './public/tools.js';
import { TOOLS as PAINT } from './public/paint-tools.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
// Lê um template literal a partir da crase e devolve a chave, com {n} no lugar de cada ${...}.
function template(src, i) {
  let key = '', n = 0;
  for (i++; src[i] !== '`'; i++) {
    if (src[i] === '\\') { key += src[++i] === 'n' ? '\n' : src[i]; continue; }
    if (src[i] !== '$' || src[i + 1] !== '{') { key += src[i]; continue; }
    key += `{${n++}}`;
    for (let depth = 1, j = i + 2; ; j++) {
      if (src[j] === '`') j = template(src, j).end;
      else if (src[j] === '{') depth++;
      else if (src[j] === '}' && !--depth) { i = j; break; }
    }
  }
  return { key, end: i };
}
const html = (s) => [...s.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '').matchAll(/>([^<>]+)(?=<)/g), ...s.matchAll(new RegExp(`(?:${ATTRS.join('|')})="([^"]+)"`, 'g'))].map((m) => m[1].trim().replace(/\s+/g, ' ').replace(/&amp;/g, '&'));

function phrases() {
  const out = new Set();
  for (const f of readdirSync(new URL('./public', import.meta.url)).filter((f) => f.endsWith('.js') && !['three.js', 'webmcp.js', 'i18n.js'].includes(f))) {
    const src = read(`./public/${f}`);
    for (const m of src.matchAll(/\bsay\('((?:[^'\\]|\\.)*)'\)/g)) out.add(m[1]);
    for (const m of src.matchAll(/\bsay`/g)) out.add(template(src, m.index + 3).key);
    for (const m of src.matchAll(/sayAll\((\{.*\})\)/g)) for (const v of m[1].matchAll(/: '([^']+)'/g)) out.add(v[1]);
  }
  for (const m of read('./server.mjs').matchAll(/fail\(\d+, '([^']+)'\)/g)) out.add(m[1]);
  for (const s of [...html(read('./public/index.html')), ...html(read('./public/desenho.html')), ...html(read('./public/connect.js').match(/insertAdjacentHTML\('beforeend', `([\s\S]*?)`\)/)[1])]) out.add(s);
  for (const x of [...Object.values(SFX), ...Object.values(BRUSHES)]) out.add(x.pt);
  for (const x of Object.values(BLENDS)) out.add(x);
  for (const [about, props] of [...Object.values(TOOLS), ...Object.values(PAINT)]) { out.add(about); JSON.stringify(props, (k, v) => { if (k === 'description') out.add(v); return v; }); }
  const tour = JSON.parse(read('./public/boas-vindas.json'));
  for (const o of [tour, ...tour.layers]) for (const k of ['name', 'text']) if (o[k]) out.add(o[k]);
  return out;
}
// Iguais nos dois idiomas: símbolos, medidas, nomes próprios e os nomes dos efeitos, que já são em inglês.
const SAME = /^[^A-Za-zÀ-ú]*$|^\d|^(Acetato|acetat|Archivo|UnifrakturCook|Playfair Display|Bebas Neue|Caveat|Press Start 2P|PT|EN|MP4|JPG|PNG.*|3D|X|Y|Zoom|Pixel|Normal|Parallax|Cone|linear|ease (in|out|in-out)|♪ Pop|Pixel art · .*)$/;

test('toda frase da página, das ferramentas e da apresentação tem inglês', () => {
  const names = JSON.parse(read('./public/boas-vindas.json')).layers.filter((l) => l.id.startsWith('nome-')).map((l) => l.text), all = phrases();
  assert.ok(all.size > 400, `só ${all.size} frases encontradas`);
  assert.deepEqual([...all].filter((s) => !EN[s] && !SAME.test(s) && !names.includes(s)), []);
  assert.deepEqual(Object.keys(EN).filter((s) => !all.has(s)), [], 'tradução sem uso');
  const slots = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
  assert.deepEqual(Object.entries(EN).filter(([pt, en]) => slots(pt) !== slots(en)).map(([pt]) => pt), [], 'os valores {n} não batem');
});
test('say: preenche os valores na ordem e devolve a própria frase quando não há tradução', () => {
  assert.equal(say`a ${1} b ${'$&'}`, 'a 1 b $&'); assert.equal(say('constructor'), 'constructor'); assert.equal(say(undefined), undefined);
});
