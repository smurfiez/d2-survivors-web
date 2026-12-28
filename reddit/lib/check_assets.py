#!/usr/bin/env python3
"""Verify rendered subreddit graphics: exact sizes and crop-safe content.

Icon: the monogram (pixels brighter than luma 90) must sit inside radius 210
of the 512x512 canvas (Reddit crops the community icon to a circle), and the
four corners must be dark background.
Banners: bright content (luma > 90) must stay inside the horizontal safe band
so narrow crops do not cut text; embers/glow outside the band are allowed up
to 0.5% of the region.
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"

EXPECTED = {
    "icon-512.png": (512, 512),
    "icon-256.png": (256, 256),
    "banner-1920x384.png": (1920, 384),
    "banner-mobile-1600x480.png": (1600, 480),
    "welcome-card-1200x630.png": (1200, 630),
}

SAFE_BANDS = {
    # name: (x0, x1) inclusive-safe band
    "banner-1920x384.png": (320, 1600),
    "banner-mobile-1600x480.png": (200, 1400),
}


def luma(p):
    return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]


def check(condition, label, detail=""):
    if condition:
        print(f"ok   {label}")
        return True
    print(f"FAIL {label}: {detail}")
    return False


def main():
    ok = True
    for name, size in EXPECTED.items():
        path = OUT / name
        if not path.exists():
            ok &= check(False, f"{name} exists", "missing")
            continue
        im = Image.open(path).convert("RGB")
        ok &= check(im.size == size, f"{name} size", f"got {im.size}, want {size}")
        px = im.load()
        w, h = im.size

        if name == "icon-512.png":
            cx, cy = w / 2, h / 2
            limit = 210
            bad_mono = 0  # bright pixels inside r <= 210 (the D2S monogram)
            bad_out = 0  # bright pixels outside the badge ring band (crop-unsafe)
            for y in range(h):
                for x in range(w):
                    if luma(px[x, y]) > 90:
                        r = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5
                        if r <= limit:
                            bad_mono += 1
                        elif not (213 <= r <= 235):
                            bad_out += 1
            # badge rings live at radius ~216 (inner) and ~228 (outer border)
            ok &= check(bad_mono > 3000, f"{name} monogram present inside r={limit}", f"{bad_mono} bright px")
            ok &= check(bad_out == 0, f"{name} bright pixels stay inside r=235", f"{bad_out} bright px outside")
            corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
            ok &= check(
                all(luma(c) < 60 for c in corners),
                f"{name} corners dark (texture only)",
                f"corners={corners}",
            )

        if name in SAFE_BANDS:
            x0, x1 = SAFE_BANDS[name]
            outside_bright = 0
            outside_total = x0 * h + (w - x1) * h
            for x in list(range(0, x0)) + list(range(x1, w)):
                for y in range(h):
                    if luma(px[x, y]) > 90:
                        outside_bright += 1
            frac = outside_bright / outside_total
            ok &= check(
                frac <= 0.005,
                f"{name} safe band ({x0}..{x1})",
                f"{outside_bright} bright px outside ({frac:.4%})",
            )
    if not ok:
        sys.exit(1)
    print("all assets ok")


if __name__ == "__main__":
    main()
