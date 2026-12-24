// Drawing engine. User and agent paint through the same path: each operation becomes small steps that the screen shows one by one.
import { say } from './i18n.js';
export const BRUSHES = {
  pencil: { label: 'Pencil', spacing: 0.08 }, brush: { label: 'Soft brush', spacing: 0.08 }, ink: { label: 'India ink', spacing: 0.05 },
  oil: { label: 'Oil', spacing: 0.06 }, marker: { label: 'Marker', spacing: 0.05 }, charcoal: { label: 'Charcoal', spacing: 0.12 },
  airbrush: { label: 'Airbrush', spacing: 0.12 }, pixel: { label: 'Pixel', spacing: 0 },
};
export const BLENDS = { 'source-over': 'Normal', multiply: 'Multiply', darken: 'Darken', screen: 'Screen', lighten: 'Lighten', overlay: 'Overlay', 'soft-light': 'Soft light', 'hard-light': 'Hard light', 'color-dodge': 'Color dodge', 'color-burn': 'Color burn', color: 'Color', luminosity: 'Luminosity', difference: 'Difference' };
export const FILTERS = { blur: 'px', brightness: '1 = unchanged', contrast: '1 = unchanged', saturate: '1 = unchanged', hue: 'degrees', grayscale: '0..1', sepia: '0..1', invert: '0..1', pixelate: 'block px', posterize: 'levels per channel', noise: '0..1' };
export const MAX = 4096;

export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ctxOf = (c) => c.getContext('2d', { willReadFrequently: true });
export const copy = (c, w = c.width, h = c.height, x = 0, y = 0) => { const n = canvas(w, h); ctxOf(n).drawImage(c, x, y); return n; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const random = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- color ----------
export const isColor = (c) => typeof c === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c);
export const rgb = (h) => { h = h.slice(1); if (h.length < 6) h = [...h].map((c) => c + c).join(''); return [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255)); };
export const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export function oklab(r, g, b) { // distance in this space matches what the eye sees
  r = lin[r]; g = lin[g]; b = lin[b];
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const nearest = (list, c) => { let k = 0, best = Infinity; for (let i = 0; i < list.length; i++) { const d = far(list[i], c); if (d < best) { best = d; k = i; } } return k; };

// Picks n colors from the image: well separated seeds, then k-means. This way a small detail with its own color survives.
export function makePalette({ data }, n) {
  const px = [], step = Math.max(1, Math.floor(data.length / 4 / 5000)) * 4;
  for (let i = 0; i < data.length; i += step) if (data[i + 3] > 127) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return ['#000000'];
  const labs = px.map((c) => oklab(...c)), mid = [[0, 1, 2].map((k) => labs.reduce((s, l) => s + l[k], 0) / labs.length)];
  while (mid.length < n) { let k = 0, best = 1e-5; labs.forEach((l, i) => { const d = Math.min(...mid.map((m) => far(m, l))); if (d > best) { best = d; k = i + 1; } }); if (!k) break; mid.push(labs[k - 1]); }
  let sums;
  for (let it = 0; it < 8; it++) {
    sums = mid.map(() => [0, 0, 0, 0, 0, 0, 0]);
    labs.forEach((l, i) => { const s = sums[nearest(mid, l)]; for (let k = 0; k < 3; k++) { s[k] += l[k]; s[k + 3] += px[i][k]; } s[6]++; });
    sums.forEach((s, i) => { if (s[6]) mid[i] = [s[0] / s[6], s[1] / s[6], s[2] / s[6]]; });
  }
  return [...new Set(sums.map((s, i) => [mid[i][0], s]).filter(([, s]) => s[6]).sort((a, b) => a[0] - b[0]).map(([, s]) => hex(s[3] / s[6], s[4] / s[6], s[5] / s[6])))];
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Maps each pixel to a palette color (index; 255 = transparent). tone: uses only the image's lightness, with the palette as a dark-to-light ramp.
export function quantize({ data, width: w, height: h }, palette, { dither = 0, tone = false } = {}) {
  const pal = palette.map((c) => oklab(...rgb(c).slice(0, 3))), out = new Uint8Array(w * h).fill(255), lab = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 127) { out[i] = 0; lab.set(oklab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), i * 3); }
  if (tone) {
    const Ls = []; for (let i = 0; i < w * h; i++) if (!out[i]) Ls.push(lab[i * 3]);
    Ls.sort((a, b) => a - b);
    const lo = Ls[Math.floor(Ls.length * 0.01)] ?? 0, hi = Ls[Math.floor(Ls.length * 0.99)] ?? 1, n = palette.length;
    for (let i = 0; i < w * h; i++) if (!out[i]) { const t = clamp((lab[i * 3] - lo) / (hi - lo || 1), 0, 1) * (n - 1); out[i] = clamp(Math.round(t + ((BAYER[((i / w) & 3) * 4 + ((i % w) & 3)] + 0.5) / 16 - 0.5) * dither), 0, n - 1); }
    return out;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (out[i] === 255) continue;
    const c = [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]], k = (out[i] = nearest(pal, c));
    if (dither) for (const [dx, dy, f] of [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]]) if (x + dx >= 0 && x + dx < w && y + dy < h) for (let q = 0; q < 3; q++) lab[(i + dx + dy * w) * 3 + q] += ((c[q] - pal[k][q]) * f * dither) / 16;
  }
  return out;
}

