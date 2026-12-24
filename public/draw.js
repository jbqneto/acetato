// Estado e interface da aba Desenho. A pessoa e o agente pintam no mesmo desenho, com o mesmo desfazer.
import { say } from './i18n.js';
import * as P from './paint.js';
import * as store from './store.js';
import { loadFont, loadImage, setResolver } from './engine.js';
import { link } from './connect.js';
import * as self from './draw.js';

const $ = (q) => document.querySelector(q);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
const KIND = 'drawings', stage = $('#stage'), view = $('#view').getContext('2d'), over = $('#over').getContext('2d');
export const AGENT = 'agente';
export const state = { doc: P.newDoc(), undo: [], redo: [], busy: false };
const ui = { tool: 'brush', zoom: 1, fg: '#22262a', bg: '#f4efe4', size: { brush: 14, eraser: 30, smudge: 40, shape: 6 }, opacity: 1, mouse: null };
let dirty = false, saveTimer, drag = null, version = 0, isNew = true;

// ---------- edição e histórico ----------
function restore(s) { const { doc } = state; Object.assign(doc, { width: s.width, height: s.height, pixel: s.pixel, active: s.active, layers: s.layers.map((l) => ({ ...l })), live: null, tip: null }); }
function remember(before) {
  state.undo.push(before); state.redo = [];
  const keep = Math.max(6, Math.min(80, Math.floor(5e8 / (state.doc.width * state.doc.height * 4)))); // cada passo guarda ao menos uma camada na memória
  if (state.undo.length > keep) state.undo.shift();
}
function changed(label, by) {
  dirty = true; isNew = false; version++;
  clearTimeout(saveTimer); saveTimer = setTimeout(() => save().catch((e) => toast(say`Não salvou: ${e.message}`)), 900);
  if (label) $('#activity').replaceChildren(...(by === AGENT ? [el('b', { textContent: say('Agente ') })] : []), label);
  refresh();
}
function edit(label, fn, by) { if (state.busy) return; const before = P.snapshot(state.doc); P.beginEdit(); fn(state.doc); remember(before); changed(label, by); }
export function timeTravel(from, to, label, by) {
  if (state.busy || drag || !state[from].length) return false;
  const { width, height } = state.doc;
  state[to].push(P.snapshot(state.doc)); restore(state[from].pop());
  if (width !== state.doc.width || height !== state.doc.height) { state.doc.selection = null; fit(); }
  changed(label, by); return true;
}

export async function loadPicture(src) { // devolve um canvas legível, limitado a 2000 px
  const { img, ready } = loadImage(src), bad = await ready;
  if (bad) throw new Error(say`${bad}. Se for de outro site, ele precisa permitir o uso (CORS); outra saída é a pessoa soltar o arquivo em "Referência"`);
  const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000, k = Math.min(1, 2000 / Math.max(w, h));
  return P.shrink(img, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), [0, 0, w, h]);
}
const frame = () => (document.hidden ? null : Promise.race([new Promise(requestAnimationFrame), new Promise((r) => setTimeout(r, 60))]));
// Executa operações em fila. Com a página visível, mostra cada traço nascendo; tudo ou nada, num passo só de desfazer.
let queue = Promise.resolve();
export const run = (ops, label, opts) => { const job = queue.then(() => perform(ops, label, opts)); queue = job.catch(() => {}); return job; };
async function perform(ops, label, { by = '', instant = false } = {}) {
  const { doc } = state, errors = P.check(doc, ops);
  if (errors.length) throw new Error(errors.join('\n'));
  while (drag) await new Promise((r) => setTimeout(r, 50));
  const ready = await Promise.all(ops.map(async (o) => {
    if (o.op === 'image') return { ...o, image: o.src === 'reference' ? doc.reference : await loadPicture(o.src) };
    if (o.op === 'text') { await loadFont({ font: o.font || 'Archivo', weight: o.weight || 600, italic: o.italic }); await document.fonts.load(`${o.italic ? 'italic ' : ''}${o.weight || 600} 40px "${o.font || 'Archivo'}"`, o.text).catch(() => {}); }
    return o.op === 'trace' ? { ...o, image: doc.reference } : o;
  }));
  const before = P.snapshot(doc), size = `${doc.width}x${doc.height}`, budget = Math.min(1600, 7000 / ops.length); // o WebMCP corta chamadas em 30 s
  P.beginEdit(); state.busy = true; document.body.classList.toggle('agent', by === AGENT);
  if (by === AGENT) $('#activity').replaceChildren(el('b', { textContent: say('Agente ') }), say('pintando'));
  let last = performance.now(), due = last; // due: hora em que a operação atual deveria começar; atrasou, ela alcança sem esperar
  try {
    for (const o of ready) {
      const list = P.steps(doc, o), time = Math.min(budget, list.length * 12);
      for (let i = 0; i < list.length;) {
        list[i++]();
        const now = performance.now();
        if (instant || document.hidden || (now >= due + (time * i) / list.length && now - last < 40)) continue;
        if (`${doc.width}x${doc.height}` !== size) fit();
        draw(); await frame(); last = performance.now();
      }
      due += time;
    }
    remember(before);
  } catch (e) { restore(before); throw e; } finally { state.busy = false; doc.live = null; doc.tip = null; document.body.classList.remove('agent'); }
  if (`${doc.width}x${doc.height}` !== size) fit();
  changed(label, by);
}
const act = (label, ...ops) => run(ops, label, { instant: true }).catch((e) => toast(e.message));

