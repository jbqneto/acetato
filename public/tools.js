// Tools the page offers to the agent through WebMCP.
import { guideFor, lang, say } from './i18n.js';
import * as E from './engine.js';
import { SFX } from './sounds.js';
import { VOICES } from './voice.js';
import { KINDS, search, themes } from './library.js';

let app, state;
export const use = (a) => { app = a; state = a.state; };

const text = (t) => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });
// Browser agents take text only: an image would arrive as a huge string, and a thrown error loses its message.
export const SEE = say('Images do not reach agents inside the browser. To check a moment, pause there with playback and look at the page.');
export async function plain(run, see) {
  try { return (await run()).content.map((c) => (c.type === 'image' ? see : c.text)).join('\n'); } catch (e) { return say`Error: ${e.message}`; }
}
const r1 = (n) => Math.round(n * 10) / 10;

export const GUIDE = `# Acetato: scene format
scene = {name, width, height, fps, duration, background, layers:[...]}. background: "#hex", gradient or null (transparent). layers[0] is at the back; the last one is in front. lang: "en" or "pt", separators of the numbers in {value}. Time in seconds, angles in degrees, sizes in scene px.

## Layer
{id, type, name?, start, end, x, y, ...props}
type: ${E.TYPES.join(' | ')}. "null" is invisible: use it as a parent to move a group or act as a camera.
x,y = center of the shape. In text: y = center of the block; x = center, left or right edge, depending on align. In path: origin of the drawing d.
Common: scale, scaleX, scaleY, rotation, skewX, opacity, blur, originX/originY (pivot 0..1, default .5), wipe (0..1) + wipeDir (right|left|down|up), blend (multiply, screen...), shadow {x,y,blur,color}, hidden.
text: text (\\n breaks the line), font (any Google Fonts family), size, weight, italic, align, tracking (px), lineHeight, maxWidth. Counter: text "$ {value}" + animated value + decimals.
rect: width, height, radius. ellipse: width, height. polygon: width, height, sides, inner (<1 makes a star). path: d (SVG). image: src, width, height, radius, fit (cover|contain). Uploaded files live in assets/. 3d: see the 3D section. For icons, emojis, flags, logos and ready-made objects, use the library tool instead of drawing them by hand or from memory; for a whole video, start with its theme.
Paint: fill, stroke, strokeWidth. Color "#hex" or {type:"linear"|"radial", angle, stops:[[0,"#.."],[1,"#.."]]}. Stroke: trimStart, trimEnd, trimOffset (0..1), cap, dash.
parent: id (inherits position, rotation, scale and opacity; x,y become relative to the parent).
matte: id (the layer only shows where the other one has paint; matteInvert inverts; the layer used as matte usually has hidden:true).

## Animation
keys: {prop: [{t, v, ease}]}. t is RELATIVE to the layer's start; ease is the curve ARRIVING at that keyframe. Animatable: ${Object.keys(E.PROPS).filter((p) => E.PROPS[p].anim).join(', ')}. Colors, gradients and paths with the same structure are interpolated too.
ease: ${Object.keys(E.EASES).join(', ')} or [x1,y1,x2,y2].
in / out: {preset, by, duration, stagger, order, ease, delay, from:{...}}. Presets: ${Object.keys(E.PRESETS).join(', ')} (draw needs a stroke).
  by (text): char | word | line. On a layer with repeat, stagger applies per copy. order: ${E.ORDERS.join(' | ')}.
  from adjusts or replaces the preset: x, y, scale, scaleX, scaleY, rotation, opacity, blur, wipe, trim, fill (color), clip.
  out finishes at end. Set end to the moment the layer should be gone.
loop: [{prop, amp, period, wave: sine|noise|drift, phase, spread, cycle}]. drift adds amp every period (continuous rotation). noise never repeats, unless cycle gives the seconds after which it does. spread offsets the copies. In text, by: char|word|line applies the loop to each unit (x, y, rotation, scale, opacity) and spread offsets the letters.
squash: (0 = off; 1 = normal) stretches along the motion and squashes on impact, automatically, from the layer's own x,y. With originY:1 the layer stays on the ground.
lag: seconds of delay behind the parent (inertia; adds up along a chain). parallax: how much of the parent's movement the layer follows (0 still, 1 together, >1 closer to the camera).
repeat: {count, x, y} line · {count, cols, x, y} grid · {count, radius, arc, angle, orient} circle. Extras: rotation, scale, opacity (cumulative), delay (delays each copy's keyframes), centered:false.

## Recipes: the name people use and how to do it
The page's intro ("Watch the intro", in the project menu) shows each one with its name.
fade in / fade out: preset fade. slide: in.from {x:-1500}, outExpo; leaves with inExpo. pop: preset pop + outBack. blur / focus: in.from {blur:60, opacity:0}. mask / reveal: preset reveal; behind another shape, matte.
stagger / cascade: by + stagger .03 to .09 (in repeat, per copy). typewriter: preset fade, by char, stagger .05, duration .01. wave: loop [{prop:"y", by:"char", amp:40, period:.9, spread:-.16}].
bounce: a fall with ease outBounce; or parabolas: keys.y goes up with [.3333,.6667,.6667,1] and down with [.3333,0,.6667,.3333], each hop lower and shorter; hold ~.05 s on the ground. Add squash:1.
squash & stretch: squash; by hand, scaleX = 1/scaleY to keep the volume.
anticipation: ease inBack or inOutBack; or a short keyframe in the opposite direction before the action.
overshoot / spring: outBack (light), spring (medium), outElastic (strong).
follow through / inertia: a chain of children with lag .04 to .08; the parent stops and they arrive later.
easing: linear = machine; out = arrives and lands; in = departs and leaves; inOut = goes from one point to another.
float: loop y sine, amp 10 to 50, period 2 to 4. wiggle / shake: loop noise on x, y and rotation, period .1 (nervous) to 1 (organic). continuous rotation: loop rotation drift amp 360.
seamless loop (background, video that repeats): every movement happens a whole number of times within the duration. sine and drift: periods that divide it; noise: cycle = duration; travel: evenly spaced copies moving a whole number of spacings, linear; cascade: the last copy at rest before the end. Compare the first and last frames with look.
parallax: null "camera" with keys.x; scenery with parent:"camera" and parallax .1 at the back, .5 in the middle, 1.4 in front.
morph: keys.d between paths with the same commands; sample the shapes with the same number of points, starting at the same angle.
trim path: keys.trimEnd 0→1 draws; then trimStart 0→1 erases. trail: repeat with delay and opacity. counter: "{value}".

## 3D (three.js)
Layer {type:"3d", x, y, width, height, ...}: the object is framed in the width x height box and becomes an image in the stack, so keys, in/out, loop, repeat, parent, matte, blur, shadow and blend work as on any other layer. It may go past the box without being cut. One 3d layer does not intersect another: things that must overlap or touch go in the SAME layer, in parts.
Single object: shape ${E.SOLIDS.join(' | ')}. depth = depth relative to the height (default .3; cube = 1; in torus it is the thickness). bevel 0..1 rounds the edges of box, text and path. text: text, font, weight, italic. path: d (SVG, holes allowed). src: "assets/x.glb" (ready-made model; fill tints it; clip picks its animation by name) or an image, placed on the front of box or around sphere and cylinder.
Rotation: rotateY spins like on a turntable (positive shows the object's left side), rotateX tilts (positive shows the top), rotation turns on the screen plane. Works in keys, loop and in/out.from. Preset turn: spins in.
Camera and light: fov (default 30; 10 almost no perspective; 60 dramatic), light (1), floor 0..1 (shadow on a floor, under the object; needs rotateX > 0). Material: fill (solid color only), metalness 0..1, roughness 0..1 (.1 mirror, .4 plastic, .9 matte).
parts: [{name, shape, size:[width, height, depth], pos:[x,y,z], rot:[degrees], scale, color, opacity, metalness, roughness, bevel, radius, explode:[x,y,z], text, font, d, src, keys}]. Any unit (mm, for example): the set is framed as assembled. Here y goes up, z comes towards the camera, and pos is the center of the part. radius rounds the corners of the plate seen from the front. A cylinder stands upright; rot [90,0,0] lays it towards the camera. Part keys: pos, rot, scale, color, opacity.
Exploded view: each part has explode (how far it moves away) and the layer animates explode 0→1. Without explode, a part moves away from the center.
3D recipes: logo or title: shape text or path, bevel .2, rotateY swinging between -35 and 25. product: parts in real measurements, 5 to 9 parts, assemble, spin, take apart slowly and hold for 1.5 s. continuous rotation: loop rotateY drift amp 360 period 8. flipping card: box with src, depth .04, rotateY -180→0. orbit: the part's keys.pos at 4 or more points of the circle, linear.
3D direction: a 3/4 angle (rotateX 12 to 28, rotateY -25 to -45) reads better than a front view. The object takes 60 to 70% of the frame. One accent color, for the part in action. Large metal surfaces with roughness .3 and up. A light part on a light background disappears: darken one of them. Always keep something moving slowly. Each 3d layer costs more than a 2D one; prefer few.

## Sound
Layer {id, type:"sound", sfx, start, volume (0..4, default 1), pitch (semitones), pan (-1..1), fadeIn, fadeOut, repeat:{count, delay}}. end is optional: without it the natural duration applies; with it the effect stretches. Your own file: src instead of sfx (music, recording).
The effect begins at start, but its strongest point comes later. To match the image: start = moment of the event - peak. sfx (duration; peak in s): ${Object.entries(SFX).map(([k, x]) => `${k} (${x.dur}; ${+(x.dur * x.peak).toFixed(2)})`).join(', ')}.
Use: whoosh/swish on entrances, exits and camera moves; pop/boing on things that grow or bounce; thud/impact on landings and titles; type/tick with repeat at the same pace as the letter stagger or counter; riser ends at the climax; ding/sparkle on the sign-off. A few quiet ones (volume .2 to .7) sound better than one on every movement.

## Narration
The narrate tool turns text into speech and adds it as a sound layer. Voices: ${Object.entries(VOICES).map(([k, v]) => `${k} (${v.label.split(' · ')[1]})`).join(', ')}. Use the voice of the language of the text.
Create the narration BEFORE animating: the result gives the time each sentence starts; make each scene enter with its sentence and set the duration of the animation to the end of the narration plus ~1 s. About 2.5 words per second. Write for the ear: short sentences, symbols and abbreviations spelled out. To change the text, call narrate again with the same id. Under narration, keep music and effects at volume .1 to .3.
Each word: the narration layer has words: [[start, word], ...], seconds from the layer's start. Read them in get_scene to land a movement on a word: scene time = start + word time.
Captions: a text layer {type:"text", captions:"<narration id>", start:0, end:<scene duration>, x, y, size, maxWidth, fill, highlight:"#ffd23f"} shows, instead of text, the words being said, and follows the narration when it moves or changes. captionWords: words at a time (default 5; 1 to 3 suits vertical video). highlight: color of the word being said. in applies to each block; with by:"word", each word enters when it is said (stagger does not apply).

## Direction
A well composed frame comes before motion: hierarchy (what is read first), contrast, empty space, and repeated fonts and colors.
Animation with weight: anticipation, action, follow through; then a discreet secondary action (shadow, trail, sound) that supports the main one. Vary the length of the shots: equal timing everywhere tells no story.
Plan the timing first. Entrances of 0.4 to 0.9 s with out/outExpo; shorter exits with in/inExpo. Overlap actions by 0.1 to 0.2 s. Leave ~0.3 s per word for reading. Vary the presets: everything fading in at the center looks generic.
After editing, ALWAYS use look at the key moments (including halfway through transitions) and fix whatever is cut off, overlapping or unreadable.`;

