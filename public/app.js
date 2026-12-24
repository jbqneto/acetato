// Studio state and interface. The agent and the user edit the same scene and share one undo history.
import { lang, locale, say, sayAll, switched } from './i18n.js';
import * as E from './engine.js';
import * as store from './store.js';
import { SFX, audible, loadSound, mixdown, toWav } from './sounds.js';
import { VOICES, hear, speak, voiceFor } from './voice.js';
import * as library from './library.js';
import { link } from './connect.js';
import * as self from './app.js';

const $ = (q) => document.querySelector(q);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
const { api, cleanName, freeName } = store;
const view = $('#view').getContext('2d'), over = $('#over').getContext('2d');

export const state = { scene: E.normalize({ name: say('Untitled'), layers: [] }), sel: null, T: 0, playing: false, undo: [], redo: [], export: null };
export const AGENT = 'agent';
let draft = null, saveTimer, dirty = false, S = 1;

export const layer = (id = state.sel) => state.scene.layers.find((l) => l.id === id);
const frameTime = (t) => +(Math.round(t * state.scene.fps) / state.scene.fps).toFixed(4);
const sec = (t) => t.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- editing and history ----------
function changed(label, by, ids = []) {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save().catch((e) => toast(say`Could not save: ${e.message}`)), 400);
  if (label) $('#activity').replaceChildren(...(by === AGENT ? [el('b', { textContent: say('Agent ') })] : []), label);
  if (state.sel && !layer()) state.sel = null;
  refresh();
  if (by === AGENT) for (const id of ids) $(`.row[data-id="${CSS.escape(id)}"]`)?.classList.add('flash');
}
const remember = (snapshot) => { state.undo.push(snapshot); if (state.undo.length > 200) state.undo.shift(); state.redo = []; };
// Replaces the whole scene if it is valid; returns the warnings.
export async function apply(next, label, by = '', ids) {
  next = E.normalize(next);
  const { errors, warnings } = E.validate(next);
  if (errors.length) throw new Error(errors.join('\n'));
  await save();
  next.name = cleanName(next.name);
  if (next.name !== state.scene.name) next.name = await freeName(next.name);
  remember(state.scene);
  state.scene = next; draft = null;
  state.T = Math.min(state.T, next.duration);
  changed(label, by, ids);
  const missing = await E.preload(next);
  draw();
  return [...warnings, ...missing];
}
const begin = () => { draft ??= structuredClone(state.scene); };
function commit(label) {
  if (!draft) return;
  const { errors } = E.validate(state.scene);
  if (errors.length) { state.scene = draft; draft = null; toast(errors.join('\n')); return refresh(); }
  remember(draft); draft = null;
  changed(label);
  E.preload(state.scene).then(draw);
}
const edit = (label, fn) => { begin(); fn(state.scene); commit(label); };
export function timeTravel(from, to, label, by) {
  if (!state[from].length) return false;
  state[to].push(state.scene);
  state.scene = state[from].pop();
  state.T = Math.min(state.T, state.scene.duration);
  changed(label, by);
  E.preload(state.scene).then(draw);
  return true;
}

// ---------- projects ----------
export const projects = () => store.listProjects();
export async function save() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  dirty = false; sessionStorage.removeItem('acetato_intro');
  try { await store.putProject(state.scene.name, JSON.stringify(state.scene, null, 1)); }
  catch (e) { dirty = true; throw e; }
  listProjects();
}
// Runs before switching tabs.
export async function leave() { if (state.export?.running) throw new Error(say('an export is in progress; wait for it to finish')); play(false); await save(); }
async function listProjects() {
  const names = (await projects()).map((p) => p.name);
  if (!names.includes(state.scene.name)) names.unshift(state.scene.name);
  $('#project').replaceChildren(...names.map((n) => new Option(n, n, false, n === state.scene.name)), el('hr'), new Option(say('New project'), '\0new'), new Option(say('Watch the intro'), '\0tour'));
}
async function show(scene) {
  sessionStorage.removeItem('acetato_intro');
  Object.assign(state, { scene, sel: null, T: 0, undo: [], redo: [] });
  await E.preload(scene);
  refresh(); listProjects();
}
export async function openProject(name) {
  await save();
  const saved = await store.getProject(name);
  if (!saved) throw new Error(say`project "${name}" does not exist`);
  const s = E.normalize(saved), { errors } = E.validate(s);
  if (errors.length) throw new Error(say`project has errors:\n${errors.join('\n')}`);
  await show(s);
}
// Acetato's intro: plays by itself on the first visit. It is only saved if the user edits it.
async function tour(auto = true) {
  await save();
  const s = E.normalize(await (await fetch('welcome.json')).json());
  s.name = say(s.name);
  for (const l of s.layers) { if (l.name) l.name = say(l.name); if (l.text && !l.id.startsWith('name-')) l.text = say(l.text); if (l.speech) Object.assign(l, { speech: say(l.speech), name: say(l.speech), voice: voiceFor(lang), src: `voices/${l.id}-${lang}.mp3` }); } // name-*: effect names stay in English
  s.lang = lang; s.name = await freeName(s.name);
  play(false); await show(s); sessionStorage.setItem('acetato_intro', '1'); // reloading or switching languages comes back to it
  if (!auto) return seek(s.duration); // already seen: stays on the last frame, and playing starts over
  if (document.hidden) await new Promise((ok) => addEventListener('visibilitychange', ok, { once: true })); // tab opened in the background: wait until it is looked at
  if (state.scene !== s) return;
  play(true); localStorage.setItem('acetato_intro', '1');
}
export async function newProject(settings) {
  const s = E.normalize({ lang, ...settings, layers: [] }), { errors } = E.validate(s);
  if (errors.length) throw new Error(errors.join('\n'));
  await save();
  s.name = await freeName(s.name);
  play(false);
  await show(s);
  dirty = true; await save();
}