// ---------- desenhos ----------
export const projects = () => store.listProjects(KIND);
const pngs = new WeakMap(); // o canvas de uma camada é trocado a cada edição: o mesmo objeto tem sempre os mesmos pixels
const png = (c) => { if (!pngs.has(c)) pngs.set(c, new Promise((ok) => c.toBlob((b) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }))); return pngs.get(c); };
export async function save() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  if (state.busy || drag) { saveTimer = setTimeout(() => save().catch((e) => toast(say`Não salvou: ${e.message}`)), 500); return; }
  const { doc } = state; dirty = false;
  try {
    const { name, width, height, pixel, active } = doc, ref = doc.reference;
    const layers = await Promise.all(doc.layers.map(async ({ canvas, ...l }) => ({ ...l, png: await png(canvas) })));
    await store.putProject(name, JSON.stringify({ name, width, height, pixel, active, layers, reference: ref ? await png(ref) : null }), KIND);
  } catch (e) { dirty = true; throw e; }
  listAll();
}
export async function leave() { await queue; await save(); }
async function listAll() {
  const names = (await projects()).map((p) => p.name), now = state.doc.name;
  if (!names.includes(now)) names.unshift(now);
  $('#project').replaceChildren(...names.map((n) => new Option(n, n, false, n === now)), el('hr'), new Option(say('Novo desenho'), '\0new'));
}
function show(doc) { Object.assign(state, { doc, undo: [], redo: [] }); refresh(); fit(); listAll(); }
const decode = async (url, w, h) => { const img = new Image(); img.src = url; await img.decode(); const c = P.canvas(w || img.naturalWidth, h || img.naturalHeight); c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0); return c; };
export async function openProject(name) {
  await leave();
  const d = await store.getProject(name, KIND);
  if (!d?.layers) throw new Error(say`desenho "${name}" não existe`);
  const layers = await Promise.all(d.layers.map(async ({ png: url, ...l }) => ({ ...l, canvas: await decode(url, d.width, d.height) })));
  isNew = false;
  show({ ...d, layers, selection: null, reference: d.reference ? await decode(d.reference) : null });
}
export async function newProject(settings) {
  const { width = 1200, height = 900 } = settings;
  if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= P.MAX)) throw new Error(say`largura e altura são inteiros de 1 a ${P.MAX}`);
  if (settings.background && !P.isColor(settings.background)) throw new Error('background deve ser "#rrggbb" ou null');
  const keep = isNew ? state.doc.reference : null; // a pessoa pode ter solto a referência antes de o desenho existir
  await leave();
  const doc = P.newDoc({ ...settings, width, height, name: await store.freeName(settings.name || say('Sem título'), KIND) });
  doc.reference = keep;
  show(doc); isNew = false; dirty = true; await save();
}
export function setReference(c, by) { state.doc.reference = c; changed(c ? say('Referência carregada') : say('Referência retirada'), by); }

