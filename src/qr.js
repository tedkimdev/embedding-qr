// QR code that leaves room for icons: no dot ever touches a drawing.
//
// A decoder stops reading at the end marker after the link, so the filler bytes behind it can hold anything.
// Those free bits are solved for so that every module under an icon already has the icon's own colour.
// The link itself cannot move: it fills the right-hand columns, so icons stay to the left of it.
import * as drawing from "./drawing.js";

// Version 5 at the lowest correction level: one block, so the link stays in one strip, and the most free bits.
export const SIZE = 37, DATA = 108, ECC = 26;
const BITS = (DATA + ECC) * 8, WORDS = Math.ceil(BITS / 32);
// Up to 13 wrong bytes can be repaired. Spend few on purpose; the rest is for dirt and bad light.
const MAX_WRONG = 2;
const QUIET = 4;
const BOX = [-QUIET, -QUIET, SIZE + 2 * QUIET];
const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x, y) => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2,
];
// Icon sizes in cells: the best match is drawn largest.
const SIZES = [12, 9.5, 8.5, 7.5, 7, ...Array(7).fill(6.5)];
export const STROKE = 0.72;
const DOT = 0.42, GAP = 0.3;
export const COLORS = { ink: "#111111", pale: "#f7dc5a" };

export class LinkTooLong extends Error {}

// Repeatable random numbers (mulberry32), so one seed always draws the same layout.
export function random(seed) {
  let a = seed * 2654435761 + 1 >>> 0;
  const next = () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return { next, below: n => Math.floor(next() * n), between: (a, b) => a + (b - a) * next() };
}

function gfMul(a, b) {
  let out = 0;
  for (; b; b >>= 1) {
    if (b & 1) out ^= a;
    a = a << 1 ^ (a & 0x80 ? 0x11D : 0);
  }
  return out;
}

const GENERATOR = (() => {
  let poly = [1], root = 1;
  for (let i = 0; i < ECC; i++) {
    poly = [...poly, 0].map((a, k) => a ^ (k ? gfMul(poly[k - 1], root) : 0));
    root = gfMul(root, 2);
  }
  return poly.slice(1);
})();

function correction(data) {
  let rest = Array(ECC).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest = GENERATOR.map((c, k) => (rest[k + 1] ?? 0) ^ gfMul(c, factor));
  }
  return rest;
}

const toBits = bytes => bytes.flatMap(b => Array.from({ length: 8 }, (_, i) => b >> 7 - i & 1));
const bitAt = (row, j) => row[j >> 5] >>> (j & 31) & 1;
function pack(bits) {
  const row = new Uint32Array(WORDS);
  bits.forEach((b, j) => { if (b) row[j >> 5] |= 1 << (j & 31); });
  return row;
}
const flip = (row, by) => { for (let w = 0; w < WORDS; w++) row[w] ^= by[w]; };

const FINDERS = [[3, 3], [SIZE - 4, 3], [3, SIZE - 4]];

export const FORMAT_CELLS = (() => {
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const first = [...range(6, i => [8, i]), [8, 7], [8, 8], [7, 8], ...range(6, i => [5 - i, 8])];
  const second = [...range(8, i => [SIZE - 1 - i, 8]), ...range(7, i => [8, SIZE - 7 + i])];
  return [...[first, second].flatMap(cells => cells.map(([x, y], i) => [x, y, i])), [8, SIZE - 8, null]];
})();

// Finder, timing and alignment patterns. Values: 1 dark, 0 light, -1 free for data, -2 format bits.
export const FIXED = (() => {
  const m = new Int8Array(SIZE * SIZE).fill(-1);
  for (let i = 0; i < SIZE; i++) m[6 * SIZE + i] = m[i * SIZE + 6] = (i + 1) % 2;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) m[(SIZE - 7 + dy) * SIZE + SIZE - 7 + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
  for (const [cx, cy] of FINDERS)
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) m[y * SIZE + x] = ![2, 4].includes(Math.max(Math.abs(dx), Math.abs(dy)));
    }
  for (const [x, y] of FORMAT_CELLS) m[y * SIZE + x] = -2;
  return m;
})();

export function formatBits(mask) {
  const data = 1 << 3 | mask;
  let rest = data;
  for (let i = 0; i < 10; i++) rest = rest << 1 ^ (rest >> 9) * 0x537;
  return (data << 10 | rest) ^ 0x5412;
}

