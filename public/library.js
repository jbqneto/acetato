// Ready-made icons, emojis, flags, logos and 3D models, from free public catalogs that need no key.
// Turns the chosen item into the fields of an ordinary layer.
import { lang, say } from './i18n.js';

const POLYFORK = 'https://polyfork.dev';
// Only collections whose license allows commercial use. version: of the @iconify-json package. credit: the line kept in the layer. filled: which names have volume in 3D.
export const SETS = {
  'fa7-solid': { kind: 'icon', version: '1.2.5', filled: /./, credit: 'Font Awesome Free (https://fontawesome.com), CC BY 4.0, color and size changed' },
  'fa7-regular': { kind: 'icon', version: '1.2.3', filled: /./, credit: 'Font Awesome Free (https://fontawesome.com), CC BY 4.0, color and size changed' },
  lucide: { kind: 'icon', version: '1.2.169', credit: 'Lucide (https://lucide.dev), ISC' },
  tabler: { kind: 'icon', version: '1.2.54', filled: /-filled$/, credit: 'Tabler Icons (https://tabler.io/icons), MIT' },
  'fluent-emoji-flat': { kind: 'emoji', version: '1.2.6', credit: 'Fluent Emoji by Microsoft (https://github.com/microsoft/fluentui-emoji), MIT' },
  'circle-flags': { kind: 'emoji', version: '1.2.15', credit: 'circle-flags (https://github.com/HatScripts/circle-flags), MIT' },
  logos: { kind: 'logo', version: '1.2.21', credit: 'SVG Logos by Gil Barbara (https://github.com/gilbarbara/logos), CC0 1.0' },
  'simple-icons': { kind: 'logo', version: '1.2.107', filled: /./, credit: 'Simple Icons (https://simpleicons.org), CC0 1.0' },
  polyfork: { kind: '3d' },
};
export const KINDS = ['icon', 'emoji', 'logo', '3d'];
const split = (id) => { const [, set, name] = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(id) || []; if (!Object.hasOwn(SETS, set ?? '')) throw new Error(say`item "${id}" does not exist in the library; use an id returned by the search`); return [set, name]; };
const hasVolume = (id) => { const [set, name] = split(id); return !!SETS[set].filled?.test(name); };

async function get(url, signal) {
  const r = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(60000), ...(signal ? [signal] : [])]) }).catch((e) => { if (signal?.aborted) throw e; throw new Error(say('the library did not answer; check your internet connection or try again in a few minutes')); });
  if (r.status === 404) throw new Error(say('this item is no longer in the library'));
  if (!r.ok) throw new Error(say`the library did not answer (error ${r.status}); try again in a moment`);
  return r;
}

// Polyfork text reaches the agent: one short line, without control or invisible characters, leaves little room for hidden instructions.
const clean = (s, max) => String(s ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, max);

// Country names in the page's language and in English. Withdrawn codes have a name but no flag.
const names = (l) => new Intl.DisplayNames(l, { type: 'region', fallback: 'none' });
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
export function flags(query, language = lang) {
  const q = plain(query.trim()), A = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], here = names(language), en = names('en'), found = new Map();
  if (q.length < 3) return [];
  for (const a of A) for (const b of A) {
    const c = a + b, name = here.of(c);
    if (name && !found.has(name) && !/^(BU|DD|DY|EZ|HV|NH|QO|RH|TP|VD|XA|XB|YD|ZR|ZZ)$/.test(c) && [name, en.of(c)].some((n) => plain(n).split(/[\s-]+/).some((_, i, w) => w.slice(i).join(' ').startsWith(q)))) found.set(name, { id: `circle-flags:${c.toLowerCase()}`, name });
  }
  return [...found.values()];
}

