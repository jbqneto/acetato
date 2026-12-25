// Acetato's engine: render(ctx, scene, time) is deterministic. The preview, the agent's view and the export share this function.

import { say } from './i18n.js';
import { SFX, loadSound } from './sounds.js';

// ---------- easing ----------
const bezier = (x1, y1, x2, y2) => (x) => {
  if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
  const f = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; f(x1, x2, m) < x ? (lo = m) : (hi = m); }
  return f(y1, y2, (lo + hi) / 2);
};
const bounce = (p) => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
export const EASES = {
  linear: (p) => p,
  hold: (p) => (p < 1 ? 0 : 1),
  in: (p) => p ** 3,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2),
  inExpo: (p) => (p <= 0 ? 0 : 2 ** (10 * p - 10)),
  outExpo: (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)),
  inOutExpo: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? 2 ** (20 * p - 10) / 2 : (2 - 2 ** (10 - 20 * p)) / 2),
  inBack: (p) => 2.70158 * p ** 3 - 1.70158 * p * p,
  outBack: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  inOutBack: (p) => { const s = 2.59491; return p < 0.5 ? ((2 * p) ** 2 * ((s + 1) * 2 * p - s)) / 2 : ((2 * p - 2) ** 2 * ((s + 1) * (2 * p - 2) + s) + 2) / 2; },
  outElastic: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin(((p * 10 - 0.75) * 2 * Math.PI) / 3) + 1),
  outBounce: bounce,
  spring: (p) => (p >= 1 ? 1 : 1 - Math.exp(-6 * p) * Math.cos(9 * p)),
};
const clamp01 = (p) => Math.min(1, Math.max(0, p));
export const ease = (name, p) => (Array.isArray(name) ? bezier(...name) : EASES[name] || EASES.out)(clamp01(p));

// ---------- interpolation ----------
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
const rgba = (h) => {
  h = h.slice(1);
  if (h.length < 5) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255));
};
export function mix(a, b, p) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * p;
  if (typeof a === 'string' && typeof b === 'string') {
    if (HEX.test(a) && HEX.test(b)) {
      const A = rgba(a), B = rgba(b);
      return '#' + A.map((v, i) => Math.round(Math.min(255, Math.max(0, v + (B[i] - v) * p))).toString(16).padStart(2, '0')).join('');
    }
    // Paths with the same structure morph number by number.
    const A = a.match(NUM) || [], B = b.match(NUM) || [];
    if (A.length && A.length === B.length && a.replace(NUM, '') === b.replace(NUM, '')) {
      let i = 0;
      return a.replace(NUM, () => +mix(+A[i], +B[i++], p).toFixed(4));
    }
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((v, i) => mix(v, b[i], p));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b))
    return Object.fromEntries(Object.keys(b).map((k) => [k, k in a ? mix(a[k], b[k], p) : b[k]]));
  return p < 1 ? a : b;
}