// Data module positions in reading order: two columns at a time, snaking from the bottom right.
export const CELLS = (() => {
  const cells = [];
  for (const right of [...Array.from({ length: (SIZE - 7) / 2 }, (_, i) => SIZE - 1 - 2 * i), 5, 3, 1]) {
    const up = (right + 1 & 2) === 0;
    for (let i = 0; i < SIZE; i++) {
      const y = up ? SIZE - 1 - i : i;
      for (const x of [right, right - 1]) if (FIXED[y * SIZE + x] === -1) cells.push(y * SIZE + x);
    }
  }
  return cells.slice(0, BITS);
})();

const maskBit = (mask, cell) => MASKS[mask](cell % SIZE, Math.floor(cell / SIZE)) === 0 ? 1 : 0;
const MASK_ROWS = MASKS.map((_, m) => pack(CELLS.map(c => maskBit(m, c))));

// The correction code is linear: a block is the XOR of one of these rows for every data bit that is 1.
const UNITS = Array.from({ length: DATA * 8 }, (_, i) => {
  const data = Array(DATA).fill(0);
  data[i >> 3] = 0x80 >> i % 8;
  return pack(toBits([...data, ...correction(data)]));
});

export function linkBits(link) {
  const raw = [...new TextEncoder().encode(link)];
  if (raw.length > DATA - 2) throw new LinkTooLong();
  const next = [...raw, 0];
  return toBits([0x40 | raw.length >> 4, ...[raw.length, ...raw].map((a, i) => (a & 15) << 4 | next[i] >> 4)]);
}

function block(bits) {
  const row = new Uint32Array(WORDS);
  bits.forEach((b, i) => { if (b) flip(row, UNITS[i]); });
  return row;
}

function toGrid(row, mask) {
  const grid = FIXED.slice();
  CELLS.forEach((c, j) => { grid[c] = bitAt(row, j) ^ maskBit(mask, c); });
  for (const [x, y, i] of FORMAT_CELLS) grid[y * SIZE + x] = i === null ? 1 : formatBits(mask) >> i & 1;
  // The 7 modules left over after the last byte carry nothing.
  return grid.map(v => v === -1 ? 0 : v);
}

// An ordinary code: the space after the link is filled with the bytes EC and 11, over and over.
export function plainGrid(head) {
  const filler = toBits(Array.from({ length: DATA - head.length / 8 }, (_, i) => i % 2 ? 0x11 : 0xEC));
  return toGrid(block([...head, ...filler]), 0);
}

// Module grid that starts with the link bits and follows want (1 dark, 0 light, -1 any). Also counts the bytes that could not follow.
// Free bits left after that turn dark modules light, so fewer marks have to be drawn.
export function encode(head, want, rng) {
  const start = block([...head, ...Array.from({ length: DATA * 8 - head.length }, () => rng.below(2))]);
  const goal = CELLS.map(c => want[c]), asked = goal.map(v => v >= 0);
  // Unasked modules aim for light.
  const aim = pack(goal.map(v => v === 1)), goals = MASK_ROWS.map(m => m.map((w, i) => w ^ aim[i]));
  const blocks = MASKS.map(() => start.slice());
  const rows = UNITS.slice(head.length).map(r => r.slice());
  // A byte with one wrong bit is as bad as one with eight, so finish the cheap bytes first and let the misses share bytes.
  const bytes = Array.from({ length: DATA + ECC }, (_, b) => Array.from({ length: 8 }, (_, i) => b * 8 + i).filter(j => asked[j])).sort((a, b) => a.length - b.length);
  const free = CELLS.map((_, j) => j).filter(j => !asked[j]);
  for (let i = free.length - 1; i > 0; i--) { const k = rng.below(i + 1); [free[i], free[k]] = [free[k], free[i]]; }
  for (const j of [...bytes.flat(), ...free]) {
    const first = rows.findIndex(r => bitAt(r, j));
    if (first < 0) continue;
    const [row] = rows.splice(first, 1);
    for (let i = first; i < rows.length; i++) if (bitAt(rows[i], j)) flip(rows[i], row);
    blocks.forEach((b, m) => { if (bitAt(b, j) !== bitAt(goals[m], j)) flip(b, row); });
  }
  const scored = blocks.map((b, mask) => {
    const wrong = new Set();
    let marks = 0;
    CELLS.forEach((_, j) => { if (bitAt(b, j) !== bitAt(goals[mask], j)) asked[j] ? wrong.add(j >> 3) : marks++; });
    return { mask, wrong: wrong.size, marks };
  }).sort((a, b) => a.wrong - b.wrong || a.marks - b.marks);
  return { grid: toGrid(blocks[scored[0].mask], scored[0].mask), wrong: scored[0].wrong };
}