// ---------- pixels as text ----------
export const KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ@#$%&*+=?!<>';
// "a12b3." = 12 a, 3 b, 1 empty. A letter without a number counts as 1.
export const unpack = (row) => { const out = []; for (const [, ch, n] of String(row).matchAll(/(\D)(\d*)/gu)) for (let i = n ? Math.min(+n, MAX) : 1; i > 0; i--) out.push(ch); return out; };
export const pack = (chars) => { let s = ''; for (let i = 0; i < chars.length;) { let n = 1; while (chars[i + n] === chars[i]) n++; s += chars[i] + (n > 1 ? n : ''); i += n; } return s; };

// ---------- document ----------
export const newLayer = (doc, id, name = id) => ({ id, name, opacity: 1, blend: 'source-over', visible: true, canvas: canvas(doc.width, doc.height) });
export function newDoc({ name = say('Untitled'), width = 1200, height = 900, background = '#ffffff', pixel = width <= 256 && height <= 256 } = {}) {
  const doc = { name, width, height, pixel, layers: [], active: 'background', selection: null, reference: null };
  const l = newLayer(doc, 'background', say('Background')); doc.layers.push(l);
  if (background) { const c = ctxOf(l.canvas); c.fillStyle = background; c.fillRect(0, 0, width, height); }
  return doc;
}
export const layerOf = (doc, id = doc.active) => doc.layers.find((l) => l.id === id);
// Copy-on-write history: the past keeps the old canvases, and only the touched layer is copied.
export const snapshot = ({ width, height, pixel, layers, active }) => ({ width, height, pixel, active, layers: layers.map((l) => ({ ...l })) });
let touched = new Set();
export const beginEdit = () => { touched = new Set(); };
export function touch(l) { if (!touched.has(l)) { touched.add(l); l.canvas = copy(l.canvas); } return ctxOf(l.canvas); }

let tmp; // scratch canvas the size of the document
const scratch = (doc) => { if (tmp?.width !== doc.width || tmp?.height !== doc.height) tmp = canvas(doc.width, doc.height); const c = ctxOf(tmp); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, doc.width, doc.height); return c; };
// The stroke in progress lives outside the layer until it ends: opacity, mask and blending apply to it as a whole.
function mergeLive(target, doc, live, l) {
  let src = live.canvas;
  if (live.lock || live.mask) {
    const c = scratch(doc); c.drawImage(src, 0, 0); c.globalCompositeOperation = 'destination-in';
    if (live.lock) c.drawImage(l.canvas, 0, 0);
    if (live.mask) c.drawImage(layerOf(doc, live.mask).canvas, 0, 0);
    src = c.canvas;
  }
  target.save(); target.globalAlpha = live.opacity; target.globalCompositeOperation = live.erase ? 'destination-out' : live.blend; target.drawImage(src, 0, 0); target.restore();
}
let mix;
export function compose(doc, out) {
  out.save(); out.setTransform(1, 0, 0, 1, 0, 0); out.clearRect(0, 0, doc.width, doc.height);
  for (const l of doc.layers) {
    if (!l.visible || !l.opacity) continue;
    let src = l.canvas;
    if (doc.live?.layer === l) {
      if (mix?.width !== doc.width || mix?.height !== doc.height) mix = canvas(doc.width, doc.height);
      const m = ctxOf(mix); m.clearRect(0, 0, doc.width, doc.height); m.drawImage(src, 0, 0); mergeLive(m, doc, doc.live, l); src = mix;
    }
    out.globalAlpha = l.opacity; out.globalCompositeOperation = l.blend; out.drawImage(src, 0, 0);
  }
  out.restore();
}
let liveCanvas;
export function startLive(doc, l, { opacity = 1, blend = 'source-over', erase = false, lock = false, mask, clip } = {}) {
  if (liveCanvas?.width !== doc.width || liveCanvas?.height !== doc.height) liveCanvas = canvas(doc.width, doc.height);
  const c = ctxOf(liveCanvas); c.reset();
  const region = clip === 'selection' ? doc.selection?.d : clip;
  if (region) c.clip(new Path2D(region));
  doc.live = { layer: l, canvas: liveCanvas, opacity, blend, erase, lock, mask };
  return c;
}
export function endLive(doc) { const { live } = doc; doc.live = null; mergeLive(touch(live.layer), doc, live, live.layer); }

