import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ease, EASES, mix, valueAt, ranks, normalize, validate, squashAt } from './public/engine.js';

test('toda curva começa em 0 e termina em 1', () => {
  for (const e of [...Object.keys(EASES), [0.2, 0.8, 0.2, 1]]) { assert.ok(Math.abs(ease(e, 0)) < 1e-6, `${e} em 0`); assert.ok(Math.abs(ease(e, 1) - 1) < 1e-6, `${e} em 1`); }
});
test('mix: números, cores, paths e degradês', () => {
  assert.equal(mix(0, 10, 0.5), 5);
  assert.equal(mix('#000', '#ffffff', 0.5), '#808080ff');
  assert.equal(mix('M0 0L10 0', 'M0 10L20 0', 0.5), 'M0 5L15 0');
  assert.equal(mix('M0 0', 'M0 0L1 1', 0.5), 'M0 0');
  assert.deepEqual(mix({ angle: 0, stops: [[0, '#000000']] }, { angle: 90, stops: [[1, '#000000']] }, 0.5), { angle: 45, stops: [[0.5, '#000000ff']] });
});
test('valueAt: antes, entre, depois e sem keyframes', () => {
  const l = { opacity: 0.3, keys: { x: [{ t: 1, v: 0 }, { t: 2, v: 100, ease: 'linear' }] } };
  assert.deepEqual([0, 1.25, 9].map((t) => valueAt(l, 'x', t)), [0, 25, 100]);
  assert.equal(valueAt(l, 'opacity', 0), 0.3); assert.equal(valueAt(l, 'scale', 0), 1);
});
test('ranks: cada ordem é uma permutação ou distância válida', () => {
  const c = Array.from({ length: 5 }, (_, i) => [i, 0]);
  assert.deepEqual(ranks(c), [0, 1, 2, 3, 4]); assert.deepEqual(ranks(c, 'end'), [4, 3, 2, 1, 0]);
  assert.deepEqual(ranks(c, 'center'), [2, 1, 0, 1, 2]); assert.deepEqual(ranks(c, 'edges'), [0, 1, 2, 1, 0]);
  assert.deepEqual([...ranks(c, 'random')].sort(), [0, 1, 2, 3, 4]);
});
test('camada de som: dura o natural do efeito e recusa o que não existe', () => {
  const s = normalize({ layers: [{ id: 's', type: 'sound', sfx: 'pop', start: 1 }, { id: 'a', type: 'rect' }] });
  assert.equal(s.layers[0].end, 1.12); assert.deepEqual(validate(s), { errors: [], warnings: [] });
  for (const bad of [{ sfx: 'nada' }, {}, { sfx: 'pop', volume: 9 }, { sfx: 'pop', pitch: 'x' }]) assert.ok(validate(normalize({ layers: [{ id: 's', type: 'sound', ...bad }] })).errors.length, JSON.stringify(bad));
  assert.ok(validate(normalize({ layers: [{ id: 's', type: 'sound', sfx: 'pop' }, { id: 'a', type: 'rect', parent: 's' }] })).errors.length);
});
test('validate aponta erro e aceita cena boa', () => {
  const ok = (layers) => validate(normalize({ layers }));
  assert.deepEqual(ok([{ id: 'a', type: 'text', text: 'oi', in: { preset: 'up', by: 'char' }, keys: { x: [{ t: 1, v: 2 }, { t: 0, v: 1 }] } }]), { errors: [], warnings: [] });
  for (const bad of [{ id: 'a', type: 'nada' }, { id: 'a', type: 'rect', in: { preset: 'x' } }, { id: 'a', type: 'rect', parent: 'z' }, { id: 'a', type: 'rect', parent: 'a' }, { id: 'a', type: 'rect', start: 3, end: 2 }, { id: 'a', type: 'rect', keys: { x: [{ t: 0 }] } }, { id: 'a', type: 'rect', width: '10' }, { id: 'a', type: 'rect', loop: [{ prop: 'fill' }] }])
    assert.ok(ok([bad]).errors.length, JSON.stringify(bad));
  assert.equal(ok([{ id: 'a', type: 'rect', texto: 1 }]).warnings.length, 1);
  assert.ok(ok([{ id: 'a', type: 'rect' }, { id: 'a', type: 'rect' }]).errors.length);
});
test('squash: estica no voo, achata na batida e volta ao normal parado', () => {
  const y = (t) => [0, t < 0 ? 2000 * t : t < 1 ? -2000 * t : -2000], k = (t) => squashAt(y, t, 1).reduce((p, [a, f]) => p * (Math.abs(Math.sin((a * Math.PI) / 180)) > 0.5 ? f : 1), 1);
  assert.ok(k(-0.5) > 1.2, 'voo'); assert.ok(k(0) < 0.8, 'batida'); assert.equal(k(2), 1);
});
test('validate: lag, parallax e loop por letra', () => {
  const ok = (l) => validate(normalize({ layers: [{ id: 'p', type: 'null' }, { id: 'a', type: 'text', text: 'oi', parent: 'p', ...l }] }));
  assert.deepEqual(ok({ lag: 0.1, parallax: 0.3, squash: 1, loop: [{ prop: 'y', by: 'char' }] }), { errors: [], warnings: [] });
  for (const bad of [{ lag: '1' }, { loop: [{ prop: 'y', by: 'letra' }] }, { loop: [{ prop: 'size', by: 'char' }] }, { type: 'rect', loop: [{ prop: 'y', by: 'char' }] }]) assert.ok(ok(bad).errors.length, JSON.stringify(bad));
  assert.equal(ok({ parent: undefined, lag: 0.1 }).warnings.length, 1);
});
test('a apresentação é uma cena válida e usa todo efeito que o README promete', () => {
  const raw = readFileSync(new URL('./public/boas-vindas.json', import.meta.url), 'utf8'), s = JSON.parse(raw);
  assert.deepEqual(validate(normalize(s)), { errors: [], warnings: [] });
  const names = s.layers.filter((l) => l.id.startsWith('nome-')).map((l) => l.text.replace('\n', ' ').toLowerCase());
  const promised = readFileSync(new URL('./README.md', import.meta.url), 'utf8').match(/Peça pelo nome: (.+?)\. A apr/)[1].split(/, | e (?=parallax)/);
  assert.deepEqual([...names].sort(), [...promised].sort());
});
test('3d: aceita objeto, modelo e peças; recusa o que não desenha', () => {
  const one = (l) => normalize({ layers: [{ id: 'a', type: '3d', ...l }] }), ok = (l) => validate(one(l));
  for (const good of [{}, { shape: 'text', text: 'oi', keys: { rotateY: [{ t: 0, v: 0 }, { t: 1, v: 90 }] }, loop: [{ prop: 'rotateX' }], in: { preset: 'turn', from: { rotateX: 40 } } }, { src: 'assets/a.glb', clip: 'andar' }, { parts: [{ shape: 'box', size: [7, 15, 1], pos: [0, 0, 1], explode: [0, 0, 9], keys: { rot: [{ t: 0, v: [0, 0, 0] }, { t: 1, v: [0, 90, 0], ease: 'linear' }] } }, { src: 'assets/a.glb' }] }])
    assert.deepEqual(ok(good), { errors: [], warnings: [] }, JSON.stringify(good));
  for (const bad of [{ shape: 'cubo' }, { fill: { type: 'linear', stops: [] } }, { keys: { fill: [{ t: 0, v: {} }] } }, { rotateY: '90' }, { parts: [] }, { parts: {} }, { parts: [null] }, { parts: [{}] }, { parts: [{ shape: 'box', pos: [0, 0] }] }, { parts: [{ shape: 'box', size: [1, 0, 1] }] }, { parts: [{ shape: 'box', cor: '#fff' }] }, { parts: [{ shape: 'box', keys: { size: [{ t: 0, v: [1, 1, 1] }] } }] }, { parts: [{ shape: 'box', keys: { pos: [{ t: 0, v: 1 }] } }] }])
    assert.ok(ok(bad).errors.length, JSON.stringify(bad));
  assert.equal(one({}).layers[0].fill, '#f1f1ee'); assert.equal(one({ src: 'assets/a.glb' }).layers[0].fill, undefined, 'modelo mantém as próprias cores');
  assert.equal(validate(normalize({ layers: [{ id: 'a', type: 'rect', rotateY: 1 }] })).warnings.length, 1);
});