// Share of each module's centre disc that the shapes cover.
export function coverage(shapes, radius, scale = 16) {
  const { size, pixels } = drawing.toPixels(shapes, [0, 0, SIZE], scale), disc = [];
  for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) if ((x + 0.5 - scale / 2) ** 2 + (y + 0.5 - scale / 2) ** 2 <= (radius * scale) ** 2) disc.push(y * size + x);
  return Float32Array.from({ length: SIZE * SIZE }, (_, c) => {
    const corner = Math.floor(c / SIZE) * scale * size + c % SIZE * scale;
    return disc.reduce((sum, d) => sum + (pixels[corner + d] < 128), 0) / disc.length;
  });
}

// Join neighbouring cells into short pen strokes that pass through every centre once. A cell alone stays a dot.
function squiggles(cells, longest = 9) {
  const left = new Set(cells), order = c => c % SIZE * SIZE + Math.floor(c / SIZE);
  const straight = [[1, 0], [0, 1], [-1, 0], [0, -1]], diagonal = [[1, 1], [-1, 1], [1, -1], [-1, -1]], paths = [];
  const near = (c, steps) => steps.map(([dx, dy]) => [c % SIZE + dx, Math.floor(c / SIZE) + dy]).filter(([x, y]) => x >= 0 && x < SIZE && y >= 0 && left.has(y * SIZE + x)).map(([x, y]) => y * SIZE + x);
  const loneliest = options => {
    const scored = options.map(c => [near(c, [...straight, ...diagonal]).length, order(c), c]);
    return scored.reduce((a, b) => b[0] < a[0] || b[0] === a[0] && b[1] < a[1] ? b : a)[2];
  };
  while (left.size) {
    // Start from the loneliest cell and step to the loneliest neighbour, so few cells are stranded.
    const path = [loneliest([...left])];
    left.delete(path[0]);
    while (path.length < longest) {
      let options = near(path.at(-1), straight);
      if (!options.length) options = near(path.at(-1), diagonal);
      if (!options.length) break;
      path.push(loneliest(options));
      left.delete(path.at(-1));
    }
    paths.push(path);
  }
  return paths;
}

// Centres and sizes for up to count icons, largest first, clear of the kept cells and of each other. Best of many random layouts.
export function arrange(count, keep, rng, trials = 60) {
  const N = SIZE + 1, blocked = new Int32Array(N * N), known = new Map();
  for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) blocked[y * N + x] = keep[(y - 1) * SIZE + x - 1] + blocked[(y - 1) * N + x] + blocked[y * N + x - 1] - blocked[(y - 1) * N + x - 1];
  const inside = v => Math.min(SIZE, Math.max(0, v));

  function openSpots(size) {
    if (known.has(size)) return known.get(size);
    const half = size / 2 + 0.6, spots = [];
    for (let cy = size / 2; cy <= SIZE - size / 2; cy += 0.5) for (let cx = size / 2; cx <= SIZE - size / 2; cx += 0.5) {
      const x0 = inside(Math.floor(cx - half)), y0 = inside(Math.floor(cy - half)), x1 = inside(Math.ceil(cx + half)), y1 = inside(Math.ceil(cy + half));
      if (blocked[y1 * N + x1] - blocked[y0 * N + x1] - blocked[y1 * N + x0] + blocked[y0 * N + x0] === 0) spots.push([cx, cy]);
    }
    known.set(size, spots);
    return spots;
  }

  const small = SIZES.at(-1), steps = [...new Set(SIZES)];
  let best = [], bestScore = -1;
  for (let trial = 0; trial < trials; trial++) {
    const placed = [];
    let room = openSpots(small);
    for (const wanted of SIZES.slice(0, count))
      for (const size of steps.filter(s => s <= wanted)) {
        const spots = openSpots(size).filter(([x, y]) => placed.every(([a, b, other]) => Math.max(Math.abs(x - a), Math.abs(y - b)) >= (size + other) / 2 + 0.9));
        if (!spots.length) continue;
        // Of a few random spots take the one that leaves the most room for small icons.
        const apart = ([a, b]) => ([x, y]) => Math.max(Math.abs(x - a), Math.abs(y - b)) >= (size + small) / 2 + 0.9;
        const tries = Array.from({ length: 8 }, () => spots[rng.below(spots.length)]).map(spot => ({ spot, rest: room.filter(apart(spot)) }));
        const { spot, rest } = tries.reduce((a, b) => b.rest.length > a.rest.length ? b : a);
        room = rest;
        placed.push([...spot, size]);
        break;
      }
    const score = placed.reduce((sum, [, , size]) => sum + size ** 2 + 40, 0);
    if (score > bestScore) [best, bestScore] = [placed, score];
  }
  return best;
}

