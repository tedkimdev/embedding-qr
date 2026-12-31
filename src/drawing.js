// Line drawings as plain shapes, with one SVG and one bitmap output that must look the same.
// A shape is { kind, points, fill, stroke, width }. kind is "poly" (closed), "line" (open) or
// "dot" (points = [centre], width = radius).
// Catmull-Rom curve through the points.
export function smooth(points, closed, steps = 8) {
  const n = points.length, out = [];
  const at = i => closed ? points[(i + n) % n] : points[Math.min(Math.max(i, 0), n - 1)];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([0, 1].map(k => {
        const [a, b, c, d] = p.map(q => q[k]);
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      }));
    }
  }
  return closed ? out : [...out, points.at(-1)];
}

const circle = (x, y, r, tall = r, steps = 36) => Array.from({ length: steps }, (_, i) => [x + r * Math.cos(2 * Math.PI * i / steps), y + tall * Math.sin(2 * Math.PI * i / steps)]);

// Icon text to [closed, points, fill name] on the 20x20 grid.
function parse(drawing) {
  return drawing.split(";").map(item => {
    const [kind, ...nums] = item.trim().split(/\s+/);
    if ("odr".includes(kind)) return [true, circle(...nums[0].split(",").map(Number), ...nums.slice(1).map(Number)), { o: "pale", d: "ink", r: null }[kind]];
    const points = nums.map(p => p.split(",").map(Number)), closed = "fFbB".includes(kind);
    return [closed, kind === kind.toUpperCase() ? smooth(points, closed) : points, { f: "pale", b: "ink", l: null }[kind.toLowerCase()]];
  });
}

// Icon shapes centred on (cx, cy), size units wide.
export function place(drawing, cx, cy, size, tilt, flip, colors, width) {
  const k = size / 20, c = Math.cos(tilt), s = Math.sin(tilt);
  const move = ([px, py]) => {
    const x = (px - 10) * k * (flip ? -1 : 1), y = (py - 10) * k;
    return [cx + x * c - y * s, cy + x * s + y * c];
  };
  return parse(drawing).map(([closed, points, fill]) => ({ kind: closed ? "poly" : "line", points: points.map(move), fill: fill && colors[fill], stroke: colors.ink, width }));
}

// Same path with a point at least every step, corners kept.
export function resample(points, closed, step = 0.25) {
  const out = [];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / step));
    for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  return closed ? out : [...out, points.at(-1)];
}

// Cells whose centre a pen line only half covers, with the nearest point, its distance, and how far the line should move away.
function grazing(points, half) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), found = [];
  const x1 = Math.ceil(Math.max(...xs)) + 1, y1 = Math.ceil(Math.max(...ys)) + 1;
  for (let y = Math.floor(Math.min(...ys)) - 0.5; y < y1; y++)
    for (let x = Math.floor(Math.min(...xs)) - 0.5; x < x1; x++) {
      let best = Infinity, nearest = 0;
      for (let i = 0; i < points.length; i++) {
        const d = (xs[i] - x) ** 2 + (ys[i] - y) ** 2;
        if (d < best) { best = d; nearest = i; }
      }
      const d = Math.sqrt(best);
      // Leave 0.27 between the centre and the edge of the pen, on whichever side the centre is.
      const need = d < half ? Math.min(0, Math.max(0.1, half - 0.27) - d) : Math.max(0, half + 0.27 - d);
      if (need) found.push({ x, y, nearest, d, need });
    }
  return found;
}

// How much bending settle() would have to do.
export function misfit(shapes) {
  return grazing(shapes.flatMap(s => resample(s.points, s.kind === "poly")), shapes[0].width / 2).reduce((sum, g) => sum + g.need ** 2, 0);
}

