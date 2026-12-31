"""Write data/icons.json, data/examples.json and data/vectors.bin from the text files in data/. Run it after changing one of them.

The page ships these vectors, so a visitor's browser only has to embed the phrase.
"""
import json
import math
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageDraw
from sentence_transformers import SentenceTransformer

DATA = Path(__file__).parent.parent / "data"
SCALE, PEN = 45, 0.72


def lines(name):
    return [line.split(" | ") for line in (DATA / name).read_text("utf-8").splitlines() if line and line[0] != "#"]


def smooth(points, closed, steps=8):
    """Catmull-Rom curve, the same as smooth() in src/drawing.js."""
    n, out = len(points), []
    at = (lambda i: points[i % n]) if closed else (lambda i: points[min(max(i, 0), n - 1)])
    for i in range(n if closed else n - 1):
        for s in range(steps):
            t = s / steps
            out.append([0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(at(i - 1), at(i), at(i + 1), at(i + 2))])
    return out if closed else out + [points[-1]]


def picture(drawing):
    """The icon as the model sees it: black pen on white, 486 pixels wide."""
    image = Image.new("RGB", (486, 486), "white")
    draw, r = ImageDraw.Draw(image), PEN * SCALE / 2
    for item in drawing.split(";"):
        kind, *nums = item.split()
        if kind in "odr":
            (x, y), radii = map(float, nums[0].split(",")), [float(v) for v in nums[1:]]
            points = [[x + radii[0] * math.cos(math.pi * i / 18), y + radii[-1] * math.sin(math.pi * i / 18)] for i in range(36)]
        else:
            points = [[float(v) for v in p.split(",")] for p in nums]
            points = smooth(points, kind in "FB") if kind.isupper() else points
        points = [(((x - 10) * 0.45 + 5.4) * SCALE, ((y - 10) * 0.45 + 5.4) * SCALE) for x, y in points]
        fill = {"o": "white", "f": "white", "d": "#111111", "b": "#111111"}.get(kind.lower())
        if fill:
            draw.polygon(points, fill=fill)
        draw.line(points + points[:1] * (kind in "odrfFbB"), fill="#111111", width=round(PEN * SCALE))
        for x, y in points:
            draw.ellipse([x - r, y - r, x + r, y + r], fill="#111111")
    return image


def main():
    model = SentenceTransformer("google/embeddinggemma-2", device="mps" if torch.backends.mps.is_available() else "cpu")
    embed = lambda items, **more: model.encode(items, normalize_embeddings=True, batch_size=16, **more)
    icons, examples = lines("icons.txt"), [phrase for pair in lines("examples.txt") for phrase in pair]
    everyday = [line[0] for line in lines("everyday.txt")]
    vectors = np.concatenate([
        embed([f"{ko}. {en}" for _, ko, en, _ in icons], prompt_name="Document"),
        embed([picture(drawing) for *_, drawing in icons]),
        embed(everyday, prompt_name="SearchQuery").mean(axis=0, keepdims=True),
        embed(examples, prompt_name="SearchQuery"),
    ])
    vectors.astype("<f4").tofile(DATA / "vectors.bin")
    dump = lambda name, value: (DATA / name).write_text(json.dumps(value, ensure_ascii=False, indent=0), "utf-8")
    dump("icons.json", [{"id": i, "name": ko.split(".")[0], "name_en": en.split(",")[0], "text": f"{ko}. {en}", "drawing": drawing.strip()} for i, ko, en, drawing in icons])
    dump("examples.json", lines("examples.txt"))
    print(len(icons), "icons,", len(examples), "example phrases,", vectors.shape)


if __name__ == "__main__":
    main()