// ---------- frame ----------
function fit() {
  const st = $('#stage').getBoundingClientRect(), s = state.scene, pad = 36;
  const k = Math.max(0.02, Math.min((st.width - pad) / s.width, (st.height - pad) / s.height)), dpr = devicePixelRatio || 1;
  $('#frame').style.cssText = `width:${s.width * k}px;height:${s.height * k}px`;
  S = Math.min(1, k * dpr);
  for (const c of [view.canvas, over.canvas]) { const w = Math.round(s.width * S), h = Math.round(s.height * S); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
}
// Every layer has already left at the very last instant, so show the last frame instead of an empty one.
const shown = () => Math.min(state.T, state.scene.duration - 1 / state.scene.fps);
export function draw() {
  E.render(view, state.scene, shown(), S);
  over.setTransform(1, 0, 0, 1, 0, 0);
  over.clearRect(0, 0, over.canvas.width, over.canvas.height);
  const l = layer();
  if (l && l.type !== 'sound' && !state.playing && !l.hidden && E.visibleAt(l, shown())) {
    const q = E.quadOf(state.scene, l, shown()), px = over.canvas.width / $('#frame').clientWidth;
    over.setTransform(S, 0, 0, S, 0, 0);
    over.strokeStyle = '#15699f'; over.fillStyle = '#fff'; over.lineWidth = (1.5 * px) / S;
    over.beginPath(); q.forEach((p, i) => over[i ? 'lineTo' : 'moveTo'](p.x, p.y)); over.closePath(); over.stroke();
    const r = (4 * px) / S;
    for (const p of l.type === 'null' ? [] : q) { over.beginPath(); over.rect(p.x - r, p.y - r, r * 2, r * 2); over.fill(); over.stroke(); }
    if (l.type === '3d') { const c = knob(q), a = r * 2.8; for (const [x, y] of [[a, a], [a, a * 0.36], [a * 0.36, a]]) { over.beginPath(); over.ellipse(c.x, c.y, x, y, 0, 0, 7); if (x === y) over.fill(); over.stroke(); } }
    if (l.type === 'null') { over.beginPath(); over.arc(q[0].x, q[0].y, r * 2, 0, 7); over.stroke(); }
  }
  const s = state.scene;
  $('#clock').value = `${sec(state.T)} / ${sec(s.duration)} s`;
  $('#head').style.cssText = `left:calc(var(--label) + (100% - var(--label) - 16px) * ${state.T / s.duration});height:${Math.max($('#timeline').clientHeight, 24 + s.layers.length * 27)}px`;
}
export function seek(t) {
  state.T = Math.min(state.scene.duration, Math.max(0, t));
  if (state.playing) { clockStart = performance.now() - state.T * 1000; syncSound(true); }
  else inspect();
  draw();
}

// ---------- sound ----------
let ac, source, wanted, muted = localStorage.getItem('acetato_muted') === '1';
// Restarts the soundtrack at the current time. force: even when the soundtrack is the same (time jump).
async function syncSound(force) {
  const btn = $('#mute');
  btn.disabled = !audible(state.scene).length;
  btn.textContent = muted ? say('♪ Muted') : ac?.state === 'suspended' && !btn.disabled ? say('♪ Turn sound on') : say('♪ Sound on');
  btn.ariaPressed = !muted;
  const buffer = state.playing && !muted ? await mixdown(state.scene, store.resolve) : null;
  if (!state.playing || muted || !buffer) { source?.stop(); source = wanted = null; return; }
  if (buffer === wanted && !force) return;
  wanted = buffer;
  if (!ac) { ac = new AudioContext(); ac.onstatechange = () => syncSound(true); }
  if (ac.state !== 'running') return void ac.resume(); // browsers only allow sound after a click; onstatechange resumes at the right point
  source?.stop();
  source = new AudioBufferSourceNode(ac, { buffer });
  source.connect(ac.destination); source.start(0, state.T % buffer.duration);
}
addEventListener('pointerdown', () => { if (ac?.state === 'suspended') ac.resume(); });
let clockStart = 0;
export function play(on = !state.playing) {
  if (on && state.T >= state.scene.duration - 0.01) state.T = 0;
  clockStart = performance.now() - state.T * 1000;
  const was = state.playing;
  state.playing = on;
  $('#play').textContent = on ? '❚❚' : '▶'; $('#play').ariaLabel = on ? say('Pause') : say('Play');
  if (on && !was) requestAnimationFrame(loop);
  syncSound(true);
  if (!on) { state.T = frameTime(state.T); inspect(); draw(); }
}
function loop() {
  if (!state.playing) return;
  state.T = Math.min((performance.now() - clockStart) / 1000, state.scene.duration);
  if (state.T === state.scene.duration) return play(false); // stops on the last frame; playing again starts over
  draw();
  requestAnimationFrame(loop);
}

const hit = (e) => { const r = over.canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * state.scene.width, y: ((e.clientY - r.top) / r.height) * state.scene.height, k: state.scene.width / r.width }; };
const inside = (p, q) => { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); if (c && s && Math.sign(c) !== s) return false; if (c) s = Math.sign(c); } return true; };
// Handle in the middle of a 3D object: drag to rotate.
const knob = (q) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 });
// Writes to the keyframe at the current time when the property is animated.
function write(l, prop, v) {
  const ks = l.keys?.[prop];
  if (!ks?.length) return void (l[prop] = v);
  const t = frameTime(shown() - l.start), k = ks.find((q) => Math.abs(q.t - t) < 0.5 / state.scene.fps);
  if (k) k.v = v; else { ks.push({ t, v }); ks.sort((a, b) => a.t - b.t); }
}
const drag = (e, move, done) => {
  e.preventDefault();
  const t = e.currentTarget, id = e.pointerId, mv = (ev) => move(ev), up = () => { t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up); done?.(); };
  t.setPointerCapture(id);
  t.addEventListener('pointermove', mv); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
};
over.canvas.addEventListener('pointerdown', (e) => {
  over.canvas.focus();
  if (state.playing) play(false);
  const p = hit(e), T = shown(), cur = layer();
  if (cur && E.isVisual(cur) && E.visibleAt(cur, T)) {
    const q = E.quadOf(state.scene, cur, T);
    const c = knob(q);
    if (cur.type === '3d' && Math.hypot(c.x - p.x, c.y - p.y) < 14 * p.k) {
      const at = (k) => E.valueAt(cur, k, T - cur.start), ry = at('rotateY'), rx = at('rotateX');
      return drag(e, (ev) => { const n = hit(ev); begin(); write(cur, 'rotateY', Math.round(ry + ((n.x - p.x) / p.k) * 0.5)); if (!ev.shiftKey) write(cur, 'rotateX', Math.round(rx + ((n.y - p.y) / p.k) * 0.5)); draw(); }, () => commit(say('Object rotated')));
    }
    if (q.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 9 * p.k)) {
      const cx = c.x, cy = c.y, d0 = Math.hypot(p.x - cx, p.y - cy) || 1, s0 = E.valueAt(cur, 'scale', T - cur.start);
      return drag(e, (ev) => { const n = hit(ev); begin(); write(cur, 'scale', +Math.max(0.01, (s0 * Math.hypot(n.x - cx, n.y - cy)) / d0).toFixed(3)); draw(); }, () => commit(say('Scale changed')));
    }
  }
  const l = [...state.scene.layers].reverse().find((k) => !k.hidden && E.isVisual(k) && E.visibleAt(k, T) && inside(p, E.quadOf(state.scene, k, T)));
  select(l?.id ?? null);
  if (!l) return;
  const inv = E.parentMatrix(state.scene, l, T).inverse(), x0 = E.valueAt(l, 'x', T - l.start), y0 = E.valueAt(l, 'y', T - l.start);
  drag(e, (ev) => {
    const n = hit(ev);
    let dx = n.x - p.x, dy = n.y - p.y;
    if (!draft && Math.hypot(dx, dy) < 3 * p.k) return;
    if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
    begin();
    write(l, 'x', Math.round(x0 + inv.a * dx + inv.c * dy)); write(l, 'y', Math.round(y0 + inv.b * dx + inv.d * dy));
    draw();
  }, () => commit(say('Layer moved')));
});

