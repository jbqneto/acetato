// Synthesized sound effects. mixdown(scene) returns the whole soundtrack: preview and export play the same audio.
const RATE = 48000;
const rnd = (n) => { const s = Math.sin(n * 91.7 + 47.3) * 24634.6345; return s - Math.floor(s); };

// Noise with a fixed seed: the same scene always sounds the same.
let noiseData;
function noise(ac, t, dur, seed) {
  if (!noiseData) { let s = 1; noiseData = Float32Array.from({ length: RATE * 2 }, () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1); }
  const buffer = ac.createBuffer(1, noiseData.length, RATE);
  buffer.copyToChannel(noiseData, 0);
  const n = new AudioBufferSourceNode(ac, { buffer, loop: true });
  n.start(t, rnd(seed)); n.stop(t + dur);
  return n;
}
// pts: [[seconds, value], ...]; exponential curve, with a floor so it can reach "zero".
function curve(param, t, pts) {
  param.setValueAtTime(Math.max(1e-4, pts[0][1]), t + pts[0][0]);
  for (const [dt, v] of pts.slice(1)) param.exponentialRampToValueAtTime(Math.max(1e-4, v), t + dt);
}
const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)); };
const amp = (ac, t, pts) => { const g = new GainNode(ac, { gain: 0 }); curve(g.gain, t, pts); return g; };
function tone(ac, out, t, d, type, freq, vol) {
  const o = new OscillatorNode(ac, { type });
  curve(o.frequency, t, freq); chain(o, amp(ac, t, vol), out);
  o.start(t); o.stop(t + d);
}
function hiss(ac, out, t, d, type, Q, freq, vol, seed) {
  const f = new BiquadFilterNode(ac, { type, Q });
  curve(f.frequency, t, freq); chain(noise(ac, t, d, seed), f, amp(ac, t, vol), out);
}
const bell = (ac, out, t, d, f, v) => [[1, 1], [2.76, 0.4], [5.4, 0.18]].forEach(([k, a]) => tone(ac, out, t, d / k ** 0.5, 'sine', [[0, f * k]], [[0, 0], [0.004, v * a], [d / k ** 0.5, 0]]));

// make(ac, output, start, duration, k = pitch factor, seed). peak: the loudest moment, as a fraction of the duration.
export const SFX = {
  whoosh: { label: 'Long whoosh', dur: 0.7, peak: 0.45, make: (ac, o, t, d, k, s) => hiss(ac, o, t, d, 'bandpass', 1.1, [[0, 280 * k], [d * 0.45, 2300 * k], [d, 350 * k]], [[0, 0], [d * 0.45, 1.5], [d, 0]], s) },
  swish: { label: 'Short whoosh', dur: 0.25, peak: 0.4, make: (ac, o, t, d, k, s) => hiss(ac, o, t, d, 'bandpass', 0.9, [[0, 1800 * k], [d * 0.4, 6500 * k], [d, 3000 * k]], [[0, 0], [d * 0.4, 0.9], [d, 0]], s) },
  pop: { label: 'Pop', dur: 0.12, peak: 0.05, make: (ac, o, t, d, k) => tone(ac, o, t, d, 'sine', [[0, 320 * k], [d * 0.5, 950 * k], [d, 1000 * k]], [[0, 0], [0.005, 0.8], [d, 0]]) },
  click: { label: 'Click', dur: 0.04, peak: 0, make: (ac, o, t, d, k, s) => { hiss(ac, o, t, d, 'bandpass', 1.5, [[0, 3200 * k]], [[0, 1.8], [d, 0]], s); tone(ac, o, t, d, 'triangle', [[0, 1900 * k]], [[0, 0.35], [d * 0.6, 0]]); } },
  tick: { label: 'Tick', dur: 0.05, peak: 0, make: (ac, o, t, d, k) => tone(ac, o, t, d, 'triangle', [[0, 2400 * k], [d, 1900 * k]], [[0, 0], [0.002, 0.6], [d, 0]]) },
  type: { label: 'Key press', dur: 0.08, peak: 0, make: (ac, o, t, d, k, s) => { hiss(ac, o, t, d, 'bandpass', 1.2, [[0, 2100 * k]], [[0, 1.5], [d, 0]], s); tone(ac, o, t, d, 'sine', [[0, 210 * k], [d, 120 * k]], [[0, 0], [0.003, 0.45], [d, 0]]); } },
  thud: { label: 'Thud', dur: 0.35, peak: 0.02, make: (ac, o, t, d, k, s) => { tone(ac, o, t, d, 'sine', [[0, 170 * k], [d * 0.4, 60 * k], [d, 48 * k]], [[0, 0], [0.004, 0.9], [d, 0]]); hiss(ac, o, t, 0.06, 'lowpass', 0.7, [[0, 900 * k]], [[0, 0.7], [0.06, 0]], s); } },
  impact: { label: 'Impact', dur: 1.3, peak: 0.01, make: (ac, o, t, d, k, s) => { tone(ac, o, t, d, 'sine', [[0, 130 * k], [d * 0.25, 42 * k], [d, 34 * k]], [[0, 0], [0.005, 0.95], [d * 0.5, 0.2], [d, 0]]); hiss(ac, o, t, d, 'lowpass', 0.7, [[0, 3500 * k], [d * 0.5, 300 * k], [d, 120 * k]], [[0, 0.9], [d * 0.15, 0.25], [d, 0]], s); } },
  boing: { label: 'Bounce', dur: 0.45, peak: 0.03, make: (ac, o, t, d, k) => {
    const n = 24, f = Array.from({ length: n }, (_, i) => { const p = i / (n - 1); return [p * d, (170 + 190 * p) * k * (1 + 0.32 * Math.sin(p * 26) * (1 - p))]; });
    tone(ac, o, t, d, 'triangle', f, [[0, 0], [0.008, 0.75], [d, 0]]);
  } },
  ding: { label: 'Bell', dur: 1.4, peak: 0, make: (ac, o, t, d, k) => bell(ac, o, t, d, 1046 * k, 0.45) },
  sparkle: { label: 'Sparkle', dur: 1.2, peak: 0.3, make: (ac, o, t, d, k) => [1568, 1760, 2093, 2349, 2637, 3136].forEach((f, i) => bell(ac, o, t + i * d * 0.07, d * 0.6, f * k, 0.2)) },
  riser: { label: 'Riser', dur: 1.5, peak: 0.96, make: (ac, o, t, d, k, s) => { hiss(ac, o, t, d, 'bandpass', 1.4, [[0, 250 * k], [d, 5500 * k]], [[0, 0.01], [d * 0.96, 0.9], [d, 0]], s); tone(ac, o, t, d, 'triangle', [[0, 130 * k], [d, 520 * k]], [[0, 0.01], [d * 0.96, 0.3], [d, 0]]); } },
};

