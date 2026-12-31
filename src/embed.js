// Turns a phrase into a vector with EmbeddingGemma 2, inside the browser. Nothing is sent to a server.
const LIBRARY = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0";
const MODEL = "onnx-community/embeddinggemma-2-ONNX", REVISION = "daa72c51243991dfcaf9f9137d2c573d8f7790c0";
const PROMPT = "task: search result | query: ";
export const MEGABYTES = 207;

let loading = null;

export async function supported() {
  try { return !!await navigator.gpu?.requestAdapter(); } catch { return false; }
}

// Whether an earlier visit already stored the model.
export async function stored() {
  try { return (await (await caches.open("transformers-cache")).keys()).some(r => r.url.includes(MODEL) && r.url.includes("q4.onnx_data")); } catch { return false; }
}

async function open(progress) {
  const { AutoConfig, AutoModel, AutoTokenizer } = await import(LIBRARY);
  const files = new Map();
  const options = { revision: REVISION, progress_callback: p => {
    if (p.status !== "progress") return;
    files.set(p.file, p.loaded);
    progress([...files.values()].reduce((a, b) => a + b) / 1e6);
  } };
  const config = await AutoConfig.from_pretrained(MODEL, options);
  // Only phrases are embedded here, so the image and sound parts are not downloaded.
  config.vision_config = config.audio_config = null;
  const [tokenizer, model] = await Promise.all([AutoTokenizer.from_pretrained(MODEL, options), AutoModel.from_pretrained(MODEL, { ...options, config, device: "webgpu", dtype: "q4" })]);
  return { tokenizer, model };
}

export async function embed(phrase, progress = () => {}) {
  loading ??= open(progress).catch(e => { loading = null; throw e; });
  const { tokenizer, model } = await loading;
  const { sentence_embedding } = await model(await tokenizer([PROMPT + phrase], { padding: true, truncation: true }));
  const vector = Float32Array.from(sentence_embedding.data), length = Math.hypot(...vector);
  return vector.map(x => x / length);
}
