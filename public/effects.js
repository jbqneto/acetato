// The effects shown in the guide page: a small live scene for each one, in the same format the agent writes.
import { say } from './i18n.js';

const INK = '#22262a', RED = '#d8402c', BLUE = '#1877b4', PALE = '#8ecfe4', GRAY = '#b9beb6';
const word = (text, more) => ({ id: 'word', type: 'text', text, font: 'Bricolage Grotesque', weight: 800, size: 92, tracking: -2, fill: INK, x: 320, y: 180, ...more });
const ball = (more) => ({ id: 'ball', type: 'ellipse', width: 74, height: 74, x: 320, y: 180, fill: RED, ...more });
const ground = { id: 'ground', type: 'path', x: 320, y: 290, d: 'M-220 0H220', stroke: INK, strokeWidth: 4 };
const UP = [0.3333, 0.6667, 0.6667, 1], DOWN = [0.3333, 0, 0.6667, 0.3333]; // the curve of a throw and of a fall
const hops = [{ t: 0.1, v: 288 }, { t: 0.5, v: 60, ease: UP }, { t: 0.9, v: 288, ease: DOWN }, { t: 0.95, v: 288 }, { t: 1.24, v: 150, ease: UP }, { t: 1.53, v: 288, ease: DOWN }, { t: 1.57, v: 288 }, { t: 1.75, v: 232, ease: UP }, { t: 1.93, v: 288, ease: DOWN }];
// Outline with 60 points, starting at the top: shapes only morph well with the same number of points.
const outline = (corners) => { const n = 60 / corners.length; return `M${corners.flatMap(([x, y], i) => { const [a, b] = corners[(i + 1) % corners.length]; return Array.from({ length: n }, (_, k) => `${(x + ((a - x) * k) / n).toFixed(1)} ${(y + ((b - y) * k) / n).toFixed(1)}`); }).join('L')}Z`; };
const ring = (n, radius) => outline(Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, r = radius(i); return [Math.sin(a) * r, -Math.cos(a) * r]; }));
const CIRCLE = ring(60, () => 80), STAR = ring(10, (i) => (i % 2 ? 48 : 112));