// ---------- vocabulary: feeds validation, the agent guide and the inspector ----------
export const TYPES = ['text', 'rect', 'ellipse', 'polygon', 'path', 'image', '3d', 'null', 'sound'];
export const SOLIDS = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'text', 'path'];
export const isModel = (src) => /\.glb$/i.test(src || '');
export const isVisual = (l) => l.type !== 'null' && l.type !== 'sound';
const BOXED = ['rect', 'ellipse', 'polygon', 'image', '3d'];
const PAINT = ['text', 'rect', 'ellipse', 'polygon', 'path'];
const STROKED = ['rect', 'ellipse', 'polygon', 'path'];
// anim: accepts keyframes. on: types it applies to (missing = all).
export const PROPS = {
  x: { anim: 1 }, y: { anim: 1 },
  scale: { anim: 1, def: 1 }, scaleX: { anim: 1, def: 1 }, scaleY: { anim: 1, def: 1 },
  rotation: { anim: 1, def: 0 }, skewX: { anim: 1, def: 0 },
  squash: { anim: 1, def: 0 }, lag: { def: 0 }, parallax: { def: 1 },
  originX: { anim: 1, def: 0.5 }, originY: { anim: 1, def: 0.5 },
  opacity: { anim: 1, def: 1 }, blur: { anim: 1, def: 0 }, wipe: { anim: 1, def: 1 }, wipeDir: { def: 'right' },
  width: { anim: 1, def: 300, on: BOXED }, height: { anim: 1, def: 300, on: BOXED },
  radius: { anim: 1, def: 0, on: ['rect', 'image'] },
  sides: { def: 6, on: ['polygon'] }, inner: { anim: 1, def: 1, on: ['polygon'] },
  d: { anim: 1, def: '', on: ['path', '3d'] },
  src: { on: ['image', 'sound', '3d'] }, fit: { def: 'cover', on: ['image'] },
  text: { def: '', on: ['text', '3d'] }, font: { def: 'Archivo', on: ['text', '3d'] }, size: { anim: 1, def: 120, on: ['text'] },
  weight: { def: 700, on: ['text', '3d'] }, italic: { def: false, on: ['text', '3d'] }, align: { def: 'center', on: ['text'] },
  tracking: { anim: 1, def: 0, on: ['text'] }, lineHeight: { def: 1.1, on: ['text'] }, maxWidth: { def: 0, on: ['text'] },
  value: { anim: 1, def: 0, on: ['text'] }, decimals: { def: 0, on: ['text'] },
  captions: { on: ['text'] }, captionWords: { def: 5, on: ['text'] }, highlight: { on: ['text'] },
  fill: { anim: 1, on: [...PAINT, '3d'] }, stroke: { anim: 1, on: PAINT }, strokeWidth: { anim: 1, def: 0, on: PAINT },
  trimStart: { anim: 1, def: 0, on: STROKED }, trimEnd: { anim: 1, def: 1, on: STROKED }, trimOffset: { anim: 1, def: 0, on: STROKED },
  cap: { def: 'round', on: STROKED }, dash: { on: STROKED },
  shape: { def: 'box', on: ['3d'] }, parts: { on: ['3d'] }, clip: { on: ['3d'] },
  rotateX: { anim: 1, def: 0, on: ['3d'] }, rotateY: { anim: 1, def: 0, on: ['3d'] }, depth: { anim: 1, def: 0.3, on: ['3d'] }, bevel: { anim: 1, def: 0.15, on: ['3d'] },
  explode: { anim: 1, def: 0, on: ['3d'] }, fov: { anim: 1, def: 30, on: ['3d'] },
  metalness: { anim: 1, def: 0, on: ['3d'] }, roughness: { anim: 1, def: 0.4, on: ['3d'] }, light: { anim: 1, def: 1, on: ['3d'] }, floor: { anim: 1, def: 0, on: ['3d'] },
  sfx: { on: ['sound'] }, volume: { def: 1, on: ['sound'] }, pitch: { def: 0, on: ['sound'] }, pan: { def: 0, on: ['sound'] }, fadeIn: { def: 0, on: ['sound'] }, fadeOut: { def: 0, on: ['sound'] },
  speech: { on: ['sound'] }, voice: { on: ['sound'] }, speed: { on: ['sound'] }, words: { on: ['sound'] }, // what the narration in src was made from, and [[start, word], ...]
};
const META = ['id', 'type', 'name', 'start', 'end', 'parent', 'matte', 'matteInvert', 'hidden', 'credit', 'blend', 'shadow', 'in', 'out', 'loop', 'repeat', 'keys'];
// Entrances/exits: the "out" state; h is the height of the animated unit.
export const PRESETS = {
  fade: () => ({ opacity: 0 }),
  up: (h) => ({ y: 0.6 * h, opacity: 0 }),
  down: (h) => ({ y: -0.6 * h, opacity: 0 }),
  left: (h) => ({ x: 0.8 * h, opacity: 0 }),
  right: (h) => ({ x: -0.8 * h, opacity: 0 }),
  reveal: (h) => ({ y: 1.05 * h, clip: true }),
  drop: (h) => ({ y: -1.05 * h, clip: true }),
  pop: () => ({ scale: 0 }),
  zoom: () => ({ scale: 1.6, opacity: 0 }),
  blur: () => ({ blur: 24, opacity: 0 }),
  spin: () => ({ rotation: -90, scale: 0 }),
  flip: () => ({ scaleX: 0 }),
  wipe: () => ({ wipe: 0 }),
  draw: () => ({ trim: 0 }),
  turn: () => ({ rotateY: -200, scale: 0 }),
};
const FX = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'blur', 'wipe', 'trim', 'fill', 'clip', 'rotateX', 'rotateY'];
const UNITS = ['char', 'word', 'line'], UNIT_LOOP = ['x', 'y', 'rotation', 'scale', 'opacity'];
export const ORDERS = ['start', 'end', 'center', 'edges', 'random'];
const applies = (type, prop) => (type === 'sound' ? !!PROPS[prop]?.on?.includes('sound') : !PROPS[prop]?.on || PROPS[prop].on.includes(type));
export const propsOf = (type) => Object.keys(PROPS).filter((p) => applies(type, p));

// ---------- normalization and validation ----------
export function normalize(input) {
  const s = structuredClone(input);
  s.name ??= say('Untitled'); s.width ??= 1920; s.height ??= 1080; s.fps ??= 30; s.duration ??= 6;
  if (s.background === undefined) s.background = '#1d2024';
  s.layers = (s.layers || []).map((l, i) => {
    l.id ??= `${l.type}-${i + 1}`;
    l.start ??= 0;
    if (l.type === 'sound') { l.end ??= SFX[l.sfx] && !l.src ? +(l.start + SFX[l.sfx].dur).toFixed(4) : s.duration; return l; }
    l.end ??= s.duration;
    if (l.x === undefined) l.x = l.parent ? 0 : s.width / 2;
    if (l.y === undefined) l.y = l.parent ? 0 : s.height / 2;
    if ((PAINT.includes(l.type) || (l.type === '3d' && !isModel(l.src))) && l.fill === undefined && l.stroke === undefined) l.fill = '#f1f1ee';
    if (l.stroke && l.strokeWidth === undefined && !l.keys?.strokeWidth) l.strokeWidth = 6;
    for (const o of [l, ...(Array.isArray(l.parts) ? l.parts : [])]) for (const k of Object.values(o?.keys || {})) if (Array.isArray(k)) k.sort((a, b) => a.t - b.t);
    return l;
  });
  return s;
}