// ---------- timeline ----------
export function select(id) { state.sel = id; refresh(); }
function refresh() {
  const s = state.scene, fmt = `${s.width}x${s.height}`, f = $('#format');
  if (![...f.options].some((o) => o.value === fmt)) f.add(new Option(`${s.width}×${s.height}`, fmt));
  f.value = fmt;
  $('#undo').disabled = !state.undo.length; $('#redo').disabled = !state.redo.length;
  fit(); timeline(); inspect(); draw(); syncSound();
}
const pct = (t, d = state.scene.duration) => `${(t / d) * 100}%`;
function timeline() {
  const s = state.scene, tr = $('#ruler .track'), px = tr.clientWidth / s.duration || 50;
  const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60].find((v) => v * px >= 56) || 120;
  tr.replaceChildren(...Array.from({ length: Math.floor(s.duration / step + 1e-6) + 1 }, (_, i) => {
    const n = el('i', {}, el('span', { textContent: (+(i * step).toFixed(2)).toLocaleString(locale) })); n.style.left = pct(i * step); return n;
  }));
  $('#rows').replaceChildren(...[...s.layers].reverse().map((l) => {
    const len = l.end - l.start, bar = el('div', { className: { sound: 'bar snd', '3d': 'bar solid' }[l.type] ?? 'bar', title: say`${sec(l.start)} to ${sec(l.end)} s` });
    bar.style.left = pct(l.start); bar.style.width = pct(Math.min(l.end, s.duration) - l.start);
    for (const [side, a] of [['l', l.in], ['r', l.out]]) {
      if (a) { const r = el('div', { className: `ramp ${side}` }); r.style.width = pct(Math.min(len, (a.duration ?? 0.6) + (a.delay || 0)), len); bar.append(r); }
      bar.append(el('div', { className: `edge ${side}` }));
    }
    for (const t of new Set(Object.values(l.keys || {}).flat().map((k) => k.t))) { const k = el('div', { className: 'key', title: say`Keyframe at ${sec(l.start + t)} s` }); k.dataset.t = t; k.style.left = pct(t, len); bar.append(k); }
    const row = el('div', { className: `row${l.id === state.sel ? ' sel' : ''}${l.hidden ? ' off' : ''}` },
      el('div', { className: 'name' },
        el('button', { className: l.speech ? 'pick mic' : 'pick', textContent: l.name || (l.type === 'text' && l.text?.replace(/\n/g, ' ')) || (l.type === 'sound' && `♪ ${say(SFX[l.sfx]?.label) ?? l.id}`) || (l.type === '3d' && `⬡ ${l.id}`) || l.id, onclick: () => select(l.id) }),
        el('button', { className: 'eye', textContent: l.hidden ? '○' : '●', title: l.hidden ? say('Show') : say('Hide'), ariaLabel: `${l.hidden ? say('Show') : say('Hide')} ${l.name || l.id}`, onclick: () => edit(l.hidden ? say('Layer shown') : say('Layer hidden'), () => { l.hidden = !l.hidden; }) })),
      el('div', { className: 'track' }, bar));
    row.dataset.id = l.id;
    return row;
  }));
}
$('#timeline').addEventListener('pointerdown', (e) => {
  const tr = $('#ruler .track').getBoundingClientRect(), at = (ev) => ((ev.clientX - tr.left) / tr.width) * state.scene.duration;
  const row = e.target.closest('.row'), bar = e.target.closest('.bar');
  if (e.target.closest('.name')) return;
  if (!bar) {
    if (e.clientX < tr.left - 8 || (!row && !e.target.closest('#ruler'))) return;
    if (state.playing) play(false);
    seek(frameTime(at(e)));
    return drag(e, (ev) => seek(frameTime(at(ev))));
  }
  const id = row.dataset.id, l = layer(id), t0 = at(e), { start, end } = l, keyT = e.target.dataset.t && +e.target.dataset.t;
  const keys = keyT !== undefined && Object.values(l.keys || {}).flat().filter((k) => k.t === keyT), left = e.target.matches('.edge.l'), right = e.target.matches('.edge.r'), min = 1 / state.scene.fps;
  state.sel = id;
  let moved = false;
  drag(e, (ev) => {
    const d = at(ev) - t0;
    if (!moved && Math.abs(d) * tr.width < 3 * state.scene.duration) return;
    moved = true; begin();
    if (keys) for (const k of keys) k.t = Math.min(l.end - l.start, Math.max(0, frameTime(keyT + d)));
    else if (left) l.start = Math.min(l.end - min, Math.max(0, frameTime(start + d)));
    else if (right) l.end = Math.max(l.start + min, Math.min(state.scene.duration, frameTime(end + d)));
    else { l.start = Math.max(0, frameTime(start + d)); l.end = +(l.start + end - start).toFixed(4); }
    if (keys) for (const ks of Object.values(l.keys)) ks.sort((a, b) => a.t - b.t);
    timeline(); draw();
  }, () => { if (moved) commit(say('Timing adjusted')); else { if (keys) seek(l.start + keyT); refresh(); } });
});

