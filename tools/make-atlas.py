#!/usr/bin/env python3
import glob
import io
import math
import os
import re
import sys

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("This needs Pillow:  pip install pillow")

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public")
SRC_DIR = os.path.join(ROOT, "assets", "covers")
OUT_DIR = os.path.join(ROOT, "assets", "atlas")
DATA_JS = os.path.join(ROOT, "js", "data", "covers.js")

SIZE = 176
PAD = 2
COLS = 11
MAX_PER_SHEET = 121
QUALITY = 55
CELL = SIZE + 2 * PAD

def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]

def load_covers():
    files = [
        f
        for f in glob.glob(os.path.join(SRC_DIR, "*"))
        if f.lower().endswith((".webp", ".png", ".jpg", ".jpeg"))
    ]
    files.sort(key=lambda f: natural(os.path.basename(f)))
    if not files:
        sys.exit("No images found in assets/covers/")
    covers = []
    for f in files:
        im = Image.open(f).convert("RGB")
        if im.size != (SIZE, SIZE):
            im = ImageOps.fit(im, (SIZE, SIZE), Image.LANCZOS)
        covers.append(im)
    return files, covers

def make_sheet(covers):
    rows = math.ceil(len(covers) / COLS)
    w, h = COLS * CELL, rows * CELL
    sheet = Image.new("RGB", (w, h), (32, 27, 104))
    for k, c in enumerate(covers):
        sheet.paste(extrude(c), ((k % COLS) * CELL, (k // COLS) * CELL))
    return sheet, w, h

def extrude(c):
    nn = Image.NEAREST
    out = Image.new("RGB", (CELL, CELL))
    out.paste(c, (PAD, PAD))
    out.paste(c.crop((0, 0, SIZE, 1)).resize((SIZE, PAD), nn), (PAD, 0))
    out.paste(c.crop((0, SIZE - 1, SIZE, SIZE)).resize((SIZE, PAD), nn), (PAD, PAD + SIZE))
    out.paste(out.crop((PAD, 0, PAD + 1, CELL)).resize((PAD, CELL), nn), (0, 0))
    out.paste(out.crop((PAD + SIZE - 1, 0, PAD + SIZE, CELL)).resize((PAD, CELL), nn), (PAD + SIZE, 0))
    return out

def main():
    files, covers = load_covers()
    n = len(covers)
    nsheets = math.ceil(n / MAX_PER_SHEET)
    per = math.ceil(n / nsheets)
    os.makedirs(OUT_DIR, exist_ok=True)
    for old in glob.glob(os.path.join(OUT_DIR, "covers-*.webp")):
        os.remove(old)

    sheets, total = [], 0
    for s in range(nsheets):
        part = covers[s * per:(s + 1) * per]
        sheet, w, h = make_sheet(part)
        buf = io.BytesIO()
        sheet.save(buf, "WEBP", quality=QUALITY, method=6)
        name = "covers-%d.webp" % (s + 1)
        with open(os.path.join(OUT_DIR, name), "wb") as f:
            f.write(buf.getvalue())
        total += len(buf.getvalue())
        sheets.append((name, len(part), w, h))
        print("  assets/atlas/%s  %d covers  %dx%d  %.0f KB" % (name, len(part), w, h, len(buf.getvalue()) / 1024))

    lines = [
        "window.FURREST_COVERS = {",
        "  size: %d," % SIZE,
        "  pad: %d," % PAD,
        "  cols: %d," % COLS,
        "  sheets: [",
    ]
    for name, cnt, w, h in sheets:
        lines.append('    { src: "assets/atlas/%s", n: %d, w: %d, h: %d },' % (name, cnt, w, h))
    lines += ["  ],", "};", ""]
    with open(DATA_JS, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print("%d covers -> %d sheets, %.2f MB in total. Wrote js/data/covers.js" % (n, nsheets, total / 1e6))

if __name__ == "__main__":
    main()