// ---------- quadro ----------
function setZoom(z, at) { // mantém no lugar o ponto sob o cursor
  const { doc } = state, r0 = $('#frame').getBoundingClientRect(), s = stage.getBoundingClientRect();
  at ??= { clientX: s.left + s.width / 2, clientY: s.top + s.height / 2 };
  const px = (at.clientX - r0.left) / ui.zoom, py = (at.clientY - r0.top) / ui.zoom;
  ui.zoom = Math.max(1 / 32, Math.min(64, z));
  $('#frame').style.cssText = `width:${doc.width * ui.zoom}px;height:${doc.height * ui.zoom}px`;
  $('#frame').classList.toggle('crisp', doc.pixel || ui.zoom >= 3);
  const r1 = $('#frame').getBoundingClientRect();
  stage.scrollLeft += r1.left + px * ui.zoom - at.clientX; stage.scrollTop += r1.top + py * ui.zoom - at.clientY;
  $('#zoom').value = Math.log2(ui.zoom); $('#z-val').textContent = `${Math.round(ui.zoom * 100)}%`;
  overlay();
}
function fit() {
  const { doc } = state, c = view.canvas;
  if (c.width !== doc.width || c.height !== doc.height) { c.width = doc.width; c.height = doc.height; }
  setZoom(Math.min(doc.pixel ? 64 : 1.5, (stage.clientWidth - 50) / doc.width, (stage.clientHeight - 50) / doc.height)); draw();
}
export function draw() { P.compose(state.doc, view); overlay(); }
let ants = 0;
function overlay() {
  const { doc } = state, s = stage.getBoundingClientRect(), f = $('#frame').getBoundingClientRect(), k = devicePixelRatio || 1, c = over.canvas, z = ui.zoom;
  const w = Math.round(stage.clientWidth * k), h = Math.round(stage.clientHeight * k);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  c.style.cssText = `left:${s.left}px;top:${s.top}px;width:${stage.clientWidth}px;height:${stage.clientHeight}px`;
  over.setTransform(1, 0, 0, 1, 0, 0); over.clearRect(0, 0, w, h); over.setTransform(k, 0, 0, k, (f.left - s.left) * k, (f.top - s.top) * k);
  const two = (path, dash = []) => { over.lineWidth = 1; over.setLineDash([]); over.strokeStyle = '#fbfbfa'; over.stroke(path); over.setLineDash(dash); over.lineDashOffset = -ants; over.strokeStyle = '#22262a'; over.stroke(path); over.setLineDash([]); };
  if (doc.pixel && z >= 10) { over.strokeStyle = '#22262a1f'; over.lineWidth = 1; over.beginPath(); for (let x = 0; x <= doc.width; x++) { over.moveTo(x * z, 0); over.lineTo(x * z, doc.height * z); } for (let y = 0; y <= doc.height; y++) { over.moveTo(0, y * z); over.lineTo(doc.width * z, y * z); } over.stroke(); }
  if (doc.selection) { const p = new Path2D(); p.addPath(new Path2D(doc.selection.d), new DOMMatrix([z, 0, 0, z, 0, 0])); two(p, [5, 5]); }
  if (state.busy && doc.tip) { // cursor do agente
    const [x, y] = [doc.tip[0] * z, doc.tip[1] * z]; over.beginPath(); over.moveTo(x, y); over.lineTo(x + 5, y + 17); over.lineTo(x + 9, y + 10); over.lineTo(x + 17, y + 9); over.closePath(); over.fillStyle = '#cf3a26'; over.strokeStyle = '#fbfbfa'; over.lineWidth = 1.5; over.fill(); over.stroke();
    over.font = '600 12px Archivo, sans-serif'; over.beginPath(); over.roundRect(x + 14, y + 14, 52, 19, 5); over.fill(); over.fillStyle = '#fbfbfa'; over.fillText(say('agente'), x + 21, y + 27.5);
  } else if (ui.mouse && ui.size[ui.tool] && ui.tool !== 'shape') { const r = (ui.size[ui.tool] * z) / 2, p = new Path2D(); if (r > 2) { p.arc(ui.mouse[0] * z, ui.mouse[1] * z, r, 0, 7); two(p); } }
}
setInterval(() => { if (state.doc.selection && !matchMedia('(prefers-reduced-motion: reduce)').matches) { ants = (ants + 1) % 10; overlay(); } }, 90);

