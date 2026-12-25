// 3D layers. three.js draws all of them on a single canvas, and the engine pastes the result as if it were an image.
// The pose depends only on the requested time: nothing accumulates between frames.
import { say } from './i18n.js';
import * as T from './three.js';
import { PROPS, isModel, loadImage, resolveSrc, valueAt } from './engine.js';

const rad = (d) => (d * Math.PI) / 180;

// ---------- fonts, textures and models ----------
const assets = new Map();
const asset = (key, make) => {
  if (!assets.has(key)) {
    const a = { value: null };
    a.ready = make().then((v) => { a.value = v; return v.note ?? null; }, (e) => { assets.delete(key); return e.message; });
    assets.set(key, a);
  }
  return assets.get(key);
};
const fontOf = (p) => {
  const fam = p.font ?? PROPS.font.def, id = fam.trim().toLowerCase().replace(/\s+/g, '-'), w = p.weight ?? PROPS.weight.def, style = p.italic ? 'italic' : 'normal';
  return asset(`font ${id} ${w} ${style}`, async () => {
    const tries = [`${id}@latest/latin-${w}-${style}`, `${id}@latest/latin-${w}-normal`, `${id}@latest/latin-400-normal`, 'archivo@latest/latin-700-normal'];
    for (const [i, f] of tries.entries()) {
      const r = await fetch(`https://cdn.jsdelivr.net/fontsource/fonts/${f}.ttf`).catch(() => null);
      if (r?.ok) return { font: T.parseFont(await r.arrayBuffer()), note: i === 3 ? say`font "${fam}" does not exist for 3D text; using Archivo` : null };
    }
    throw new Error(say`the font "${fam}" for the 3D text did not load (it needs internet)`);
  });
};
const textureOf = (src) => asset(`texture ${src}`, async () => {
  const { img, ready } = loadImage(src), err = await ready;
  if (err) throw new Error(err);
  const map = Object.assign(new T.Texture(img), { colorSpace: T.SRGBColorSpace, anisotropy: 8, needsUpdate: true });
  return { map, aspect: img.naturalWidth / img.naturalHeight || 1 };
});
const modelOf = (src) => asset(`model ${src}`, async () => {
  try {
    const r = await fetch(await resolveSrc(src));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await new T.GLTFLoader().parseAsync(await r.arrayBuffer(), '');
  } catch (e) { throw new Error(say`3D model did not load: ${src} (${e.message})`); }
});
const picture = (p) => !!p.src && !isModel(p.src) && !['text', 'path'].includes(p.shape);
const assetOf = (p) => (isModel(p.src) ? modelOf(p.src) : picture(p) ? textureOf(p.src) : p.shape === 'text' ? fontOf(p) : null);

// ---------- parts ----------
// A layer without "parts" is a single part, described by its own properties.
function partsOf(l, g) {
  if (l.parts) return l.parts;
  const shape = l.shape ?? PROPS.shape.def, pic = l.src && !isModel(l.src) && shape === 'box' ? textureOf(l.src).value?.aspect ?? 1 : 1;
  return [{ shape, size: [pic, 1, ['sphere', 'cylinder', 'cone'].includes(shape) ? 1 : g('depth')], bevel: g('bevel'), text: l.text, font: l.font, weight: l.weight, italic: l.italic, d: g('d'), src: l.src, clip: l.clip }];
}
export async function load(layers) {
  try { stage(); } catch { return [say('this browser could not open WebGL; 3D layers do not appear')]; }
  const parts = layers.flatMap((l) => partsOf(l, (p) => valueAt(l, p, 0)));
  const notes = await Promise.all(parts.map((p) => assetOf(p)?.ready));
  for (const p of parts) {
    const clips = p.clip && isModel(p.src) && modelOf(p.src).value?.animations;
    if (clips && !clips.some((c) => c.name === p.clip)) notes.push(say`the model ${p.src} has no animation "${p.clip}" (${clips.map((c) => c.name).join(', ') || say('none')})`);
  }
  return notes.filter(Boolean);
}