// ---------- brushes ----------
const soft = new Map();
function dab(color, power = 1) { // soft disc ready to stamp
  const key = color + power;
  if (!soft.has(key)) {
    if (soft.size > 60) soft.clear();
    const c = canvas(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64), [r, gr, b] = rgb(color);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(${r},${gr},${b},${Math.cos((i / 8) * Math.PI / 2) ** (2 * power)})`);
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); soft.set(key, c);
  }
  return soft.get(key);
}
export class Stroke {
  constructor(c, { brush = 'brush', color = '#000000', size = 12, seed = 1 }) {
    Object.assign(this, { c, brush, color, size, rnd: random(seed * 7919 + size), left: 0, last: null });
    c.fillStyle = c.strokeStyle = color; c.lineCap = 'round';
    if (brush === 'oil') {
      const [r, g, b] = rgb(color), n = Math.round(clamp(size / 1.6, 7, 90));
      this.hairs = Array.from({ length: n }, (_, i) => { const k = 1 + (this.rnd() - 0.5) * 0.42; return { o: (i + this.rnd()) / n - 0.5, w: (size / n) * (0.8 + this.rnd() * 1.5), c: hex(r * k + 6 * (k - 1), g * k, b * k), load: 0.7 + this.rnd() * 1.6 }; });
    }
  }
  add(x, y, p = 1) {
    if (!this.last) { this.last = [x, y, p]; this.stamp(x, y, p, 0); return; }
    const [x0, y0, p0] = this.last, len = Math.hypot(x - x0, y - y0), ang = Math.atan2(y - y0, x - x0), gap = Math.max(this.brush === 'pixel' ? 0.5 : 0.35, BRUSHES[this.brush].spacing * this.size);
    let d = gap - this.left;
    for (; d <= len; d += gap) { const k = d / len; this.stamp(x0 + (x - x0) * k, y0 + (y - y0) * k, p0 + (p - p0) * k, ang); }
    this.left = len - (d - gap); this.last = [x, y, p];
  }
  stamp(x, y, p, ang) {
    const { c, size, rnd } = this;
    const disc = (r) => { c.beginPath(); c.arc(x, y, Math.max(0.25, r), 0, 7); c.fill(); };
    if (this.brush === 'pixel') { const n = Math.max(1, Math.round(size)), o = (n - 1) / 2; c.fillRect(Math.floor(x - o + (n % 2 ? 0 : 0.5)), Math.floor(y - o + (n % 2 ? 0 : 0.5)), n, n); }
    else if (this.brush === 'pencil') disc((size / 2) * (0.7 + 0.3 * p));
    else if (this.brush === 'ink') disc((size / 2) * p);
    else if (this.brush === 'brush') { const r = (size / 2) * (0.35 + 0.65 * p); c.globalAlpha = 0.3; c.drawImage(dab(this.color), x - r, y - r, r * 2, r * 2); }
    else if (this.brush === 'marker') { c.beginPath(); c.ellipse(x, y, size / 2, size / 6, -0.6, 0, 7); c.fill(); }
    else if (this.brush === 'airbrush') {
      const r = size / 2; c.globalAlpha = 0.14 * p; c.drawImage(dab(this.color, 1.6), x - r, y - r, r * 2, r * 2); c.globalAlpha = 0.22 * p;
      for (let i = 0; i < 3 + size / 14; i++) { const a = rnd() * 7, q = r * rnd() ** 0.8; c.fillRect(x + Math.cos(a) * q, y + Math.sin(a) * q, 1, 1); }
    } else if (this.brush === 'charcoal') {
      for (let i = 0; i < 6 + size * 1.8; i++) { const a = rnd() * 7, q = (size / 2) * p * Math.sqrt(rnd()), s = 0.6 + rnd() * (1.4 + size / 40); c.globalAlpha = (0.2 + rnd() * 0.5) * (1 - (q / size) * 1.1); c.fillRect(x + Math.cos(a) * q, y + Math.sin(a) * q, s, s); }
    } else {
      this.ang = this.ang === undefined ? ang : this.ang + Math.atan2(Math.sin(ang - this.ang), Math.cos(ang - this.ang)) * 0.35; // the bristles turn with a delay
      const nx = -Math.sin(this.ang), ny = Math.cos(this.ang), run = (this.run = (this.run || 0) + 1);
      for (const h of this.hairs) {
        const hx = x + nx * h.o * size * p, hy = y + ny * h.o * size * p;
        if (h.x !== undefined && run * 0.007 < h.load) { c.strokeStyle = h.c; c.lineWidth = Math.max(0.6, h.w * p); c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(hx, hy); c.stroke(); }
        h.x = hx; h.y = hy;
      }
    }
    c.globalAlpha = 1;
  }
}
// Spaced points become a smooth curve (Catmull-Rom), with pressure and tapered ends.
export function curve(pts, { smooth = true, taper = 0, step = 3 } = {}) {
  const out = [], P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), n = smooth ? Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)) : 1;
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1), (b[2] ?? 1) + ((c[2] ?? 1) - (b[2] ?? 1)) * t]);
    }
  }
  out.push([...P(pts.length - 1).slice(0, 2), P(pts.length - 1)[2] ?? 1]);
  if (taper && out.length > 2) { const [a, b] = Array.isArray(taper) ? taper : [taper, taper]; out.forEach((q, i) => { const t = i / (out.length - 1); q[2] *= clamp(Math.min(a ? t / a : 1, b ? (1 - t) / b : 1), 0.05, 1); }); }
  return out;
}
let ruler;
function trail(d, step) { // SVG path → lists of points, one per subpath
  ruler ??= document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const abs = []; let whole = '';
  for (const part of d.match(/[Mm][^Mm]*/g) || []) { // a relative "m" depends on what came before; measure along the whole path
    ruler.setAttribute('d', whole); const from = whole ? ruler.getTotalLength() : 0; whole += part;
    ruler.setAttribute('d', whole); const to = ruler.getTotalLength(), n = Math.max(1, Math.ceil((to - from) / step)), line = [];
    for (let i = 0; i <= n; i++) { const q = ruler.getPointAtLength(from + ((to - from) * i) / n + (i ? 0 : 1e-3)); line.push([q.x, q.y, 1]); }
    abs.push(line);
  }
  return abs;
}
const pairs = (p) => (typeof p[0] === 'number' ? Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]]) : p);

// ---------- ink: a color or a gradient in canvas coordinates ----------
function ink(c, f) {
  if (typeof f === 'string') return f;
  const g = f.type === 'radial' ? c.createRadialGradient(...f.at, f.r0 || 0, ...(f.focus || f.at), f.r) : c.createLinearGradient(...f.from, ...f.to);
  for (const [t, col] of f.stops) g.addColorStop(t, col);
  return g;
}
export const shapeD = ({ op, x, y, width: w, height: h, radius = 0, points, x2, y2 }) => {
  if (op === 'ellipse') return `M${x - w / 2} ${y}a${w / 2} ${h / 2} 0 1 0 ${w} 0a${w / 2} ${h / 2} 0 1 0 ${-w} 0Z`;
  if (op === 'line') return `M${x} ${y}L${x2} ${y2}`;
  if (op === 'polygon') return `M${pairs(points).map((p) => p.join(' ')).join('L')}Z`;
  const r = Math.min(radius, w / 2, h / 2);
  return r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`;
};

// Paint bucket: fills the contiguous area of similar color. Reads from `from` and writes to c.
export function flood(c, from, x, y, color, tolerance = 24) {
  const { width: w, height: h } = from; x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const src = from.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, seen = new Uint8Array(w * h), o = (y * w + x) * 4, t = [src[o], src[o + 1], src[o + 2], src[o + 3]], lim = tolerance * 4;
  const same = (i) => !seen[i] && Math.abs(src[i * 4] - t[0]) + Math.abs(src[i * 4 + 1] - t[1]) + Math.abs(src[i * 4 + 2] - t[2]) + Math.abs(src[i * 4 + 3] - t[3]) <= lim;
  const stack = [y * w + x], img = new ImageData(w, h), col = rgb(color);
  while (stack.length) {
    let i = stack.pop(); if (!same(i)) continue;
    const row = Math.floor(i / w) * w; while (i > row && same(i - 1)) i--;
    for (let up = false, down = false; i < row + w && same(i); i++) {
      seen[i] = 1; img.data.set(col, i * 4);
      const u = i >= w && same(i - w), d = i < w * (h - 1) && same(i + w);
      if (u && !up) stack.push(i - w); if (d && !down) stack.push(i + w); up = u; down = d;
    }
  }
  const layer = canvas(w, h); layer.getContext('2d').putImageData(img, 0, 0); c.drawImage(layer, 0, 0); // drawImage respects the clip
}

export function applyFilter(src, f) {
  const { width: w, height: h } = src, out = canvas(w, h), c = ctxOf(out), css = [];
  for (const [k, fn] of [['brightness', 'brightness'], ['contrast', 'contrast'], ['saturate', 'saturate'], ['grayscale', 'grayscale'], ['sepia', 'sepia'], ['invert', 'invert']]) if (f[k] !== undefined) css.push(`${fn}(${f[k]})`);
  if (f.hue) css.push(`hue-rotate(${f.hue}deg)`); if (f.blur) css.push(`blur(${f.blur}px)`);
  if (f.pixelate > 1) { const sw = Math.max(1, Math.round(w / f.pixelate)), sh = Math.max(1, Math.round(h / f.pixelate)), s = shrink(src, sw, sh); c.imageSmoothingEnabled = false; c.filter = css.join(' ') || 'none'; c.drawImage(s, 0, 0, w, h); }
  else { c.filter = css.join(' ') || 'none'; c.drawImage(src, 0, 0); }
  c.filter = 'none';
  if (f.posterize || f.noise) {
    const im = c.getImageData(0, 0, w, h), d = im.data, n = Math.max(2, f.posterize || 0) - 1, rnd = random(7);
    for (let i = 0; i < d.length; i += 4) { const g = f.noise ? (rnd() - 0.5) * 255 * f.noise : 0; for (let k = 0; k < 3; k++) { let v = d[i + k] + g; if (f.posterize) v = (Math.round((clamp(v, 0, 255) / 255) * n) / n) * 255; d[i + k] = v; } }
    c.putImageData(im, 0, 0);
  }
  return out;
}
// Exact average of the area of each final pixel. The browser's own downscaling mixes neighboring blocks and blurs pixel art.
export function boxAverage({ data, width: sw, height: sh }, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * sw) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / w)), y0 = Math.floor((y * sh) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / h));
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * sw + i) * 4, k = data[o + 3]; r += data[o] * k; g += data[o + 1] * k; b += data[o + 2] * k; a += k; }
    if (a) out.set([r / a, g / a, b / a, a / ((x1 - x0) * (y1 - y0))], (y * w + x) * 4);
  }
  return out;
}
export function shrink(src, w, h, crop = [0, 0, src.width, src.height]) {
  const c = canvas(Math.max(1, Math.round(crop[2])), Math.max(1, Math.round(crop[3]))), x = ctxOf(c), n = canvas(w, h);
  x.drawImage(src, ...crop, 0, 0, c.width, c.height);
  if (w === c.width && h === c.height) return c;
  if (w > c.width || h > c.height) { ctxOf(n).drawImage(c, 0, 0, w, h); return n; }
  ctxOf(n).putImageData(new ImageData(boxAverage(x.getImageData(0, 0, c.width, c.height), w, h), w, h), 0, 0);
  return n;
}
// Reads an image as a grid of colors. Used by paint_read and the trace operation.
export function readGrid(src, { cols, rows, crop, palette, colors = 16, dither, tone, adjust }) {
  let s = shrink(src, cols, rows, crop);
  if (adjust) s = applyFilter(s, adjust);
  const img = ctxOf(s).getImageData(0, 0, cols, rows), pal = palette || makePalette(img, colors);
  return { palette: pal, index: quantize(img, pal, { dither, tone }), cols, rows };
}