async function look({ times, width } = {}) {
  await E.preload(state.scene);
  const s = state.scene, last = s.duration - 1 / s.fps;
  const ts = (times?.length ? times : Array.from({ length: 6 }, (_, i) => ((i + 0.5) / 6) * s.duration)).slice(0, 16).map((t) => Math.min(last, Math.max(0, +t || 0)));
  const wide = s.width >= s.height, cols = Math.min(ts.length, ts.length === 1 ? 1 : wide ? (ts.length <= 4 ? 2 : ts.length <= 9 ? 3 : 4) : 6), rows = Math.ceil(ts.length / cols);
  const tw = Math.round(Math.min(width || 1600 / cols, 1600 / cols, (ts.length === 1 ? 1200 : 760) * (s.width / s.height))), k = tw / s.width, th = Math.round(s.height * k), bar = 22, gap = 6;
  const sheet = new OffscreenCanvas(cols * (tw + gap) - gap, rows * (th + bar + gap) - gap).getContext('2d'), tile = new OffscreenCanvas(tw, th).getContext('2d');
  sheet.fillStyle = '#eceded'; sheet.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height);
  ts.forEach((t, i) => {
    const x = (i % cols) * (tw + gap), y = Math.floor(i / cols) * (th + bar + gap);
    E.render(tile, s, t, k);
    sheet.fillStyle = '#22262a'; sheet.font = '600 14px sans-serif'; sheet.fillText(`${t.toFixed(2)} s`, x + 4, y + 16);
    if (!s.background) { sheet.fillStyle = '#9aa09b'; sheet.fillRect(x, y + bar, tw, th); }
    sheet.drawImage(tile.canvas, x, y + bar);
  });
  const blob = await sheet.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
  const data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
  // Resting boxes (without in/out) help check alignment without guessing from the image.
  const boxes = ts.length > 2 ? [] : ts.map((t) => `${t.toFixed(2)} s: ` + s.layers.filter((l) => !l.hidden && E.isVisual(l) && E.visibleAt(l, t)).map((l) => {
    const q = E.quadOf(s, l, t), X = q.map((p) => p.x), Y = q.map((p) => p.y), a = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].map(r1);
    return `${l.id} [${a.join(', ')}]${a[0] < 0 || a[1] < 0 || a[2] > s.width || a[3] > s.height ? say(' (goes past the edge)') : ''}`;
  }).join('; '));
  return [{ type: 'image', data, mimeType: 'image/jpeg' }, ...(boxes.length ? [text(say`Resting boxes [left, top, right, bottom]\n${boxes.join('\n')}`)] : [])];
}
const report = async (msg, warnings, times) => [text([msg, ...warnings.map((w) => say`Warning: ${w}`)].join('\n')), ...(times?.length ? await look({ times }) : [])];