const geometries = new Map(), objects = new Map();
// Keeps the most recently used ones and frees the GPU memory of the oldest.
const recent = (map, max, key, make, free) => {
  let v = map.get(key);
  if (v) map.delete(key); else v = make();
  map.set(key, v);
  if (map.size > max) { const [k, old] = map.entries().next().value; map.delete(k); free(old); }
  return v;
};
const letters = (p, { font }) => {
  const f = 1 / (font.tables.os2?.sCapHeight / font.unitsPerEm || 0.7); // height 1 = cap height
  return String(p.text ?? '').split('\n').map((line, i) => font.getPath(line, (-font.getAdvanceWidth(line, f) / 2), i * f * 1.1, f).toPathData(4)).join('');
};
// SVG outline with volume. size: [width, height, depth]; the drawing fits the width and height without distortion.
function extrude(d, [w, h, z], bevel, byHeight) {
  const shapes = new T.SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d.replace(/[^\w\s.,+-]/g, '')}"/></svg>`).paths.flatMap((q) => q.toShapes());
  if (!shapes.length) return null;
  const pts = shapes.flatMap((s) => s.getPoints(8)), X = pts.map((q) => q.x), Y = pts.map((q) => q.y), min = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), max = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const x0 = min(X), y0 = min(Y), dw = max(X) - x0 || 1, dh = max(Y) - y0 || 1, k = byHeight ? h : Math.min(w / dw, h / dh);
  const b = Math.min(bevel * 0.35 * Math.min(k * dw, k * dh, z * 2), z * 0.45) / k, depth = z / k;
  const geo = new T.ExtrudeGeometry(shapes, { depth: Math.max(1e-4, depth - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 14 });
  // SVG grows downwards: rotating around X fixes that without flipping the faces, and the back cap becomes the front one.
  geo.translate(-x0 - dw / 2, -y0 - dh / 2, b - depth / 2).rotateX(Math.PI).scale(k, k, k);
  const [caps, sides] = geo.groups, uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = caps.start; i < caps.start + caps.count; i++) uv.setXY(i, pos.getX(i) / (k * dw) + 0.5, pos.getY(i) / (k * dh) + 0.5);
  geo.clearGroups(); geo.addGroup(caps.start, caps.count / 2, 1); geo.addGroup(caps.start + caps.count / 2, caps.count / 2 + sides.count, 0);
  const front = geo.groups.map((q) => ({ ...q })), smooth = T.toCreasedNormals(geo, rad(32));
  smooth.groups = front;
  return smooth;
}
const roundRect = (w, h, r) => { const x = w / 2, y = h / 2, a = (ex, ey) => `A${r} ${r} 0 0 1 ${ex} ${ey}`; return `M${r - x} ${-y}H${x - r}${a(x, r - y)}V${y - r}${a(x - r, y)}H${r - x}${a(-x, y - r)}V${r - y}${a(r - x, -y)}Z`; };
// Material groups: 0 = body, 1 = the face that takes the image.
function geometry(p, loaded) {
  const [w, h, z] = p.size, bevel = Math.min(1, Math.max(0, p.bevel ?? PROPS.bevel.def)), paint = (geo, faces) => { geo.groups.forEach((q, i) => { q.materialIndex = +faces.includes(i); }); return geo; };
  if (p.shape === 'text') return extrude(letters(p, loaded), p.size, bevel, true);
  if (p.shape === 'path') return extrude(p.d ?? '', p.size, bevel);
  if (p.shape === 'box' && p.radius > 0) return extrude(roundRect(w, h, Math.min(p.radius, w / 2, h / 2)), p.size, bevel);
  if (p.shape === 'torus') { const r = Math.min(z / w, 0.5) / 2; return new T.TorusGeometry(0.5 - r, r, 28, 96).scale(w, h, w); }
  if (p.shape === 'sphere') { const geo = new T.SphereGeometry(0.5, 72, 48).scale(w, h, z); geo.addGroup(0, Infinity, 1); return geo; }
  if (p.shape === 'cylinder') return paint(new T.CylinderGeometry(0.5, 0.5, 1, 72).scale(w, h, z), [0]);
  if (p.shape === 'cone') return paint(new T.ConeGeometry(0.5, 1, 72).scale(w, h, z), [0]);
  // Without segments, RoundedBoxGeometry ignores the size and returns a cube of side 1.
  return paint(bevel ? new T.RoundedBoxGeometry(w, h, z, 4, bevel * 0.5 * Math.min(w, h, z)) : new T.RoundedBoxGeometry(1, 1, 1, 0).scale(w, h, z), [4]);
}
const seen = (p) => p.opacity !== undefined || !!p.keys?.opacity;
function build(parts, loaded) {
  const root = new T.Object3D(), nodes = [];
  parts.forEach((p, i) => {
    if (loaded[i] === undefined) return; // still loading
    const node = new T.Object3D(), material = () => new T.MeshStandardMaterial({ transparent: seen(p), depthWrite: !seen(p) }), size = p.size ?? [1, 1, 1];
    const one = { p, i, node, mats: [], skins: [] };
    if (isModel(p.src)) {
      const body = T.clone(loaded[i].scene), box = new T.Box3().setFromObject(body, true), dim = box.getSize(new T.Vector3()), k = Math.max(...size) / Math.max(dim.x, dim.y, dim.z, 1e-9), c = box.getCenter(new T.Vector3());
      const holder = new T.Object3D(); holder.add(body); holder.scale.setScalar(k); holder.position.copy(c).multiplyScalar(-k); node.add(holder);
      body.traverse((m) => {
        if (!m.isMesh) return;
        const own = [].concat(m.material).map((q) => { const n = q.clone(); if (seen(p)) n.transparent = true; one.mats.push({ m: n, color: n.color?.clone(), alpha: n.opacity, metalness: n.metalness, roughness: n.roughness }); return n; });
        m.material = Array.isArray(m.material) ? own : own[0];
        if (m.isSkinnedMesh) one.skins.push(m);
      });
      const clips = loaded[i].animations, clip = clips.find((q) => q.name === p.clip) ?? clips[0];
      if (clip) { one.mixer = new T.AnimationMixer(body); one.mixer.clipAction(clip).play(); }
    } else {
      const shaped = { ...p, size }, key = JSON.stringify([p.shape, size, p.bevel, p.radius, p.text, p.font, p.weight, p.italic, p.d]);
      const geo = recent(geometries, 160, key, () => ({ g: geometry(shaped, loaded[i]) }), (o) => o.g?.dispose()).g;
      if (!geo) return;
      const body = material(), face = picture(p) ? Object.assign(material(), { map: loaded[i].map }) : body;
      node.add(new T.Mesh(geo, geo.groups.length && picture(p) ? [body, face] : body));
      one.mats.push({ m: body }); if (face !== body) one.mats.push({ m: face, face: true, roughness: 0.85 }); // matte, so reflections do not wash the image out
    }
    node.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
    root.add(node); nodes.push(one);
  });
  const o = { root, nodes, id: ++built };
  // Framed by the initial, assembled pose: the width holds for any rotation around Y.
  for (const n of nodes) place(n, 0, 0);
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true), v = new T.Vector3();
  o.center = box.isEmpty() ? new T.Vector3() : box.getCenter(new T.Vector3()); o.high = (box.max.y - box.min.y) / 2 || 1e-3; o.wide = 1e-3;
  root.traverse((m) => {
    const a = m.geometry?.attributes.position;
    for (let i = 0; a && i < a.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(o.center); o.wide = Math.max(o.wide, Math.hypot(v.x, v.z)); }
  });
  return o;
}
let built = 0;
function place({ p, node }, t, explode) {
  const pos = valueAt(p, 'pos', t) ?? [0, 0, 0], rot = valueAt(p, 'rot', t) ?? [0, 0, 0], away = p.explode ?? p.pos ?? [0, 0, 0];
  node.position.set(...pos.map((v, i) => v + away[i] * explode));
  node.rotation.set(...rot.map(rad));
  node.scale.setScalar(valueAt(p, 'scale', t) || 1e-6);
}

