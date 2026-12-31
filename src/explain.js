// Data for the page that explains how a code is made: the same functions as the app, with the in-between results kept.
import * as drawing from "./drawing.js";
import * as qr from "./qr.js";
import * as scan from "./scan.js";
import { tooLong } from "./maker.js";

const { SIZE } = qr;

// Grid of coloured cells; color(cell) is a colour or nothing.
function cellsSvg(color, extra = "") {
  const cells = Array.from({ length: SIZE * SIZE }, (_, c) => color(c) ? `<rect x="${c % SIZE}" y="${Math.floor(c / SIZE)}" width="1" height="1" fill="${color(c)}"/>` : "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${SIZE + 2} ${SIZE + 2}" shape-rendering="crispEdges"><path fill="#fff" d="M-1-1h39v39h-39z"/>${cells.join("")}${extra}</svg>`;
}

// Only the lines of the drawings, to lay over a grid.
const outlines = (parts, color, width) => parts.flatMap(p => p.shapes).map(s => `<path d="M${s.points.map(p => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("L")}${s.kind === "poly" ? "z" : ""}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" shape-rendering="auto"/>`).join("");

export async function steps(link, icons, seed = 0) {
  let head;
  try { head = qr.linkBits(link); } catch { throw tooLong(); }
  const kind = new Map(qr.CELLS.map((c, n) => [c, n < head.length ? "#e07a3f" : n < qr.DATA * 8 ? "#9fd0ea" : "#b9a5e6"]));

  // Same order of random draws as qr.compose, so the pictures show the code the app would draw first.
  const rng = qr.random(seed), parts = qr.placeIcons(icons.map(i => i.drawing), qr.COLORS, qr.keptModules(head), rng);
  if (!parts.length) throw tooLong();
  const want = qr.wanted(parts), plain = qr.plainGrid(head), clash = c => want[c] >= 0 && plain[c] !== want[c];
  const solved = qr.encode(head, want, rng), { shapes } = qr.compose(link, icons.map(i => i.drawing), seed);
  const black = grid => c => grid[c] && "#1b1b1b";

  const before = drawing.place(icons[0].drawing, 0, 0, 12, 0.05, false, qr.COLORS, qr.STROKE);
  const centres = Array.from({ length: 196 }, (_, i) => `<circle cx="${i % 14 - 6.5}" cy="${Math.floor(i / 14) - 6.5}" r=".13" fill="#d8432b"/>`).join("");
  const bend = [before, drawing.settle(before)].map(s => drawing.toSvg(s, [-7, -7, 14], "#ffffff").replace("</svg>", centres + "</svg>"));

  const image = qr.image(shapes), photos = [];
  for (const [name, change] of Object.entries(scan.CONDITIONS)) {
    const photo = change(image);
    photos.push({ name, photo, ok: await scan.read(photo) === link });
  }
  const cells = [...want.keys()];
  return {
    numbers: { link: head.length / 8, free: qr.DATA - head.length / 8, repair: qr.ECC, zone: cells.filter(c => want[c] >= 0).length, clashes: cells.filter(clash).length, wrong: solved.wrong },
    pictures: {
      plain: cellsSvg(black(plain)), where: cellsSvg(c => kind.get(c) ?? { 1: "#1b1b1b", "-2": "#9b958b" }[qr.FIXED[c]]),
      clash: cellsSvg(c => clash(c) ? "#d8432b" : black(plain)(c), outlines(parts, "#111", 0.35)), solved: cellsSvg(black(solved.grid), outlines(parts, "#2f8fc4", 0.2)), final: qr.svg(shapes),
    },
    bend, photos,
  };
}