// ---------- ferramentas da pessoa ----------
const TOOLS = {
  move: [say('Mover'), 'V', 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'], select: [say('Seleção'), 'M', 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M11 4h2M11 20h2M4 11v2M20 11v2'], lasso: [say('Laço'), 'L', 'M7 16c-3-1-4-3-4-6 0-4 4-6 9-6s9 2 9 6-4 6-9 6c-2 0-3 0-5-1-2 0-3 1-3 3s2 2 3 1 1-2 0-4'],
  brush: [say('Pincel'), 'B', 'M20 4c-5 2-9 6-11 10l3 2c4-2 7-7 8-12zM9 14c-3 0-3 3-5 5 3 1 7 1 8-3'], eraser: [say('Borracha'), 'E', 'M4 15 13 5l7 6-8 9H8zM8 10l7 7M12 20h8'], smudge: [say('Borrar'), 'S', 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 15c0 2 1 3 3 3'],
  bucket: [say('Balde'), 'G', 'M5 12 12 5l7 7-7 7zM9 8 6 5M20 15c1 2 1.500 3 1.500 4a1.500 1.500 0 0 1-3 0c0-1 .5-2 1.500-4z'], gradient: [say('Degradê'), 'D', 'M4 5h16v14H4zM8 5v14M11 5v14M13.500 5v14'], picker: [say('Conta-gotas'), 'I', 'M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M14 8l3-4c2-1 4 1 3 3l-4 3'],
  shape: [say('Formas'), 'U', 'M4 4h10v10H4zM20 15a5 5 0 1 1-10 0 5 5 0 0 1 10 0z'], text: [say('Texto'), 'T', 'M5 7V5h14v2M12 5v14M9 19h6'], hand: [say('Mão'), 'H', 'M8 12V6a1.500 1.500 0 0 1 3 0v5V4.500a1.500 1.500 0 0 1 3 0V11V6a1.500 1.500 0 0 1 3 0v8c0 4-2 6-5 6-4 0-5-2-8-7 1-2 2-1 4 1'], zoom: [say('Zoom'), 'Z', 'M16 16l5 5M18 10.500a7.500 7.500 0 1 1-15 0 7.500 7.500 0 0 1 15 0zM10.500 7.500v6M7.500 10.500h6'],
};
function pick(tool) {
  ui.tool = tool; $('#tool-name').textContent = TOOLS[tool][0];
  for (const b of $('#tools').children) b.setAttribute('aria-pressed', b.dataset.tool === tool);
  for (const n of document.querySelectorAll('[data-for]')) n.hidden = !n.dataset.for.split(' ').includes(tool);
  if (ui.size[tool]) { $('#size').value = ui.size[tool]; $('#size-out').textContent = ui.size[tool]; }
  stage.style.cursor = { hand: 'grab', zoom: 'zoom-in', move: 'move', text: 'text' }[tool] || 'crosshair';
  overlay();
}
const at = (e) => { const r = $('#frame').getBoundingClientRect(); return [(e.clientX - r.left) / ui.zoom, (e.clientY - r.top) / ui.zoom]; };
const setSelection = (pts) => { state.doc.selection = pts ? { points: pts, d: P.shapeD({ op: 'polygon', points: pts }) } : null; overlay(); };
const colorAt = ([x, y]) => { const { doc } = state; x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return null; const d = view.getImageData(x, y, 1, 1).data; return d[3] ? P.hex(d[0], d[1], d[2]) : null; };
function setColor(which, c) { if (!P.isColor(c)) return; ui[which] = c; $(`#${which}`).value = c; if (which === 'fg') $('#hex').value = c; }

stage.onpointerdown = (e) => {
  if (e.target === stage && (e.offsetX > stage.clientWidth || e.offsetY > stage.clientHeight)) return; // barra de rolagem
  if (drag) return;
  const { doc } = state, tool = e.button === 1 ? 'hand' : e.altKey && ['brush', 'bucket', 'shape', 'gradient'].includes(ui.tool) ? 'picker' : ui.tool, p = at(e), color = e.button === 2 ? ui.bg : ui.fg, l = P.layerOf(doc);
  e.preventDefault(); stage.focus({ preventScroll: true });
  if (tool === 'zoom') return setZoom(ui.zoom * (e.button === 2 || e.altKey ? 0.5 : 2), e);
  if (tool === 'hand') drag = { move: (m) => { stage.scrollLeft -= m.movementX; stage.scrollTop -= m.movementY; }, up() {} };
  else if (state.busy) return;
  else if (tool === 'picker') { const go = (m) => { const c = colorAt(at(m)); if (c) setColor(e.button === 2 ? 'bg' : 'fg', c); }; go(e); drag = { move: go, up() {} }; }
  else if (tool === 'select' || tool === 'lasso') {
    const clampP = ([x, y]) => [Math.max(0, Math.min(doc.width, doc.pixel ? Math.round(x) : x)), Math.max(0, Math.min(doc.height, doc.pixel ? Math.round(y) : y))], a = clampP(p), pts = [a];
    setSelection(null);
    drag = { move(m) { const b = clampP(at(m)); if (tool === 'lasso') pts.push(b); setSelection(tool === 'lasso' ? pts : [a, [b[0], a[1]], b, [a[0], b[1]]]); }, up() { const q = doc.selection?.points; if (!q || Math.abs(q[0][0] - q.at(-1)[0]) + Math.abs(q[0][1] - q[Math.floor(q.length / 2)][1]) < 2) setSelection(null); } };
  } else if (!l.visible) return toast(say`A camada "${l.name}" está escondida. Mostre-a para pintar nela.`);
  else if (tool === 'text') { ui.textAt = p; $('#type').returnValue = ''; $('#type').showModal(); return; }
  else if (tool === 'bucket') return act(say('Balde'), { op: 'bucket', layer: l.id, x: p[0], y: p[1], color, tolerance: +$('#tolerance').value, opacity: ui.opacity, clip: 'selection' });
  else {
    const before = P.snapshot(doc), begin = () => { P.beginEdit(); }, opts = { opacity: ui.opacity, clip: 'selection' }; begin();
    let used = true, finish = () => {}, move;
    if (tool === 'brush' || tool === 'eraser') {
      const s = new P.Stroke(P.startLive(doc, l, { ...opts, erase: tool === 'eraser' }), { brush: $('#brush').value, color, size: ui.size[tool], seed: ++version }), add = (m) => s.add(...at(m), m.pointerType === 'pen' ? m.pressure || 0.1 : 1);
      let from = e; add(e);
      if (e.shiftKey && ui.last) { s.last = [...ui.last, 1]; add(e); }
      move = (m) => { for (const q of m.getCoalescedEvents?.() || [m]) add(q); from = m; }; finish = () => { ui.last = at(from); P.endLive(doc); };
    } else if (tool === 'smudge') { const s = new P.Smudge(ui.size.smudge, 0.6); s.add(P.touch(l), ...p); move = (m) => { for (const q of m.getCoalescedEvents?.() || [m]) s.add(P.touch(l), ...at(q)); }; }
    else if (tool === 'move') {
      const src = l.canvas, c = P.touch(l), sel = doc.selection, W = doc.width, H = doc.height, rest = P.copy(src), piece = P.canvas(W, H), x = piece.getContext('2d'), y = rest.getContext('2d'); used = false;
      if (sel) { x.clip(new Path2D(sel.d)); y.save(); y.clip(new Path2D(sel.d)); y.clearRect(0, 0, W, H); y.restore(); } else y.clearRect(0, 0, W, H);
      x.drawImage(src, 0, 0);
      move = (m) => { let [dx, dy] = at(m).map((v, i) => Math.round(v - p[i])); if (m.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0); used = !!(dx || dy); c.clearRect(0, 0, W, H); c.drawImage(rest, 0, 0); c.drawImage(piece, dx, dy); if (sel) setSelection(sel.points.map(([a, b]) => [a + dx, b + dy])); };
    } else { // formas e degradê: redesenha a prévia a cada movimento
      used = false;
      move = (m) => {
        let [x2, y2] = at(m), w = x2 - p[0], h = y2 - p[1]; used = Math.hypot(w, h) > 1;
        const kind = tool === 'gradient' ? 'line' : $('#shape').value, c = P.startLive(doc, l, opts);
        if (m.shiftKey) { if (kind === 'line') { const a = Math.round(Math.atan2(h, w) / (Math.PI / 12)) * (Math.PI / 12), d = Math.hypot(w, h); w = Math.cos(a) * d; h = Math.sin(a) * d; } else { const d = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w) * d; h = Math.sign(h) * d; } x2 = p[0] + w; y2 = p[1] + h; }
        if (tool === 'gradient') { const g = c.createLinearGradient(...p, x2, y2); g.addColorStop(0, color); g.addColorStop(1, color === ui.fg ? ui.bg : ui.fg); c.fillStyle = g; return c.fillRect(0, 0, doc.width, doc.height); }
        const x = Math.min(p[0], x2), y = Math.min(p[1], y2), aw = Math.abs(w), ah = Math.abs(h), how = $('#paint').value, path = new Path2D(P.shapeD(kind === 'line' ? { op: kind, x: p[0], y: p[1], x2, y2 } : { op: kind, x: kind === 'ellipse' ? x + aw / 2 : x, y: kind === 'ellipse' ? y + ah / 2 : y, width: aw || 1, height: ah || 1 }));
        c.lineWidth = ui.size.shape; c.lineJoin = kind === 'rect' ? 'miter' : 'round'; c.lineCap = 'round';
        if (kind !== 'line' && how !== 'stroke') { c.fillStyle = how === 'both' ? ui.bg : color; c.fill(path); }
        if (kind === 'line' || how !== 'fill') { c.strokeStyle = color; c.stroke(path); }
      };
      finish = () => { if (used) P.endLive(doc); };
    }
    drag = { move, up() { finish(); doc.live = null; if (used) { remember(before); changed(TOOLS[tool][0]); } else { restore(before); refresh(); } }, cancel() { restore(before); refresh(); } };
    draw();
  }
  stage.setPointerCapture(e.pointerId);
};
let waiting = false;
stage.onpointermove = (e) => {
  ui.mouse = at(e); drag?.move(e);
  if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; if (drag && !state.busy) draw(); else overlay(); const [x, y] = (ui.mouse || [0, 0]).map(Math.floor); $('#pos').textContent = `${x}, ${y} px`; }); }
};
const drop = (how) => () => { const d = drag; drag = null; (d?.[how] ?? d?.up)?.(); };
stage.onpointerup = drop('up'); stage.onpointercancel = drop('cancel');
stage.onpointerleave = () => { ui.mouse = null; overlay(); };
stage.oncontextmenu = (e) => e.preventDefault();
stage.onscroll = overlay;
stage.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(ui.zoom * 2 ** (-e.deltaY / 300), e); }, { passive: false });

