// Read a picture back under six simulated camera conditions.
import { prepareZXingModule, readBarcodes } from "../vendor/zxing/reader/index.js";

const sample = ({ size, pixels }, x, y, outside) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (a, b) => a < 0 || b < 0 || a >= size || b >= size ? outside : pixels[b * size + a];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
};
const picture = (size, f) => {
  const pixels = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pixels[y * size + x] = f(x, y);
  return { size, pixels };
};

// Smaller copy in which each pixel is the average of the area it covers.
function shrink(image, size) {
  const ratio = image.size / size;
  const weights = Array.from({ length: size }, (_, i) => {
    const out = [];
    for (let k = Math.floor(i * ratio); k < Math.min(image.size, Math.ceil((i + 1) * ratio)); k++) out.push([k, (Math.min(k + 1, (i + 1) * ratio) - Math.max(k, i * ratio)) / ratio]);
    return out;
  });
  const rows = new Float32Array(image.size * size);
  for (let y = 0; y < image.size; y++) for (let x = 0; x < size; x++) for (const [k, w] of weights[x]) rows[y * size + x] += image.pixels[y * image.size + k] * w;
  return picture(size, (x, y) => weights[y].reduce((sum, [k, w]) => sum + rows[k * size + x] * w, 0));
}

function blur(image, sigma) {
  const reach = Math.ceil(sigma * 3), kernel = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma ** 2)));
  const total = kernel.reduce((a, b) => a + b), { size } = image, clamp = v => Math.min(size - 1, Math.max(0, v));
  const pass = (from, dx, dy) => picture(size, (x, y) => kernel.reduce((sum, k, i) => sum + k * from.pixels[clamp(y + (i - reach) * dy) * size + clamp(x + (i - reach) * dx)], 0) / total);
  return pass(pass(image, 1, 0), 0, 1);
}

// A view from the side, lying on a grey table.
function tilted(image) {
  const code = shrink(image, 700), table = 132, c = Math.cos(0.297), s = Math.sin(0.297);
  return picture(1000, (x, y) => {
    const depth = 0.0003 * x + 0.00012 * y + 1, u = (1.25 * x + 0.12 * y - 120) / depth - 500, v = (0.05 * x + 1.1 * y - 60) / depth - 500;
    return sample(code, c * u - s * v + 350, s * u + c * v + 350, table);
  });
}

function dim(image) {
  const small = shrink(image, 500), dark = small.pixels.map(v => v * 0.35), mean = dark.reduce((a, b) => a + b, 0) / dark.length;
  return { size: 500, pixels: dark.map(v => mean + (v - mean) * 0.6) };
}

export const CONDITIONS = {
  "full size": image => image,
  "600 px": image => shrink(image, 600),
  "far (180 px)": image => shrink(image, 180),
  "blurred": image => blur(shrink(image, 400), 2.6),
  "tilted": tilted,
  "dim": dim,
};

// Load the decoder from this site. Outside a browser, pass its bytes as { wasmBinary }.
export const prepare = (overrides = { locateFile: () => new URL("../vendor/zxing/reader/zxing_reader.wasm", import.meta.url).href }) => prepareZXingModule({ overrides, fireImmediately: true });

export async function read({ size, pixels }) {
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  pixels.forEach((v, i) => { data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = v; });
  const [found] = await readBarcodes({ data, width: size, height: size, colorSpace: "srgb" }, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 1 });
  return found?.text ?? "";
}

// Names of the conditions under which the link cannot be read.
export async function failures(image, link) {
  const failed = [];
  for (const [name, change] of Object.entries(CONDITIONS)) if (await read(change(image)) !== link) failed.push(name);
  return failed;
}
