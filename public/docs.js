// Guide page: live effects, sounds, voices and the agent's tools, always read from the code itself.
import { lang, say } from './i18n.js';
import * as E from './engine.js';
import { EFFECTS } from './effects.js';
import { SFX, mixdown } from './sounds.js';
import { VOICES, hear } from './voice.js';
import { TOOLS as ANIMATION } from './tools.js';
import { TOOLS as DRAWING } from './paint-tools.js';
import { zip } from './zip.js';

const $ = (q) => document.querySelector(q);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-');
const copies = (button, text) => { button.onclick = async () => { await navigator.clipboard.writeText(text); button.textContent = say('Copied'); setTimeout(() => (button.textContent = say('Copy')), 1500); }; };

// ---------- effects ----------
const HOLD = 0.7, visible = new Set(); // pause on the last frame before starting over
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
function paint(card, t) {
  const { canvas, scene } = card, w = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio));
  if (w && canvas.width !== w) { canvas.width = w; canvas.height = Math.round((w * 9) / 16); }
  E.render(card.ctx, scene, Math.min(t, scene.duration - 0.001), canvas.width / scene.width);
}
let running = false;
function loop(now) {
  if (paused || !visible.size) { running = false; return; }
  for (const c of visible) if (c.ready) paint(c, ((now - c.t0) / 1000) % (c.scene.duration + c.hold));
  requestAnimationFrame(loop);
}
const run = () => { if (!running && !paused) { running = true; requestAnimationFrame(loop); } };
const cards = new Map(), watch = new IntersectionObserver((list) => {
  for (const { target, isIntersecting } of list) {
    const c = cards.get(target);
    if (!isIntersecting) { visible.delete(c); continue; }
    visible.add(c);
    c.load ??= E.preload(c.scene).then(() => { c.ready = true; c.t0 = performance.now(); paint(c, c.scene.duration * 0.45); }); // fonts and three.js only when needed
    run();
  }
}, { root: $('#scroll'), rootMargin: '80px' });

for (const { title, list } of EFFECTS) {
  $('#effects').append(el('h3', { id: slug(title), textContent: title }), el('div', { className: 'cards' }, ...list.map(({ name, about, ask, scene, endless }) => {
    const canvas = el('canvas', { ariaLabel: say`Example of ${name}` }), copy = el('button', { textContent: say('Copy'), ariaLabel: say`Copy the request for ${name}` });
    canvas.setAttribute('role', 'img');
    copies(copy, ask);
    const code = scene.layers.map((l) => JSON.stringify(l)).join(',\n');
    cards.set(canvas, { canvas, ctx: canvas.getContext('2d'), scene: { ...E.normalize(scene), lang }, hold: endless || scene.layers.some((l) => l.out || l.loop) ? 0 : HOLD });
    watch.observe(canvas);
    return el('div', { className: 'card' }, canvas, el('h4', { textContent: name }), el('p', { textContent: about }), el('div', { className: 'ask' }, el('q', { textContent: ask }), copy), el('details', {}, el('summary', { textContent: say('Layer code') }), el('pre', { textContent: code })));
  })));
}
const motion = $('#motion'), label = () => { motion.textContent = paused ? say('Play the examples') : say('Pause the examples'); motion.ariaPressed = paused; };
motion.onclick = () => { paused = !paused; label(); for (const c of visible) c.t0 = performance.now(); run(); };
label();

// ---------- sounds and voices ----------
let ac, source;
$('#sounds .sounds').append(...Object.entries(SFX).map(([sfx, x]) => el('button', { textContent: `▶ ${say(x.label)}`, onclick: async () => {
  ac ??= new AudioContext(); await ac.resume();
  const buffer = await mixdown({ duration: x.dur + 0.05, layers: [{ id: sfx, type: 'sound', sfx, start: 0, end: x.dur }] });
  source?.stop(); source = new AudioBufferSourceNode(ac, { buffer }); source.connect(ac.destination); source.start();
} })));
$('.voices').append(...Object.entries(VOICES).map(([k, v]) => el('button', { textContent: `▶ ${say(v.label)}`, onclick: () => hear(k) })));

// ---------- skill ----------
const SKILL = new URL('skills/acetato/SKILL.md', import.meta.url).href;
$('#skill-ask').textContent = say`Install the skill at ${SKILL} with the name acetato, for all my projects. If I already have it, update it and keep what is in "Your lessons".`;
copies($('#skill-copy'), $('#skill-ask').textContent);
$('#skill-zip').onclick = async () => {
  try {
    const r = await fetch(SKILL, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const href = URL.createObjectURL(zip({ 'acetato/SKILL.md': await r.text() }));
    el('a', { href, download: 'acetato-skill.zip' }).click(); setTimeout(() => URL.revokeObjectURL(href), 10000);
    $('#skill-msg').textContent = '';
  } catch (e) { $('#skill-msg').textContent = say`The skill did not download: ${e.message}`; }
};

// ---------- tools ----------
const kind = (p) => (p.enum ? p.enum.join(' | ') : { string: say('text'), number: say('number'), object: say('object'), boolean: say('yes or no'), array: say('list') }[p.type] ?? '');
for (const [title, tools] of [[say('Animation'), ANIMATION], [say('Drawing'), DRAWING]]) {
  $('#tools').append(el('h3', { id: `tools-${slug(title)}`, textContent: title }), ...Object.entries(tools).map(([name, [about, props, , required = []]]) => el('div', { className: 'tool' },
    el('h4', { textContent: name }), el('p', { textContent: say(about) }),
    Object.keys(props).length ? el('dl', {}, ...Object.entries(props).flatMap(([k, p]) => [el('dt', { textContent: k }), el('dd', {}, el('b', { textContent: kind(p) + (required.includes(k) ? `, ${say('required')}` : '') }), p.description ? `. ${say(p.description)}` : '')])) : null)));
}

$('#toc').append(...[...document.querySelectorAll('article section')].flatMap((s) => [el('a', { href: `#${s.id}`, textContent: s.querySelector('h2').textContent }), ...[...s.querySelectorAll('h3')].map((h) => el('a', { href: `#${h.id}`, className: 'sub', textContent: h.textContent }))]));
document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