// ---------- operations ----------
const num = (v) => Number.isFinite(v), str = (v) => typeof v === 'string' && v !== '';
const box = ['x', 'y', 'width', 'height'];
const OPS = {
  stroke: [['color'], [], (o) => (o.points || o.lines || o.d ? null : say('give points, lines or d'))],
  smudge: [[], [], (o) => (o.points || o.d ? null : say('give points or d'))],
  path: [[], [], (o) => (str(o.d) ? null : say('give d'))], rect: [[], box], ellipse: [[], box], line: [[], ['x', 'y', 'x2', 'y2']], polygon: [[], [], (o) => (Array.isArray(o.points) ? null : say('give points'))],
  fill: [[], [], (o) => (o.fill ? null : say('give fill'))], bucket: [['color'], ['x', 'y']],
  text: [['color'], ['x', 'y', 'size'], (o) => (str(o.text) ? null : say('give text'))],
  pixels: [[], ['x', 'y'], (o) => (!Array.isArray(o.rows) ? say('give rows') : !o.palette || typeof o.palette !== 'object' ? say('give palette') : Object.entries(o.palette).find(([k, c]) => [...k].length !== 1 || /[\d. ]/.test(k) || !isColor(c)) ? say('palette is {"a":"#rrggbb"}: a 1-character key, not a number, dot or space') : [...new Set(o.rows.flatMap(unpack))].filter((k) => k !== '.' && k !== ' ' && !o.palette[k]).map((k) => say`"${k}" is not in the palette`).join('; '))],
  trace: [[], [], (o) => (!num(o.cols) || o.cols < 2 || o.cols > 1024 ? say('cols goes from 2 to 1024') : o.palette && !(Array.isArray(o.palette) && o.palette.every(isColor)) ? say('palette is a list of colors') : o.palette?.length > 64 || o.colors > 64 ? say('64 colors at most') : null)],
  image: [[], [], (o) => (str(o.src) ? null : say('give src (or "reference")'))],
  filter: [[], [], (o) => (Object.keys(FILTERS).some((k) => num(o[k])) ? null : say`give at least one: ${Object.keys(FILTERS).join(', ')}`)],
  transform: [[], []], clear: [[], []],
  layer: [[], [], (o) => (str(o.id) ? null : say('give id'))], duplicate_layer: [[], [], (o) => (str(o.id) && str(o.to) ? null : say('give id and to'))], merge_layer: [[], [], (o) => (str(o.id) ? null : say('give id'))], delete_layer: [[], [], (o) => (str(o.id) ? null : say('give id'))],
  canvas: [[], ['width', 'height']],
};
const badInk = (f) => (typeof f === 'string' ? !isColor(f) : !f || !Array.isArray(f.stops) || !f.stops.every((s) => num(s?.[0]) && s[0] >= 0 && s[0] <= 1 && isColor(s[1])) || (f.type === 'radial' ? !(Array.isArray(f.at) && f.at.every(num) && f.r > 0) : !(Array.isArray(f.from) && Array.isArray(f.to) && [...f.from, ...f.to].every(num))));
export function check(doc, ops) {
  const errors = [], ids = new Set(doc.layers.map((l) => l.id));
  ops.forEach((o, i) => {
    const at = say`operation ${i} (${o?.op})`, spec = OPS[o?.op], bad = (m) => errors.push(`${at}: ${m}`);
    if (!spec) return bad(say`does not exist; use ${Object.keys(OPS).join(', ')}`);
    const [colors, nums, extra] = spec;
    for (const k of colors) if (!isColor(o[k])) bad(say`${k} must be "#rrggbb"`);
    for (const k of nums) if (!num(o[k])) bad(say`${k} must be a number`);
    for (const k of ['fill', 'stroke']) if (o[k] && badInk(o[k])) bad(say`${k} must be "#rrggbb" or a gradient {type:"linear",from:[x,y],to:[x,y],stops} / {type:"radial",at:[x,y],r,stops}`);
    if (o.op === 'stroke' && o.brush && !BRUSHES[o.brush]) bad(say`brush "${o.brush}" does not exist (${Object.keys(BRUSHES).join(', ')})`);
    if (o.blend && !BLENDS[o.blend]) bad(say`blend "${o.blend}" does not exist (${Object.keys(BLENDS).join(', ')})`);
    if (o.size !== undefined && !(o.size > 0 && o.size <= 2000)) bad(say('size goes from 0 to 2000'));
    if (['rect', 'ellipse'].includes(o.op) && !(o.width > 0 && o.height > 0)) bad(say('width and height must be greater than 0'));
    const lines = o.op === 'polygon' || !o.points && !o.lines ? [] : o.lines || [o.points];
    if (lines.some((l) => !Array.isArray(l) || !l.length || (typeof l[0] === 'number' ? l.length % 2 || !l.every(num) : !l.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]))))) bad(say('points are [x,y,x,y,...] or [[x,y,pressure],...]'));
    if (o.op === 'canvas' && !(o.width >= 1 && o.height >= 1 && o.width <= MAX && o.height <= MAX)) bad(say`the size goes from 1 to ${MAX}`);
    if (o.op === 'trace' && !doc.reference) bad(say('there is no reference image: use paint_reference or ask the person to load one on the page'));
    if (o.op === 'image' && o.src === 'reference' && !doc.reference) bad(say('there is no reference image'));
    const m = extra?.(o); if (m) bad(m);
    if (o.op === 'layer') ids.add(o.id);
    else if (/_layer$/.test(o.op)) { if (!ids.has(o.id)) bad(say`layer "${o.id}" does not exist`); if (o.to) ids.add(o.to); if (o.op !== 'duplicate_layer') ids.delete(o.id); if (!ids.size) bad(say('the drawing needs at least one layer')); }
    else for (const k of ['layer', 'mask']) if (o[k] && !ids.has(o[k])) bad(say`layer "${o[k]}" does not exist; create it first with {op:"layer", id:"${o[k]}"}`);
  });
  return errors;
}