// The drawing where it needs the least bending near (cx, cy), and the modules it claims. Null if it cannot stay clear.
export function fit(art, cx, cy, size, tilt, mirrored, colors, keep, rng) {
  const tries = Array.from({ length: 60 }, () => {
    const shapes = drawing.place(art, cx + rng.between(-0.5, 0.5), cy + rng.between(-0.5, 0.5), size * rng.between(0.94, 1.02), rng.between(-tilt, tilt), mirrored, colors, STROKE);
    return { shapes, misfit: drawing.misfit(shapes) };
  }).sort((a, b) => a.misfit - b.misfit);
  for (const { shapes } of tries) {
    // Every module whose dot would come closer than the gap to the drawing.
    const wide = shapes.map(s => ({ ...s, fill: s.kind === "poly" ? "#000000" : null, stroke: "#000000", width: STROKE + 2 * (DOT + GAP) }));
    const zone = coverage(wide, 0.1).map(v => v > 0);
    if (!zone.some((v, c) => v && keep[c])) return { shapes: drawing.settle(shapes), zone };
  }
  return null;
}

// Modules no drawing may touch: corner patterns, format bits and the link itself.
export function keptModules(head) {
  const keep = new Uint8Array(SIZE * SIZE);
  for (const [x0, y0, n] of [[0, 0, 9], [SIZE - 8, 0, 9], [0, SIZE - 8, 9], [SIZE - 9, SIZE - 9, 5]])
    for (let y = y0; y < Math.min(SIZE, y0 + n); y++) for (let x = x0; x < Math.min(SIZE, x0 + n); x++) keep[y * SIZE + x] = 1;
  for (const c of CELLS.slice(0, head.length)) keep[c] = 1;
  return keep;
}

export function placeIcons(drawings, colors, keep, rng) {
  return arrange(drawings.length, keep, rng).map(([cx, cy, size], i) => fit(drawings[i], cx, cy, size, 0.12, rng.next() < 0.5, colors, keep, rng)).filter(Boolean);
}

// The modules the drawings claim, and the colour each must have: 1 dark, 0 light, -1 any.
export function wanted(parts) {
  const covered = coverage(parts.flatMap(p => p.shapes), 0.25);
  return Int8Array.from(covered, (v, c) => parts.some(p => p.zone[c]) ? +(v > 0.5) : -1);
}

// Shapes of the finished picture and the number of icons that fit. Drawings come best match first; none is repeated.
export function compose(link, drawings, seed = 0) {
  const rng = random(seed), head = linkBits(link);
  for (const parts = placeIcons(drawings, COLORS, keptModules(head), rng); parts.length; parts.pop()) {
    const shapes = finish(head, parts, rng);
    if (shapes) return { shapes, count: parts.length };
  }
  throw new LinkTooLong();
}

// Solve the code around the drawings and add the marks and corners. Null if too many bytes would be wrong.
function finish(head, parts, rng) {
  const dark = COLORS.ink, want = wanted(parts), { grid, wrong } = encode(head, want, rng);
  if (wrong > MAX_WRONG) return null;
  const centre = c => [c % SIZE + 0.5, Math.floor(c / SIZE) + 0.5];
  const cells = [...grid.keys()].filter(c => grid[c] && want[c] < 0 && FINDERS.every(([a, b]) => Math.max(Math.abs(c % SIZE - a), Math.abs(Math.floor(c / SIZE) - b)) > 3));
  const marks = squiggles(cells).map(path => path.length > 1
    ? { kind: "line", points: drawing.smooth(path.map(centre), false), fill: null, stroke: dark, width: STROKE }
    : { kind: "dot", points: path.map(centre), fill: dark, stroke: null, width: DOT });
  const square = (x, y, half) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + 0.5 + a * half, y + 0.5 + b * half]);
  const corners = FINDERS.flatMap(([x, y]) => [
    { kind: "poly", points: square(x, y, 3), fill: "#ffffff", stroke: dark, width: 1 },
    { kind: "poly", points: square(x, y, 1.1), fill: dark, stroke: dark, width: 0.8 }]);
  return [...parts.flatMap(p => p.shapes), ...marks, ...corners];
}

export const svg = shapes => drawing.toSvg(shapes, BOX, "#ffffff");
export const image = (shapes, scale = 24) => drawing.toPixels(shapes, BOX, scale);
