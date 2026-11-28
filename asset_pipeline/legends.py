"""Render the keycap legends (letters, digits and icons) into a mask atlas, asset_pipeline/lib/legends.png,
that the Blender build paints the arena's keys from (paint.keycaps). Run with the system Python (it needs Pillow and a
Windows font; Blender's Python has neither):

    python asset_pipeline/legends.py

The atlas is LEGEND_GRID x LEGEND_GRID cells of CELL px, white glyphs on transparent, in the order of KEY_LEGENDS
(keep that list in step with paint.KEY_LEGENDS).
"""
import os

from PIL import Image, ImageDraw, ImageFont

KEY_LEGENDS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") + ["UP", "", ">:("]
# legends drawn as icons instead of text
ICONS = {"UP"}
# legends turned on their side (a quarter turn clockwise, so a typed face stands upright: >:( is the horde's angry
# face, its brows on top)
SIDEWAYS = {">:("}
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


def up_icon():
    """The jump pads' icon: two rounded chevrons pointing up (the cell's top: the key's top edge), drawn 4x large and
    scaled down for smooth edges. Returns the cell's coverage as an "L" image."""
    s = CELL * 4
    im = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(im)
    w = int(s * 0.075)
    for dy in (-0.1, 0.1):
        cy = s * (0.5 + dy)
        pts = [(s * 0.33, cy + s * 0.085), (s * 0.5, cy - s * 0.085), (s * 0.67, cy + s * 0.085)]
        d.line(pts, fill=255, width=w, joint="curve")
        for x, y in (pts[0], pts[2]):
            d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=255)
    return im.resize((CELL, CELL), Image.LANCZOS)


def main():
    img = Image.new("RGBA", (CELL * LEGEND_GRID, CELL * LEGEND_GRID), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    for i, text in enumerate(KEY_LEGENDS):
        if not text:
            continue
        if text in ICONS:
            white = Image.new("RGBA", (CELL, CELL), (255, 255, 255, 255))
            img.paste(white, ((i % LEGEND_GRID) * CELL, (i // LEGEND_GRID) * CELL), up_icon())
            continue
        if text in SIDEWAYS:
            cell = Image.new("L", (CELL, CELL), 0)
            cd = ImageDraw.Draw(cell)
            f = font(80)
            x0, y0, x1, y1 = cd.textbbox((0, 0), text, font=f)
            cd.text((CELL / 2 - (x0 + x1) / 2, CELL / 2 - (y0 + y1) / 2), text, font=f, fill=255)
            white = Image.new("RGBA", (CELL, CELL), (255, 255, 255, 255))
            img.paste(white, ((i % LEGEND_GRID) * CELL, (i // LEGEND_GRID) * CELL), cell.rotate(-90))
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