const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), isNum = Number.isFinite, isStr = (v) => typeof v === 'string';
// Parts of a 3d layer. The second value says whether it accepts keyframes.
const PART = { name: [isStr], shape: [(v) => SOLIDS.includes(v)], size: [(v) => isVec(v) && v.every((n) => n > 0)], pos: [isVec, 1], rot: [isVec, 1], scale: [isNum, 1], explode: [isVec], color: [isStr, 1], opacity: [isNum, 1], metalness: [isNum], roughness: [isNum], bevel: [isNum], radius: [isNum], text: [isStr], font: [isStr], weight: [isNum], italic: [(v) => typeof v === 'boolean'], d: [isStr], src: [isStr], clip: [isStr] };
function partErrors(p, okEase) {
  if (!p || typeof p !== 'object') return [say('must be an object')];
  const out = [], { keys = {}, ...own } = p;
  for (const [k, v] of Object.entries(own)) if (!PART[k]) out.push(say`has no "${k}" (use ${Object.keys(PART).join(', ')}, keys)`); else if (!PART[k][0](v)) out.push(say`invalid ${k}`);
  if (!own.shape && !isModel(own.src)) out.push(say`needs a shape (${SOLIDS.join(', ')}) or a .glb src`);
  for (const [k, ks] of Object.entries(keys)) if (!PART[k]?.[1]) out.push(say`"${k}" does not accept keyframes`); else if (!Array.isArray(ks) || !ks.length || ks.some((q) => !isNum(q?.t) || !PART[k][0](q.v) || !okEase(q.ease))) out.push(say`invalid keys.${k}`);
  return out;
}
export function validate(s) {
  const errors = [], warnings = [];
  for (const k of ['width', 'height']) if (!Number.isInteger(s[k]) || s[k] < 16 || s[k] > 4096 || s[k] % 2) errors.push(say`${k} must be an even integer between 16 and 4096`);
  if (!(s.fps >= 1 && s.fps <= 120)) errors.push(say('fps must be between 1 and 120'));
  if (!(s.duration > 0 && s.duration <= 600)) errors.push(say('duration must be between 0 and 600 s'));
  const ids = new Map();
  for (const l of s.layers) {
    if (typeof l.id !== 'string' || ids.has(l.id)) errors.push(say`repeated or invalid id: ${l.id}`);
    ids.set(l.id, l);
  }
  const okEase = (e) => e === undefined || e in EASES || (Array.isArray(e) && e.length === 4 && e.every(Number.isFinite));
  for (const l of s.layers) {
    const at = say`layer "${l.id}"`;
    if (!TYPES.includes(l.type)) { errors.push(say`${at}: type "${l.type}" does not exist (${TYPES.join(', ')})`); continue; }
    if (!Number.isFinite(l.start) || !(l.end > l.start)) errors.push(say`${at}: end must be greater than start`);
    for (const k of Object.keys(l)) if (!META.includes(k) && !(PROPS[k] && applies(l.type, k))) warnings.push(say`${at}: property "${k}" does not apply and was ignored`);
    for (const [k, p] of Object.entries(PROPS)) if (p.anim && typeof p.def === 'number' && l[k] !== undefined && !Number.isFinite(l[k])) errors.push(say`${at}: ${k} must be a number`);
    if (l.type === 'sound') {
      if (!l.src && !SFX[l.sfx]) errors.push(say`${at}: sfx "${l.sfx}" does not exist (${Object.keys(SFX).join(', ')}); or give a src`);
      for (const k of ['volume', 'pitch', 'pan', 'fadeIn', 'fadeOut']) if (l[k] !== undefined && !Number.isFinite(l[k])) errors.push(say`${at}: ${k} must be a number`);
      if (l.words !== undefined && !(Array.isArray(l.words) && l.words.every((w) => Array.isArray(w) && isNum(w[0]) && isStr(w[1])))) errors.push(say`${at}: words must be [[start, "word"], ...]`);
      if (l.volume < 0 || l.volume > 4 || Math.abs(l.pitch) > 48) errors.push(say`${at}: volume goes from 0 to 4 and pitch from -48 to 48`);
    } else for (const k of ['x', 'y']) if (!Number.isFinite(l[k])) errors.push(say`${at}: ${k} must be a number`);
    for (const [k, ks] of Object.entries(l.keys || {})) {
      if (!PROPS[k]?.anim || !applies(l.type, k)) errors.push(say`${at}: "${k}" does not accept keyframes`);
      else if (!Array.isArray(ks) || !ks.length || ks.some((q) => !Number.isFinite(q?.t) || q.v === undefined)) errors.push(say`${at}: keys.${k} must be [{t, v, ease?}]`);
      else {
        if ((typeof PROPS[k].def === 'number' || k === 'x' || k === 'y') && ks.some((q) => !Number.isFinite(q.v))) errors.push(say`${at}: keys.${k} needs numeric values`);
        if (ks.some((q) => !okEase(q.ease))) errors.push(say`${at}: unknown ease in keys.${k}`);
        if (ks.at(-1).t > l.end - l.start + 1e-6) warnings.push(say`${at}: keys.${k} goes past the end of the layer (t is relative to start)`);
      }
    }
    for (const side of ['in', 'out']) {
      const a = l[side];
      if (!a) continue;
      if (a.preset && !PRESETS[a.preset]) errors.push(say`${at}: preset "${a.preset}" does not exist (${Object.keys(PRESETS).join(', ')})`);
      if (!okEase(a.ease)) errors.push(say`${at}: unknown ease in ${side}`);
      if (a.order && !ORDERS.includes(a.order)) errors.push(say`${at}: order "${a.order}" does not exist (${ORDERS.join(', ')})`);
      for (const k of Object.keys(a.from || {})) if (!FX.includes(k)) warnings.push(say`${at}: ${side}.from.${k} ignored (use ${FX.join(', ')})`);
    }
    if (l.loop && !Array.isArray(l.loop)) errors.push(say`${at}: loop must be a list`);
    else for (const q of l.loop || []) if (typeof PROPS[q?.prop]?.def !== 'number' && !['x', 'y'].includes(q?.prop)) errors.push(say`${at}: loop.prop "${q?.prop}" is not numeric`);
    if (Array.isArray(l.loop)) for (const q of l.loop) if (q?.by && (l.type !== 'text' || !UNITS.includes(q.by) || !UNIT_LOOP.includes(q.prop))) errors.push(say`${at}: loop.by works on text (${UNITS.join(', ')}) with prop ${UNIT_LOOP.join(', ')}`);
    for (const k of ['lag', 'parallax']) if (l[k] !== undefined) { if (!Number.isFinite(l[k])) errors.push(say`${at}: ${k} must be a number`); else if (!l.parent) warnings.push(say`${at}: ${k} only works on a layer with a parent`); }
    if (l.repeat && !(l.repeat.count >= 1 && l.repeat.count <= 2000)) errors.push(say`${at}: repeat.count must be between 1 and 2000`);
    if (l.type === '3d') {
      if (!SOLIDS.includes(l.shape ?? 'box')) errors.push(say`${at}: shape "${l.shape}" does not exist (${SOLIDS.join(', ')})`);
      if ([l.fill, ...(l.keys?.fill || []).map?.((q) => q.v) ?? []].some((v) => v && typeof v !== 'string')) errors.push(say`${at}: fill in 3d is a color, not a gradient`);
      if (l.parts !== undefined && !(Array.isArray(l.parts) && l.parts.length && l.parts.length <= 200)) errors.push(say`${at}: parts must be a list of 1 to 200 parts`);
      else (l.parts || []).forEach((p, i) => errors.push(...partErrors(p, okEase).map((e) => `${at}: parts[${i}] ${e}`)));
    }
    if (l.type === 'text' && l.captions !== undefined) {
      const v = ids.get(l.captions);
      if (v?.type !== 'sound') errors.push(say`${at}: captions "${l.captions}" is not a sound layer`);
      else if (!v.words?.length) warnings.push(say`${at}: narration "${l.captions}" has no word times; create it again with the same id`);
      if (l.captionWords !== undefined && !(l.captionWords >= 1)) errors.push(say`${at}: captionWords must be 1 or more`);
    }
    if (l.type === 'image' && !l.src) errors.push(say`${at}: image without src`);
    for (const k of ['parent', 'matte']) if (l[k] && (ids.get(l[k])?.type ?? 'sound') === 'sound') errors.push(say`${at}: ${k} "${l[k]}" does not exist or is a sound`);
    for (let p = l, n = 0; p?.parent; p = ids.get(p.parent)) if (++n > 50) { errors.push(say`${at}: parent cycle`); break; }
  }
  return { errors, warnings };
}