const effect = (name, about, ask, layers, duration = 2.6) => ({ name, about, ask, scene: { width: 640, height: 360, duration, background: '#e9eae5', layers } });
const endless = (...a) => ({ ...effect(...a, 4), endless: true }); // starts over without a pause
// A square frame whose hole is turned: each copy, smaller and turned further, sits between the ones around it.
const DIVE = 2.25, TURN = 28, square = (r, a, dir) => [45, 135, 225, 315].map((b) => { const q = ((dir * b + a) * Math.PI) / 180; return `${(Math.cos(q) * r).toFixed(1)} ${(Math.sin(q) * r).toFixed(1)}`; }).join('L');
const FRAME = `M${square(1000, 0, 1)}ZM${square(1000 / DIVE ** 0.5, -TURN / 2, -1)}Z`;
export const EFFECTS = [
  { title: say('Entrances and exits'), list: [
    effect('Fade in', say('Appears little by little.'), say('fade the title in'), [word('Fade in', { in: { preset: 'fade', duration: 1.2, ease: 'linear' } })]),
    effect('Fade out', say('Disappears little by little.'), say('fade the title out at the end'), [word('Fade out', { out: { preset: 'fade', duration: 1.2, ease: 'linear' } })]),
    effect('Slide', say('Comes in from one side and leaves through the other.'), say('slide the text in from the left'), [word('Slide', { in: { from: { x: -560 }, duration: 0.6, ease: 'outExpo' }, out: { from: { x: 560 }, duration: 0.4, ease: 'inExpo' } })]),
    effect('Pop', say('Grows from nothing and goes a little past its size.'), say('make the logo pop up'), [word('Pop', { in: { preset: 'pop', duration: 0.5, ease: 'outBack' }, out: { preset: 'pop', duration: 0.25, ease: 'inBack' } })]),
    effect('Blur', say('Starts out of focus and becomes sharp.'), say('start blurry, then come into focus'), [word('Blur', { in: { from: { blur: 28, opacity: 0 }, duration: 0.9, ease: 'out' } })]),
    effect('Mask', say('Rises from behind an invisible edge.'), say('reveal the title from behind a mask'), [word('Mask', { in: { preset: 'reveal', duration: 0.7, ease: 'outExpo' }, out: { preset: 'drop', duration: 0.4, ease: 'inExpo' } })]),
  ] },
  { title: say('Text'), list: [
    effect('Stagger', say('One letter, word or copy after another.'), say('bring in one letter after another'), [word('Stagger', { in: { by: 'char', stagger: 0.08, duration: 0.45, ease: 'outBack', from: { y: 70, scale: 0.3, opacity: 0 } } })]),
    effect('Typewriter', say('Letters show up as if someone were typing.'), say('type the text like a typewriter'), [word('Typewriter', { size: 80, in: { preset: 'fade', by: 'char', stagger: 0.1, duration: 0.01 } })]),
    effect('Wave', say('The letters go up and down in sequence.'), say('make the letters wave'), [word('Wave', { loop: [{ prop: 'y', by: 'char', amp: 20, period: 1.3, spread: -0.16 }] })]),
    effect('Counter', say('A number that counts up or down.'), say('count from zero to 1,250'), [word('{value}', { keys: { value: [{ t: 0.2, v: 0 }, { t: 1.8, v: 1250, ease: 'out' }] } })]),
  ] },
  { title: say('Weight and physics'), list: [
    effect('Bounce', say('Falls, hits the ground and jumps lower each time.'), say('make the ball bounce'), [ground, ball({ originY: 1, keys: { y: hops } })]),
    effect('Squash & stretch', say('Stretches in flight and flattens on impact.'), say('squash on landing, stretch in flight'), [ground, ball({ originY: 1, squash: 1.6, keys: { y: hops } })]),
    effect('Anticipation', say('Moves back a little before it goes.'), say('wind up before it launches'), [ball({ keys: { x: [{ t: 0.3, v: 170 }, { t: 0.8, v: 120, ease: 'out' }, { t: 1.15, v: 520, ease: 'inOutExpo' }] } })]),
    effect('Overshoot', say('Goes past the mark and settles.'), say('go past the mark, then settle'), [{ id: 'mark', type: 'path', x: 440, y: 180, d: 'M0 -80V80', stroke: BLUE, strokeWidth: 3, dash: [9, 8], cap: 'butt' }, ball({ keys: { x: [{ t: 0.3, v: 120 }, { t: 1.7, v: 440, ease: 'outElastic' }] } })]),
    effect('Follow through', say('The parts that hang from it arrive later.'), say('let the tail arrive late'), [
      ball({ y: 90, keys: { x: [{ t: 0.1, v: 190 }, { t: 0.7, v: 450, ease: 'inOut' }, { t: 1.3, v: 190, ease: 'inOut' }, { t: 1.8, v: 320, ease: 'inOut' }] } }),
      ...[34, 28, 22, 17].map((d, i) => ({ id: `tail-${i + 1}`, type: 'ellipse', width: d, height: d, x: 0, y: i ? 40 : 66, fill: i % 2 ? PALE : BLUE, parent: i ? `tail-${i}` : 'ball', lag: 0.06 }))], 3),
    effect('Easing', say('Same path, different rhythm: linear, in, out and in-out.'), say('speed up at the start and slow down at the end'), ['linear', 'in', 'out', 'inOut'].flatMap((ease, i) => [
      { id: `track-${i}`, type: 'path', x: 320, y: 66 + i * 76, d: 'M-240 0H240', stroke: GRAY, strokeWidth: 3 }, ball({ id: ease, width: 36, height: 36, y: 66 + i * 76, keys: { x: [{ t: 0.3, v: 80 }, { t: 1.7, v: 560, ease }] } })])),
  ] },
  { title: say('Constant motion'), list: [
    effect('Float', say('Goes up and down gently, without stopping.'), say('leave it floating in the air'), [ball({ width: 96, height: 96, loop: [{ prop: 'y', amp: 26, period: 2 }] })], 4),
    effect('Wiggle', say('Shakes without repeating itself.'), say('shake the text nervously'), [word('Wiggle', { loop: [{ prop: 'x', amp: 7, period: 0.12, wave: 'noise' }, { prop: 'y', amp: 7, period: 0.12, wave: 'noise' }, { prop: 'rotation', amp: 3, period: 0.14, wave: 'noise' }] })]),
    effect('Rotation', say('Spins at a constant speed.'), say('keep the star spinning'), [{ id: 'star', type: 'polygon', x: 320, y: 180, width: 190, height: 190, sides: 8, inner: 0.7, fill: BLUE, loop: [{ prop: 'rotation', wave: 'drift', amp: 45, period: 2 }] }], 4),
  ] },
  { title: say('Seamless loops'), list: [
    endless('Endless zoom', say('Dives into the shapes without ever arriving.'), say('make a background with an endless zoom of squares'), [{ id: 'frames', type: 'path', x: 320, y: 180, d: FRAME, fill: BLUE, repeat: { count: 9, scale: 1 / DIVE, rotation: -TURN },
      keys: { scale: Array.from({ length: 13 }, (_, i) => ({ t: i / 3, v: +(DIVE ** (i / 12)).toFixed(4), ease: 'linear' })), rotation: [{ t: 0, v: 0 }, { t: 4, v: TURN, ease: 'linear' }] } }]),
    endless('Halftone', say('A wave runs through the dots, like in print.'), say('make a background of dots with a wave passing through'), [{ id: 'dots', type: 'ellipse', x: 320, y: 180, width: 20, height: 20, fill: RED, scale: 0.7, repeat: { count: 646, cols: 34, x: 20, y: 20 }, loop: [{ prop: 'scale', amp: 0.6, period: 4, spread: +(2.05 / 34).toFixed(4) }] }]),
    endless('Cascade', say('Each piece turns right after the one before, then all rest.'), say('make a grid of shapes that turn in a cascade'), [{ id: 'quarters', type: 'path', x: 320, y: 180, d: 'M-40 -40H40A80 80 0 0 1 -40 40Z', fill: RED, repeat: { count: 40, cols: 8, x: 80, y: 80, delay: 0.01 },
      keys: { rotation: [0, 1, 2, 3].flatMap((k) => [{ t: k, v: 90 * k }, { t: k + 0.6, v: 90 * (k + 1), ease: 'inOutBack' }]) } }]),
    endless('Speed lines', say('Streaks cross the frame, the closer ones faster.'), say('make a background with speed lines'), [1, 2, 3].flatMap((n) => [0, 1, 2, 3, 4].map((k) => { const x = (k * 137 + n * 61) % 320; return { id: `line-${n}-${k}`, type: 'rect', x, y: 12 + (k * 3 + n - 1) * 24, width: 50 + 50 * n, height: 2 * n, radius: 3, fill: [GRAY, PALE, BLUE][n - 1], repeat: { count: 9, x: 320 }, keys: { x: [{ t: 0, v: x }, { t: 4, v: x + 320 * n, ease: 'linear' }] } }; }))),
    endless('Drift', say('Sways as if by chance, and still closes the loop.'), say('let the shapes drift slowly, in a perfect loop'), [[190, 200, 170, PALE], [440, 150, 130, BLUE], [350, 240, 74, RED]].map(([x, y, d, fill], i) => ball({ id: `disc-${i + 1}`, x, y, width: d, height: d, fill, loop: [{ prop: 'x', amp: 70, period: 1, wave: 'noise', cycle: 4, phase: i * 0.37 }, { prop: 'y', amp: 50, period: 1, wave: 'noise', cycle: 4, phase: i * 0.61 }] }))),
  ] },
  { title: say('Lines and shapes'), list: [
    effect('Morph', say('One shape turns into another.'), say('turn the circle into a star'), [{ id: 'shape', type: 'path', x: 320, y: 184, fill: RED, keys: { d: [{ t: 0.3, v: CIRCLE }, { t: 1, v: STAR, ease: 'inOutBack' }, { t: 1.7, v: STAR }, { t: 2.3, v: CIRCLE, ease: 'inOut' }] } }]),
    effect('Trim path', say('Draws the line as if by hand, then erases it.'), say('draw the line on screen'), [{ id: 'line', type: 'path', x: 320, y: 190, stroke: RED, strokeWidth: 12, d: 'M-230 60C-120 60 -60 -10 -60 -60C-60 -120 -140 -110 -130 -40C-115 50 10 60 60 -20C90 -80 130 -90 230 -90', keys: { trimEnd: [{ t: 0.2, v: 0 }, { t: 1.4, v: 1, ease: 'inOut' }], trimStart: [{ t: 1.6, v: 0 }, { t: 2.4, v: 1, ease: 'inOut' }] } }]),
    effect('Trail', say('Copies follow behind, fading.'), say('leave a trail behind the ball'), [ball({ width: 56, height: 56, repeat: { count: 7, delay: 0.05, opacity: 0.72 }, keys: { x: [{ t: 0.2, v: 100 }, { t: 1.1, v: 540, ease: 'inOut' }, { t: 2, v: 100, ease: 'inOut' }], y: [{ t: 0.2, v: 240 }, { t: 0.65, v: 110, ease: 'out' }, { t: 1.1, v: 240, ease: 'in' }, { t: 1.55, v: 110, ease: 'out' }, { t: 2, v: 240, ease: 'in' }] } })]),
  ] },
  { title: say('Depth'), list: [
    effect('Parallax', say('What is far away moves more slowly.'), say('move the background slower than the front'), [
      { id: 'camera', type: 'null', x: 320, y: 180, keys: { x: [{ t: 0.1, v: 470 }, { t: 2.9, v: 170, ease: 'inOut' }] } },
      { id: 'sun', type: 'ellipse', parent: 'camera', parallax: 0.06, x: 130, y: -80, width: 60, height: 60, fill: RED },
      { id: 'far', type: 'path', parent: 'camera', parallax: 0.3, fill: '#69b4d6', d: 'M-700 300V30Q-600 -90 -500 30T-300 30Q-200 -90 -100 30T100 30Q200 -90 300 30T500 30Q600 -90 700 30V300Z' },
      { id: 'near', type: 'path', parent: 'camera', parallax: 0.7, y: 60, fill: BLUE, d: 'M-800 300V30Q-700 -90 -600 30T-400 30Q-300 -90 -200 30T0 30Q100 -90 200 30T400 30Q500 -90 600 30T800 30V300Z' },
      { id: 'trees', type: 'polygon', parent: 'camera', parallax: 1.4, y: 110, sides: 3, width: 90, height: 190, fill: INK, repeat: { count: 6, x: 230 } }], 3.2),
    effect('3D', say('Objects and text with volume that rotate.'), say('make the logo in 3D and spin it'), [{ id: 'cube', type: '3d', shape: 'box', depth: 1, width: 230, height: 230, x: 320, y: 170, fill: RED, rotateX: 22, floor: 0.3, loop: [{ prop: 'rotateY', wave: 'drift', amp: 90, period: 2 }] }], 4),
  ] },
];
