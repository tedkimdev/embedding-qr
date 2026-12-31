// Draw codes with random icons and links, and read each one back. Run: node tests/scan.mjs [count]
import { readFileSync } from "node:fs";
import * as qr from "../src/qr.js";
import * as scan from "../src/scan.js";
import { cleanLink, make } from "../src/maker.js";

const at = path => new URL(`../${path}`, import.meta.url), count = Number(process.argv[2] ?? 60);
await scan.prepare({ wasmBinary: new Uint8Array(readFileSync(at("vendor/zxing/reader/zxing_reader.wasm"))).buffer });
const icons = JSON.parse(readFileSync(at("data/icons.json"), "utf8"));
const LINKS = ["https://example.com/coffee", "https://example.com/", "https://example.com/menu?table=12&lang=ko", "https://example.com/" + "a1b2-".repeat(8)];

const once = Object.fromEntries(Object.keys(scan.CONDITIONS).map(c => [c, 0]));
let finished = 0;
for (let s = 0; s < count; s++) {
  const rng = qr.random(s + 1000), pool = [...icons], link = LINKS[s % LINKS.length];
  const picked = Array.from({ length: 1 + rng.below(8) }, () => pool.splice(rng.below(pool.length), 1)[0]);
  const failed = await scan.failures(qr.image(qr.compose(link, picked.map(i => i.drawing), s * 4).shapes), link);
  for (const c in once) once[c] += !failed.includes(c);
  finished += !(await make(link, picked, s)).failed.length;
}
console.log(`first layout, read in each condition (of ${count}):`, once);
console.log(`the way the page makes them, read in every condition: ${finished}/${count}`);

const rejects = f => { try { f(); return false; } catch { return true; } };
const bad = ["", "nope", "ftp://example.com", "https://user@example.com", "javascript:alert(1)"].filter(l => !rejects(() => cleanLink(l)));
const long = rejects(() => qr.linkBits("https://example.com/" + "x".repeat(100)));
console.log("bad links accepted:", bad, "| too long link rejected:", long);
process.exit(finished === count && !bad.length && long ? 0 : 1);