// ---------- painéis ----------
let thumbs = -1;
function refresh() {
  const { doc } = state, l = P.layerOf(doc);
  if (view.canvas.width !== doc.width || view.canvas.height !== doc.height) fit(); else draw();
  $('#undo').disabled = !state.undo.length; $('#redo').disabled = !state.redo.length;
  $('#blend').value = l.blend; $('#layer-opacity').value = l.opacity * 100; $('#dims').textContent = `${doc.width} × ${doc.height} px`;
  $('#rows').replaceChildren(...[...doc.layers].reverse().map((k) => {
    const h = 32, w = Math.max(1, Math.min(84, Math.round((doc.width / doc.height) * 64))), mini = P.canvas(w, Math.max(1, Math.round((w * doc.height) / doc.width)) || h);
    mini.getContext('2d').drawImage(k.canvas, 0, 0, mini.width, mini.height);
    const name = el('button', { className: 'pick', textContent: k.name, title: say('Duplo clique para renomear'), onclick: () => { if (doc.active !== k.id) { doc.active = k.id; refresh(); } }, ondblclick: () => { const n = prompt(say('Nome da camada'), k.name)?.trim(); if (n) edit(say('Camada renomeada'), (d) => { P.layerOf(d, k.id).name = n; }); } });
    if (k.id === doc.active) name.setAttribute('aria-current', 'true');
    return el('li', { className: `${k.id === doc.active ? 'on' : ''} ${k.visible ? '' : 'off'}` }, el('button', { textContent: k.visible ? '◉' : '○', title: k.visible ? say('Esconder') : say('Mostrar'), ariaLabel: `${k.visible ? say('Esconder') : say('Mostrar')} ${k.name}`, onclick: () => edit(k.visible ? say('Camada escondida') : say('Camada à mostra'), (d) => { const t = P.layerOf(d, k.id); t.visible = !t.visible; }) }), mini, name);
  }));
  const ref = doc.reference;
  if (thumbs !== ref) { thumbs = ref; $('#ref-box').classList.toggle('full', !!ref); if (ref) png(ref).then((src) => { if (state.doc.reference === ref) $('#ref-box').replaceChildren(el('img', { src, alt: say('Imagem de referência') })); }); else $('#ref-box').replaceChildren(el('p', { textContent: say('Solte aqui a imagem que o agente deve usar como base.') })); }
  $('#ref-place').hidden = $('#ref-clear').hidden = !ref; $('#ref-load').textContent = ref ? say('Trocar') : say('Escolher imagem');
}
const freeId = () => { let n = state.doc.layers.length + 1; while (P.layerOf(state.doc, `camada-${n}`)) n++; return `camada-${n}`; };
const ACTS = {
  add: () => { const id = freeId(); act(say('Camada nova'), { op: 'layer', id, name: say`Camada ${id.slice(7)}` }); }, copy: () => act(say('Camada duplicada'), { op: 'duplicate_layer', id: state.doc.active, to: freeId() }),
  up: () => shift(1), down: () => shift(-1), merge: () => (state.doc.layers[0].id === state.doc.active ? toast(say('Não há camada embaixo desta.')) : act(say('Camadas juntas'), { op: 'merge_layer', id: state.doc.active })), del: () => (state.doc.layers.length < 2 ? toast(say('O desenho precisa de ao menos uma camada.')) : act(say('Camada apagada'), { op: 'delete_layer', id: state.doc.active })),
};
const shift = (d) => { const { doc } = state, i = doc.layers.indexOf(P.layerOf(doc)); if (doc.layers[i + d]) edit(say('Ordem das camadas'), (q) => P.placeLayer(q, P.layerOf(q), i + d)); };
for (const b of document.querySelectorAll('[data-act]')) b.onclick = ACTS[b.dataset.act];
$('#blend').append(...Object.entries(P.BLENDS).map(([v, t]) => new Option(say(t), v))); $('#blend').onchange = (e) => edit(say('Mistura da camada'), (d) => { P.layerOf(d).blend = e.target.value; });
let was = null;
$('#layer-opacity').oninput = (e) => { was ??= P.snapshot(state.doc); P.layerOf(state.doc).opacity = e.target.value / 100; draw(); };
$('#layer-opacity').onchange = () => { if (was) remember(was); was = null; changed(say('Opacidade da camada')); };

