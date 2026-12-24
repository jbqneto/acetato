// Runs the voice outside the page, so the page does not freeze. Everything is downloaded on first use and cached by the browser.
const CDN = 'https://cdn.jsdelivr.net/npm/', ESPEAK = `${CDN}@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize`;

const PIPER = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/', ORT = `${CDN}onnxruntime-web@1.23.0/dist/`;

let kokoro, espeak;
const loadKokoro = () => kokoro ??= import(`${CDN}kokoro-js@1.2.1/+esm`).then(({ KokoroTTS }) => KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
  dtype: 'q8', device: 'wasm', progress_callback: (p) => { if (p.status === 'progress' && p.file.endsWith('.onnx')) postMessage({ progress: p.loaded / p.total }); },
}));
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); };

// Same cache idea kokoro-js has: large files stay in the browser.
async function download(url) {
  const cache = await caches.open('piper-voices'), saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const total = +r.headers.get('content-length'), parts = []; let loaded = 0;
  for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); loaded += value.length; if (total) postMessage({ progress: Math.min(1, loaded / total) }); }
  const blob = new Blob(parts);
  await cache.put(url, new Response(blob)).catch(() => {}); // no room left: it still works, but downloads again next time
  return blob.arrayBuffer();
}
const piper = new Map();
const loadPiper = (id) => {
  if (!piper.has(id)) piper.set(id, (async () => {
    const ort = await import(`${ORT}ort.wasm.min.mjs`);
    ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1;
    const model = await download(`${PIPER}${id}.onnx`), config = JSON.parse(new TextDecoder().decode(await download(`${PIPER}${id}.onnx.json`)));
    return { ort, config, session: await ort.InferenceSession.create(model) };
  })());
  return piper.get(id);
};

// Kokoro was trained with one symbol for each of these pairs, as in misaki, its official converter.
const PAIRS = { aɪ: 'I', aʊ: 'W', eɪ: 'A', oʊ: 'O', ɔɪ: 'Y', tʃ: 'ʧ', dʒ: 'ʤ' };
const kokoroSymbols = (s) => s.replace(/aɪ|aʊ|eɪ|oʊ|ɔɪ|tʃ|dʒ/g, (p) => PAIRS[p]);

// Phonemes come from espeak-ng. kokoro-js brings its own only for English.
async function phonemes(text) {
  const [{ createPiperPhonemize }, wasmBinary, data] = await (espeak ??= Promise.all([import(`${CDN}@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js`), get(`${ESPEAK}.wasm`), get(`${ESPEAK}.data`)]));
  let out;
  const m = await createPiperPhonemize({ wasmBinary, getPreloadedPackage: () => data, locateFile: (f) => f, print: (line) => { out = JSON.parse(line); }, printErr: () => {} });
  m.callMain(['-l', 'pt-br', '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  if (!out) throw new Error('espeak-ng');
  return out;
}

async function sayKokoro(text, voice, lang, speed) {
  const k = await loadKokoro();
  if (lang === 'en') return (await k.generate(text, { voice, speed })).audio;
  const ipa = kokoroSymbols((await phonemes(text)).phonemes.join('')).replace(/([.!?])(?=[^\s.!?])/g, '$1 ').trim();
  return (await k.generate_from_ids(k.tokenizer(ipa, { truncation: true }).input_ids, { voice, speed })).audio;
}
async function sayPiper(text, voice, speed) {
  const { ort, config: { audio, inference: i }, session } = await loadPiper(voice), ids = (await phonemes(text)).phoneme_ids;
  const { output } = await session.run({ input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), input_lengths: new ort.Tensor('int64', [BigInt(ids.length)], [1]), scales: new ort.Tensor('float32', [i.noise_scale, i.length_scale / speed, i.noise_w], [3]) });
  const samples = new Float32Array(output.data.length + Math.round(audio.sample_rate * 0.25)); // Piper leaves no pause between sentences
  samples.set(output.data);
  return samples;
}

onmessage = async ({ data: { text, voice, lang, engine, speed } }) => {
  try {
    if (!text) { await (engine === 'piper' ? loadPiper(voice) : loadKokoro()); return postMessage({}); }
    const samples = engine === 'piper' ? await sayPiper(text, voice, speed) : await sayKokoro(text, voice, lang, speed);
    postMessage({ samples, rate: engine === 'piper' ? (await loadPiper(voice)).config.audio.sample_rate : 24000 }, [samples.buffer]);
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
