import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ATTRS, PT, say } from './public/i18n.js';
import { SFX } from './public/sounds.js';
import { VOICES } from './public/voice.js';
import { BLENDS, BRUSHES } from './public/paint.js';
import { TOOLS } from './public/tools.js';
import { TOOLS as PAINT } from './public/paint-tools.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
// Reads a template literal from its backtick and returns the key, with {n} in place of each ${...}.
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
  for (const s of [...html(read('./public/index.html')), ...html(read('./public/drawing.html')), ...html(read('./public/docs.html')), ...html(read('./public/connect.js').match(/insertAdjacentHTML\('beforeend', `([\s\S]*?)`\)/)[1])]) out.add(s);
  for (const x of [...Object.values(SFX), ...Object.values(BRUSHES), ...Object.values(VOICES)]) out.add(x.label);
  for (const x of Object.values(BLENDS)) out.add(x);
  for (const [about, props] of [...Object.values(TOOLS), ...Object.values(PAINT)]) { out.add(about); JSON.stringify(props, (k, v) => { if (k === 'description') out.add(v); return v; }); }
  const tour = JSON.parse(read('./public/welcome.json'));
  for (const o of [tour, ...tour.layers]) for (const k of ['name', 'text', 'speech']) if (o[k]) out.add(o[k]);
  return out;
}
// The same in both languages: symbols, sizes, proper names and the effect names, which stay in English.
const SAME = /^[^A-Za-zÀ-ú]*$|^\d|^chrome:\/\/|^(Acetato|acetat|Archivo|UnifrakturCook|Playfair Display|Bebas Neue|Caveat|Press Start 2P|PT|EN|MP4|JPG|PNG.*|3D|X|Y|Zoom|Volume|Metal|Pixel|Normal|Parallax|Cone|linear|ease (in|out|in-out)|♪ Pop|Pixel art · .*|width, height, fps, duration, background)$/;

test('every phrase in the page, the tools and the intro has a Portuguese translation', () => {
  const names = JSON.parse(read('./public/welcome.json')).layers.filter((l) => l.id.startsWith('name-')).map((l) => l.text), all = phrases();
  assert.ok(all.size > 400, `only ${all.size} phrases found`);
  assert.deepEqual([...all].filter((s) => !PT[s] && !SAME.test(s) && !names.includes(s)), []);
  assert.deepEqual(Object.keys(PT).filter((s) => !all.has(s)), [], 'unused translation');
  const slots = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
  assert.deepEqual(Object.entries(PT).filter(([en, pt]) => slots(en) !== slots(pt)).map(([en]) => en), [], 'the {n} values do not match');
});
test('say: fills the values in order and returns the phrase itself when there is no translation', () => {
  assert.equal(say`a ${1} b ${'$&'}`, 'a 1 b $&'); assert.equal(say('constructor'), 'constructor'); assert.equal(say(undefined), undefined);
});