$('#tools').append(...Object.entries(TOOLS).map(([id, [name, key, d]]) => { const b = el('button', { title: `${name} (${key})`, ariaLabel: name, onclick: () => pick(id) }); b.dataset.tool = id; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return b; }));
$('#brush').append(...Object.entries(P.BRUSHES).map(([v, b]) => new Option(say(b.pt), v))); $('#brush').value = 'brush';
const resize = (n) => { if (!ui.size[ui.tool]) return; ui.size[ui.tool] = Math.max(1, Math.min(200, n)); pick(ui.tool); };
$('#size').oninput = (e) => resize(+e.target.value);
$('#opacity').oninput = (e) => { ui.opacity = e.target.value / 100; $('#opacity-out').textContent = `${e.target.value}%`; };
$('#deselect').onclick = () => setSelection(null);
const SWATCHES = ['#1c1b20', '#4a4c52', '#7e1a24', '#c8321f', '#e2742c', '#f0c23b', '#5b8c3a', '#2f6e5b', '#3a9fc4', '#2d5aa8', '#5b3f8f', '#a8467e', '#f7f5ef', '#b9bcb8', '#8a5a3c', '#eaa79a', '#f4c79a', '#f6e6a2', '#bcd69a', '#a5d1c0', '#a9dcec', '#a9bce6', '#c5b2e0', '#e8bcd2'];
$('#swatches').append(...SWATCHES.map((c) => el('button', { title: c, ariaLabel: say`Cor ${c}`, style: `background:${c}`, onclick: () => setColor('fg', c), oncontextmenu: (e) => { e.preventDefault(); setColor('bg', c); } })));
for (const k of ['fg', 'bg']) { $(`#${k}`).oninput = (e) => setColor(k, e.target.value); setColor(k, ui[k]); }
$('#hex').onchange = (e) => { const v = e.target.value.trim().replace(/^#?/, '#'); if (P.isColor(v)) setColor('fg', P.hex(...P.rgb(v).slice(0, 3))); else e.target.value = ui.fg; };
$('#swap').onclick = () => { const { fg, bg } = ui; setColor('fg', bg); setColor('bg', fg); };

$('#undo').onclick = () => timeTravel('undo', 'redo', say('Desfeito')); $('#redo').onclick = () => timeTravel('redo', 'undo', say('Refeito'));
$('#fit').onclick = fit; $('#z-in').onclick = () => setZoom(ui.zoom * 1.5); $('#z-out').onclick = () => setZoom(ui.zoom / 1.5); $('#zoom').oninput = (e) => setZoom(2 ** e.target.value);
$('#project').onchange = async (e) => {
  const v = e.target.value;
  if (v === '\0new') { e.target.value = state.doc.name; $('#new').returnValue = ''; $('#new form').reset(); return $('#new').showModal(); }
  try { await openProject(v); } catch (err) { toast(err.message); listAll(); }
};
const F = (id) => $(`${id} form`).elements;
F('#new').preset.onchange = (e) => { const [w, h] = e.target.value.split(','); F('#new').width.value = w; F('#new').height.value = h; };
$('#new').onclose = () => { const f = F('#new'); if ($('#new').returnValue === 'ok') newProject({ name: f.name.value, width: +f.width.value, height: +f.height.value, background: f.clear.checked ? null : '#ffffff' }).catch((e) => toast(e.message)); };
$('#canvas-size').onclick = () => { const f = F('#resize'); f.width.value = state.doc.width; f.height.value = state.doc.height; $('#resize').returnValue = ''; $('#resize').showModal(); };
$('#resize').onclose = () => { const f = F('#resize'); if ($('#resize').returnValue === 'ok') act(say('Tamanho da tela'), { op: 'canvas', width: +f.width.value, height: +f.height.value, scale: f.scale.checked }); };
$('#type').onclose = () => { const f = F('#type'); if ($('#type').returnValue === 'ok' && f.text.value.trim()) act(say('Texto'), { op: 'text', text: f.text.value, font: f.font.value.trim() || 'Archivo', size: +f.size.value, color: ui.fg, x: ui.textAt[0], y: ui.textAt[1] }); };
const SLIDERS = [['brightness', say('Brilho'), 0, 2, 1], ['contrast', say('Contraste'), 0, 2.5, 1], ['saturate', say('Saturação'), 0, 3, 1], ['hue', say('Matiz'), -180, 180, 0], ['blur', say('Desfoque'), 0, 40, 0], ['noise', say('Grão'), 0, 0.5, 0], ['pixelate', say('Pixelar'), 1, 60, 1], ['posterize', say('Posterizar'), 0, 12, 0]];
let fx = null;
$('#adjust').onclick = () => { if (state.busy) return; const l = P.layerOf(state.doc); fx = { l, src: l.canvas, before: P.snapshot(state.doc) }; $('#fx form').reset(); $('#fx').returnValue = ''; $('#fx').showModal(); };
$('#sliders').append(...SLIDERS.map(([id, name, min, max, value]) => { const i = el('input', { type: 'range', name: id, min, max, step: (max - min) / 100 }); i.setAttribute('value', value); return el('label', {}, name, i); }));
$('#sliders').oninput = () => { const o = {}; for (const [id, , , , off] of SLIDERS) { const v = +F('#fx')[id].value; if (v !== off) o[id] = id === 'posterize' ? Math.round(v) : v; } fx.l.canvas = P.applyFilter(fx.src, o); draw(); };
$('#fx').onclose = () => { const { l, src, before } = fx, ok = $('#fx').returnValue === 'ok' && l.canvas !== src; fx = null; if (ok) { remember(before); changed(say('Ajustes da camada')); } else { l.canvas = src; draw(); } };

async function takeReference(file) { const url = URL.createObjectURL(file); try { setReference(await loadPicture(url)); } catch { toast(say('Não consegui abrir esse arquivo como imagem.')); } finally { URL.revokeObjectURL(url); } }
async function placeImage(file) { const url = URL.createObjectURL(file), id = freeId(); await act(say('Imagem colocada'), { op: 'layer', id, name: file.name || say('Imagem') }, { op: 'image', src: url, layer: id }); URL.revokeObjectURL(url); }
const picture = (list) => [...(list || [])].find((f) => f.type.startsWith('image/'));
$('#ref-load').onclick = () => $('#file').click(); $('#file').onchange = (e) => { if (e.target.files[0]) takeReference(e.target.files[0]); e.target.value = ''; };
$('#ref-clear').onclick = () => setReference(null); $('#ref-place').onclick = () => { const id = freeId(); act(say('Referência na tela'), { op: 'layer', id, name: say('Referência') }, { op: 'image', src: 'reference', layer: id, width: state.doc.width, height: state.doc.height }); };
for (const [zone, mark, fn] of [[$('#reference'), $('#ref-box'), takeReference], [stage, stage, placeImage]]) {
  zone.ondragover = (e) => { e.preventDefault(); mark.classList.add('drop'); }; zone.ondragleave = () => mark.classList.remove('drop');
  zone.ondrop = (e) => { e.preventDefault(); mark.classList.remove('drop'); const f = picture(e.dataTransfer.files); if (f) fn(f); };
}
addEventListener('paste', (e) => { const f = picture(e.clipboardData?.files); if (f && !e.target.matches('input, textarea')) placeImage(f); });
export function toBlob(type = 'png', scale = 1) {
  const { doc } = state, c = P.canvas(doc.width * scale, doc.height * scale), x = c.getContext('2d'), flat = P.canvas(doc.width, doc.height);
  P.compose(doc, flat.getContext('2d')); if (type === 'jpeg') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
  x.imageSmoothingEnabled = !doc.pixel; x.drawImage(flat, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('a imagem ficou grande demais para o navegador'))), `image/${type}`, 0.92));
}
export async function exportImage(type, scale) {
  const a = el('a', { href: URL.createObjectURL(await toBlob(type, scale)), download: `${state.doc.name}.${type === 'jpeg' ? 'jpg' : 'png'}` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return a.download;
}
$('#export').onclick = () => { const [type, scale] = $('#kind').value.split(','); exportImage(type, +scale).catch((e) => toast(say`Não exportou: ${e.message}`)); };

let toastTimer;
export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 6000); }
addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), { doc } = state;
  if (e.target.matches('input:not([type=range]), textarea, select') || document.querySelector('dialog[open]')) return;
  if (mod && k === 'z') { e.preventDefault(); return void (e.shiftKey ? $('#redo') : $('#undo')).click(); }
  if (mod && k === 'y') { e.preventDefault(); return $('#redo').click(); }
  if (mod && k === 'a') { e.preventDefault(); return setSelection([[0, 0], [doc.width, 0], [doc.width, doc.height], [0, doc.height]]); }
  if (mod && k === 'd') { e.preventDefault(); return setSelection(null); }
  if (mod || e.altKey) return;
  if (k === 'escape') { if (drag) drop('cancel')(); else setSelection(null); }
  if (k === 'delete' || k === 'backspace') act(say('Apagado'), { op: 'clear', clip: 'selection' });
  if (k === '[' || k === ']') resize(Math.round(k === ']' ? ui.size[ui.tool] * 1.2 + 1 : ui.size[ui.tool] / 1.2 - 0.5));
  if (k === 'x') $('#swap').click(); if (k === '+' || k === '=') setZoom(ui.zoom * 1.5); if (k === '-') setZoom(ui.zoom / 1.5); if (k === '0') fit();
  const t = Object.entries(TOOLS).find(([, v]) => v[1].toLowerCase() === k); if (t) pick(t[0]);
});
new ResizeObserver(overlay).observe(stage);
addEventListener('beforeunload', (e) => { if (dirty) { save().catch(() => {}); e.preventDefault(); } });

// ---------- partida ----------
setResolver(store.resolve);
pick('brush');
try {
  await link(self, 'desenho');
  const [last] = await projects();
  if (last) await openProject(last.name); else { state.doc.name = await store.freeName(say('Sem título'), KIND); show(state.doc); }
} catch (e) { toast(e.message); refresh(); }