// Merge: new fields replace; null deletes; keys merges by property.
export function mergeLayer(old, patch) {
  const l = { ...old };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null && k !== 'fill' && k !== 'stroke') delete l[k];
    else if (k === 'keys') { l.keys = { ...old.keys, ...v }; for (const p of Object.keys(l.keys)) if (l.keys[p] === null) delete l.keys[p]; }
    else l[k] = v;
  }
  return l;
}

const LOOK = { type: 'array', items: { type: 'number' }, description: 'Moments (s) to return as an image after the edit' };
export const TOOLS = {
  guide: ['Manual of the scene format, presets, curves and motion direction. Read it before creating for the first time.', {}, async () => [text(guideFor(GUIDE))]],
  get_scene: ['Current scene as JSON, plus what the user has selected, the playhead time and the last export. Read it before editing: the user also changes the scene.', {}, async () => [text({ scene: state.scene, ui: { selected: state.sel, time: r1(state.T * 10) / 10, playing: state.playing }, canUndo: state.undo.length, export: state.export })]],
  set_scene: ['Replaces the whole scene and starts playing. With a "name" different from the current one, it becomes a new project and the previous one stays saved.', { scene: { type: 'object', description: 'Complete scene (see guide)' }, look: LOOK }, async ({ scene, look: t }) => {
    if (!scene || !Array.isArray(scene.layers)) throw new Error(say('scene.layers must be a list'));
    const w = await app.apply({ lang: !scene.name || scene.name === state.scene.name ? state.scene.lang : lang, ...scene, name: scene.name || state.scene.name }, say`created the scene with ${scene.layers.length} layers`, app.AGENT, scene.layers.map((l) => l.id));
    app.play(false); app.seek(0); app.play(true);
    return report(say`Scene "${state.scene.name}" is live: ${state.scene.layers.length} layers, ${state.scene.duration} s.`, w, t);
  }, ['scene']],
  edit_scene: ['Edits part of the scene: general settings, new or changed layers (merged by id), removals and order. One undo step per call.', {
    settings: { type: 'object', description: 'width, height, fps, duration, background' },
    upsert: { type: 'array', items: { type: 'object' }, description: 'Layers by id. Only the fields you send change; null deletes the field; keys merges by property. A new id goes in front.' },
    remove: { type: 'array', items: { type: 'string' }, description: 'ids to remove' },
    order: { type: 'array', items: { type: 'string' }, description: 'ids from back to front' }, look: LOOK,
  }, async ({ settings = {}, upsert = [], remove = [], order, look: t }) => {
    const s = structuredClone(state.scene), { layers: _, name: __, ...rest } = settings;
    Object.assign(s, rest);
    const lost = remove.filter((id) => !s.layers.some((l) => l.id === id));
    if (lost.length) throw new Error(say`layers not found: ${lost.join(', ')}`);
    s.layers = s.layers.filter((l) => !remove.includes(l.id));
    for (const p of upsert) {
      const i = s.layers.findIndex((l) => l.id === p.id);
      if (i >= 0) s.layers[i] = mergeLayer(s.layers[i], p);
      else if (!p.type) throw new Error(say`layer "${p.id}" does not exist; to create it, give a type`);
      else s.layers.push(mergeLayer({}, p));
    }
    if (order) { const at = (l) => { const i = order.indexOf(l.id); return i < 0 ? Infinity : i; }; s.layers = s.layers.map((l, i) => [l, i]).sort((a, b) => (at(a[0]) === at(b[0]) ? a[1] - b[1] : at(a[0]) - at(b[0]))).map((q) => q[0]); }
    const what = [upsert.length && say`${upsert.length} edited`, remove.length && say`${remove.length} deleted`, order && say('order'), Object.keys(rest).length && say('general settings')].filter(Boolean).join(', ') || say('nothing changed');
    const w = await app.apply(s, say`edited: ${what}`, app.AGENT, upsert.map((l) => l.id));
    return report(say`Done: ${what}.`, w, t);
  }],
  library: ['Ready-made icons, emojis, flags, logos and 3D models, free to use. With no parameters, lists the themes. With theme, returns a selection of items that go together. With query, searches and returns ids. With id, adds that item to the scene as a normal layer.', {
    kind: { type: 'string', enum: KINDS, description: 'What to search for. emoji includes country flags' }, query: { type: 'string', description: 'One or two words, in English or Portuguese. "kit:ID" lists a 3D kit and "kit:ID word" searches inside it' },
    theme: { type: 'string', description: 'Subject of the video, such as religion, money or space. Returns icons, emojis, logos, 3D models and 3D kits' },
    id: { type: 'string', description: 'Item returned by the search' }, size: { type: 'number', description: 'Largest side, in scene px. Default: 30% of the smaller side of the scene' },
    color: { type: 'string', description: 'Color of icons and one-color logos' }, solid: { type: 'boolean', description: 'Turns a filled icon or one-color logo into a 3D object. In the search, returns only the ones that allow it' },
    layer: { type: 'object', description: 'Other fields of the layer: id, name, x, y, start, end, in, out, keys, parent. null removes a default one' }, look: LOOK,
  }, async ({ kind = 'icon', query, theme, id, size, color, solid, layer = {}, look: t }) => {
    if (!id) {
      if (!query?.trim()) {
        const found = Object.entries(await themes(theme)), [one] = found;
        if (!theme?.trim() || !one) return [text(`${theme?.trim() ? `${say`There is no theme "${theme}".`} ` : ''}${say('Themes:')}\n${Object.entries(await themes()).map(([k, t]) => `${k} (${t.pt})`).join('\n')}`)];
        return [text([...KINDS, 'kits'].filter((k) => one[1][k]).map((k) => `${k}: ${one[1][k].join(', ')}`).join('\n') + (one[1].kits ? `\n${say('A kit is a set of 3D models in the same style: search with query "kit:ID" to list it.')}` : ''))];
      }
      const { items, weak } = await search(kind, query.trim(), { volume: solid, limit: 40 });
      return [text(items.length ? (weak ? `${say('No title has these words, so check the names before using one.')}\n` : '') + items.map((x) => (/^(polyfork|circle-flags):/.test(x.id) ? `${x.id} (${x.name})` : x.id)).join('\n') : say('Nothing found. Try another word, or call it with no parameters to see the themes.'))];
    }
    if (size !== undefined && !(size >= 1 && size <= 8192)) throw new Error(say('size goes from 1 to 8192'));
    const project = state.scene.name, made = await app.fromLibrary(id, { size, color, solid });
    if (state.scene.name !== project) throw new Error(say('the project changed while the item was downloading'));
    const s = structuredClone(state.scene), l = mergeLayer({ ...made, id: app.freeId(id.split(':')[1]) }, layer);
    s.layers.push(l);
    const w = await app.apply(s, say`added ${l.name} from the library`, app.AGENT, [l.id]);
    return report(say`Layer "${l.id}" (${l.type}) added. Edit it with edit_scene.${l.credit ? say` Credit: ${l.credit}` : ''}`, w, t);
  }],
  narrate: ['Creates spoken narration from text, as a sound layer, and returns when each sentence starts. It runs on the user\'s computer; the first time downloads about 100 MB. If it answers "In progress", call it again with no parameters to follow up.', {
    text: { type: 'string', description: 'Text to be spoken, up to 5000 characters' }, voice: { type: 'string', enum: Object.keys(VOICES), description: 'dora, alex and faber speak Portuguese; the others speak English' },
    start: { type: 'number', description: 'Moment (s) when the narration starts. Default: 0' }, speed: { type: 'number', description: '0.5 to 2. Default: 1' }, id: { type: 'string', description: 'id of the layer: an existing narration is replaced' },
  }, async (a) => {
    let x = state.narration;
    const other = a.text !== undefined && a.text !== x?.text;
    if (x?.running && (other || x.by !== app.AGENT)) throw new Error(say('a narration is already being created'));
    if (!x?.running && (other || !x?.unread)) {
      if (!a.text) throw new Error(say('write the text to be narrated'));
      app.narrate(a, app.AGENT).catch(() => {});
      x = state.narration; x.unread = true;
    }
    for (let i = 0; i < 100 && x.running; i++) await new Promise((r) => setTimeout(r, 200)); // WebMCP cuts calls off at 30 s
    if (x.running) return [text(x.stage === 'download' ? say`In progress: preparing the voice, ${Math.round(x.done * 100)}%.` : say`In progress: creating the narration, ${Math.round(x.done * 100)}%.`)];
    x.unread = false;
    if (x.error) throw new Error(x.error);
    return report(say`Narration ready: layer "${x.id}", from ${x.start.toFixed(2)} to ${x.end.toFixed(2)} s. Start of each sentence:\n${x.marks.map((m) => `${(x.start + m.t).toFixed(2)} s: ${m.text}`).join('\n')}`, x.warnings);
  }],
  look: ['Shows the animation as an image: one frame or a sheet with several moments. With 1 or 2 moments, it also returns the box of each layer.', { times: { type: 'array', items: { type: 'number' }, description: 'Moments in seconds, up to 16. Default: 6 evenly spread.' }, width: { type: 'number', description: 'Width of each frame in px' } }, look],
  playback: ['Controls the player the user sees.', { action: { type: 'string', enum: ['play', 'pause', 'seek'] }, time: { type: 'number' }, select: { type: 'string', description: 'id of the layer to select' } }, async ({ action, time, select }) => {
    if (action === 'pause' || action === 'seek') app.play(false);
    if (time !== undefined) app.seek(time);
    if (select !== undefined) { if (select && !app.layer(select)) throw new Error(say`layer "${select}" does not exist`); app.select(select || null); }
    if (action === 'play') app.play(true);
    return [text(say`${state.playing ? say('Playing') : say('Paused')} at ${state.T.toFixed(2)} s`)];
  }],
  history: ['Undoes or redoes the last edit, by the user or the agent.', { action: { type: 'string', enum: ['undo', 'redo'] } }, async ({ action }) => {
    const ok = action === 'redo' ? app.timeTravel('redo', 'undo', say('redid the last step'), app.AGENT) : app.timeTravel('undo', 'redo', say('undid the last step'), app.AGENT);
    return [text(ok ? say('Done.') : say('There is nothing to undo or redo.'))];
  }, ['action']],
  project: ['Lists, opens or creates projects. Everything is saved automatically.', { action: { type: 'string', enum: ['list', 'open', 'new'] }, name: { type: 'string' }, settings: { type: 'object', description: 'For new: width, height, fps, duration, background' } }, async ({ action, name, settings }) => {
    if (action === 'open') await app.openProject(name);
    else if (action === 'new') await app.newProject({ ...settings, name });
    else return [text((await app.projects()).map((p) => p.name).join('\n') || say('No saved projects.'))];
    return [text(say`Project open: ${state.scene.name}`)];
  }, ['action']],
  export_video: ['Exports to a file: mp4 (H.264) or webm (transparent background, to overlay in editors), with the soundtrack. If it answers "In progress", call it again to follow up.', { format: { type: 'string', enum: ['mp4', 'webm'] }, scale: { type: 'number', description: '1 = scene size; 2 = double' } }, async ({ format = 'mp4', scale = 1 }) => {
    if (!state.export?.running && !(state.export?.unread)) { app.exportVideo(format, scale).catch(() => {}); state.export.unread = true; }
    const x = state.export;
    for (let i = 0; i < 100 && x.running; i++) await new Promise((r) => setTimeout(r, 200)); // WebMCP cuts calls off at 30 s
    if (x.running) return [text(say`In progress: ${x.done} of ${x.total} frames.`)];
    x.unread = false;
    if (x.error) throw new Error(x.error);
    return [text(say`Video ready: ${x.path}`)];
  }],
};
