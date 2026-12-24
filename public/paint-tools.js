// Tools of the Drawing tab that the page offers to the agent through WebMCP.
import { guideFor, say } from './i18n.js';
import * as P from './paint.js';

let app, state;
export const use = (a) => { app = a; state = a.state; };
const text = (t) => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });

export const GUIDE = `# Acetato · Drawing: how to paint
You paint on a real canvas, with layers, and the person sees every stroke appear. Sizes in canvas px, origin at the top left corner. Colors "#rrggbb" or "#rrggbbaa". Everything goes through paint_draw({ops:[...], label}): operations run in order, each call is one undo step, and if one of them is wrong none is applied.

## Workflow
1. paint_get: check the size, the layers and whether there is a reference. The person paints too.
2. paint_project new for a new drawing (do not paint over the person's work unless they ask).
3. Paint in stages, back to front and large to small: background, color masses, shadow and light, outlines, details, highlights. One layer per subject.
4. After each stage, paint_look. Zoom in with region on the hard parts (face, hands). Fix before moving on. Compare with the reference: paint_look {source:"reference"}.

## Operations
Common to almost all: layer (id; default = active layer), opacity 0..1, blend (${Object.keys(P.BLENDS).join(', ')}), clip (SVG path that limits the paint, or "selection"), mask (id of another layer: only paints where it has paint), lock:true (only paints where this layer already has paint), erase:true (erases instead of painting).
- stroke {brush, color, size, points:[x,y,x,y,...] or [[x,y,pressure],...] | lines:[[...],[...]] | d:"SVG path", taper 0..0.5 or [start,end], smooth}. lines paints several identical strokes at once: use it for hair, hatching, grass. Brushes: ${Object.entries(P.BRUSHES).map(([k, b]) => `${k} (${b.label})`).join(', ')}. ink tapers at the ends; oil shows the bristles and runs out of paint; airbrush builds up: good for shadows.
- smudge {points|d, size, strength 0..1}: drags the paint already on the layer; use it to blend skin tones.
- path {d, fill, stroke, strokeWidth, x, y, scale, blur}; rect {x, y, width, height, radius, fill, stroke}; ellipse {x, y = center, width, height}; line {x, y, x2, y2, stroke, strokeWidth}; polygon {points}. blur softens the edge.
- fill {fill}: the whole layer. fill and stroke accept a gradient: {type:"linear", from:[x,y], to:[x,y], stops:[[0,"#..."],[1,"#..."]]} or {type:"radial", at:[x,y], r, stops}.
- bucket {x, y, color, tolerance, all}: paint bucket. text {text, x, y = baseline, size, color, font (Google Fonts), weight, italic, align, rotation}.
- pixels {x, y, scale, palette:{"a":"#..."}, rows:["a12b3.4"]}: a grid of pixels. A letter followed by a number repeats; "." is empty. scale = canvas px per cell.
- trace {cols, x, y, width, height, palette:["#..."] or colors:n, tone, dither 0..1, adjust:{brightness, contrast, saturate, ...}, crop:[x,y,w,h]}: recreates the reference in blocks. palette maps each block to the closest color. tone:true ignores color and uses the palette as a dark-to-light ramp: that is how to change the mood of the image.
- image {src: "reference" | URL | "assets/...", x, y, width, height}.
- filter {${Object.entries(P.FILTERS).map(([k, u]) => `${k}: ${u}`).join(', ')}, clip}; transform {x, y, scale, rotation, flipX, flipY, cx, cy}; clear {clip}.
- layer {id, name, opacity, blend, visible, index, active}: creates (above the active one, and becomes active) or changes; index 0 is the back. duplicate_layer {id, to}, merge_layer {id} (merges with the one below), delete_layer {id}. canvas {width, height, scale:true} changes the size.

## Pixel art
Create the canvas at its size in pixels (128×192, for example): the page enlarges it by itself and the default brush becomes a pixel of size 1. Draw with pixels, rect and stroke {brush:"pixel"}. paint_read returns the image as text in the pixels format: read a section, change it and send it back. Short palette (8 to 24 colors), with ramps that shift hue in the shadows. Dark outline in the color of the area, not pure black.

## Recreating an image ("redo this painting in style X")
1. The reference arrives in three ways: the person drops it on the Reference panel; paint_reference {src} with a URL that allows external use (upload.wikimedia.org does) or data:; in the local studio, copy the file to the assets/ folder and use "assets/name.png". If you only see the attachment in the chat and cannot reach the file, ask the person to drop it on the page.
2. Build the palette of the style first. trace with that palette gives a faithful base; on its own it only recolors. The style comes from what you redraw on top: clothes, background, objects, light, outline, frame. Do that on separate layers.
3. Without a reference, study the proportions and draw by masses; use paint_look often.
Faces: the eyes sit halfway down the head; measure positions on the reference with region before painting over it. A 2 px error in one eye already makes it someone else.

## Taste
One dominant color and one accent. Shadows have color (cool if the light is warm). Vary the stroke width. Leave a calm area near what matters. Avoid pure #000000 and #ffffff over large areas.`;