// ---------- inspector ----------
const LABEL = sayAll({ text: 'Text', font: 'Font', size: 'Size', weight: 'Weight', italic: 'Italic', align: 'Align', tracking: 'Letter spacing', lineHeight: 'Line height', maxWidth: 'Max. width', value: 'Value', decimals: 'Decimals', captionWords: 'Words at a time', highlight: 'Word being said', x: 'X', y: 'Y', scale: 'Scale', rotation: 'Rotation', opacity: 'Opacity', blur: 'Blur', squash: 'Squash', lag: 'Lag (s)', parallax: 'Parallax', width: 'Width', height: 'Height', radius: 'Corner', sides: 'Sides', inner: 'Inset', sfx: 'Effect', volume: 'Volume', pitch: 'Pitch', pan: 'Pan (L/R)', fadeIn: 'Fade in', fadeOut: 'Fade out', fill: 'Color', stroke: 'Outline', strokeWidth: 'Thickness', trimEnd: 'Drawn part', shape: 'Shape', rotateX: 'Tilt', rotateY: 'Rotate', depth: 'Depth', bevel: 'Bevel', explode: 'Explode', fov: 'Perspective', metalness: 'Metal', roughness: 'Roughness', light: 'Light', floor: 'Floor shadow' });
const GROUPS = [[say('Sound'), ['sfx', 'volume', 'pitch', 'pan', 'fadeIn', 'fadeOut']], [say('3D object'), ['shape', 'rotateY', 'rotateX', 'depth', 'bevel', 'explode', 'fov']], [say('Content'), ['text', 'font', 'size', 'weight', 'italic', 'align', 'tracking', 'lineHeight', 'maxWidth', 'value', 'decimals', 'captionWords', 'sides', 'inner', 'width', 'height', 'radius']], [say('Position'), ['x', 'y', 'scale', 'rotation', 'opacity', 'blur', 'squash', 'lag', 'parallax']], [say('Color and stroke'), ['fill', 'highlight', 'stroke', 'strokeWidth', 'trimEnd']], [say('Material and light'), ['metalness', 'roughness', 'light', 'floor']]];
const STEP = { squash: 0.1, lag: 0.01, parallax: 0.05, scale: 0.01, opacity: 0.01, trimEnd: 0.01, inner: 0.01, lineHeight: 0.05, weight: 100, volume: 0.05, pan: 0.05, fadeIn: 0.05, fadeOut: 0.05, depth: 0.01, bevel: 0.01, explode: 0.01, metalness: 0.01, roughness: 0.01, light: 0.05, floor: 0.01 };
const FONTS = ['Archivo', 'Bricolage Grotesque', 'Plus Jakarta Sans', 'Space Grotesk', 'Anton', 'Bebas Neue', 'Fraunces', 'Playfair Display', 'DM Serif Display', 'JetBrains Mono', 'Caveat'];
const NAMES = sayAll({ left: 'Left', center: 'Center', right: 'Right', fade: 'Fade', up: 'Move up', down: 'Move down', reveal: 'Reveal from below', drop: 'Reveal from above', pop: 'Pop in', zoom: 'Zoom', blur: 'Blur', spin: 'Rotate', flip: 'Flip', wipe: 'Wipe', draw: 'Draw stroke', char: 'Letter', word: 'Word', line: 'Line', start: 'In order', end: 'Reversed', edges: 'From the ends', random: 'Random', turn: '3D turn', box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Ring', text: 'Text', path: 'SVG drawing' });
const PRESET_NAMES = { ...NAMES, left: say('From the right'), right: say('From the left') };
const field = (label, input, key) => { const s = el('span', { textContent: label }); return [el('label', { className: 'f' }, s, input, key ?? el('i')), s]; };
const options = (list, value, names = NAMES, empty) => { const s = el('select'); if (empty) s.add(new Option(empty, '')); for (const v of list) s.add(new Option(names[v] ?? v, v)); s.value = value ?? ''; return s; };
function number(label, value, step, set, key) {
  const i = el('input', { type: 'number', step, value: +(+value).toFixed(3) }), [f, s] = field(label, i, key);
  s.className = 'num';
  i.oninput = () => { if (i.value !== '' && Number.isFinite(+i.value)) { begin(); set(+i.value); draw(); } };
  i.onchange = () => commit(`${label}: ${i.value}`);
  s.onclick = (e) => e.preventDefault();
  s.onpointerdown = (e) => { const v0 = +i.value, x0 = e.clientX; drag(e, (ev) => { i.value = +(v0 + Math.round(ev.clientX - x0) * step).toFixed(3); i.oninput(); }, () => i.onchange()); };
  return f;
}
const STAR = 'M0 -100L29 -40L95 -31L47 15L59 81L0 50L-59 81L-47 15L-95 -31L-29 -40Z';
// Which fields apply to each kind of 3D object.
const ONLY = { text: ['text'], font: ['text'], weight: ['text'], italic: ['text'], shape: E.SOLIDS, depth: ['box', 'torus', 'text', 'path'], bevel: ['box', 'text', 'path'], explode: ['parts'], metalness: [...E.SOLIDS, 'parts'], roughness: [...E.SOLIDS, 'parts'] };
const fits = (kind, p) => !ONLY[p] || ONLY[p].includes(kind);
function inspect() {
  const box = $('#inspector'), s = state.scene, l = layer();
  if (box.contains(document.activeElement) && state.playing) return;
  const group = (title, ...kids) => el('fieldset', {}, el('legend', { textContent: title }), ...kids);
  if (!l) {
    const name = el('input', { value: s.name, maxLength: 76 });
    name.onchange = async () => { try { await apply({ ...structuredClone(s), name: name.value }, say('Project saved under another name')); } catch (e) { toast(e.message); } };
    const bg = typeof s.background === 'string' ? s.background : null, color = el('input', { type: 'color', value: bg?.slice(0, 7) || '#000000' });
    color.oninput = () => { begin(); s.background = color.value; draw(); }; color.onchange = () => commit(say('Background changed'));
    return box.replaceChildren(group(say('Project'), field(say('Name'), name)[0], number(say('Duration (s)'), s.duration, 0.5, (v) => { if (v > 0) { const old = s.duration; s.duration = v; for (const k of s.layers) if (k.end === old || k.end > v) k.end = Math.max(k.start + 0.04, v); } }), number(say('Frames/s'), s.fps, 1, (v) => { if (v >= 1) s.fps = v; }), field(say('Background'), color)[0]),
      el('p', { className: 'hint', textContent: s.layers.length ? say('Select a layer in the frame or on the timeline to edit it.') : say('Ask your agent for an animation or add a layer below.') }));
  }
  const t = shown() - l.start, props = E.propsOf(l.type);
  const keyButton = (p) => {
    const ks = l.keys?.[p], here = ks?.find((k) => Math.abs(k.t - t) < 0.5 / s.fps);
    const b = el('button', { type: 'button', className: 'k', title: here ? say('Remove keyframe') : say('Add a keyframe at this moment') });
    b.dataset.k = here ? 'here' : ks?.length ? 'some' : 'none'; b.ariaLabel = `${b.title}: ${LABEL[p]}`;
    b.onclick = (e) => { e.preventDefault(); edit(here ? say('Keyframe removed') : say('Keyframe added'), () => {
      if (!here) { const v = E.valueAt(l, p, t); (l.keys ??= {})[p] ??= []; l.keys[p].push({ t: frameTime(t), v }); l.keys[p].sort((a, c) => a.t - c.t); }
      else { l.keys[p] = ks.filter((k) => k !== here); if (!l.keys[p].length) { l[p] = here.v; delete l.keys[p]; } }
    }); };
    return b;
  };
  const control = (p) => {
    const v = E.valueAt(l, p, t), key = E.PROPS[p].anim && t >= 0 ? keyButton(p) : null, label = LABEL[p];
    const live = (i, read, ev = 'oninput') => { i[ev] = () => { begin(); write(l, p, read()); draw(); if (ev === 'onchange') commit(say`${label} changed`); }; if (ev === 'oninput') i.onchange = () => commit(say`${label} changed`); return field(label, i, key)[0]; };
    if (p === 'text') { const i = el('textarea', { value: v }); return live(i, () => i.value); }
    if (p === 'font') { const i = el('input', { value: v }); i.setAttribute('list', 'fonts'); return live(i, () => i.value.trim() || 'Archivo', 'onchange'); }
    if (p === 'sfx') { const i = options(Object.keys(SFX), v, Object.fromEntries(Object.entries(SFX).map(([k, x]) => [k, say(x.label)]))); i.onchange = () => { edit(say('Effect changed'), () => { l.sfx = i.value; l.end = +(l.start + SFX[i.value].dur).toFixed(4); }); listen(l); }; return field(label, i)[0]; }
    if (p === 'shape') { const i = options(E.SOLIDS, v); i.onchange = () => edit(say`Shape: ${NAMES[i.value]}`, () => { l.shape = i.value; if (i.value !== 'box' && l.depth === 1) l.depth = 0.3; if (i.value === 'text') l.text ||= '3D'; if (i.value === 'path') l.d ||= STAR; }); return field(label, i)[0]; }
    if (p === 'italic') { const i = el('input', { type: 'checkbox', checked: !!v }); return live(i, () => i.checked, 'onchange'); }
    if (p === 'align') { const i = options(['left', 'center', 'right'], v); return live(i, () => i.value, 'onchange'); }
    if (p === 'fill' || p === 'stroke' || p === 'highlight') {
      if (v && typeof v === 'object') return field(label, el('span', { textContent: say('Gradient (edit in the code)') }), key)[0];
      const c = el('input', { type: 'color', value: /^#[0-9a-f]{6}/i.test(v || '') ? v.slice(0, 7) : '#000000', ariaLabel: say`${label}, picker` }), i = el('input', { value: v ?? '', placeholder: say('none') });
      const set = (x) => { begin(); write(l, p, x || null); if (p === 'stroke' && x && !l.strokeWidth && !l.keys?.strokeWidth) l.strokeWidth = 6; draw(); };
      c.oninput = () => set((i.value = c.value)); i.oninput = () => (!i.value || CSS.supports('color', i.value)) && set(i.value); c.onchange = i.onchange = () => commit(say`${label} changed`);
      return field(label, el('span', { className: 'color' }, c, i), key)[0];
    }
    return number(label, v ?? 0, STEP[p] ?? 1, (n) => write(l, p, n), key);
  };
  const solid = l.type === '3d' && (E.isModel(l.src) ? 'model' : l.parts ? 'parts' : l.shape ?? 'box');
  const skip = (p) => (solid && !fits(solid, p)) || (p === 'sfx' && l.src) || ((p === 'lag' || p === 'parallax') && !l.parent) || (p === 'value' || p === 'decimals') && !String(l.text).includes('{value}') || (p === 'text' && l.captions) || (p === 'captionWords' || p === 'highlight') && !l.captions;
  const anim = (side, title) => {
    const a = l[side], set = (label, fn) => edit(label, () => fn((l[side] ??= { preset: 'fade', duration: 0.6 })));
    const preset = options(Object.keys(E.PRESETS).filter((p) => (p !== 'draw' || props.includes('trimEnd')) && (p !== 'turn' || solid)), a ? a.preset ?? '' : '', PRESET_NAMES, a && !a.preset ? say('Custom') : say('None'));
    preset.onchange = () => (preset.value ? set(`${title}: ${preset.selectedOptions[0].text}`, (k) => { k.preset = preset.value; }) : edit(say`${title} removed`, () => { delete l[side]; }));
    const rows = [field(say('Type'), preset)[0]];
    if (a) {
      const units = l.type === 'text' ? ['char', 'word', 'line'] : [];
      if (units.length) { const i = options(units, a.by, NAMES, say('Whole block')); i.onchange = () => set(say`${title} by ${i.selectedOptions[0].text.toLowerCase()}`, (k) => { if (i.value) { k.by = i.value; k.stagger ||= 0.04; } else delete k.by; }); rows.push(field(say('By'), i)[0]); }
      rows.push(number(say('Duration'), a.duration ?? 0.6, 0.05, (v) => { a.duration = Math.max(0.01, v); }));
      if (a.by || l.repeat) { rows.push(number(say('Interval'), a.stagger ?? 0, 0.01, (v) => { a.stagger = Math.max(0, v); })); const o = options(E.ORDERS, a.order ?? 'start'); o.onchange = () => set(say`${title}: order`, (k) => { k.order = o.value; }); rows.push(field(say('Order'), o)[0]); }
      const e = options(Object.keys(E.EASES), Array.isArray(a.ease) ? '' : a.ease ?? (side === 'in' ? 'out' : 'in'), {}, Array.isArray(a.ease) ? say('Custom curve') : undefined); e.onchange = () => set(say`${title}: curve`, (k) => { k.ease = e.value; }); rows.push(field(say('Curve'), e)[0]);
    }
    return group(title, ...rows);
  };
  const move = (d) => edit(say('Layer order changed'), () => { const i = s.layers.indexOf(l), j = i + d; if (j >= 0 && j < s.layers.length) { s.layers.splice(i, 1); s.layers.splice(j, 0, l); } });
  const code = el('textarea', { value: JSON.stringify(l, null, 1), spellcheck: false, ariaLabel: say('Layer code') });
  const open = box.querySelector('details')?.open, top = box.scrollTop;
  box.replaceChildren(
    el('div', { className: 'row-actions' }, el('button', { textContent: say('Duplicate'), onclick: duplicate }), el('button', { textContent: say('Delete'), onclick: remove }), el('button', { textContent: say('Forward'), title: say('Bring forward'), onclick: () => move(1) }), el('button', { textContent: say('Back'), title: say('Send backward'), onclick: () => move(-1) })),
    ...GROUPS.map(([title, list]) => { const has = list.filter((p) => props.includes(p) && !skip(p)); return has.length ? group(title, ...has.map(control)) : null; }).filter(Boolean),
    ...(solid === 'parts' ? [group(say('Parts'), ...l.parts.map((p) => {
      if (p.keys?.color || (p.src && E.isModel(p.src))) return null;
      const label = p.name || NAMES[p.shape], c = el('input', { type: 'color', value: /^#[0-9a-f]{6}/i.test(p.color ?? l.fill ?? '') ? (p.color ?? l.fill).slice(0, 7) : '#000000' });
      c.oninput = () => { begin(); p.color = c.value; draw(); }; c.onchange = () => commit(say`${label}: color changed`);
      return field(label, c)[0];
    }).filter(Boolean))] : []),
    ...(l.type === 'sound' ? [el('div', { className: 'row-actions' }, el('button', { textContent: say('▶ Listen'), onclick: () => listen(l) }), ...(l.speech ? [el('button', { className: 'mic', textContent: say('Edit narration'), onclick: () => openNarration(l) }), el('button', { textContent: say('Add captions'), onclick: () => addCaptions(l) })] : []))] : [anim('in', say('Entrance')), anim('out', say('Exit'))]),
    el('details', { open: !!open }, el('summary', { textContent: say('Layer code') }), code, el('button', { textContent: say('Apply code'), onclick: async () => {
      try { const n = JSON.parse(code.value), c = structuredClone(s); c.layers[s.layers.indexOf(l)] = n; for (const w of await apply(c, say('Code applied'))) toast(w); state.sel = n.id; refresh(); } catch (e) { toast(e.message); }
    } })),
    el('datalist', { id: 'fonts' }, ...FONTS.map((f) => new Option(f))));
  box.scrollTop = top;
}

// ---------- actions ----------
export const freeId = (base) => { let n = base, i = 2; while (layer(n)) n = `${base}-${i++}`; return n; };
function add(l) {
  const s = state.scene;
  if (state.playing) play(false);
  l = { id: freeId(l.type), start: frameTime(shown()), ...(l.type === 'sound' ? {} : { end: s.duration, x: s.width / 2, y: s.height / 2 }), ...l };
  if (l.type === 'sound') l.end ??= +(l.start + SFX[l.sfx].dur).toFixed(4);
  else
  if (l.end - l.start < 0.2) l.start = Math.max(0, frameTime(l.end - 1));
  begin(); s.layers.push(l); state.sel = l.id; commit(say('Layer added'));
}
const BASE = { sound: { sfx: 'whoosh' }, text: { text: say('Your text'), size: 140, fill: '#f1f1ee', in: { preset: 'reveal', by: 'char', stagger: 0.03, duration: 0.6, ease: 'outExpo' } }, rect: { width: 480, height: 270, fill: '#cf3a26', in: { preset: 'wipe', duration: 0.6, ease: 'outExpo' } }, ellipse: { width: 320, height: 320, fill: '#a9dcec', in: { preset: 'pop', duration: 0.6, ease: 'outBack' } }, polygon: { width: 360, height: 360, sides: 5, inner: 0.5, fill: '#e8b13a', in: { preset: 'spin', duration: 0.7, ease: 'outBack' } }, '3d': { shape: 'box', depth: 1, width: 460, height: 460, fill: '#cf3a26', rotateX: 22, rotateY: -35, floor: 0.3, in: { preset: 'turn', duration: 0.9, ease: 'outBack' } } };
function addCaptions(v) {
  if (!v.words?.length) return toast(say('This narration has no word times. Open "Edit narration" and create it again.'));
  const s = state.scene, m = Math.min(s.width, s.height), first = v.start + v.words[0][0];
  if (shown() < first || shown() >= v.end) seek(first + 0.05); // captions only exist while the voice speaks
  add({ type: 'text', name: say('Captions'), captions: v.id, start: 0, y: Math.round(s.height * 0.84), size: Math.round(m * 0.065), weight: 800, maxWidth: Math.round(s.width * 0.86), fill: '#ffffff', highlight: '#ffd23f', shadow: { y: 2, blur: Math.round(m * 0.015), color: '#000000cc' } });
}
function duplicate() { const l = layer(); if (l) { const c = structuredClone(l); c.id = freeId(l.id); if (l.type !== 'sound') { c.x += 40; c.y += 40; } begin(); state.scene.layers.splice(state.scene.layers.indexOf(l) + 1, 0, c); state.sel = c.id; commit(say('Layer duplicated')); } }
function remove() { const l = layer(); if (l) edit(say('Layer deleted'), (s) => { s.layers = s.layers.filter((k) => k !== l && k.captions !== l.id); for (const k of s.layers) for (const r of ['parent', 'matte']) if (k[r] === l.id) delete k[r]; }); }
// Plays a single sound layer.
async function listen(l) {
  ac ??= new AudioContext(); await ac.resume();
  const len = l.end - l.start + (l.repeat ? (l.repeat.count - 1) * (l.repeat.delay ?? 0.1) : 0);
  const buffer = await mixdown({ duration: len + 0.05, layers: [{ ...l, start: 0, end: l.end - l.start, hidden: false }] }, store.resolve);
  if (buffer) { const n = new AudioBufferSourceNode(ac, { buffer }); n.connect(ac.destination); n.start(); }
}
async function addFile(file) {
  try {
    const src = await store.putAsset(file);
    if (file.type.startsWith('audio/')) {
      const b = await loadSound(src, store.resolve);
      if (!b) throw new Error(say('the browser could not open this audio file'));
      const at = frameTime(shown());
      return add({ type: 'sound', name: `♪ ${file.name}`, src, start: at, end: +Math.min(state.scene.duration, at + b.duration).toFixed(4) });
    }
    if (E.isModel(file.name)) return add({ type: '3d', name: `⬡ ${file.name}`, src, width: 640, height: 640, rotateX: 15, rotateY: -30, floor: 0.3, in: { preset: 'fade', duration: 0.5 } });
    const img = new Image(); img.src = await store.resolve(src); await img.decode();
    const s = state.scene, k = Math.min(1, (s.width * 0.6) / img.naturalWidth, (s.height * 0.6) / img.naturalHeight);
    add({ type: 'image', name: file.name, src, width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k), in: { preset: 'fade', duration: 0.5 } });
  } catch (e) { toast(say`The file was not added: ${e.message}`); }
}

// Downloads an item of the library and returns the fields of its layer, with the file already stored in the project's assets.
export async function fromLibrary(id, { size = Math.round(Math.min(state.scene.width, state.scene.height) * 0.3), ...o } = {}) {
  const { layer: l, file } = await library.make(id, { size, ...o });
  if (file) l.src = await store.putAsset(file);
  return l;
}

// Creates the narration as a sound layer, or remakes the one with this id.
export async function narrate({ text = '', voice = voiceFor(lang), speed = 1, start, id }, by = '', status = () => {}, signal) {
  if (state.narration?.running) throw new Error(say('a narration is already being created'));
  const x = (state.narration = { running: true, by, text, stage: 'download', done: 0 }), project = state.scene.name;
  try {
    if (!VOICES[voice]) throw new Error(say`voice "${voice}" does not exist (${Object.keys(VOICES).join(', ')})`);
    if (!(speed >= 0.5 && speed <= 2)) throw new Error(say('speed goes from 0.5 to 2'));
    if (text.length > 5000) throw new Error(say('the text goes up to 5000 characters'));
    const find = () => { const l = id && layer(id); if (l && l.type !== 'sound') throw new Error(say`layer "${id}" is not a sound`); return l; };
    find();
    const { file, duration, marks, words } = await speak(text, voice, speed, (stage, done) => { Object.assign(x, { stage, done }); status(stage, done); }, signal);
    const src = await store.putAsset(file);
    if (state.scene.name !== project) throw new Error(say('the project changed while the narration was being created'));
    const { sfx, ...old } = find() || { id: id || freeId('narration'), type: 'sound' }, at = start ?? old.start ?? 0, s = structuredClone(state.scene), i = s.layers.findIndex((l) => l.id === old.id);
    const l = { ...old, name: `${text.trim().replace(/\s+/g, ' ').slice(0, 40)}`, src, speech: text, voice, speed, words, start: at, end: +(at + duration).toFixed(4) };
    s.layers.splice(i < 0 ? s.layers.length : i, i < 0 ? 0 : 1, l);
    x.warnings = await apply(s, say('Narration created'), by, [l.id]);
    if (l.end > s.duration + 0.05) x.warnings.push(say`the narration ends at ${l.end.toFixed(2)} s, but the animation ends at ${s.duration} s; increase the duration`);
    return Object.assign(x, { id: l.id, start: at, end: l.end, marks });
  } catch (e) { x.error = e.message; throw e; } finally { x.running = false; }
}

export async function exportVideo(format = 'mp4', scale = 1) {
  if (state.export?.running) throw new Error(say('an export is already in progress'));
  const s = structuredClone(state.scene), w = Math.round((s.width * scale) / 2) * 2, h = Math.round((s.height * scale) / 2) * 2, total = Math.round(s.duration * s.fps);
  if (w > 8192 || h > 8192) throw new Error(say('resolution above 8192 px'));
  if (format === 'webm') s.background = null;
  const x = (state.export = { running: true, done: 0, total, format }), btn = $('#export');
  let started = false;
  try {
    await E.preload(s);
    const track = await mixdown(s, store.resolve);
    if (!store.LOCAL) { Object.assign(x, await record(s, w, h, track, x, btn)); toast(say`Video downloaded: ${x.file}`); return; }
    if (track) await api('POST', 'export/audio', toWav([0, 1].map((c) => track.getChannelData(c))));
    await api('POST', 'export/start', JSON.stringify({ name: s.name, width: w, height: h, fps: s.fps, format, audio: !!track })); started = true;
    const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < total; i++) {
      E.render(c, s, i / s.fps, w / s.width);
      await api('POST', 'export/frame', c.getImageData(0, 0, w, h).data);
      x.done = i + 1; btn.textContent = `${Math.round((x.done / total) * 100)}%`;
    }
    btn.textContent = say('Finishing');
    Object.assign(x, await api('POST', 'export/end'));
    toast(say('Video ready: '), el('a', { href: x.url, target: '_blank', textContent: x.file }));
  } catch (e) { x.error = e.message; if (started) api('POST', 'export/cancel').catch(() => {}); throw e; }
  finally { x.running = false; btn.textContent = say('Export'); }
}

// Export for the hosted site, without ffmpeg: records the canvas while it plays.
// shortcut: records in real time and may drop frames on heavy scenes; switch to WebCodecs (Mediabunny) if that shows up.
async function record(s, w, h, track, x, btn) {
  const type = (x.format === 'webm' ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'] : ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.640033,opus', 'video/mp4']).find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error(say('this browser cannot record in that format; try the other one or use Chrome'));
  play(false);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'), stream = c.canvas.captureStream(0), video = stream.getVideoTracks()[0];
  let node;
  if (track) {
    ac ??= new AudioContext(); ac.resume();
    for (let i = 0; i < 10 && ac.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 100));
    if (ac.state !== 'running') throw new Error(say('click once on the page so the browser allows sound, then export again'));
    const out = new MediaStreamAudioDestinationNode(ac);
    node = new AudioBufferSourceNode(ac, { buffer: track }); node.connect(out); stream.addTrack(out.stream.getAudioTracks()[0]);
  }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2e7 }), parts = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = (e) => no(e.error); });
  E.render(c, s, 0, w / s.width);
  rec.start(); video.requestFrame(); node?.start();
  const t0 = performance.now();
  for (let done = 0; done < x.total - 1; ) {
    await new Promise(requestAnimationFrame);
    if (document.hidden) { rec.stop(); node?.stop(); throw new Error(say('keep this tab visible during the export')); }
    const i = Math.min(x.total - 1, Math.floor(((performance.now() - t0) / 1000) * s.fps));
    if (i > done) { E.render(c, s, i / s.fps, w / s.width); video.requestFrame(); done = i; x.done = i + 1; btn.textContent = `${Math.round((x.done / x.total) * 100)}%`; }
  }
  await new Promise((r) => setTimeout(r, 1000 / s.fps));
  rec.stop(); node?.stop(); await stopped;
  const file = `${s.name}.${x.format === 'webm' ? 'webm' : 'mp4'}`, a = el('a', { href: URL.createObjectURL(new Blob(parts, { type })), download: file });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return { file, path: say`${file} (the browser's downloads folder)` };
}