const files = new Map();
export const loadSound = (src, resolve) => {
  if (!files.has(src)) files.set(src, (async () => {
    const r = await fetch(await resolve(src));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await r.arrayBuffer());
  })().catch(() => { files.delete(src); return null; }));
  return files.get(src);
};
export const audible = (scene) => scene.layers.filter((l) => l.type === 'sound' && !l.hidden && l.start < scene.duration);

let last = {};
export function mixdown(scene, resolve) {
  const list = audible(scene), key = JSON.stringify([scene.duration, list]);
  if (last.key !== key) last = { key, buffer: list.length ? build(scene, list, resolve) : Promise.resolve(null) };
  return last.buffer;
}
async function build(scene, list, resolve) {
  const ac = new OfflineAudioContext(2, Math.ceil(scene.duration * RATE), RATE);
  for (const [li, l] of list.entries()) {
    const len = l.end - l.start, file = l.src ? await loadSound(l.src, resolve) : null;
    if (l.src && !file) continue;
    for (let i = 0; i < (l.repeat?.count ?? 1); i++) {
      const t = l.start + i * (l.repeat?.delay ?? 0.1);
      if (t >= scene.duration) break;
      // Repetitions vary slightly in pitch so they do not sound mechanical.
      const k = 2 ** (((l.pitch ?? 0) + (i ? (rnd(i) - 0.5) * 1.6 : 0)) / 12), v = l.volume ?? 1;
      const g = new GainNode(ac, { gain: l.fadeIn ? 0 : v }), pan = new StereoPannerNode(ac, { pan: Math.max(-1, Math.min(1, l.pan ?? 0)) });
      chain(g, pan, ac.destination);
      if (l.fadeIn) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(l.fadeIn, len)); }
      if (l.fadeOut) { g.gain.setValueAtTime(v, t + Math.max(l.fadeIn || 0, len - l.fadeOut)); g.gain.linearRampToValueAtTime(0, t + len); }
      if (file) { const b = new AudioBufferSourceNode(ac, { buffer: file, playbackRate: k }); b.connect(g); b.start(t); b.stop(t + len); }
      else SFX[l.sfx].make(ac, g, t, len, k, li * 101 + i + 1);
    }
  }
  const buffer = await ac.startRendering(), chs = [0, 1].map((c) => buffer.getChannelData(c));
  let peak = 0;
  for (const d of chs) for (const s of d) peak = Math.max(peak, Math.abs(s));
  if (peak > 0.95) for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= 0.95 / peak; // never clips
  return buffer;
}

export function toWav(chs, rate = RATE) {
  const n = chs.length, size = chs[0].length * n * 2, v = new DataView(new ArrayBuffer(44 + size));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + size, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, n, true); v.setUint32(24, rate, true); v.setUint32(28, rate * n * 2, true); v.setUint16(32, n * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, size, true);
  chs.forEach((ch, c) => { for (let i = 0; i < ch.length; i++) v.setInt16(44 + (i * n + c) * 2, Math.max(-1, Math.min(1, ch[i])) * 32767, true); });
  return v.buffer;
}