const pack64 = (blob) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
async function look({ region, width, layer, source } = {}) {
  const { doc } = state; let src;
  if (source === 'reference') { src = doc.reference; if (!src) throw new Error(say('there is no reference image')); }
  else if (layer) { src = P.layerOf(doc, layer)?.canvas; if (!src) throw new Error(say`layer "${layer}" does not exist`); }
  else { src = P.canvas(doc.width, doc.height); P.compose(doc, src.getContext('2d')); }
  const [x, y, w, h] = region || [0, 0, src.width, src.height];
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)) throw new Error(say('region is [x, y, width, height]'));
  const crisp = source !== 'reference' && doc.pixel, max = Math.min(1400, width || (crisp || region ? 1000 : 1200)), k = Math.min(max / Math.max(w, h), crisp ? Math.max(1, Math.floor(max / Math.max(w, h))) : region ? 6 : 1);
  const out = P.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), c = out.getContext('2d');
  c.fillStyle = '#c9cbc7'; c.fillRect(0, 0, out.width, out.height); // gray = transparent
  c.imageSmoothingEnabled = !crisp; c.imageSmoothingQuality = 'high'; c.drawImage(src, x, y, w, h, 0, 0, out.width, out.height);
  const blob = await new Promise((ok) => out.toBlob(ok, crisp ? 'image/png' : 'image/jpeg', 0.9));
  return [text(say`${source === 'reference' ? say('Reference') : layer ? say`Layer ${layer}` : say('Drawing')}, region ${x},${y} ${w}×${h} px, at ${+k.toFixed(2)}× scale.`), { type: 'image', data: await pack64(blob), mimeType: blob.type }];
}
const REGION = { type: 'array', items: { type: 'number' }, description: '[x, y, width, height] in px' };
export const SEE = say('Images do not reach agents inside the browser. The drawing is open on the page: look at it there, or use paint_read to get it as text.');
export const TOOLS = {
  paint_guide: ['Drawing: manual of the painting operations, brushes, pixel art and how to recreate an image in another style. Read it before the first drawing.', {}, async () => [text(guideFor(GUIDE))]],
  paint_get: ['Drawing: current state (size, layers from bottom to top, active layer, the person\'s selection, reference and colors).', {}, async () => {
    const { doc } = state, b = doc.selection?.points, xs = b?.map((p) => p[0]), ys = b?.map((p) => p[1]);
    return [text({ name: doc.name, width: doc.width, height: doc.height, pixel: doc.pixel, active: doc.active, layers: doc.layers.map(({ canvas, ...l }) => l), selection: b ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map(Math.round) : null, reference: doc.reference ? { width: doc.reference.width, height: doc.reference.height } : null, undo: state.undo.length })];
  }],
  paint_draw: ['Drawing: paints on the canvas. Runs a list of operations (stroke, path, pixels, trace, layer, filter...) described in paint_guide; the person sees the strokes appear.', {
    ops: { type: 'array', items: { type: 'object' }, description: 'Operations in order, each with an "op"' }, label: { type: 'string', description: 'What was painted, in a few words; the person sees it' }, instant: { type: 'boolean', description: 'true skips the stroke animation' }, look: { type: 'boolean', description: 'true returns the image after painting' },
  }, async ({ ops, label, instant, look: see }) => {
    if (!Array.isArray(ops) || !ops.length) throw new Error(say('give ops'));
    await app.run(ops, say`painted: ${label || ops.map((o) => o?.op).slice(0, 4).join(', ')}`, { by: app.AGENT, instant });
    return [text(say`Done: ${ops.length} operation(s).${ops.some((o) => o.op === 'trace') ? say` Palette used: ${state.doc.traced.join(' ')}` : ''}`), ...(see ? await look() : [])];
  }, ['ops']],
  paint_look: ['Drawing: shows the canvas as an image, whole or an enlarged region. It also shows the reference or a single layer.', { region: REGION, source: { type: 'string', enum: ['drawing', 'reference'] }, layer: { type: 'string' }, width: { type: 'number', description: 'Longest side of the image, up to 1400' } }, look],
  paint_read: ['Drawing: reads the canvas or the reference as text, in a grid of colors, in the same format as the pixels operation. Use it to measure positions and edit pixel by pixel.', {
    source: { type: 'string', enum: ['drawing', 'reference'] }, layer: { type: 'string' }, region: REGION, cols: { type: 'number', description: 'Grid columns, up to 160. Default: 1 per pixel when it fits.' }, colors: { type: 'number', description: 'How many colors, up to 48. Default 16.' }, palette: { type: 'array', items: { type: 'string' }, description: 'Use these colors' },
  }, async ({ source, layer, region, cols, colors = 16, palette }) => {
    const { doc } = state; let src;
    if (source === 'reference') { src = doc.reference; if (!src) throw new Error(say('there is no reference image')); }
    else if (layer) { src = P.layerOf(doc, layer)?.canvas; if (!src) throw new Error(say`layer "${layer}" does not exist`); }
    else { src = P.canvas(doc.width, doc.height); P.compose(doc, src.getContext('2d', { willReadFrequently: true })); }
    if (palette && (!palette.length || palette.length > P.KEYS.length || !palette.every(P.isColor))) throw new Error(say`palette takes 1 to ${P.KEYS.length} "#rrggbb" colors`);
    const crop = region || [0, 0, src.width, src.height];
    if (crop.length !== 4 || !crop.every(Number.isFinite) || !(crop[2] > 0 && crop[3] > 0)) throw new Error(say('region is [x, y, width, height]'));
    const n = Math.max(1, Math.min(160, Math.round(cols || crop[2]))), rows = Math.max(1, Math.min(320, Math.round((n * crop[3]) / crop[2])));
    const g = P.readGrid(src, { cols: n, rows, crop, palette, colors: Math.max(2, Math.min(48, colors)) }), at = (i) => (i === 255 ? '.' : P.KEYS[i]);
    return [text({ cols: n, rows: rows, cell: +(crop[2] / n).toFixed(3), palette: Object.fromEntries(g.palette.map((c, i) => [P.KEYS[i], c])), grid: Array.from({ length: rows }, (_, y) => P.pack(Array.from(g.index.subarray(y * n, (y + 1) * n), at))) })];
  }],
  paint_reference: ['Drawing: loads or removes the reference image the person sent. Accepts a URL that allows external use, data: or assets/file (local studio).', { src: { type: 'string', description: 'Empty to remove' } }, async ({ src }) => {
    const c = src ? await app.loadPicture(src) : null;
    app.setReference(c, app.AGENT);
    return c ? [text(say`Reference: ${c.width}×${c.height} px.`), ...(await look({ source: 'reference', width: 900 })).slice(1)] : [text(say('No reference.'))];
  }],
  paint_history: ['Drawing: undoes or redoes the last step, by the person or the agent.', { action: { type: 'string', enum: ['undo', 'redo'] } }, async ({ action }) => [text((action === 'redo' ? app.timeTravel('redo', 'undo', say('redid the last step'), app.AGENT) : app.timeTravel('undo', 'redo', say('undid the last step'), app.AGENT)) ? say('Done.') : say('There is nothing to undo or redo.'))], ['action']],
  paint_project: ['Drawing: lists, opens or creates drawings. Everything is saved automatically.', { action: { type: 'string', enum: ['list', 'open', 'new'] }, name: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, background: { type: ['string', 'null'], description: '"#rrggbb" or null for transparent' }, pixel: { type: 'boolean', description: 'Pixel art: no smoothing. Default true on canvases up to 256 px.' } }, async ({ action, name, ...settings }) => {
    if (action === 'open') await app.openProject(name);
    else if (action === 'new') await app.newProject({ ...settings, name });
    else return [text((await app.projects()).map((p) => p.name).join('\n') || say('No saved drawings.'))];
    return [text(say`Drawing open: ${state.doc.name}, ${state.doc.width}×${state.doc.height} px${state.doc.reference ? say(', with a reference') : ''}.`)];
  }, ['action']],
  paint_export: ['Drawing: downloads the image in the person\'s browser.', { format: { type: 'string', enum: ['png', 'jpeg'] }, scale: { type: 'number', description: '1 to 16; use 4 or more for pixel art' } }, async ({ format = 'png', scale = 1 }) => [text(say`Downloaded: ${await app.exportImage(format, Math.max(1, Math.min(16, Math.round(scale))))} (the browser's downloads folder)`)]],
};
