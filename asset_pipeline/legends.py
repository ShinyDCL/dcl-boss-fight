"""Render the keycap legends (letters, digits and a few labels) into a mask atlas, asset_pipeline/lib/legends.png,
that the Blender build paints the arena's keys from (paint.keycaps). Run with the system Python (it needs Pillow and a
Windows font; Blender's Python has neither):

    python asset_pipeline/legends.py

The atlas is LEGEND_GRID x LEGEND_GRID cells of CELL px, white glyphs on transparent, in the order of KEY_LEGENDS
(keep that list in step with paint.KEY_LEGENDS).
"""
import os

from PIL import Image, ImageDraw, ImageFont

KEY_LEGENDS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") + [""]
LEGEND_GRID = 8
CELL = 128
FONTS = [r"C:\Windows\Fonts\bahnschrift.ttf", r"C:\Windows\Fonts\arialbd.ttf"]

ROOT = os.path.dirname(os.path.abspath(__file__))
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


def main():
    img = Image.new("RGBA", (CELL * LEGEND_GRID, CELL * LEGEND_GRID), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    for i, text in enumerate(KEY_LEGENDS):
        if not text:
            continue
        cx = (i % LEGEND_GRID) * CELL + CELL / 2
        cy = (i // LEGEND_GRID) * CELL + CELL / 2
        size = 63 if len(text) == 1 else (36 if len(text) == 3 else 29)
        f = font(size)
        x0, y0, x1, y1 = d.textbbox((0, 0), text, font=f)
        d.text((cx - (x0 + x1) / 2, cy - (y0 + y1) / 2), text, font=f, fill=(255, 255, 255, 255))
    img.save(OUT)
    print("wrote", OUT, len(KEY_LEGENDS), "legends")


if __name__ == "__main__":
    main()
