// Builds public/library-map.js, the map that helps people and agents find items in the library:
//   words   Portuguese word -> English words, and a few English words -> others to try
//   tags    other words for each icon and emoji
//   themes  hand-picked words per subject, resolved here to items that exist, plus the Polyfork kits on the subject
// Run after changing a version in SETS or a word below: node vendor/library/build-map.mjs
import { writeFileSync } from 'node:fs';
import { SETS, plain, rank } from '../../public/library.js';
import { EN, PT, THEMES } from './words.mjs';

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
const npm = (path) => json(`https://cdn.jsdelivr.net/npm/${path}`);
const ICONS = ['fa7-solid', 'tabler', 'lucide', 'fluent-emoji-flat', 'logos', 'simple-icons'];
const [lucide, tabler, awesome, en, pt, ...sets] = await Promise.all([
  npm('lucide-static@1.96.0/tags.json'), npm('@tabler/icons@3.62.0/icons.json'), npm('@fortawesome/fontawesome-free@7.0.0/metadata/icon-families.json'),
  npm('emojibase-data@18.0.0/en/data.json'), npm('emojibase-data@18.0.0/pt/data.json'), ...ICONS.map((s) => npm(`@iconify-json/${s}@${SETS[s].version}/icons.json`)),
]);
const names = Object.fromEntries(ICONS.map((s, i) => [s, [...Object.keys(sets[i].icons).filter((n) => !sets[i].icons[n].hidden), ...Object.keys(sets[i].aliases ?? {})]]));
const slug = (s) => plain(s).replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const words = (list) => [...new Set(list.flatMap((s) => slug(String(s)).split('-')))];
const extra = (name, list) => words(list).filter((w) => w.length > 1 && !name.split('-').some((p) => p.startsWith(w))).join(' '); // only what the name does not say

// ---------- other words ----------
const byLabel = new Map(en.map((e, i) => [slug(e.label), [e, pt[i]]]));
if (en.some((e, i) => e.hexcode !== pt[i].hexcode)) throw new Error('the English and Portuguese emoji lists are not in the same order');
const tags = { 'fa7-solid': {}, tabler: {}, lucide: {}, 'fluent-emoji-flat': {} };
const put = (set, list) => { for (const n of names[set]) { const t = extra(n, list(n) || []); if (t) tags[set][n] = t; } };
put('fa7-solid', (n) => awesome[n]?.search?.terms);
put('tabler', (n) => { const i = tabler[n]; return i && i.category !== 'Brand' && [...i.tags, i.category]; });
put('lucide', (n) => lucide[n]);
put('fluent-emoji-flat', (n) => { const [e, p] = byLabel.get(n) ?? []; return e && [...(e.tags ?? []), p.label, ...(p.tags ?? [])]; });

// ---------- Portuguese to English ----------
const english = new Set(ICONS.flatMap((s) => names[s]).flatMap((n) => n.split('-'))), found = new Map(), seen = [new Map(), new Map()];
const count = (map, w, i) => map.set(w, (map.get(w) ?? new Set()).add(i));
en.forEach((e, i) => {
  if (e.group === undefined || e.group === 9) return; // letters and flags
  found.set(plain(pt[i].label), [e.label.toLowerCase()]);
  for (const w of new Set([pt[i].label, ...(pt[i].tags ?? [])].map(plain))) count(seen[0], w, i);
  for (const w of new Set([e.label, ...(e.tags ?? [])].map(plain))) count(seen[1], w, i);
});
for (const [w, at] of seen[0]) { // words that keep appearing on the same emojis mean the same
  if (at.size < 2 || found.has(w)) continue;
  const best = [...seen[1]].map(([v, on]) => [v, (2 * [...at].filter((i) => on.has(i)).length) / (at.size + on.size)]).sort((a, b) => b[1] - a[1])[0];
  if (best[1] >= 0.6) found.set(w, [best[0]]);
}
const pairs = (list) => list.trim().split('\n').map((l) => l.split('='));
const mine = new Set(); // hand-written ones stay even when they look English (lua, som)
for (const [from, to] of pairs(PT)) for (const w of from.split(',').map((x) => plain(x.trim()))) mine.add(w) && found.set(w, to.split(',').map((x) => x.trim()));
const dictionary = Object.fromEntries([...[...found].filter(([w, to]) => (!english.has(w) || mine.has(w)) && w.length > 1 && w.length < 40 && w !== to[0])
  .map(([w, to]) => [w, to.join('|')]), ...pairs(EN).map(([w, to]) => [w, to.replaceAll(',', '|')])].sort(([a], [b]) => (a < b ? -1 : 1)));

// ---------- themes ----------
const models = (await Promise.all([1, 2, 3].map(async (first) => { const all = []; for (let page = first; ; page += 3) { const { assets } = await json(`https://polyfork.dev/api/assets?free=1&per_page=100&page=${page}`); all.push(...assets); if (assets.length < 100) return all; } }))).flat();
const kits = new Map((await json('https://polyfork.dev/api/kits')).kits.map((k) => [k.id, k.title.replace(/ kit$/i, '')])), missing = [];
const best = (list, query) => list.map((x) => [x, rank(x.key, query, x.tags)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1] || a[0].key.length - b[0].key.length)[0]?.[0];
const pool = {
  icon: ['fa7-solid', 'tabler', 'lucide'].flatMap((s) => names[s].map((n) => ({ id: `${s}:${n}`, key: n, tags: tags[s][n] }))),
  emoji: names['fluent-emoji-flat'].map((n) => ({ id: `fluent-emoji-flat:${n}`, key: n, tags: tags['fluent-emoji-flat'][n] })),
  logo: ['logos', 'simple-icons'].flatMap((s) => names[s].map((n) => ({ id: `${s}:${n}`, key: n }))),
  '3d': models.filter((m) => /^[a-z0-9-]{1,80}$/.test(m.id)).map((m) => ({ id: `polyfork:${m.id} (${m.title.replace(/[\p{C}\p{Z}]+/gu, ' ').slice(0, 80)})`, key: slug(m.title) })),
};
const themes = Object.fromEntries(Object.entries(THEMES).map(([name, t]) => {
  for (const k of t.kits ?? []) if (!kits.has(k)) missing.push(`${name}: kit ${k}`);
  const pick = (kind) => [...new Set((t[kind] ?? '').split(',').map((q) => q.trim()).filter(Boolean).map((q) => { const x = best(pool[kind], q); if (!x) missing.push(`${name}: ${kind} ${q}`); return x?.id; }).filter(Boolean))];
  return [name, { pt: t.pt, ...Object.fromEntries(Object.keys(pool).map((k) => [k, pick(k)]).filter(([, v]) => v.length)), ...(t.kits ? { kits: t.kits.filter((k) => kits.has(k)).map((k) => `kit:${k} (${kits.get(k)})`) } : {}) }];
}));
if (missing.length) console.warn(`Not found, left out:\n${missing.join('\n')}`);

const out = `// Generated by vendor/library/build-map.mjs. Words from Lucide (ISC), Tabler (MIT), Font Awesome Free (CC BY 4.0) and Emojibase (MIT), which uses Unicode CLDR.\nexport default ${JSON.stringify({ words: dictionary, tags, themes }, null, 0).replaceAll('},"', '},\n"')};\n`;
writeFileSync(new URL('../../public/library-map.js', import.meta.url), out);
console.log(`${Object.keys(dictionary).length} words with others to try, ${Object.values(tags).reduce((n, t) => n + Object.keys(t).length, 0)} items with other words, ${Object.keys(themes).length} themes, ${kits.size} kits, ${(out.length / 1024).toFixed(0)} KB`);
