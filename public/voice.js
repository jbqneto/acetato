// Narration: text to speech with Kokoro and Piper, on the person's own computer. The text is not sent anywhere.
import { say } from './i18n.js';
import { toWav } from './sounds.js';

// The first one of each language is the default. voices/<key>.mp3 is a sample of each.
export const VOICES = {
  dora: { label: 'Dora · Portuguese, female', lang: 'pt', id: 'pf_dora' },
  alex: { label: 'Alex · Portuguese, male', lang: 'pt', id: 'pm_alex' },
  faber: { label: 'Faber · Portuguese, male', lang: 'pt', id: 'pt/pt_BR/faber/medium/pt_BR-faber-medium', engine: 'piper' },
  heart: { label: 'Heart · English, female', lang: 'en', id: 'af_heart' },
  bella: { label: 'Bella · English, female', lang: 'en', id: 'af_bella' },
  emma: { label: 'Emma · British English, female', lang: 'en', id: 'bf_emma' },
  michael: { label: 'Michael · English, male', lang: 'en', id: 'am_michael' },
  fenrir: { label: 'Fenrir · English, male', lang: 'en', id: 'am_fenrir' },
  puck: { label: 'Puck · English, male', lang: 'en', id: 'am_puck' },
  george: { label: 'George · British English, male', lang: 'en', id: 'bm_george' },
};
export const voiceFor = (lang) => Object.keys(VOICES).find((v) => VOICES[v].lang === lang);
let sample;
export const hear = (voice) => { sample?.pause(); sample = new Audio(`voices/${voice}.mp3`); return sample.play(); };

// One piece per sentence: the voice only takes short texts, and it gives the time each sentence starts.
export function sentences(text, max = 300) {
  const out = [];
  for (let s of text.split(/(?<=[.!?…]["'”’)]*)\s+|\n+/).map((s) => s.trim().replace(/\s+/g, ' ')).filter((s) => /[\p{L}\p{N}]/u.test(s))) {
    if (out.length && out.at(-1).length < 12) s = `${out.pop()} ${s}`; // the voice reads very short pieces badly
    while (s.length > max) {
      const part = s.slice(0, max), at = Math.max(...[', ', '; ', ': '].map((c) => part.lastIndexOf(c) + 1)) || part.lastIndexOf(' ') + 1 || max;
      out.push(s.slice(0, at).trim()); s = s.slice(at).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

// Start of each written word, from the sounds the voice made: [[start, symbols], ...]. Speech and writing do not match one to one ("2026" is four spoken words, "of the" can be one), so this looks for the pairing with the closest lengths. Numbers and symbols ($, %) say nothing about length and take whatever is left.
export function wordTimes(text, sounds, end) {
  const words = text.split(' ').reduce((a, w) => { if (/[\p{L}\p{N}\p{S}%&@#]/u.test(w) || !a.length) a.push(w); else a.push(`${a.pop()} ${w}`); return a; }, []);
  const said = sounds.filter(([, s]) => /\p{L}/u.test(s)), stop = (s) => /[,.;:!?…]["'”’)]*$/.test(s);
  const size = (w) => w.replace(/\d/g, 'nnnn').replace(/[^\p{L}]|\p{Lm}/gu, '').length || 1, W = words.map(size), S = said.map(([, s]) => size(s)), sum = (a, i, j) => a.slice(i, j).reduce((x, y) => x + y, 0);
  const best = [[{ cost: 0 }]];
  for (let i = 1; i <= W.length; i++) for (let j = 1; j <= S.length; j++) for (const [a, b] of [[1, 1], [2, 1], [3, 1], ...Array.from({ length: 11 }, (_, n) => [1, n + 2])]) {
    const prev = best[i - a]?.[j - b];
    if (!prev) continue;
    const cost = prev.cost + (a === 1 && /[\d\p{S}%&@#]/u.test(words[i - 1]) ? 0 : Math.abs(sum(W, i - a, i) - sum(S, j - b, j))) + (a + b - 2) + (stop(words[i - 1]) === stop(said[j - 1][1]) ? 0 : 4);
    if (!(cost >= (best[i] ??= [])[j]?.cost)) best[i][j] = { cost, a, b };
  }
  const out = [], share = (i, n, from, to) => { let at = from; for (let k = i; k < i + n; k++) { out[k] = [at, words[k]]; at += ((to - from) * W[k]) / sum(W, i, i + n); } };
  let i = W.length, j = S.length;
  if (!best[i]?.[j]) share(0, i, said[0]?.[0] ?? 0, end); // no pairing: each word gets time in proportion to its length
  else while (i) { const { a, b } = best[i][j]; i -= a; j -= b; share(i, a, said[j][0], said[j + b]?.[0] ?? end); }
  return out;
}

// Each worker uses one processor core and holds its own copy of the voice in memory.
const LIMIT = (globalThis.navigator?.deviceMemory ?? 8) < 8 ? 1 : Math.min(3, Math.ceil((globalThis.navigator?.hardwareConcurrency ?? 2) / 4));
let pool = [], idle;
const stop = () => { for (const w of pool) w.terminate(); pool = []; };
const start = () => new Worker(new URL('voice-worker.js', import.meta.url), { type: 'module' });
const ask = (w, message, progress) => new Promise((ok, no) => {
  w.onmessage = ({ data }) => { if (data.progress !== undefined) progress?.(data.progress); else if (data.error) no(new Error(data.error)); else ok(data); };
  w.onerror = (e) => no(new Error(e.message || 'worker'));
  w.postMessage(message);
});

// status(stage, 0..1), stage: 'download' or 'voice'. Returns the WAV, its duration and when each sentence and each word starts.
export async function speak(text, voice, speed, status, signal) {
  const list = sentences(text), { id, lang, engine } = VOICES[voice], out = [];
  if (!list.length) throw new Error(say('write the text to be narrated'));
  let next = 0, done = 0, rate;
  const work = async () => {
    status('download', 0);
    await ask(pool[0] ??= start(), { voice: id, engine }, (p) => status('download', p)).catch((e) => { throw new Error(say`the voice did not load; check your connection (${e.message})`); });
    status('voice', 0);
    while (pool.length < Math.min(LIMIT, list.length)) pool.push(start()); // only now: they find the voice already in the browser cache
    await Promise.all(pool.map(async (w) => { while (next < list.length) { const i = next++; const r = await ask(w, { text: list[i], voice: id, lang, engine, speed }); out[i] = r; rate = r.rate; status('voice', ++done / list.length); } }));
  };
  clearTimeout(idle);
  try {
    await Promise.race([work(), new Promise((_, no) => signal?.addEventListener('abort', () => no(signal.reason)))]);
  } catch (e) { stop(); throw e; }
  idle = setTimeout(stop, 120000); // gives the memory back
  const all = new Float32Array(out.reduce((n, r) => n + r.samples.length, 0)), marks = [], words = [];
  let at = 0;
  for (const [i, { samples: s, sounds }] of out.entries()) { all.set(s, at); for (const [t, w] of wordTimes(list[i], sounds, s.length / rate)) words.push([+(at / rate + t).toFixed(2), w]); marks.push({ t: (at + Math.max(0, s.findIndex((v) => Math.abs(v) > 0.01))) / rate, text: list[i] }); at += s.length; }
  return { file: new File([toWav([all], rate)], `narration-${crypto.randomUUID().slice(0, 8)}.wav`, { type: 'audio/wav' }), duration: at / rate, marks, words };
}
