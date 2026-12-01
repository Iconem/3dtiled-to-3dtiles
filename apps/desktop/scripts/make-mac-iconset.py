"""Writes apps/desktop/icon.iconset (the macOS app icon, compiled to .icns by iconutil at build time).

The mark is logo.svg drawn as vectors with Pillow, at Apple's grid: 824 px of artwork centred in 1024
(the rest is the margin macOS expects around an icon). Run: python -I apps/desktop/scripts/make-mac-iconset.py
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'icon.iconset')
GREEN = (34, 197, 94, 255)  # #22c55e, as in logo.svg


def mark(px):
    ss = 4  # supersampled, then reduced: smooth edges at every size
    n = px * ss
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = n * (1024 - 824) / 2 / 1024
    u = (n - 2 * pad) / 80  # logo.svg spans 20..100: 80 units
    w = 5 * u  # stroke width
    p = lambda v: pad + (v - 20) * u
    half = w / 2
    d.rounded_rectangle([p(20) - half, p(20) - half, p(100) + half, p(100) + half], radius=w * 0.6, fill=GREEN)
    d.rectangle([p(20) + half, p(20) + half, p(100) - half, p(100) - half], fill=(0, 0, 0, 0))
    def line(x0, y0, x1, y1):
        d.rectangle([min(p(x0), p(x1)) - half, min(p(y0), p(y1)) - half, max(p(x0), p(x1)) + half, max(p(y0), p(y1)) + half], fill=GREEN)
    line(60, 20, 60, 100); line(20, 60, 100, 60)
    line(80, 60, 80, 100); line(60, 80, 100, 80)
    d.rectangle([p(80), p(80), p(100), p(100)], fill=GREEN)
    return im.resize((px, px), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
for base in (16, 32, 128, 256, 512):
    mark(base).save(os.path.join(OUT, f'icon_{base}x{base}.png'))
    mark(base * 2).save(os.path.join(OUT, f'icon_{base}x{base}@2x.png'))
print('wrote', os.path.normpath(OUT))