export function placeLayer(doc, l, index) { doc.layers = doc.layers.filter((k) => k !== l); doc.layers.splice(clamp(index, 0, doc.layers.length), 0, l); }
// Returns the operation's steps. o.image arrives already loaded for image/trace.
export function steps(doc, o) {
  const l = layerOf(doc, o.layer) || layerOf(doc), W = doc.width, H = doc.height, at = (x, y) => { doc.tip = [x, y]; };
  const live = (paint) => [() => paint(startLive(doc, l, o)), () => endLive(doc)];
  switch (o.op) {
    case 'stroke': {
      const size = o.size || (doc.pixel ? 1 : 12), brush = o.brush || (doc.pixel ? 'pixel' : 'brush'), gap = Math.max(1, Math.min(4, size / 3));
      const lines = o.d ? trail(o.d, gap) : (o.lines || [o.points]).map(pairs), taper = o.taper ?? (brush === 'ink' ? 0.25 : 0);
      let c; const out = [() => { c = startLive(doc, l, o); }];
      lines.forEach((pts, i) => { let s; const line = curve(pts, { smooth: o.smooth !== false && !o.d, taper, step: gap }); line.forEach((p) => out.push(() => { s ??= new Stroke(c, { brush, color: o.color, size, seed: (o.seed || 1) + i }); s.add(...p); at(p[0], p[1]); })); });
      return [...out, () => endLive(doc)];
    }
    case 'smudge': {
      const size = o.size || 30, r = size / 2, k = o.strength ?? 0.6, pts = o.d ? trail(o.d, Math.max(1, size / 10)).flat() : curve(pairs(o.points), { step: Math.max(1, size / 10) }), s = new Smudge(size, k);
      return pts.map((p) => () => { s.add(touch(l), p[0], p[1]); at(p[0], p[1] + r * 0); });
    }
    case 'path': case 'rect': case 'ellipse': case 'line': case 'polygon': return live((c) => {
      const p = new Path2D(o.op === 'path' ? o.d : shapeD(o));
      if (o.op === 'path') { c.translate(o.x || 0, o.y || 0); c.scale(o.scale || 1, o.scale || 1); }
      if (o.blur) c.filter = `blur(${o.blur}px)`;
      if (o.fill || !o.stroke) { c.fillStyle = ink(c, o.fill || o.color || '#000000'); if (o.op !== 'line') c.fill(p, o.rule || 'nonzero'); }
      if (o.stroke || o.op === 'line') { c.strokeStyle = ink(c, o.stroke || o.color || '#000000'); c.lineWidth = o.strokeWidth || 2; c.lineJoin = c.lineCap = o.cap || 'round'; c.stroke(p); }
      if (num(o.x)) at(o.x, o.y);
    });
    case 'fill': return live((c) => { c.fillStyle = ink(c, o.fill); c.fillRect(0, 0, W, H); });
    case 'bucket': return live((c) => { let from = l.canvas; if (o.all) { from = canvas(W, H); const f = ctxOf(from), keep = doc.live; doc.live = null; compose(doc, f); doc.live = keep; } flood(c, from, o.x, o.y, o.color, o.tolerance); at(o.x, o.y); });
    case 'text': return live((c) => {
      c.translate(o.x, o.y); c.rotate(((o.rotation || 0) * Math.PI) / 180);
      c.font = `${o.italic ? 'italic ' : ''}${o.weight || 600} ${o.size}px "${o.font || 'Archivo'}", sans-serif`; c.textAlign = o.align || 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = o.color;
      o.text.split('\n').forEach((t, i) => c.fillText(t, 0, i * o.size * (o.lineHeight || 1.15))); at(o.x, o.y);
    });
    case 'pixels': {
      const k = o.scale || 1; let c;
      return [() => { c = startLive(doc, l, o); }, ...o.rows.map((row, j) => () => {
        const cells = unpack(row);
        for (let i = 0; i < cells.length;) { let n = 1; while (cells[i + n] === cells[i]) n++; const col = o.palette[cells[i]]; if (col) { c.fillStyle = col; c.fillRect(o.x + i * k, o.y + j * k, n * k, k); } i += n; }
        at(o.x + cells.length * k, o.y + j * k);
      }), () => endLive(doc)];
    }
    case 'trace': {
      const x = o.x || 0, y = o.y || 0, w = o.width || W - x, h = o.height || H - y, R = o.image, rows = clamp(Math.round((o.cols * h) / w), 1, 1024), k = Math.max(w / R.width, h / R.height); // covers the area without distortion
      const g = readGrid(R, { ...o, rows, crop: o.crop || [(R.width - w / k) / 2, (R.height - h / k) / 2, w / k, h / k] }); let c;
      doc.traced = g.palette;
      return [() => { c = startLive(doc, l, o); }, ...Array.from({ length: rows }, (_, j) => () => {
        const y0 = Math.round(y + (j * h) / rows), y1 = Math.round(y + ((j + 1) * h) / rows);
        for (let i = 0; i < g.cols;) { const v = g.index[j * g.cols + i]; let n = 1; while (i + n < g.cols && g.index[j * g.cols + i + n] === v) n++; if (v !== 255) { const x0 = Math.round(x + (i * w) / g.cols); c.fillStyle = g.palette[v]; c.fillRect(x0, y0, Math.round(x + ((i + n) * w) / g.cols) - x0, y1 - y0); } i += n; }
        at(x + w * ((j % 2) ? 0.2 : 0.8), y1);
      }), () => endLive(doc)];
    }
    case 'image': return live((c) => {
      const R = o.image, w = o.width || (o.height ? (o.height * R.width) / R.height : Math.min(W, R.width)), h = o.height || (w * R.height) / R.width, x = o.x ?? (W - w) / 2, y = o.y ?? (H - h) / 2;
      if (doc.pixel) c.imageSmoothingEnabled = false;
      if (o.width && o.height && o.fit !== 'fill') { const k = Math.max(w / R.width, h / R.height); c.drawImage(R, (R.width - w / k) / 2, (R.height - h / k) / 2, w / k, h / k, x, y, w, h); } else c.drawImage(R, x, y, w, h);
    });
    case 'filter': return [() => {
      const done = applyFilter(l.canvas, o), c = touch(l), region = o.clip === 'selection' ? doc.selection?.d : o.clip;
      c.save(); if (region) c.clip(new Path2D(region)); c.clearRect(0, 0, W, H); c.drawImage(done, 0, 0); c.restore();
    }];
    case 'transform': return [() => {
      const src = copy(l.canvas), c = touch(l), cx = o.cx ?? W / 2, cy = o.cy ?? H / 2;
      c.save(); c.clearRect(0, 0, W, H); if (doc.pixel) c.imageSmoothingEnabled = false;
      c.translate(cx + (o.x || 0), cy + (o.y || 0)); c.rotate(((o.rotation || 0) * Math.PI) / 180); c.scale((o.scale || 1) * (o.flipX ? -1 : 1), (o.scale || 1) * (o.flipY ? -1 : 1)); c.drawImage(src, -cx, -cy); c.restore();
    }];
    case 'clear': return [() => { const c = touch(l), region = o.clip === 'selection' ? doc.selection?.d : o.clip; c.save(); if (region) c.clip(new Path2D(region)); c.clearRect(0, 0, W, H); c.restore(); }];
    case 'layer': return [() => {
      let t = layerOf(doc, o.id); const fresh = !t;
      if (fresh) { t = newLayer(doc, o.id, o.name); placeLayer(doc, t, doc.layers.indexOf(layerOf(doc)) + 1); }
      for (const k of ['name', 'opacity', 'blend', 'visible']) if (o[k] !== undefined) t[k] = o[k];
      if (num(o.index)) placeLayer(doc, t, o.index);
      if (fresh || o.active) doc.active = o.id;
    }];
    case 'duplicate_layer': return [() => { const s = layerOf(doc, o.id); placeLayer(doc, { ...s, id: o.to, name: o.name || say`${s.name} copy`, canvas: copy(s.canvas) }, doc.layers.indexOf(s) + 1); doc.active = o.to; }];
    case 'merge_layer': return [() => {
      const s = layerOf(doc, o.id), below = doc.layers[doc.layers.indexOf(s) - 1]; if (!below) return;
      const c = touch(below); c.save(); c.globalAlpha = s.opacity; c.globalCompositeOperation = s.blend; if (s.visible) c.drawImage(s.canvas, 0, 0); c.restore();
      doc.layers = doc.layers.filter((k) => k !== s); doc.active = below.id;
    }];
    case 'delete_layer': return [() => { const i = doc.layers.findIndex((k) => k.id === o.id); doc.layers = doc.layers.filter((_, j) => j !== i); if (!layerOf(doc)) doc.active = doc.layers[Math.max(0, i - 1)].id; }];
    case 'canvas': return [() => { // changes the canvas size; with scale, resizes the drawing too
      const w = Math.round(o.width), h = Math.round(o.height);
      for (const t of doc.layers) { if (o.scale) { const n = canvas(w, h), c = ctxOf(n); c.imageSmoothingEnabled = !doc.pixel; c.imageSmoothingQuality = 'high'; c.drawImage(t.canvas, 0, 0, w, h); t.canvas = n; } else t.canvas = copy(t.canvas, w, h, -(o.x || 0), -(o.y || 0)); }
      doc.width = w; doc.height = h; doc.selection = null;
    }];
  }
}
export class Smudge { // drags the paint already on the layer
  constructor(size, strength) { this.size = Math.ceil(size); this.k = strength; this.c = canvas(this.size, this.size); }
  add(ctx, x, y) {
    const n = this.size, r = n / 2, c = ctxOf(this.c), gap = Math.max(1, n / 10);
    const pick = (a, b) => { c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, n, n); c.drawImage(ctx.canvas, a - r, b - r, n, n, 0, 0, n, n); c.globalCompositeOperation = 'destination-in'; c.drawImage(dab('#000000', 0.7), 0, 0, n, n); };
    if (!this.last) { this.last = [x, y]; return pick(x, y); }
    const [x0, y0] = this.last, len = Math.hypot(x - x0, y - y0); if (len < gap) return;
    for (let d = gap; d <= len; d += gap) { const a = x0 + ((x - x0) * d) / len, b = y0 + ((y - y0) * d) / len; ctx.globalAlpha = this.k; ctx.drawImage(this.c, a - r, b - r); ctx.globalAlpha = 1; pick(a, b); }
    this.last = [x, y];
  }
}
