import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './public/paint.js';

const doc = { width: 100, height: 80, layers: [{ id: 'fundo' }], active: 'fundo', reference: null };

test('linha de pixels vai e volta sem perda', () => {
  const row = [...'aaaaaaaaaaaab..cc'];
  assert.equal(P.pack(row), 'a12b.2c2');
  assert.deepEqual(P.unpack('a12b.2c2'), row);
});
test('operações válidas passam, inclusive em camada criada na mesma lista', () => {
  assert.deepEqual(P.check(doc, [
    { op: 'layer', id: 'pele' }, { op: 'stroke', layer: 'pele', brush: 'oil', color: '#aa3322', points: [1, 2, 3, 4] }, { op: 'duplicate_layer', id: 'pele', to: 'b' }, { op: 'rect', layer: 'b', mask: 'pele', x: 0, y: 0, width: 5, height: 5, fill: { type: 'linear', from: [0, 0], to: [5, 5], stops: [[0, '#fff'], [1, '#000']] } },
    { op: 'pixels', x: 0, y: 0, palette: { a: '#fff' }, rows: ['a3.2'] }, { op: 'delete_layer', id: 'pele' },
  ]), []);
});
test('operações erradas dizem qual e por quê', () => {
  const why = (o, re) => assert.match(P.check(doc, [o]).join('\n'), re);
  why({ op: 'voar' }, /não existe/); why(null, /não existe/); why({ op: 'stroke', color: 'red', points: [1, 2] }, /color/); why({ op: 'stroke', color: '#fff', points: [1, 2, 3] }, /pontos/);
  why({ op: 'rect', layer: 'x', x: 0, y: 0, width: 1, height: 1 }, /camada "x"/); why({ op: 'pixels', x: 0, y: 0, palette: { a: '#fff' }, rows: ['ab'] }, /"b" não está/);
  why({ op: 'trace', cols: 20 }, /referência/); why({ op: 'delete_layer', id: 'fundo' }, /ao menos uma/); why({ op: 'canvas', width: 9000, height: 10 }, /4096/); why({ op: 'fill', fill: { type: 'linear' } }, /degradê/);
});
test('paleta e troca de cores', () => {
  const px = [[200, 30, 30], [30, 30, 200], [200, 30, 30], [30, 30, 200]], img = { width: 2, height: 2, data: new Uint8ClampedArray(px.flatMap((c) => [...c, 255])) };
  assert.deepEqual(P.makePalette(img, 8).sort(), ['#1e1ec8', '#c81e1e']);
  assert.deepEqual([...P.quantize(img, ['#0000ff', '#ff0000'])], [1, 0, 1, 0]);
  img.data[3] = 0; assert.equal(P.quantize(img, ['#0000ff'])[0], 255);
});
test('curva passa pelos pontos e afina nas pontas', () => {
  const c = P.curve([[0, 0], [50, 20], [100, 0]], { taper: 0.25 });
  assert.deepEqual(c[0].slice(0, 2), [0, 0]); assert.deepEqual(c.at(-1).slice(0, 2), [100, 0]);
  assert.ok(c.some(([x, y]) => Math.hypot(x - 50, y - 20) < 1e-9)); assert.ok(c[0][2] < 0.1 && c[c.length >> 1][2] === 1);
});
test('reduzir faz a média só do próprio bloco', () => {
  const img = { width: 4, height: 1, data: new Uint8ClampedArray([200, 0, 0, 255, 100, 0, 0, 255, 0, 0, 90, 255, 9, 9, 9, 0]) };
  assert.deepEqual([...P.boxAverage(img, 2, 1)], [150, 0, 0, 255, 0, 0, 90, 128]);
});
