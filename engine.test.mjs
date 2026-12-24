import test from 'node:test';
import assert from 'node:assert/strict';
import { toWav } from './public/sounds.js';
import { VOICES, sentences } from './public/voice.js';
import { EFFECTS } from './public/effects.js';
import { existsSync, readFileSync } from 'node:fs';
import { ease, EASES, mix, valueAt, ranks, normalize, validate, squashAt } from './public/engine.js';

test('every easing starts at 0 and ends at 1', () => {
  for (const e of [...Object.keys(EASES), [0.2, 0.8, 0.2, 1]]) { assert.ok(Math.abs(ease(e, 0)) < 1e-6, `${e} at 0`); assert.ok(Math.abs(ease(e, 1) - 1) < 1e-6, `${e} at 1`); }
});
test('mix: numbers, colors, paths and gradients', () => {
  assert.equal(mix(0, 10, 0.5), 5);
  assert.equal(mix('#000', '#ffffff', 0.5), '#808080ff');
  assert.equal(mix('M0 0L10 0', 'M0 10L20 0', 0.5), 'M0 5L15 0');
  assert.equal(mix('M0 0', 'M0 0L1 1', 0.5), 'M0 0');
  assert.deepEqual(mix({ angle: 0, stops: [[0, '#000000']] }, { angle: 90, stops: [[1, '#000000']] }, 0.5), { angle: 45, stops: [[0.5, '#000000ff']] });
});
test('valueAt: before, between, after and without keyframes', () => {
  const l = { opacity: 0.3, keys: { x: [{ t: 1, v: 0 }, { t: 2, v: 100, ease: 'linear' }] } };
  assert.deepEqual([0, 1.25, 9].map((t) => valueAt(l, 'x', t)), [0, 25, 100]);
  assert.equal(valueAt(l, 'opacity', 0), 0.3); assert.equal(valueAt(l, 'scale', 0), 1);
});
test('ranks: every order is a valid permutation or distance', () => {
  const c = Array.from({ length: 5 }, (_, i) => [i, 0]);
  assert.deepEqual(ranks(c), [0, 1, 2, 3, 4]); assert.deepEqual(ranks(c, 'end'), [4, 3, 2, 1, 0]);
  assert.deepEqual(ranks(c, 'center'), [2, 1, 0, 1, 2]); assert.deepEqual(ranks(c, 'edges'), [0, 1, 2, 1, 0]);
  assert.deepEqual([...ranks(c, 'random')].sort(), [0, 1, 2, 3, 4]);
});
test('sound layer: lasts as long as the effect and rejects unknown ones', () => {
  const s = normalize({ layers: [{ id: 's', type: 'sound', sfx: 'pop', start: 1 }, { id: 'a', type: 'rect' }] });
  assert.equal(s.layers[0].end, 1.12); assert.deepEqual(validate(s), { errors: [], warnings: [] });
  for (const bad of [{ sfx: 'nope' }, {}, { sfx: 'pop', volume: 9 }, { sfx: 'pop', pitch: 'x' }]) assert.ok(validate(normalize({ layers: [{ id: 's', type: 'sound', ...bad }] })).errors.length, JSON.stringify(bad));
  assert.ok(validate(normalize({ layers: [{ id: 's', type: 'sound', sfx: 'pop' }, { id: 'a', type: 'rect', parent: 's' }] })).errors.length);
});
test('validate reports errors and accepts a good scene', () => {
  const ok = (layers) => validate(normalize({ layers }));
  assert.deepEqual(ok([{ id: 'a', type: 'text', text: 'hi', in: { preset: 'up', by: 'char' }, keys: { x: [{ t: 1, v: 2 }, { t: 0, v: 1 }] } }]), { errors: [], warnings: [] });
  for (const bad of [{ id: 'a', type: 'nope' }, { id: 'a', type: 'rect', in: { preset: 'x' } }, { id: 'a', type: 'rect', parent: 'z' }, { id: 'a', type: 'rect', parent: 'a' }, { id: 'a', type: 'rect', start: 3, end: 2 }, { id: 'a', type: 'rect', keys: { x: [{ t: 0 }] } }, { id: 'a', type: 'rect', width: '10' }, { id: 'a', type: 'rect', loop: [{ prop: 'fill' }] }])
    assert.ok(ok([bad]).errors.length, JSON.stringify(bad));
  assert.equal(ok([{ id: 'a', type: 'rect', txt: 1 }]).warnings.length, 1);
  assert.ok(ok([{ id: 'a', type: 'rect' }, { id: 'a', type: 'rect' }]).errors.length);
});
test('squash: stretches in flight, squashes on impact and goes back to normal at rest', () => {
  const y = (t) => [0, t < 0 ? 2000 * t : t < 1 ? -2000 * t : -2000], k = (t) => squashAt(y, t, 1).reduce((p, [a, f]) => p * (Math.abs(Math.sin((a * Math.PI) / 180)) > 0.5 ? f : 1), 1);
  assert.ok(k(-0.5) > 1.2, 'flight'); assert.ok(k(0) < 0.8, 'impact'); assert.equal(k(2), 1);
});
test('validate: lag, parallax and per-letter loop', () => {
  const ok = (l) => validate(normalize({ layers: [{ id: 'p', type: 'null' }, { id: 'a', type: 'text', text: 'hi', parent: 'p', ...l }] }));
  assert.deepEqual(ok({ lag: 0.1, parallax: 0.3, squash: 1, loop: [{ prop: 'y', by: 'char' }] }), { errors: [], warnings: [] });
  for (const bad of [{ lag: '1' }, { loop: [{ prop: 'y', by: 'letter' }] }, { loop: [{ prop: 'size', by: 'char' }] }, { type: 'rect', loop: [{ prop: 'y', by: 'char' }] }]) assert.ok(ok(bad).errors.length, JSON.stringify(bad));
  assert.equal(ok({ parent: undefined, lag: 0.1 }).warnings.length, 1);
});
test('the intro is a valid scene and uses every effect the README promises', () => {
  const raw = readFileSync(new URL('./public/welcome.json', import.meta.url), 'utf8'), s = JSON.parse(raw);
  assert.deepEqual(validate(normalize(s)), { errors: [], warnings: [] });
  const names = s.layers.filter((l) => l.id.startsWith('name-')).map((l) => l.text.replace('\n', ' ').toLowerCase());
  const promised = readFileSync(new URL('./README.md', import.meta.url), 'utf8').match(/Ask for them by name: (.+?)\. The intro/)[1].split(/, | and (?=parallax)/);
  assert.deepEqual([...names].sort(), [...promised].sort());
});
test('3d: accepts an object, a model and parts; rejects what cannot be drawn', () => {
  const one = (l) => normalize({ layers: [{ id: 'a', type: '3d', ...l }] }), ok = (l) => validate(one(l));
  for (const good of [{}, { shape: 'text', text: 'hi', keys: { rotateY: [{ t: 0, v: 0 }, { t: 1, v: 90 }] }, loop: [{ prop: 'rotateX' }], in: { preset: 'turn', from: { rotateX: 40 } } }, { src: 'assets/a.glb', clip: 'walk' }, { parts: [{ shape: 'box', size: [7, 15, 1], pos: [0, 0, 1], explode: [0, 0, 9], keys: { rot: [{ t: 0, v: [0, 0, 0] }, { t: 1, v: [0, 90, 0], ease: 'linear' }] } }, { src: 'assets/a.glb' }] }])
    assert.deepEqual(ok(good), { errors: [], warnings: [] }, JSON.stringify(good));
  for (const bad of [{ shape: 'cube' }, { fill: { type: 'linear', stops: [] } }, { keys: { fill: [{ t: 0, v: {} }] } }, { rotateY: '90' }, { parts: [] }, { parts: {} }, { parts: [null] }, { parts: [{}] }, { parts: [{ shape: 'box', pos: [0, 0] }] }, { parts: [{ shape: 'box', size: [1, 0, 1] }] }, { parts: [{ shape: 'box', colour: '#fff' }] }, { parts: [{ shape: 'box', keys: { size: [{ t: 0, v: [1, 1, 1] }] } }] }, { parts: [{ shape: 'box', keys: { pos: [{ t: 0, v: 1 }] } }] }])
    assert.ok(ok(bad).errors.length, JSON.stringify(bad));
  assert.equal(one({}).layers[0].fill, '#f1f1ee'); assert.equal(one({ src: 'assets/a.glb' }).layers[0].fill, undefined, 'a model keeps its own colors');
  assert.equal(validate(normalize({ layers: [{ id: 'a', type: 'rect', rotateY: 1 }] })).warnings.length, 1);
});
test('narration: one piece per sentence, short ones together, long ones split, no text lost', () => {
  assert.deepEqual(sentences('Olá, mundo do som. Isto custa 3.5 reais!\n\nE agora?  Sim, agora vamos lá.'), ['Olá, mundo do som.', 'Isto custa 3.5 reais!', 'E agora? Sim, agora vamos lá.']);
  assert.deepEqual(sentences(' ... \n - '), []);
  for (const text of ['palavra, '.repeat(90).trim(), 'palavra '.repeat(90).trim(), 'x'.repeat(700)]) {
    const parts = sentences(text);
    assert.ok(parts.every((p) => p.length <= 300)); assert.equal(parts.join('').replace(/ /g, ''), text.replace(/ /g, ''));
  }
});
test('toWav: header and samples in mono and stereo', () => {
  const mono = new DataView(toWav([[0, 2, -1]], 24000)), stereo = new DataView(toWav([[1, 0], [0, -1]]));
  assert.deepEqual([mono.byteLength, mono.getUint16(22, true), mono.getUint32(24, true), mono.getUint32(28, true), mono.getUint32(40, true)], [50, 1, 24000, 48000, 6]);
  assert.deepEqual([44, 46, 48].map((i) => mono.getInt16(i, true)), [0, 32767, -32767]); // clamped, not wrapped
  assert.deepEqual([stereo.getUint16(22, true), ...[44, 46, 48, 50].map((i) => stereo.getInt16(i, true))], [2, 32767, 0, 0, -32767]);
});
test('guide: every example is a valid scene, without warnings', () => {
  for (const { name, scene } of EFFECTS.flatMap((g) => g.list)) assert.deepEqual(validate(normalize(scene)), { errors: [], warnings: [] }, name);
});
test('narration: every voice has a sample, and the intro has its lines in both languages, one at a time', () => {
  const has = (f) => assert.ok(existsSync(new URL(`./public/voices/${f}.mp3`, import.meta.url)), f);
  Object.keys(VOICES).forEach(has);
  const lines = JSON.parse(readFileSync(new URL('./public/welcome.json', import.meta.url), 'utf8')).layers.filter((l) => l.speech);
  assert.ok(lines.length);
  lines.forEach((l, i) => { has(`${l.id}-en`); has(`${l.id}-pt`); assert.ok(l.start >= (lines[i - 1]?.end ?? 0), l.id); });
});
test('narration: remote code only runs through the list of hashes', () => {
  const src = readFileSync(new URL('./public/voice-worker.js', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/import\(([^)]*)\)/g)].filter((m) => m[1] !== 'u').map((m) => m[0]), []);
  const listed = new Set([...src.matchAll(/^  '([^']+)': '[A-Za-z0-9+/]{43}=',$/gm)].map((m) => m[1]));
  const used = [...src.matchAll(/(lib|blobUrl|wasmPaths)\('([^']+)'\)/g)].flatMap(([, f, path]) => (f === 'wasmPaths' ? [`${path}.mjs`, `${path}.wasm`] : [path]));
  assert.deepEqual([...listed].sort(), used.sort());
});