// ---------- stage ----------
let studio;
function stage() {
  if (studio) return studio;
  const renderer = new T.WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = T.NeutralToneMapping; // keeps the chosen color
  renderer.shadowMap.enabled = true;
  renderer.setScissorTest(true);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(), key = new T.DirectionalLight('#fff', 1), tilt = new T.Object3D(), turn = new T.Object3D();
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.03).texture;
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.normalBias = 0.008; key.shadow.radius = 7;
  const floor = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.ShadowMaterial());
  floor.receiveShadow = true;
  tilt.add(turn, floor); scene.add(tilt, key, key.target);
  return (studio = { renderer, scene, camera, key, tilt, turn, floor, last: '' });
}
// Canvas color (#rgba and #rrggbbaa included) for three.js, which does not take alpha.
const solid = (c) => (/^#[0-9a-f]+$/i.test(c) ? (c.length > 7 ? c.slice(0, 7) : c.length === 5 ? c.slice(0, 4) : c) : c);

// Draws on ctx, already transformed, centered at (0, 0). g reads a layer property at time t.
export function draw(ctx, l, t, g, { w, h, fill, rotateX, rotateY }) {
  if (!w || !h || !studio) return;
  const { renderer, scene, camera, key, tilt, turn, floor } = studio;
  const parts = partsOf(l, g), loaded = parts.map((p) => { const a = assetOf(p); return a ? a.value ?? undefined : null; });
  const structure = JSON.stringify([loaded.map((a) => a !== undefined), parts.map((p) => [p.shape, p.size, p.bevel, p.radius, p.text, p.font, p.weight, p.italic, p.d, p.src, p.clip, p.pos, p.rot, p.scale, p.explode, p.keys, seen(p)])]);
  const o = recent(objects, 24, structure, () => build(parts, loaded), (old) => { for (const n of old.nodes) for (const q of n.mats) q.m.dispose(); });
  if (!o.nodes.length) return;
  for (const n of o.nodes) n.p = parts[n.i]; // the cache ignores color and material: take the current ones

  // 1 unit = half the layer's shorter side; on the z = 0 plane sizes match scene pixels.
  const unit = Math.min(w, h) / 2, big = Math.max(w, h) / 2 / unit, fit = Math.min(w / 2 / unit / o.wide, h / 2 / unit / o.high) * 0.94;
  const far = big / Math.tan(rad(Math.min(100, Math.max(4, g('fov')))) / 2), light = Math.max(0, g('light')), shade = Math.min(1, Math.max(0, g('floor')));
  camera.fov = (Math.atan(h / 2 / unit / far) * 360) / Math.PI; camera.aspect = w / h; camera.near = far / 50; camera.far = far * 4 + 40; camera.position.z = far;
  camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  tilt.rotation.x = rad(rotateX); turn.rotation.y = rad(rotateY);
  if (turn.children[0] !== o.root) { turn.clear(); turn.add(o.root); }
  o.root.scale.setScalar(fit); o.root.position.copy(o.center).multiplyScalar(-fit);
  const explode = g('explode'), pose = [];
  for (const n of o.nodes) {
    place(n, t, explode);
    n.mixer?.setTime(Math.max(0, t));
    const own = (k) => n.p[k] ?? (l[k] !== undefined || l.keys?.[k] ? g(k) : undefined), color = valueAt(n.p, 'color', t) ?? fill, alpha = Math.min(1, Math.max(0, valueAt(n.p, 'opacity', t)));
    for (const q of n.mats) {
      if (q.face) q.m.color.set('#fff'); else if (color) q.m.color?.set(solid(color)); else if (q.color) q.m.color.copy(q.color);
      q.m.metalness = own('metalness') ?? q.metalness ?? PROPS.metalness.def; q.m.roughness = own('roughness') ?? q.roughness ?? PROPS.roughness.def; q.m.opacity = alpha * (q.alpha ?? 1);
    }
    n.node.visible = alpha > 0;
    pose.push(n.node.position.toArray(), n.node.rotation.toArray(), n.node.scale.x, color, alpha, n.mats.map((q) => [q.m.metalness, q.m.roughness]), n.mixer ? t : 0);
  }
  floor.visible = shade > 0; floor.material.opacity = shade; floor.position.y = -o.high * fit - 0.004;
  scene.environmentIntensity = 0.62 * light; key.intensity = 2 * light;
  const reach = big * 2; key.position.set(-1.1, 2.1, 1.7).multiplyScalar(reach);
  if (key.shadow.camera.right !== reach) { Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 6 }); key.shadow.camera.updateProjectionMatrix(); }
  scene.updateMatrixWorld(true);

  // Renders only the rectangle the object covers (it may go past its box) that is also inside the frame.
  const v = new T.Vector3(), rect = [Infinity, Infinity, -Infinity, -Infinity];
  let near = false;
  const add = (p) => { if (p.applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return void (near = true); p.applyMatrix4(camera.projectionMatrix); const x = (p.x * w) / 2, y = (-p.y * h) / 2; rect[0] = Math.min(rect[0], x); rect[1] = Math.min(rect[1], y); rect[2] = Math.max(rect[2], x); rect[3] = Math.max(rect[3], y); };
  const corners = (b, m) => { for (let i = 0; i < 8; i++) add(v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m)); };
  for (const n of o.nodes) if (n.node.visible) { for (const m of n.skins) m.computeBoundingBox(); n.node.traverse((m) => { if (m.isMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); corners(m.isSkinnedMesh ? m.boundingBox : m.geometry.boundingBox, m.matrixWorld); } }); }
  if (shade) { const s = o.wide * fit + o.high * fit * 1.6; for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) add(v.set(x, 0, z).applyMatrix4(floor.matrixWorld)); }
  const m = ctx.getTransform(), back = m.inverse(), view = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => back.transformPoint({ x: x * ctx.canvas.width, y: y * ctx.canvas.height })), dense = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
  if (!(dense > 0) || !Number.isFinite(back.a)) return;
  const over = 80 / dense, side = (k, f) => f(...view.map((q) => q[k])), seenRect = [side('x', Math.min) - over, side('y', Math.min) - over, side('x', Math.max) + over, side('y', Math.max) + over];
  const [x0, y0, x1, y1] = near ? seenRect : rect.map((q, i) => (i < 2 ? Math.max(q - 2 / dense, seenRect[i]) : Math.min(q + 2 / dense, seenRect[i])));
  if (!(x1 > x0 && y1 > y0)) return;
  const ratio = Math.min(dense, 4096 / (x1 - x0), 4096 / (y1 - y0)), pw = Math.ceil((x1 - x0) * ratio), ph = Math.ceil((y1 - y0) * ratio), rw = pw / ratio, rh = ph / ratio;

  // Identical copies (repeat) and still frames reuse the last image.
  const now = JSON.stringify([o.id, w, h, x0, y0, ratio, pw, ph, rotateX, rotateY, far, light, shade, pose]);
  if (now !== studio.last) {
    const c = renderer.domElement;
    if (c.width < pw + 2 || c.height < ph + 2) renderer.setSize(Math.max(c.width, pw + 2), Math.max(c.height, ph + 2), false);
    renderer.setViewport(0, 0, pw, ph); renderer.setScissor(0, 0, pw + 2, ph + 2); // clears one extra border: leftovers from the previous frame would leak into the antialiasing
    camera.setViewOffset(w, h, x0 + w / 2, y0 + h / 2, rw, rh);
    renderer.render(scene, camera);
    studio.last = now;
  }
  ctx.drawImage(renderer.domElement, 0, renderer.domElement.height - ph, pw, ph, x0, y0, rw, rh);
}
