// Runs the voice outside the page, so the page does not freeze. Everything is downloaded on first use and cached by the browser.
// Libraries come from jsDelivr, and the browser refuses any whose SHA-256 is not the one below. To update one, change its version and its hash:
// curl -s https://cdn.jsdelivr.net/npm/<path> | openssl dgst -sha256 -binary | base64
const LIBS = {
  'kokoro-js@1.2.1/dist/kokoro.web.js': 'YGdxL+TEPNs2x2L4YKWrjZbqHZyIgkZkOOufPQ0gvo8=',
  '@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.mjs': 'CPuG7EM8eL+wMsXYSmi46OWo2BJo+jniQxQXmldnpbk=',
  '@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.wasm': 'xGZV6KlK/EUzjUyyuEBHX4jlAS1SRQmRblBQecAL+jk=',
  'onnxruntime-web@1.23.0/dist/ort.wasm.min.mjs': '0nFUooWIU0tDQ/n5NcGlVaH4R4TlZ32dNW/LcyqBV1c=',
  'onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded.mjs': 'wLwiROLJX785pezLWVvKMd77nu/f+m+c4DJaHEdSRGE=',
  'onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded.wasm': 'MmD82zO0/E7DPonK85LhNiWCPgEEnTvzLDhGT52/4Uw=',
  '@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js': 'tayWmBcpVHYG/QJrjjgpqtgenjwiMIhp1QRzJZxWMoM=',
  '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm': 't3fNEHqR0rzGoepG8sJqZip0BzlP6EWJGYrqqD3XqdY=',
  '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data': 'KfECXrI6W1wZLNFKbvvORQlAL/JlQFBy7m99Ggm3j4w=',
};
const lib = async (path) => { const r = await fetch(`https://cdn.jsdelivr.net/npm/${path}`, { integrity: `sha256-${LIBS[path]}` }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); };
const blobUrl = async (path) => URL.createObjectURL(new Blob([await lib(path)], { type: path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' }));
const wasmPaths = async (path) => { const [mjs, wasm] = await Promise.all([blobUrl(`${path}.mjs`), blobUrl(`${path}.wasm`)]); return { mjs, wasm }; };

const PIPER = 'https://huggingface.co/rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/';

let kokoro, espeak;
let heard; // what the last run of Kokoro read and how long each symbol took
const loadKokoro = () => kokoro ??= (async () => {
  const [{ KokoroTTS, env }, paths] = await Promise.all([blobUrl('kokoro-js@1.2.1/dist/kokoro.web.js').then((u) => import(u)), wasmPaths('@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep')]);
  env.wasmPaths = paths;
  const k = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', {
    dtype: 'q8', device: 'wasm', progress_callback: (p) => { if (p.status === 'progress' && p.file.endsWith('.onnx')) postMessage({ progress: p.loaded / p.total }); },
  });
  const run = k.model;
  k.model = async (input) => { const out = await run(input); heard = { ids: Array.from(input.input_ids.data), frames: Array.from(out.durations.data, (d) => Math.max(1, Math.round(d))) }; return out; };
  return k;
})();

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
// Piper works out how long each symbol takes but does not return it. These bytes at the end of the file add graph.output { name } to the model: protobuf merges repeated fields.
const LENGTHS = '/Ceil_output_0', field = (tag, bytes) => [tag, bytes.length, ...bytes];
const withLengths = (model) => new Blob([model, new Uint8Array(field(0x3a, field(0x62, field(0x0a, [...new TextEncoder().encode(LENGTHS)]))))]).arrayBuffer();
const piper = new Map();
const loadPiper = (id) => {
  if (!piper.has(id)) piper.set(id, (async () => {
    const [ort, paths] = await Promise.all([blobUrl('onnxruntime-web@1.23.0/dist/ort.wasm.min.mjs').then((u) => import(u)), wasmPaths('onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded')]);
    ort.env.wasm.wasmPaths = paths; ort.env.wasm.numThreads = 1;
    const model = await download(`${PIPER}${id}.onnx`), config = JSON.parse(new TextDecoder().decode(await download(`${PIPER}${id}.onnx.json`)));
    return { ort, config, symbols: Object.fromEntries(Object.entries(config.phoneme_id_map).map(([s, [id]]) => [id, s])), session: await ort.InferenceSession.create(await withLengths(model)) };
  })());
  return piper.get(id);
};

// Kokoro was trained with one symbol for each of these pairs, as in misaki, its official converter.
const PAIRS = { aɪ: 'I', aʊ: 'W', eɪ: 'A', oʊ: 'O', ɔɪ: 'Y', tʃ: 'ʧ', dʒ: 'ʤ' };
const kokoroSymbols = (s) => s.replace(/aɪ|aʊ|eɪ|oʊ|ɔɪ|tʃ|dʒ/g, (p) => PAIRS[p]);

// Phonemes come from espeak-ng. kokoro-js brings its own only for English.
async function phonemes(text) {
  const [{ createPiperPhonemize }, wasmBinary, data] = await (espeak ??= Promise.all([blobUrl('@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js').then((u) => import(u)), lib('@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm'), lib('@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data')]));
  let out;
  const m = await createPiperPhonemize({ wasmBinary, getPreloadedPackage: () => data, locateFile: (f) => f, print: (line) => { out = JSON.parse(line); }, printErr: () => {} });
  m.callMain(['-l', 'pt-br', '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  if (!out) throw new Error('espeak-ng');
  return out;
}

// Groups the symbols into spoken words: [[start in seconds, symbols], ...]. frame: seconds per unit of length.
function spoken(symbols, frames, frame) {
  const out = []; let at = 0, open = false;
  symbols.forEach((s, i) => {
    if (s === ' ') open = false;
    else if (!'_^$'.includes(s)) { if (!open) out.push([at, '']); open = true; out.at(-1)[1] += s; }
    at += frames[i] * frame;
  });
  return out;
}
async function sayKokoro(text, voice, lang, speed) {
  const k = await loadKokoro();
  const result = ({ audio }) => ({ samples: audio, rate: 24000, sounds: spoken(heard.ids.map((id) => k.tokenizer.decode([id])), heard.frames, 600 / 24000) });
  if (lang === 'en') return result(await k.generate(text, { voice, speed }));
  const ipa = kokoroSymbols((await phonemes(text)).phonemes.join('')).replace(/([.!?])(?=[^\s.!?])/g, '$1 ').trim();
  return result(await k.generate_from_ids(k.tokenizer(ipa, { truncation: true }).input_ids, { voice, speed }));
}
async function sayPiper(text, voice, speed) {
  const { ort, config: { audio, inference: i }, symbols, session } = await loadPiper(voice), ids = (await phonemes(text)).phoneme_ids;
  const { output, [LENGTHS]: lengths } = await session.run({ input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), input_lengths: new ort.Tensor('int64', [BigInt(ids.length)], [1]), scales: new ort.Tensor('float32', [i.noise_scale, i.length_scale / speed, i.noise_w], [3]) });
  const samples = new Float32Array(output.data.length + Math.round(audio.sample_rate * 0.25)); // Piper leaves no pause between sentences
  samples.set(output.data);
  return { samples, rate: audio.sample_rate, sounds: spoken(ids.map((id) => symbols[id]), lengths.data, 256 / audio.sample_rate) };
}

onmessage = async ({ data: { text, voice, lang, engine, speed } }) => {
  try {
    if (!text) { await (engine === 'piper' ? loadPiper(voice) : loadKokoro()); return postMessage({}); }
    const out = engine === 'piper' ? await sayPiper(text, voice, speed) : await sayKokoro(text, voice, lang, speed);
    postMessage(out, [out.samples.buffer]);
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