// Bend the pen lines slightly so each cell centre is clearly under a line or clearly beside it.
// A line that only grazes a centre is read as ink by one camera and as paper by the next.
export function settle(shapes, rounds = 40) {
  const paths = shapes.map(s => resample(s.points, s.kind === "poly"));
  const start = paths.flat(), half = shapes[0].width / 2;
  let points = start.map(p => [...p]);
  for (let round = 0; round < rounds; round++) {
    const cells = grazing(points, half);
    if (!cells.length) break;
    const pushes = cells.map(g => {
      const [x, y] = points[g.nearest], k = g.need / Math.max(g.d, 1e-6);
      return [x, y, (x - g.x) * k, (y - g.y) * k];
    });
    points = points.map(([x, y], i) => {
      let total = 0, dx = 0, dy = 0;
      for (const [ax, ay, px, py] of pushes) {
        const near = Math.exp(-((x - ax) ** 2 + (y - ay) ** 2) / (2 * 0.6 ** 2));
        total += near; dx += near * px; dy += near * py;
      }
      const limit = (v, from) => from + Math.min(0.45, Math.max(-0.45, v - from));
      return [limit(x + 0.5 * dx / Math.max(1, total), start[i][0]), limit(y + 0.5 * dy / Math.max(1, total), start[i][1])];
    });
  }
  let from = 0;
  return shapes.map((s, i) => ({ ...s, points: points.slice(from, from += paths[i].length) }));
}

export function toSvg(shapes, [x0, y0, size], background) {
  const out = shapes.map(({ kind, points, fill, stroke, width }) => {
    const [[x, y]] = points;
    if (kind === "dot") return `<circle cx="${x}" cy="${y}" r="${width}" fill="${fill}"/>`;
    const d = "M" + points.map(p => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("L") + (kind === "poly" ? "z" : "");
    return `<path d="${d}" fill="${fill || "none"}"${width ? ` stroke="${stroke}" stroke-width="${width}"` : ""}/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${size} ${size}" stroke-linecap="round" stroke-linejoin="round"><path fill="${background}" d="M${x0} ${y0}h${size}v${size}h-${size}z"/>${out.join("")}</svg>`;
}

export function brightness(color) {
  const n = parseInt(color.slice(1), 16);
  return Math.round(0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255));
}

// Grey picture on white, one byte per pixel.
export function toPixels(shapes, [x0, y0, size], scale) {
  const n = Math.round(size * scale), pixels = new Uint8Array(n * n).fill(255);

  const disc = (x, y, r, v) => segment(x, y, x, y, r, v);
  function segment(ax, ay, bx, by, r, v) {
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy || 1;
    const left = Math.max(0, Math.floor(Math.min(ax, bx) - r)), right = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + r));
    const top = Math.max(0, Math.floor(Math.min(ay, by) - r)), bottom = Math.min(n - 1, Math.ceil(Math.max(ay, by) + r));
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / length));
        if ((px - t * dx) ** 2 + (py - t * dy) ** 2 <= r * r) pixels[y * n + x] = v;
      }
  }
  function polygon(points, v) {
    for (let y = 0; y < n; y++) {
      const cross = [];
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        if (a[1] <= y + 0.5 !== b[1] <= y + 0.5) cross.push(a[0] + (y + 0.5 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      });
      cross.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cross.length; i += 2) pixels.fill(v, y * n + Math.max(0, Math.ceil(cross[i] - 0.5)), y * n + Math.min(n, Math.max(0, Math.floor(cross[i + 1] - 0.5) + 1)));
    }
  }
  for (const { kind, points, fill, stroke, width } of shapes) {
    const p = points.map(([x, y]) => [(x - x0) * scale, (y - y0) * scale]);
    if (kind === "dot") { disc(...p[0], width * scale, brightness(fill)); continue; }
    if (fill) polygon(p, brightness(fill));
    if (width) for (let i = 0; i < p.length - (kind === "poly" ? 0 : 1); i++) segment(...p[i], ...p[(i + 1) % p.length], width / 2 * scale, brightness(stroke));
  }
  return { size: n, pixels };
}