// ---------- values over time ----------
export function valueAt(l, prop, t) {
  const ks = l.keys?.[prop];
  if (!ks?.length) return l[prop] ?? PROPS[prop]?.def;
  if (t <= ks[0].t) return ks[0].v;
  for (let i = 1; i < ks.length; i++)
    if (t < ks[i].t) return mix(ks[i - 1].v, ks[i].v, ease(ks[i].ease ?? 'inOut', (t - ks[i - 1].t) / (ks[i].t - ks[i - 1].t)));
  return ks.at(-1).v;
}
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// n: number of steps until it repeats (none: never repeats).
const noise = (p, n) => { const i = Math.floor(p), f = p - i, u = f * f * (3 - 2 * f), at = (k) => hash(n ? k - n * Math.floor(k / n) : k); return (at(i) * (1 - u) + at(i + 1) * u) * 2 - 1; };
// unit: the letter, word or line, for loops with "by"; without it, the layer's own loops apply.
function loopAt(l, prop, t, i, unit) {
  let sum = 0;
  (l.loop || []).forEach((q, k) => {
    if (q.prop !== prop || !!q.by !== !!unit) return;
    if (unit) i = unit[q.by];
    const n = q.wave === 'noise' && q.cycle > 0 ? Math.max(3, Math.round(q.cycle / (q.period || 2))) : 0; // whole steps, so that it closes
    const ph = t / (n ? q.cycle / n : q.period || 2) + (q.phase || 0) + i * (q.spread || 0);
    sum += (q.amp ?? 10) * (q.wave === 'noise' ? noise(ph + k * 57.3 + i * 13.7, n) : q.wave === 'drift' ? ph : Math.sin(ph * 2 * Math.PI));
  });
  return sum;
}
const get = (l, prop, t, i = 0) => {
  const v = valueAt(l, prop, t);
  return typeof v === 'number' ? v + loopAt(l, prop, t, i) : v;
};

// Position of each unit in the stagger queue. cells: [column, row] of each unit.
export function ranks(cells, order = 'start') {
  const n = cells.length;
  if (order === 'end') return cells.map((_, i) => n - 1 - i);
  if (order === 'random') {
    const idx = cells.map((_, i) => i).sort((a, b) => hash(a + 1) - hash(b + 1)), r = [];
    idx.forEach((u, k) => (r[u] = k));
    return r;
  }
  if (order === 'center' || order === 'edges') {
    const mid = (k) => (Math.min(...cells.map((c) => c[k])) + Math.max(...cells.map((c) => c[k]))) / 2;
    const mx = mid(0), my = mid(1), d = cells.map((c) => Math.hypot(c[0] - mx, c[1] - my));
    const lo = Math.min(...d), hi = Math.max(...d);
    return d.map((v) => (order === 'center' ? v - lo : hi - v));
  }
  return cells.map((_, i) => i);
}

// said: in captions, seconds since the word or the block of words began; it replaces the entrance clock and the stagger.
function unitFx(l, t, h, rank, said) {
  const fx = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, blur: 0, wipe: 1, trim: 1, clip: false, rotateX: 0, rotateY: 0 };
  for (const side of ['in', 'out']) {
    const a = l[side];
    if (!a) continue;
    const { r, max } = rank(a), dur = Math.max(1e-6, a.duration ?? 0.6), st = a.stagger ?? 0;
    const p = side === 'in'
      ? ease(a.ease ?? 'out', ((said ? said(a) : t - r * st) - (a.delay || 0)) / dur)
      : 1 - ease(a.ease ?? 'in', (t - (l.end - l.start - (a.delay || 0) - dur - (max - r) * st)) / dur);
    if (p === 1) continue;
    const f = { ...PRESETS[a.preset]?.(h), ...a.from };
    for (const k of ['x', 'y', 'rotation', 'blur', 'rotateX', 'rotateY']) if (k in f) fx[k] += f[k] * (1 - p);
    for (const k of ['scale', 'scaleX', 'scaleY', 'opacity', 'wipe', 'trim']) if (k in f) fx[k] *= f[k] + (1 - f[k]) * p;
    if (f.fill) fx.fill = [f.fill, p];
    if (f.clip) fx.clip = true;
  }
  return fx;
}

