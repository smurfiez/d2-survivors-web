#!/usr/bin/env python3
"""Extract the official D2 SURVIVORS wordmark pieces from the OG card as RGBA.

The OG card is gold text on a dark abyss background; keying on luminance
gives clean antialiased edges that composite on the same dark palette.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "og-card.png"
ICON = ROOT / "assets" / "icon-512.png"
OUT = ROOT / "assets"

REGIONS = {
    # tight bounding boxes measured from og-card.png (1200x630)
    "wordmark.png": (258, 245, 942, 331),  # SURVIVORS
    "d2.png": (552, 146, 650, 198),  # D2
}

# D2S monogram inside the 512x512 app icon (source: official icon-512.png)
ICON_REGION = (54, 193, 458, 326)  # x0, y0, x1, y1
ICON_OUT = "d2s-monogram.png"

LO, HI = 55.0, 165.0


def luma(r, g, b):
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def key_region(im, box, lo, hi):
    px = im.load()
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    op = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x0 + x, y0 + y][:3]
            l = luma(r, g, b)
            a = max(0.0, min(1.0, (l - lo) / (hi - lo)))
            if a > 0:
                op[x, y] = (r, g, b, int(round(a * 255)))
    return out


def main():
    card = Image.open(SRC).convert("RGB")
    for name, box in REGIONS.items():
        out = key_region(card, box, LO, HI)
        out.save(OUT / name)
        print(name, f"{out.width}x{out.height}", "alpha-bbox", out.getbbox())
    icon = Image.open(ICON).convert("RGB")
    mono = key_region(icon, ICON_REGION, 55.0, 140.0)
    mono.save(OUT / ICON_OUT)
    print(ICON_OUT, f"{mono.width}x{mono.height}", "alpha-bbox", mono.getbbox())


if __name__ == "__main__":
    main()