// Whole collections, downloaded on first use (25 KB to 3 MB) and searched right here: the Iconify API blocks whoever asks it for many icons.
const loaded = new Map();
function collection(set) {
  if (!loaded.has(set)) {
    const p = get(`https://cdn.jsdelivr.net/npm/@iconify-json/${set}@${SETS[set].version}/icons.json`).then((r) => r.json());
    loaded.set(set, p); p.catch(() => loaded.delete(set));
  }
  return loaded.get(set);
}
function drawing({ icons, aliases = {}, ...all }, name) {
  if (!Object.hasOwn(icons, name) && !Object.hasOwn(aliases, name)) return null;
  const alias = aliases[name], i = { ...all, ...icons[alias?.parent ?? name], ...alias }, { left = 0, top = 0, width = 16, height = 16 } = i;
  if (!i.body || i.rotate || i.hFlip || i.vFlip) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}">${i.body}</svg>`;
}
const viewBox = (svg) => /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);
// 0: the name itself. 1: every word starts a part of the name. 2: long words found in the middle (googleanalytics). -1: no.
export function rank(name, query) {
  const words = plain(query).split(/[\s-]+/).filter(Boolean), parts = name.split('-');
  if (words.join('-') === name) return 0;
  if (!words.length || !words.every((w) => name.includes(w))) return -1;
  return words.every((w) => parts.some((p) => p.startsWith(w))) ? 1 : words.every((w) => w.length > 4) ? 2 : -1;
}
// Returns {items: [{id, name, thumb}], total}. volume: only what can become 3D.
export async function search(kind, query, { volume, limit = 96, signal } = {}) {
  if (!KINDS.includes(kind)) throw new Error(say`kind "${kind}" does not exist (${KINDS.join(', ')})`);
  if (kind === '3d') {
    const { total, assets } = await (await get(`${POLYFORK}/api/assets?${new URLSearchParams({ q: query, free: 1, per_page: Math.min(limit, 48) })}`, signal)).json();
    return { total, items: assets.filter((a) => a.free && /^[a-z0-9-]{1,80}$/.test(a.id)).map((a) => ({ id: `polyfork:${a.id}`, name: clean(a.title, 80), thumb: a.thumbnail })) };
  }
  const countries = kind === 'emoji' ? flags(query) : [], from = Object.keys(SETS).filter((s) => SETS[s].kind === kind && (s === 'circle-flags' ? countries.length : !volume || SETS[s].filled));
  const all = Object.fromEntries(await Promise.all(from.map(async (s) => [s, await collection(s)])));
  signal?.throwIfAborted();
  const hits = from.filter((s) => s !== 'circle-flags').flatMap((s) => {
    const { icons, aliases = {} } = all[s], score = (n) => rank(n, query);
    return [...Object.keys(icons), ...Object.keys(aliases).filter((n) => score(aliases[n].parent) < 0)] // an alias only helps when the main name does not match
      .filter((n) => !icons[n]?.hidden && (!volume || hasVolume(`${s}:${n}`)) && (kind !== 'emoji' || !/-(medium|dark|(?<!traffic-)light)$/.test(n))) // one emoji instead of six skin tones
      .map((n) => ({ id: `${s}:${n}`, name: n.replaceAll('-', ' '), score: score(n) })).filter((x) => x.score >= 0);
  }).sort((a, b) => a.score - b.score || a.name.length - b.name.length);
  const items = [...countries, ...hits];
  return { total: items.length, items: items.slice(0, limit).flatMap(({ id, name }) => { const [s, n] = split(id), svg = drawing(all[s], n); return svg ? [{ id, name, thumb: `data:image/svg+xml,${encodeURIComponent(svg)}` }] : []; }) };
}