let toastTimer;
export function toast(...parts) { const t = $('#toast'); t.replaceChildren(...parts); t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), parts.length > 1 ? 15000 : 6000); }

$('#play').onclick = () => play();
$('#mute').onclick = () => { if (!muted && ac?.state === 'suspended') return void ac.resume(); muted = !muted; localStorage.setItem('acetato_muted', +muted); syncSound(true); };
$('#undo').onclick = () => timeTravel('undo', 'redo', say('Undone'));
$('#redo').onclick = () => timeTravel('redo', 'undo', say('Redone'));
$('#export').onclick = () => exportVideo($('#kind').value).catch((e) => toast(say`The export failed: ${e.message}`));
$('#format').onchange = (e) => { const [w, h] = e.target.value.split('x').map(Number); edit(say('Format changed'), (s) => { const dx = (w - s.width) / 2, dy = (h - s.height) / 2; for (const l of s.layers) if (!l.parent) { l.x += dx; l.y += dy; for (const k of l.keys?.x || []) k.v += dx; for (const k of l.keys?.y || []) k.v += dy; } s.width = w; s.height = h; }); };
$('#project').onchange = async (e) => {
  const v = e.target.value;
  if (v === '\0new') { e.target.value = state.scene.name; $('#new').returnValue = ''; $('#new form').reset(); return $('#new').showModal(); }
  try { if (v === '\0tour') return await tour(); await openProject(v); play(true); } catch (err) { toast(err.message); listProjects(); }
};
$('#new').onclose = () => { if ($('#new').returnValue === 'ok') newProject({ name: $('#new [name=name]').value, width: state.scene.width, height: state.scene.height }).catch((e) => toast(e.message)); };
for (const b of document.querySelectorAll('[data-add]')) b.onclick = () => add({ type: b.dataset.add, ...structuredClone(BASE[b.dataset.add]) });
const talk = $('#narrate'), talkForm = talk.querySelector('form');
let talkAbort;
talkForm.voice.append(...Object.entries(VOICES).map(([k, v]) => new Option(say(v.label), k)));
function openNarration(l) {
  talkForm.reset();
  talkForm.voice.value = l?.voice ?? voiceFor(lang);
  if (l) { talkForm.text.value = l.speech; talkForm.speed.value = l.speed; }
  talk.dataset.layer = l?.id ?? ''; talk.dataset.start = l?.start ?? frameTime(shown());
  talkBusy(false); $('#narrate-status').textContent = say('The first time, the voice is downloaded (about 100 MB) and kept in this browser. Your text does not leave this computer.');
  talk.showModal();
}
const talkBusy = (on) => { talkForm.querySelector('fieldset').disabled = on; talkForm.querySelector('.primary').disabled = on; };
$('#hear').onclick = () => hear(talkForm.voice.value).catch((e) => toast(e.message));
$('#narration').onclick = () => { if (state.playing) play(false); openNarration(); };
talk.onclose = () => talkAbort?.abort(new Error('closed'));
talkForm.onsubmit = async (e) => {
  if (e.submitter?.value === 'cancel') return;
  e.preventDefault(); talkBusy(true);
  const out = $('#narrate-status'), { signal } = (talkAbort = new AbortController());
  try {
    const x = await narrate({ text: talkForm.text.value, voice: talkForm.voice.value, speed: +talkForm.speed.value, start: +talk.dataset.start, id: talk.dataset.layer }, '', (stage, done) => { out.textContent = stage === 'download' ? say`Preparing the voice… ${Math.round(done * 100)}%` : say`Creating the narration… ${Math.round(done * 100)}%`; }, signal);
    talkAbort = null; talk.close(); select(x.id);
    if (x.warnings.length) toast(x.warnings.join('\n'));
  } catch (err) { if (!signal.aborted) { out.textContent = err.message; talkBusy(false); } }
};
// ---------- library ----------
const shelf = $('#library'), find = $('#find'), EXAMPLES = { icon: 'heart', emoji: 'face', logo: 'google', '3d': '' }; // what is shown before the first search
let searching, typing;
async function lookUp() {
  clearTimeout(typing); searching?.abort();
  const { signal } = (searching = new AbortController()), kind = find.kind.value, query = find.query.value.trim(), out = $('#found');
  find.solid.closest('label').hidden = kind !== 'icon' && kind !== 'logo';
  out.textContent = say('Searching…');
  try {
    const { items, total } = await library.search(kind, query || EXAMPLES[kind], { volume: !find.solid.closest('label').hidden && find.solid.checked, signal });
    out.textContent = !items.length ? say('Nothing found. Search in English, in one or two words: rocket, credit card.') : !query ? say('Type to search, in English: rocket, credit card.') : total > items.length ? say`${items.length} of ${total}. Use a more specific word to see others.` : say`Found: ${items.length}`;
    $('#items').replaceChildren(...items.map((x) => el('button', { title: x.id.startsWith('polyfork') ? x.name : `${x.name} (${x.id.split(':')[0]})`, onclick: (e) => pick(x, e.currentTarget) }, el('img', { src: x.thumb, alt: '', loading: 'lazy' }), el('span', { textContent: x.name }))));
    $('#items').scrollTop = 0;
  } catch (e) { if (!signal.aborted) { $('#items').replaceChildren(); out.textContent = e.message; } }
}
async function pick(x, btn) {
  const all = $('#items'), project = state.scene.name;
  all.inert = true; btn.classList.add('busy'); $('#found').textContent = say`Adding ${x.name}…`;
  try {
    const l = await fromLibrary(x.id, { solid: !find.solid.closest('label').hidden && find.solid.checked });
    if (!shelf.open || state.scene.name !== project) return; // closed or switched while it was downloading
    shelf.close(); add(l);
  } catch (e) { $('#found').textContent = e.message; } finally { all.inert = false; btn.classList.remove('busy'); }
}
find.onsubmit = (e) => { e.preventDefault(); lookUp(); };
find.query.oninput = () => { clearTimeout(typing); typing = setTimeout(lookUp, 250); };
find.onchange = (e) => { if (e.target !== find.query) lookUp(); };
$('#open-library').onclick = () => { if (state.playing) play(false); $('#credits').disabled = !library.creditsOf(state.scene).length; shelf.showModal(); find.query.focus(); lookUp(); };
$('#credits').onclick = async (e) => { const b = e.currentTarget; await navigator.clipboard.writeText(library.creditsOf(state.scene).join('\n')); b.textContent = say('Copied'); setTimeout(() => (b.textContent = say('Copy credits')), 1500); };
$('#add-image').onclick = () => $('#file').click();
$('#file').onchange = (e) => { for (const f of e.target.files) addFile(f); e.target.value = ''; };
$('#stage').ondragover = (e) => { e.preventDefault(); $('#stage').classList.add('drop'); };
$('#stage').ondragleave = () => $('#stage').classList.remove('drop');
$('#stage').ondrop = (e) => { e.preventDefault(); $('#stage').classList.remove('drop'); for (const f of e.dataTransfer.files) addFile(f); };
addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.target.matches('input, textarea, select') || document.querySelector('dialog[open]')) return;
  if (mod && k === 'z') { e.preventDefault(); return void (e.shiftKey ? $('#redo') : $('#undo')).click(); }
  if (mod && k === 'd') { e.preventDefault(); return duplicate(); }
  if (mod) return;
  if (k === ' ' && !e.target.matches('button')) { e.preventDefault(); play(); }
  if (k === 'escape') select(null);
  if ((k === 'delete' || k === 'backspace') && layer()) remove();
  if (k === ',' || k === '.') { if (state.playing) play(false); seek(frameTime(state.T + (k === '.' ? 1 : -1) / state.scene.fps)); }
  const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k], l = layer();
  if (d && l && e.target === over.canvas) { e.preventDefault(); const n = e.shiftKey ? 10 : 1, t = shown() - l.start; edit(say('Layer moved'), () => { write(l, 'x', E.valueAt(l, 'x', t) + d[0] * n); write(l, 'y', E.valueAt(l, 'y', t) + d[1] * n); }); }
});
new ResizeObserver(() => { fit(); timeline(); draw(); }).observe($('#stage'));
addEventListener('beforeunload', (e) => { if (dirty) { save().catch(() => {}); e.preventDefault(); } });

// ---------- startup ----------
E.setResolver(store.resolve);
try {
  await link(self, 'animation');
  const [last] = await projects(), seen = localStorage.getItem('acetato_intro'), here = sessionStorage.getItem('acetato_intro');
  if (seen && last && !here) await openProject(last.name); else await tour(!seen || (here && switched));
  listProjects();
} catch (e) { toast(e.message); refresh(); }