// ---------- text ----------
let measure;
const mctx = () => (measure ??= new OffscreenCanvas(8, 8).getContext('2d'));
const cache = new Map();
export const clearCaches = () => cache.clear();
const memo = (key, make) => {
  if (!cache.has(key)) { if (cache.size > 3000) cache.clear(); cache.set(key, make()); }
  return cache.get(key);
};
const fontOf = (l, size) => `${l.italic ? 'italic ' : ''}${l.weight ?? 700} ${size}px "${l.font ?? PROPS.font.def}", sans-serif`;
const seg = new Intl.Segmenter('pt', { granularity: 'grapheme' });
let digits = 'pt-BR'; // number format of {value}: it belongs to the scene, so the video is the same in any page language; scenes saved without lang are Brazilian
// ---------- captions ----------
// Splits the words into blocks of up to max, of similar sizes, that end where the sentence or a clause ends.
export function cues(words, max = PROPS.captionWords.def) {
  const out = []; let from = 0;
  words.forEach(([, w], i) => {
    const n = i + 1 - from;
    if (i < words.length - 1 && !/[.!?…]["'”’)]*$/.test(w) && !(n > 2 && /[,;:]$/.test(w))) return;
    const k = Math.ceil(n / Math.max(1, max));
    for (let j = 0; j < k; j++) out.push(words.slice(from + Math.round((j * n) / k), from + Math.round(((j + 1) * n) / k)));
    from = i + 1;
  });
  return out;
}
let shown = { layers: [] }; // the scene being drawn: captions read the words from its narration
// Block being said at the moment T of the scene. For each word on screen: is it being said now (on), and for how long (since). An item can hold more than one ("Oi —").
export function cueAt(scene, l, T) {
  const v = scene.layers.find((k) => k.id === l.captions);
  if (!v?.words || T >= v.end) return null;
  const rate = 2 ** ((v.pitch ?? 0) / 12), now = (T - v.start) * rate, block = cues(v.words, l.captionWords).findLast((c) => c[0][0] <= now);
  if (!block) return null;
  const at = block.findLastIndex(([t]) => t <= now), units = block.flatMap(([t, w], i) => w.trim().split(/\s+/).map((s) => ({ s, on: i === at, since: (now - t) / rate })));
  return { text: units.map((u) => u.s).join(' '), units };
}
export const textOf = (l, t) => l.captions ? cueAt(shown, l, l.start + t)?.text ?? '' :
  String(l.text ?? '').replace('{value}', () => {
    const d = l.decimals ?? 0;
    return get(l, 'value', t).toLocaleString(digits, { minimumFractionDigits: d, maximumFractionDigits: d });
  });

function layout(l, t) {
  const text = textOf(l, t), size = get(l, 'size', t), track = get(l, 'tracking', t);
  const font = fontOf(l, size), lh = (l.lineHeight ?? 1.1) * size, align = l.align ?? 'center', max = l.maxWidth || 0;
  const split = ['char', 'word'].find((b) => l.in?.by === b || l.out?.by === b || l.loop?.some((q) => q.by === b)) || (l.captions ? 'word' : 'line');
  return memo(JSON.stringify([text, font, track, lh, align, max, split]), () => {
    const c = mctx();
    c.font = font; c.letterSpacing = track + 'px';
    const w = (s) => (s ? c.measureText(s).width - track : 0);
    const lines = [];
    for (const raw of text.split('\n')) {
      let cur = '';
      for (const word of max ? raw.split(' ') : [raw]) {
        const next = cur ? cur + ' ' + word : word;
        if (max && cur && w(next) > max) { lines.push(cur); cur = word; } else cur = next;
      }
      lines.push(cur);
    }
    const m = c.measureText('H'), cap = m.actualBoundingBoxAscent, asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
    const widths = lines.map(w), W = Math.max(0, ...widths), H = (lines.length - 1) * lh + cap;
    const left = (lw) => (align === 'left' ? 0 : align === 'right' ? -lw : -lw / 2);
    const units = [];
    let word = -1;
    lines.forEach((line, li) => {
      const base = -H / 2 + cap + li * lh, x0 = left(widths[li]);
      const push = (s, at) => {
        const before = c.measureText(line.slice(0, at)).width, uw = w(s);
        units.push({ s, x: x0 + before, w: uw, base, top: base - asc, h: asc + desc, cy: base - cap / 2, char: units.length, word, line: li });
      };
      if (split === 'line') return push(line, 0);
      for (const q of line.matchAll(/\S+/g)) {
        word++;
        if (split === 'word') push(q[0], q.index);
        else for (const g of seg.segment(q[0])) push(g.segment, q.index + g.index);
      }
    });
    return { units, font, track, size, box: { x: left(W), y: -H / 2, w: W, h: H } };
  });
}

// ---------- shapes ----------
let svgPath;
const geo = (d) => memo('geo' + d, () => {
  svgPath ??= document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg')).appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
  svgPath.parentNode.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  svgPath.setAttribute('d', d);
  const b = svgPath.getBBox();
  // shortcut: the length adds up all subpaths; with "draw", a path with several subpaths draws them together. Split it into layers if you need a sequence.
  return { len: svgPath.getTotalLength(), box: { x: b.x, y: b.y, w: b.width, h: b.height }, path: new Path2D(d) };
});
function shapeD(l, t, i) {
  if (l.type === 'path') return get(l, 'd', t, i);
  const w = Math.abs(get(l, 'width', t, i)), h = Math.abs(get(l, 'height', t, i)), x = w / 2, y = h / 2, n = (v) => +v.toFixed(2);
  if (l.type === 'ellipse') return `M0 ${n(-y)}A${n(x)} ${n(y)} 0 0 1 0 ${n(y)}A${n(x)} ${n(y)} 0 0 1 0 ${n(-y)}Z`;
  if (l.type === 'polygon') {
    const inner = get(l, 'inner', t, i), k = Math.max(3, Math.round(l.sides ?? 6)), star = inner !== 1, m = star ? k * 2 : k;
    return 'M' + Array.from({ length: m }, (_, j) => {
      const a = (j / m) * 2 * Math.PI - Math.PI / 2, r = star && j % 2 ? inner : 1;
      return `${n(Math.cos(a) * x * r)} ${n(Math.sin(a) * y * r)}`;
    }).join('L') + 'Z';
  }
  const r = Math.min(Math.max(0, get(l, 'radius', t, i)), x, y);
  if (!r) return `M${n(-x)} ${n(-y)}H${n(x)}V${n(y)}H${n(-x)}Z`;
  const a = (ex, ey) => `A${n(r)} ${n(r)} 0 0 1 ${n(ex)} ${n(ey)}`;
  return `M${n(r - x)} ${n(-y)}H${n(x - r)}${a(x, r - y)}V${n(y - r)}${a(x - r, y)}H${n(r - x)}${a(-x, y - r)}V${n(r - y)}${a(r - x, -y)}Z`;
}
function paint(ctx, v, b, dx = 0, dy = 0) {
  if (!v || typeof v === 'string') return v;
  const cx = b.x + b.w / 2 - dx, cy = b.y + b.h / 2 - dy;
  let g;
  if (v.type === 'radial') g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(b.w, b.h) / 2 || 1);
  else {
    const a = ((v.angle ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), r = (Math.abs(b.w * c) + Math.abs(b.h * s)) / 2;
    g = ctx.createLinearGradient(cx - c * r, cy - s * r, cx + c * r, cy + s * r);
  }
  for (const [o, c] of v.stops || []) g.addColorStop(clamp01(o), c);
  return g;
}

// ---------- images and fonts ----------
const images = new Map(), fonts = new Map();
let resolve = (src) => src;
export const resolveSrc = (src) => resolve(src);
export const setResolver = (fn) => { resolve = fn; };
export const loadImage = (src) => {
  if (!images.has(src)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    images.set(src, { img, ready: new Promise((ok) => { img.onload = () => ok(null); img.onerror = () => { images.delete(src); ok(say`image did not load: ${src}`); }; }) });
    Promise.resolve(resolve(src)).then((url) => { img.src = url; });
  }
  return images.get(src);
};
const linkFont = (q) => new Promise((ok) => {
  const el = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${q}&display=swap` });
  el.onload = () => ok(true); el.onerror = () => { el.remove(); ok(false); };
  document.head.append(el);
});
export function loadFont(l) {
  const fam = l.font ?? PROPS.font.def, w = l.weight ?? 700, q = encodeURIComponent(fam);
  const key = `${fam}|${w}|${!!l.italic}`;
  if (!fonts.has(key)) fonts.set(key, (async () => {
    const ok = (await linkFont(l.italic ? `${q}:ital,wght@1,${w}` : `${q}:wght@${w}`)) || (await linkFont(q));
    if (!ok) fonts.delete(key);
    return ok;
  })());
  return fonts.get(key);
}
let scene3d; // three.js is only downloaded when the scene has a 3d layer
// Waits for the scene's fonts, images and models; returns warnings.
export async function preload(scene) {
  const solids = scene.layers.filter((l) => l.type === '3d');
  const notes = solids.length ? (scene3d ??= await import('./scene3d.js')).load(solids) : [];
  const out = await Promise.all(scene.layers.map(async (l) => {
    if (l.type === 'image') return loadImage(l.src).ready;
    if (l.type === 'sound' && l.src) return (await loadSound(l.src, resolve)) ? null : say`sound did not load: ${l.src}`;
    if (l.type !== 'text') return null;
    const ok = await loadFont(l);
    await document.fonts.load(fontOf(l, 40), `${l.captions ? scene.layers.find((k) => k.id === l.captions)?.words?.map((w) => w[1]).join(' ') : l.text}0123456789.,-H`).catch(() => {});
    return ok ? null : say`font "${l.font}" did not come from Google Fonts; using the installed one or the default`;
  }));
  clearCaches();
  return [...new Set([...out, ...(await notes)].filter(Boolean))];
}

// ---------- geometry ----------
export function boxOf(l, t, i = 0) {
  if (l.type === 'null') return { x: 0, y: 0, w: 0, h: 0 };
  if (l.type === 'text') return layout(l, t).box;
  if (l.type === 'image' || l.type === '3d') { const w = Math.abs(get(l, 'width', t, i)), h = Math.abs(get(l, 'height', t, i)); return { x: -w / 2, y: -h / 2, w, h }; }
  return geo(shapeD(l, t, i)).box;
}
function copies(l) {
  const r = l.repeat;
  if (!r) return [{ i: 0, x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, cell: [0, 0] }];
  const n = Math.round(r.count), cols = r.cols || n, rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => {
    const col = i % cols, row = Math.floor(i / cols), base = { i, scale: (r.scale ?? 1) ** i, opacity: (r.opacity ?? 1) ** i, rotation: (r.rotation || 0) * i, cell: [col, row] };
    if (r.radius) {
      const a = (i / n) * (r.arc ?? 360) + (r.angle || 0), rad = (a * Math.PI) / 180;
      return { ...base, x: Math.sin(rad) * r.radius, y: -Math.cos(rad) * r.radius, rotation: base.rotation + (r.orient === false ? 0 : a), cell: [i, 0] };
    }
    const cx = r.centered === false ? 0 : (cols - 1) / 2, cy = r.centered === false ? 0 : (rows - 1) / 2;
    return r.cols
      ? { ...base, x: (col - cx) * (r.x || 0), y: (row - cy) * (r.y || 0) }
      : { ...base, x: (i - cx) * (r.x || 0), y: (i - cx) * (r.y || 0) };
  });
}
// Stretches along the motion and squashes on impact, keeping the area. Returns [[angle, factor], ...].
export function squashAt(pos, t, amount, w = 0.045) {
  const [a, b, c] = [pos(t - w), pos(t), pos(t + w)], v = [0, 1].map((i) => (c[i] - a[i]) / (2 * w)), dv = [0, 1].map((i) => (c[i] - 2 * b[i] + a[i]) / (2 * w));
  const part = ([x, y], sign) => [(Math.atan2(y, x) * 180) / Math.PI, (1 + Math.min(0.5, Math.hypot(x, y) * amount * 1.6e-4)) ** sign];
  return [part(v, 1), part(dv, -1.5)];
}
const byId = (scene, id) => scene.layers.find((l) => l.id === id);
function matrixOf(l, t, c, box) {
  const g = (p) => get(l, p, t, c.i), s = g('scale') * c.scale;
  const ox = box.x + box.w * g('originX'), oy = box.y + box.h * g('originY');
  const m = new DOMMatrix().translateSelf(g('x') + c.x + ox, g('y') + c.y + oy);
  if (l.squash || l.keys?.squash) for (const [a, k] of squashAt((p) => [get(l, 'x', p, c.i), get(l, 'y', p, c.i)], t, g('squash'))) m.rotateSelf(a).scaleSelf(k, 1 / k).rotateSelf(-a);
  return m
    .rotateSelf(g('rotation') + c.rotation).skewXSelf(g('skewX'))
    .scaleSelf(s * g('scaleX'), s * g('scaleY')).translateSelf(-ox, -oy);
}
const ONE = { i: 0, x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 };
export function parentMatrix(scene, l, T) {
  const p = l.parent && byId(scene, l.parent);
  if (!p) return new DOMMatrix();
  const at = (T) => parentMatrix(scene, p, T).multiplySelf(matrixOf(p, T - p.start, ONE, boxOf(p, T - p.start)));
  const m = at(T - (l.lag || 0)), k = l.parallax ?? 1;
  if (k !== 1) { const rest = at(p.start); m.e = rest.e + (m.e - rest.e) * k; m.f = rest.f + (m.f - rest.f) * k; }
  return m;
}
const parentOpacity = (scene, l, T) => {
  const p = l.parent && byId(scene, l.parent);
  return p ? clamp01(get(p, 'opacity', T - p.start)) * parentOpacity(scene, p, T) : 1;
};
// Four corners of the layer (with all its copies) in scene pixels.
export function quadOf(scene, l, T) {
  shown = scene;
  const t = T - l.start, pm = parentMatrix(scene, l, T), box = boxOf(l, t), cs = copies(l);
  const corners = (m, b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => m.transformPoint({ x, y }));
  if (cs.length === 1) return corners(pm.multiply(matrixOf(l, t, cs[0], box)), box);
  const all = cs.flatMap((c) => corners(pm.multiply(matrixOf(l, t, c, box)), box)), X = all.map((p) => p.x), Y = all.map((p) => p.y);
  const x = Math.min(...X), y = Math.min(...Y);
  return corners(new DOMMatrix(), { x, y, w: Math.max(...X) - x, h: Math.max(...Y) - y });
}

// ---------- drawing ----------
const rad = (d) => (d * Math.PI) / 180;
function drawLayer(ctx, scene, l, T, S) {
  const t = T - l.start, cs = copies(l), pm = parentMatrix(scene, l, T), po = parentOpacity(scene, l, T);
  const rankCache = new Map();
  const rankIn = (key, cells, order) => {
    const k = key + (order || 'start');
    if (!rankCache.has(k)) { const r = ranks(cells, order); rankCache.set(k, { r, max: Math.max(...r) }); }
    return rankCache.get(k);
  };
  for (const c of cs) {
    const tc = t - c.i * (l.repeat?.delay || 0), g = (p) => get(l, p, tc, c.i);
    const alpha = clamp01(g('opacity')) * c.opacity * po;
    if (alpha <= 0) continue;
    const text = l.type === 'text' ? layout(l, tc) : null, box = text ? text.box : boxOf(l, tc, c.i);
    const m = pm.multiply(matrixOf(l, tc, c, box));
    const shape = !text && l.type !== 'image' && l.type !== '3d' ? geo(shapeD(l, tc, c.i)) : null;
    const cue = text && l.captions && cueAt(scene, l, l.start + tc);
    const units = text ? text.units : [{ x: box.x, w: box.w, top: box.y, h: box.h, cy: box.y + box.h / 2 }];
    for (const u of units) {
      const fx = unitFx(l, t, text ? u.h : Math.min(u.h, scene.height / 3), (a) => {
        const by = text && UNITS.includes(a.by) ? a.by : null;
        if (!by) { const q = rankIn('copy', cs.map((k) => k.cell), a.order); return { r: q.r[c.i], max: q.max }; }
        const n = Math.max(...text.units.map((k) => k[by])) + 1;
        const q = rankIn(by, Array.from({ length: n }, (_, k) => [k, 0]), a.order);
        return { r: q.r[u[by]], max: q.max };
      }, cue && ((a) => cue.units[a.by === 'word' || a.by === 'char' ? u.word : 0].since));
      if (l.loop?.some((q) => q.by)) for (const k of UNIT_LOOP) fx[k] += loopAt(l, k, t, 0, u);
      const op = alpha * clamp01(fx.opacity), blur = Math.max(0, g('blur') + fx.blur);
      if (op <= 0 || !fx.scale || !fx.scaleX || !fx.scaleY) continue;
      const cx = u.x + u.w / 2, cy = u.cy;
      ctx.save();
      ctx.setTransform(S, 0, 0, S, 0, 0);
      ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      ctx.globalAlpha = op;
      ctx.globalCompositeOperation = l.blend || 'source-over';
      if (blur > 0.05) ctx.filter = `blur(${blur * S}px)`;
      if (l.shadow) { ctx.shadowColor = l.shadow.color || '#00000080'; ctx.shadowBlur = (l.shadow.blur || 0) * S; ctx.shadowOffsetX = (l.shadow.x || 0) * S; ctx.shadowOffsetY = (l.shadow.y || 0) * S; }
      const pad = text ? text.size : l.type === '3d' ? Math.max(box.w, box.h) * 0.2 : g('strokeWidth') / 2 || 0;
      if (fx.clip) { ctx.beginPath(); ctx.rect(u.x - pad, u.top, u.w + pad * 2, u.h); ctx.clip(); }
      ctx.translate(cx + fx.x, cy + fx.y);
      ctx.rotate(rad(fx.rotation));
      ctx.scale(fx.scale * fx.scaleX, fx.scale * fx.scaleY);
      const wipe = clamp01(g('wipe') * fx.wipe);
      if (wipe < 1) {
        const py = text ? 0 : pad, px = text ? 0 : pad, w = u.w + px * 2, h = u.h + py * 2, x = -u.w / 2 - px, y = u.top - cy - py, dir = l.wipeDir || 'right';
        ctx.beginPath();
        if (dir === 'left') ctx.rect(x + w * (1 - wipe), y, w * wipe, h);
        else if (dir === 'down') ctx.rect(x, y, w, h * wipe);
        else if (dir === 'up') ctx.rect(x, y + h * (1 - wipe), w, h * wipe);
        else ctx.rect(x, y, w * wipe, h);
        ctx.clip();
      }
      let fill = cue?.units[u.word].on && l.highlight ? l.highlight : g('fill');
      if (fx.fill) fill = mix(fx.fill[0], fill, clamp01(fx.fill[1]));
      const stroke = g('stroke'), sw = Math.max(0, g('strokeWidth'));
      ctx.lineJoin = 'round';
      if (text) {
        ctx.font = text.font; ctx.letterSpacing = text.track + 'px';
        if (fill) { ctx.fillStyle = paint(ctx, fill, box, cx, cy); ctx.fillText(u.s, -u.w / 2, u.base - cy); }
        if (stroke && sw) { ctx.strokeStyle = paint(ctx, stroke, box, cx, cy); ctx.lineWidth = sw; ctx.strokeText(u.s, -u.w / 2, u.base - cy); }
      } else {
        ctx.translate(-cx, -cy);
        if (shape) {
          if (fill) { ctx.fillStyle = paint(ctx, fill, box); ctx.fill(shape.path); }
          const a = clamp01(g('trimStart')), b = clamp01(g('trimEnd') * fx.trim);
          if (stroke && sw && b > a) {
            ctx.strokeStyle = paint(ctx, stroke, box); ctx.lineWidth = sw; ctx.lineCap = l.cap || 'round';
            // Without trimOffset the stroke never wraps around: the longer gap avoids a dot from the round cap at the end of the path.
            if (b - a < 1) { ctx.setLineDash([(b - a) * shape.len, g('trimOffset') ? (1 - b + a) * shape.len : shape.len + sw]); ctx.lineDashOffset = -(a + g('trimOffset')) * shape.len; }
            else if (l.dash) ctx.setLineDash(l.dash);
            ctx.stroke(shape.path);
          }
        } else if (l.type === '3d') scene3d?.draw(ctx, l, tc, g, { w: box.w, h: box.h, fill, rotateX: g('rotateX') + fx.rotateX, rotateY: g('rotateY') + fx.rotateY });
        else {
          const { img } = loadImage(l.src);
          if (img.complete && img.naturalWidth && box.w && box.h) {
            const r = g('radius');
            if (r) { ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, r); ctx.clip(); }
            const k = Math[l.fit === 'contain' ? 'min' : 'max'](box.w / img.naturalWidth, box.h / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
            if (l.fit !== 'contain') { ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); }
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
          }
        }
      }
      ctx.restore();
    }
  }
}

const bufs = [];
const buf = (i, w, h) => {
  const c = (bufs[i] ??= new OffscreenCanvas(w, h).getContext('2d'));
  if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  return c;
};
export const visibleAt = (l, T) => T >= l.start && T < l.end;
export function render(ctx, scene, T, S = 1) {
  digits = scene.lang === 'en' ? 'en-US' : 'pt-BR'; shown = scene;
  const { width: w, height: h } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (scene.background) { ctx.setTransform(S, 0, 0, S, 0, 0); ctx.fillStyle = paint(ctx, scene.background, { x: 0, y: 0, w: scene.width, h: scene.height }); ctx.fillRect(0, 0, scene.width, scene.height); }
  for (const l of scene.layers) {
    if (l.hidden || !isVisual(l) || !visibleAt(l, T)) continue;
    const matte = l.matte && byId(scene, l.matte);
    if (!matte) { drawLayer(ctx, scene, l, T, S); continue; }
    const a = buf(0, w, h), b = buf(1, w, h);
    drawLayer(a, scene, { ...l, blend: undefined }, T, S);
    if (visibleAt(matte, T)) drawLayer(b, scene, { ...matte, blend: undefined }, T, S);
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.globalCompositeOperation = l.matteInvert ? 'destination-out' : 'destination-in';
    a.drawImage(b.canvas, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = l.blend || 'source-over';
    ctx.drawImage(a.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }
}