// ---------- SVG to path ----------
const NUM = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?', SEP = '[\\s,]*';
const ARC = new RegExp([NUM, NUM, NUM, '[01]', '[01]', NUM, NUM].map((x) => `(${x})`).join(SEP), 'gi'); // the flags may come glued to the next number
// Scales a path by k and then shifts it by dx, dy.
export function place(d, k, dx, dy) {
  // Arcs get more decimals: in a half circle, a hundredth less between the ends moves the center by almost one pixel.
  const put = (c, v) => c + v.map((n) => +n.toFixed(/a/i.test(c) ? 5 : 2)).join(' ');
  return [...d.matchAll(/([mlhvcsqtaz])([^mlhvcsqtaz]*)/gi)].map(([, c, rest], i) => {
    const low = c.toLowerCase(), v = low === 'a' ? [...rest.matchAll(ARC)].flatMap((m) => m.slice(1).map(Number)) : (rest.match(new RegExp(NUM, 'gi')) || []).map(Number);
    const move = (n, j, abs) => {
      const a = low === 'a' ? j % 7 : -1;
      if (a >= 2 && a <= 4) return n;
      if (!abs || a === 0 || a === 1) return n * k;
      return n * k + (low === 'h' || a === 5 || (low !== 'v' && a < 0 && j % 2 === 0) ? dx : dy);
    };
    if (low === 'z') return 'z';
    // A path always starts at an absolute point, even when written with a lowercase m; the pairs after it stay relative.
    if (c === 'm' && !i) return put('M', v.slice(0, 2).map((n, j) => move(n, j, true))) + (v.length > 2 ? put('l', v.slice(2).map((n) => n * k)) : '');
    return put(c, v.map((n, j) => move(n, j, c !== low)));
  }).join('');
}
const outline = (tag, a) => {
  const n = (k, def = 0) => +(a[k] ?? def), oval = (x, y, rx, ry) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
  if (tag === 'path') return a.d;
  if (tag === 'circle') return oval(n('cx'), n('cy'), n('r'), n('r'));
  if (tag === 'ellipse') return oval(n('cx'), n('cy'), n('rx'), n('ry'));
  const w = n('width'), h = n('height'), r = Math.min(n('rx', a.ry), w / 2, h / 2), arc = (x, y) => (r ? `a${r} ${r} 0 0 1 ${x} ${y}` : '');
  return `M${n('x') + r} ${n('y')}h${w - 2 * r}${arc(r, r)}v${h - 2 * r}${arc(-r, r)}h${2 * r - w}${arc(-r, -r)}v${2 * r - h}${arc(r, -r)}z`;
};
// One-color SVG as a single drawing centered at 0,0 whose largest side is size. null: it uses something a path cannot hold.
export function toPath(svg, size) {
  const [x, y, w, h] = viewBox(svg), body = svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');
  if (/<(?!\/|(?:g|path|circle|ellipse|rect)\b)|\s(?:transform|opacity|fill-rule|clip-path|mask|style)=|url\(/.test(body)) return null;
  const k = size / Math.max(w, h), groups = [{}], widths = new Set();
  let d = '';
  for (const [, close, tag, text] of body.matchAll(/<(\/?)(g|path|circle|ellipse|rect)\b([^>]*)>/g)) {
    if (close) { if (tag === 'g') groups.pop(); continue; }
    const a = { ...groups.at(-1), ...Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => m.slice(1))) }, line = (a.stroke ?? 'none') !== 'none';
    if (tag === 'g') { groups.push(a); continue; }
    if (!line && a.fill === 'none') continue; // invisible, such as the frame some collections include
    if (!/\/$/.test(text)) return null;
    widths.add(line ? +(a['stroke-width'] ?? 1) : 0);
    d += place(outline(tag, a), k, -(x + w / 2) * k, -(y + h / 2) * k);
  }
  if (!d || widths.size > 1) return null; // stroke and fill, or two stroke widths, do not fit in one layer
  const [width] = widths;
  return { d, ...(width ? { strokeWidth: +(width * k).toFixed(2) } : {}) };
}

// Fields of the layer for an item; src arrives as a file, for the caller to store. size: largest side, in scene px.
export async function make(id, { size, color = '#f1f1ee', solid } = {}) {
  const [set, name] = split(id), base = { name: (set === 'circle-flags' && names(lang).of(name.toUpperCase())) || name.replaceAll('-', ' '), credit: SETS[set].credit };
  if (set === 'polyfork') {
    const a = await (await get(`${POLYFORK}/api/assets/${name}`)).json(), file = new File([await (await get(`${POLYFORK}/cdn/${name}.glb`)).blob()], `${name}.glb`);
    return { file, layer: { ...base, type: '3d', name: `⬡ ${clean(a.title, 80)}`, credit: clean(a.credit, 200), width: size, height: size, rotateX: 15, rotateY: -30, floor: 0.3, in: { preset: 'fade', duration: 0.5 } } };
  }
  if (solid && !hasVolume(id)) throw new Error(say`"${id}" cannot become 3D: only filled one-color items can (fa7-solid, simple-icons and tabler names ending in -filled)`);
  const svg = drawing(await collection(set), name);
  if (!svg) throw new Error(say('this item is no longer in the library'));
  const path = /currentColor/.test(svg) ? toPath(svg, size) : null;
  if (path && solid) return { layer: { ...base, type: '3d', shape: 'path', d: path.d, width: size, height: size, depth: 0.25, bevel: 0.2, fill: color, rotateX: 15, rotateY: -30, floor: 0.3, in: { preset: 'turn', duration: 0.9, ease: 'outBack' } } };
  if (path?.strokeWidth) return { layer: { ...base, type: 'path', d: path.d, stroke: color, strokeWidth: path.strokeWidth, in: { preset: 'draw', duration: 0.9 } } };
  const pop = { preset: 'pop', duration: 0.6, ease: 'outBack' };
  if (path) return { layer: { ...base, type: 'path', d: path.d, fill: color, in: pop } };
  const [, , w, h] = viewBox(svg), k = size / Math.max(w, h);
  return { file: new File([svg.replaceAll('currentColor', color)], `${set}-${name}.svg`, { type: 'image/svg+xml' }), layer: { ...base, type: 'image', width: Math.round(w * k), height: Math.round(h * k), fit: 'contain', in: pop } };
}

export const creditsOf = (scene) => [...new Set(scene.layers.map((l) => l.credit).filter((c) => typeof c === 'string' && c))];
