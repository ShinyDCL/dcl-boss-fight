"""Render the keycap legends (letters, digits and icons) into a mask atlas, asset_pipeline/lib/legends.png,
that the Blender build paints the arena's keys from (paint.keycaps). Run with the system Python (it needs Pillow and a
Windows font; Blender's Python has neither):

    python asset_pipeline/legends.py

The atlas is SIZE px square, LEGEND_GRID x LEGEND_GRID cells, white glyphs on transparent, in the order of
KEY_LEGENDS (models/arena_layout.py: built from the floor's words, so a word changed needs this run again).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "models"))
from arena_layout import KEY_LEGENDS, LEGEND_GRID  # noqa: E402

# legends drawn as icons instead of text
ICONS = {"UP"}
SIZE = 1024
CELL = SIZE / LEGEND_GRID
FONTS = [r"C:\Windows\Fonts\bahnschrift.ttf", r"C:\Windows\Fonts\arialbd.ttf"]
OUT = os.path.join(ROOT, "lib", "legends.png")


def font(size):
    for path in FONTS:
        if os.path.exists(path):
            f = ImageFont.truetype(path, size)
            try:
                f.set_variation_by_name("SemiBold")
            except Exception:
                pass
            return f
    return ImageFont.load_default()


def box(i):
    """Legend i's cell: (x0, y0, x1, y1) px, its edges rounded to whole px (as lib/paint.py cell_box)."""
    r, k = divmod(i, LEGEND_GRID)
    return round(k * CELL), round(r * CELL), round((k + 1) * CELL), round((r + 1) * CELL)


def up_icon(w, h):
    """The jump pads' icon: one bold arrow pointing straight up (the cell's top: the key's top edge), a thick shaft and
    a wide head, drawn 4x large and scaled down for smooth edges. Returns the cell's coverage as an "L" image."""
    s = round(CELL * 4)
    im = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((s * 0.41, s * 0.42, s * 0.59, s * 0.82), radius=int(s * 0.03), fill=255)
    d.polygon([(s * 0.5, s * 0.16), (s * 0.74, s * 0.46), (s * 0.26, s * 0.46)], fill=255)
    return im.resize((w, h), Image.LANCZOS)


def main():
    img = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    for i, text in enumerate(KEY_LEGENDS):
        if not text:
            continue
        x0, y0, x1, y1 = box(i)
        if text in ICONS:
            white = Image.new("RGBA", (x1 - x0, y1 - y0), (255, 255, 255, 255))
            img.paste(white, (x0, y0), up_icon(x1 - x0, y1 - y0))
            continue
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        # (sizes for a 128 px cell, scaled to this one)
        f = font(round((63 if len(text) == 1 else (36 if len(text) == 3 else 29)) * CELL / 128))
        # (all in capitals: a lower-case legend is a cell of its own, the horde's x; models/arena_layout.py HORDE)
        text = text.upper()
        x0, y0, x1, y1 = d.textbbox((0, 0), text, font=f)
        d.text((cx - (x0 + x1) / 2, cy - (y0 + y1) / 2), text, font=f, fill=(255, 255, 255, 255))
    img.save(OUT)
    print("wrote", OUT, len(KEY_LEGENDS), "legends")


if __name__ == "__main__":
    main()
