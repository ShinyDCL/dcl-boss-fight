"""Every model texture of the hyperpop look (model_textures), painted from numpy; nothing is hand-made."""
import math

import numpy as np

from tex import (BLUSH, BUBBLE, CREAM, CYAN, INK, INK2, LAV, LEMON, LILAC, MINT, PINK, SKY,
                 WHITE, blend, canvas, checker, coords, cover, gradient_v, halftone, hexc, polka, sd_box, sd_circle,
                 sd_heart, sd_poly, sd_sparkle, sd_star, stripes, hearts)

PBLACK = hexc("231a36")      # the panda's black: a deep plum, so it reads as black next to the navy ink
BERRY = hexc("c2187a")
DANGER = hexc("ff3b6b")      # the boss's danger red, a pinkish red (src/client/boss/attackFx.ts DANGER)
# the one warm white: the disco spin's glitter (spiral_band), the fall's speed lines (speed_lines), the boss's glints
# (glint), the players' aiming circles and their walls (target_aim, wall_aim), the shields (shield); the scene's own
# (the lobby's launch rings: src/client/util.ts WARM_WHITE) the same
WARM = hexc("fff2e2")


# --- flat swatches (one 256 px atlas, 16 px cells) --------------------------------------------------------------------
# Only the colours the models use, in order by colour: the pinks to red, then the purples down to the inks and the
# panda's black, the blues, the green, the yellows, and white and grey; each light to dark. A part glows by its
# material, not its colour: "glow_" and a colour's name is that colour's cell with the Glow material (geo.Model.add).
# A cell's place is in every model's UVs: putting a new colour in among them moves the ones after it (rebuild every
# model), and one no model uses any more comes out.
SWATCHES = {
    "blush": BLUSH, "bubble": BUBBLE, "pink": PINK, "red": DANGER, "berry": BERRY,
    # the speaker cabinets' front panels (the light lilac a quarter of the way to the big cabinets' lavender), the
    # floaties' deeper lavender (a fifth of the way to the lighter ink)
    "lilac": LILAC, "panel_lilac": LILAC * 0.75 + LAV * 0.25, "lav": LAV, "violet": LAV * 0.8 + INK2 * 0.2,
    "ink2": INK2, "ink": INK, "pblack": PBLACK,
    "sky": SKY, "cyan": CYAN,
    "mint": MINT,
    # the floaties' softer lemon (a quarter of the way to white)
    "butter": LEMON * 0.75 + WHITE * 0.25, "lemon": LEMON,
    # white, and the arena keyboard's case
    "white": WHITE, "case_hi": hexc("363b45"),
}
SW_SIZE, SW_CELL = 256, 16


def swatch_uv(name):
    """The middle of a colour's cell (a glowing one's: its colour's)."""
    i = list(SWATCHES).index(name.removeprefix("glow_"))
    cols = SW_SIZE // SW_CELL
    x, y = (i % cols) * SW_CELL + SW_CELL / 2, (i // cols) * SW_CELL + SW_CELL / 2
    return x / SW_SIZE, 1 - y / SW_SIZE


def swatch_atlas():
    img = canvas(SW_SIZE, SW_SIZE, WHITE)
    cols = SW_SIZE // SW_CELL
    for i, (n, c) in enumerate(SWATCHES.items()):
        x, y = (i % cols) * SW_CELL, (i // cols) * SW_CELL
        img[y:y + SW_CELL, x:x + SW_CELL, :3] = c
    return img


# --- model textures -------------------------------------------------------------------------------------------------
def panda_eye(size=512):
    """The panda's eye, as the viewer sees it on its right-hand eye (the +x eye; the left one mirrors it): a plush
    toy's button eye, cute rather than wild: almost all big dark glossy pupil, a soft pink glow rising from its
    bottom edge, one big round white catchlight high up and a small one low on the other side."""
    img = canvas(size, size, PBLACK, 1.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    blend(img, cover(r - 0.97, 0.01), INK)
    # the pupil: dark plum, a pink glow along its bottom (a crescent, brightest at the rim)
    t = np.clip((y - 0.05) / 0.85, 0, 1) * np.clip(r / 0.9, 0, 1) ** 1.5
    pupil = PBLACK[None, None, :] * (1 - t[..., None]) + (BERRY * 0.4 + PINK * 0.6)[None, None, :] * t[..., None]
    m = cover(r - 0.9, 0.01)
    img[..., :3] = img[..., :3] * (1 - m[..., None]) + pupil * m[..., None]
    # catchlights: a big one up and to the outside, a small one low on the inside, a tiny sparkle beside the big one
    blend(img, cover(sd_circle(x, y, -0.3, -0.34, 0.27), 0.01), WHITE)
    blend(img, cover(sd_circle(x, y, 0.36, 0.36, 0.11), 0.01), WHITE)
    blend(img, cover(sd_sparkle(x, y, 0.22, -0.56, 0.12), 0.01), WHITE)
    return img


def boss_eye(size=512, inner=-1):
    """The boss's evil eye, as the viewer sees its right-hand eye (the +x eye; the left one mirrors it): a glowing pink
    iris hot at the middle, a black slit pupil, and a heavy black lid (the eye patch's black) slanting down towards the
    nose (`inner`: the side the nose is on, -1 left), a pink glow along its edge; one small catchlight."""
    img = canvas(size, size, PBLACK, 1.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    blend(img, cover(r - 0.97, 0.01), INK)
    t = np.clip(1 - r / 0.9, 0, 1)
    iris = (BERRY * 0.5 + PINK * 0.5)[None, None, :] * (1 - t[..., None]) + \
        (PINK * 0.4 + WHITE * 0.6)[None, None, :] * t[..., None] ** 2
    m = cover(r - 0.9, 0.01)
    img[..., :3] = img[..., :3] * (1 - m[..., None]) + iris * m[..., None]
    half = 0.13 * np.sqrt(np.clip(1 - (y / 0.8) ** 2, 0, 1))
    blend(img, cover(np.abs(x) - half, 0.01) * m, PBLACK)
    blend(img, cover(sd_circle(x, y, -0.32 * inner, 0.28, 0.08), 0.01), WHITE)
    line = -0.22 + 0.5 * x * inner                   # the lid's edge: lower on the nose's side
    blend(img, cover(np.abs(y - line) - 0.035, 0.01) * m, PINK)
    blend(img, cover(y - line + 0.035, 0.01), PBLACK)
    return img


def cloud_grad(w=64, h=256):
    """Clouds: white tops, lilac undersides with halftone dots (top of the image = top of the cloud)."""
    img = gradient_v(w, h, [(0, WHITE), (0.45, CREAM), (1, LILAC)])
    x, y = coords(w, h, 0, w / h, 0, 1)
    cell = 1 / 24
    cx = (np.floor(x / cell) + 0.5) * cell
    cy = (np.floor(y / cell) + 0.5) * cell
    r = np.clip((cy - 0.45) / 0.55, 0, 1) * cell * 0.45
    blend(img, cover(np.hypot(x - cx, y - cy) - r, 0.002) * (r > 0), LAV)
    return img

# --- stickers (an atlas of 4 x 4, alpha cut-out) --------------------------------------------------------------------
def _cell(img, i, n=4):
    s = img.shape[0] // n
    r, c = divmod(i, n)
    return img[r * s:(r + 1) * s, c * s:(c + 1) * s]


def sticker_shape(kind, x, y):
    """The signed distance to a sticker's shape (negative inside), in a unit square (x right, y down)."""
    if kind == "star":
        return sd_star(x, y, 0.5, 0.53, 0.42, 0.19)
    if kind == "heart":
        return sd_heart(x, y, 0.5, 0.5, 0.82)
    if kind == "bolt":
        return sd_poly(x, y, [(0.58, 0.06), (0.24, 0.55), (0.46, 0.55), (0.36, 0.94), (0.78, 0.4), (0.55, 0.4),
                              (0.7, 0.06)])
    if kind == "crown":
        return sd_poly(x, y, [(0.12, 0.78), (0.12, 0.3), (0.32, 0.52), (0.5, 0.2), (0.68, 0.52), (0.88, 0.3),
                              (0.88, 0.78)])
    if kind == "flower":
        d = sd_circle(x, y, 0.5, 0.5, 0.14)
        for k in range(5):
            a = k / 5 * 2 * math.pi
            d = np.minimum(d, sd_circle(x, y, 0.5 + math.sin(a) * 0.24, 0.5 - math.cos(a) * 0.24, 0.17))
        return d
    if kind == "gem":            # (wider than tall)
        return sd_poly(x, y, [(0.08, 0.36), (0.3, 0.16), (0.7, 0.16), (0.92, 0.36), (0.5, 0.86)])
    if kind == "cloud":          # (wider than tall)
        return np.minimum(np.minimum(sd_circle(x, y, 0.27, 0.58, 0.19), sd_circle(x, y, 0.52, 0.45, 0.25)),
                          np.minimum(sd_circle(x, y, 0.77, 0.58, 0.18), sd_box(x, y, 0.52, 0.67, 0.36, 0.1, 0.08)))
    raise ValueError(kind)


BORDER = 0.055        # the white die-cut border and its ink line, outside the shape
MARGIN = 0.03         # clear space left round each sticker in its cell, so neighbours never bleed in


def sticker(kind, size, fill, accent=WHITE):
    """One sticker: the shape, a white die-cut border, an ink outline; scaled up and centred to fill its square
    (keeping MARGIN clear all round), so no edge is cut off and it is as big as it can be."""
    img = canvas(size, size, WHITE, 0.0)
    x, y = coords(size, size)
    # the shape's bounds (fine samples), then a transform from the cell to the shape's own coordinates
    fx, fy = coords(512, 512, -0.25, 1.25, -0.25, 1.25)
    on = sticker_shape(kind, fx, fy) <= 0
    xs, ys = fx[on], fy[on]
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    k = (1 - 2 * (MARGIN + BORDER)) / max(x1 - x0, y1 - y0)       # shape units -> cell units
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    sx, sy = cx + (x - 0.5) / k, cy + (y - 0.5) / k
    d = sticker_shape(kind, sx, sy) * k                            # distances in cell units
    blend(img, cover(d - BORDER, 0.008), INK, 1.0)
    blend(img, cover(d - 0.04, 0.008), WHITE, 1.0)
    blend(img, cover(d - 0.005, 0.008), INK, 1.0)
    blend(img, cover(d + 0.012, 0.008), fill, 1.0)
    # a little shine
    if kind in ("star", "heart", "gem"):
        blend(img, cover(sd_circle(sx, sy, 0.36, 0.36, 0.05) * k, 0.008) * cover(d + 0.03, 0.008), accent)
    if kind == "flower":
        blend(img, cover(sd_circle(sx, sy, 0.5, 0.5, 0.11) * k, 0.008), LEMON)
    return img


STICKERS = [("star", LEMON), ("heart", PINK), ("bolt", CYAN), ("crown", LEMON), ("flower", BUBBLE), ("gem", CYAN),
            ("cloud", WHITE), ("heart", CYAN), ("star", PINK), ("bolt", LEMON), ("heart", LAV)]


def sticker_atlas(size=1024):
    img = canvas(size, size, WHITE, 0.0)
    s = size // 4
    for i, (k, c) in enumerate(STICKERS):
        _cell(img, i)[...] = sticker(k, s, c)
    return img


def sticker_uv(i):
    """The (u0, v0, u1, v1) of sticker i in the atlas (v up), inset a little (inside the clear margin), so
    filtering never reaches into the next cell."""
    r, c = divmod(i, 4)
    e = MARGIN / 8
    return c / 4 + e, 1 - (r + 1) / 4 + e, (c + 1) / 4 - e, 1 - r / 4 - e


# --- model texture registry -----------------------------------------------------------------------------------------
def model_textures():
    return {
        "swatch": swatch_atlas(),
        "polka_pink": polka(256, PINK, WHITE, 0.17, 4),
        "polka_cyan": polka(256, CYAN, WHITE, 0.17, 4),
        "polka_lav": polka(256, LAV, LEMON, 0.15, 4),
        "polka_lemon": polka(256, LEMON, WHITE, 0.17, 4),
        "polka_bubble": polka(256, BUBBLE, WHITE, 0.15, 4),
        "checker_floor": checker(512, BLUSH * 0.5 + BUBBLE * 0.5, WHITE, 2),
        "stripes_candy": stripes(256, [PINK, WHITE], 4, 45),
        "stripes_cyan": stripes(256, [CYAN, WHITE], 4, 45),
        "eye": panda_eye(),
        # the boss's evil eyes and its belly heart side by side (one material: mats.ATLAS)
        "boss_face": face_atlas(),
        "cloud": cloud_grad(),
        "stickers": sticker_atlas(),
        "swirl": swirl(512),
        # black and white (the panda's colours): bamboo, gifts, speakers, records
        "checker_bw": checker(256, WHITE, PBLACK, 4),
        "stripes_bw": stripes(256, [PBLACK, WHITE], 4, 45),
        "hearts_bw": hearts(256, WHITE, PBLACK, 0.42, 4),
        "polka_bw": polka(256, WHITE, PBLACK, 0.15, 4),
        "polka_black": polka(256, PBLACK, WHITE, 0.12, 4),
        "vinyl": vinyl(),
        "aura": aura(),
        "keycaps": keycaps(),
        # the disco spin's spiral of glitter
        "spiral": spiral_band(),
        # the effects' pictures together (FX_CELLS), the walls of light round the warnings among them (mats.ATLAS)
        "fx_atlas": fx_atlas(),
        # the boss's tornadoes: their brush strokes (on their inner sheet), and their deep blue sheets of wind
        "tornado": tornado_strokes_map(),
        "tornado_core": tornado_column(),
        # the players' Spikes skill's crystal spike
        "spike": spike_crystal(),
        # the boss's rollers: a red and a white candy stripe
        "stripes_red": stripes(256, [DANGER, WHITE], 2, 45),
    }


def _noise(rng, w, h, gw, gh):
    """Smooth value noise (0..1) over w x h pixels, from a gw x gh grid of random values."""
    g = rng.random((gh + 1, gw + 1))
    x, y = coords(w, h, 0, gw, 0, gh)
    x0, y0 = np.minimum(x.astype(int), gw - 1), np.minimum(y.astype(int), gh - 1)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    top = g[y0, x0] * (1 - fx) + g[y0, x0 + 1] * fx
    bot = g[y0 + 1, x0] * (1 - fx) + g[y0 + 1, x0 + 1] * fx
    return top * (1 - fy) + bot * fy


# the spike's greens, light to dark (electric: a white-hot lime to a deep green), and which each facet takes round it
# (light and dark side by side)
SPIKE_TONES = [hexc("b6ff5a"), hexc("7cff36"), hexc("39ff14"), hexc("1fcf0c"), hexc("0b8a06")]
SPIKE_FACETS = (0, 3, 1, 4, 2, 3)


def spike_crystal(w=192, h=512, seed=23):
    """The Spikes' crystal spike's six facets side by side (models/arena.py spike: each facet its sixth across, its
    height up), its point at the top: each facet its own electric green (SPIKE_FACETS), clouded lighter and darker,
    bright lime-white wisps running up it, a little darker at its edges (so the facets part), glowing white-hot at its
    foot."""
    rng = np.random.default_rng(seed)
    img = canvas(w, h, WHITE)
    x, y = coords(w, h)
    k = np.minimum((x * 6).astype(int), 5)
    t = x * 6 - k
    tone = np.array([SPIKE_TONES[i] for i in SPIKE_FACETS])[k]
    cloud = 0.6 * _noise(rng, w, h, 10, 14) + 0.4 * _noise(rng, w, h, 20, 26)
    col = tone * (0.78 + 0.45 * cloud[..., None])
    col *= (0.82 + 0.18 * np.sin(np.pi * t))[..., None]
    wisps = 0.65 * _noise(rng, w, h, 48, 5) + 0.35 * _noise(rng, w, h, 96, 9)
    hi = np.clip((wisps - 0.56) / 0.2, 0, 1) * (0.35 + 0.65 * cloud)
    col = col * (1 - hi[..., None] * 0.75) + hexc("efffc8") * hi[..., None] * 0.75
    foot = np.clip((y - 0.78) / 0.22, 0, 1) ** 2 * 0.55
    col = col * (1 - foot[..., None]) + hexc("f4ffd8") * foot[..., None]
    img[..., :3] = np.clip(col, 0, 1)
    return img


# --- the arena's keycaps: dark slate caps with white legends, like a real keyboard ---------------------------------
# The legends come from lib/legends.png (rendered by asset_pipeline/legends.py): LEGEND_GRID x LEGEND_GRID cells in
# the order of KEY_LEGENDS (models/arena_layout.py: the floor's characters, a blank, the horde's X).
from arena_layout import (HORDE, KEY_LEGENDS, LEGEND_GRID, TORNADO_H, tornado_curl,  # noqa: E402
                          tornado_profile, tornado_strokes)

KEY_BODY = hexc("2b313c")
KEY_TEXT = hexc("ffffff")
_legend_mask = None


def legend_mask():
    """The legends atlas's coverage (h, w), 0..1, top row first."""
    global _legend_mask
    if _legend_mask is None:
        import os
        import bpy
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "legends.png")
        img = bpy.data.images.load(path)
        w, h = img.size
        px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
        bpy.data.images.remove(img)
        _legend_mask = np.flipud(px[..., 3]).copy()
    return _legend_mask


def cell_box(i, size):
    """Legend i's cell in a size x size atlas: (y0, y1, x0, x1) px, top row first. Its edges are rounded to whole px
    (the atlas's size need not divide by LEGEND_GRID), so cells differ by a px at most."""
    r, k = divmod(i, LEGEND_GRID)
    e = lambda j: round(j * size / LEGEND_GRID)      # noqa: E731
    return e(r), e(r + 1), e(k), e(k + 1)


def legend_at(i, h, w):
    """Legend i's coverage resampled to h x w."""
    m = legend_mask()
    y0, y1, x0, x1 = cell_box(i, m.shape[0])
    m = m[y0:y1, x0:x1]
    if m.shape != (h, w):
        m = m[(np.arange(h) * m.shape[0] / h).astype(int)][:, (np.arange(w) * m.shape[1] / w).astype(int)]
    return m


def keycaps(size=1024):
    """The keys' atlas: cell i (row-major, LEGEND_GRID per row, top row first) is KEY_LEGENDS[i] on a slate face a
    touch lighter towards the middle; each cell's corner is plain body colour (the keys' sides use it). The horde's
    X (HORDE) is a slate X on a red key (the boss's danger red: its sides red too)."""
    img = canvas(size, size, KEY_BODY)
    for i in range(len(KEY_LEGENDS)):
        y0, y1, x0, x1 = cell_box(i, size)
        h, w = y1 - y0, x1 - x0
        x, y = coords(w, h, -1, 1, -1, 1)
        horde = KEY_LEGENDS[i] == HORDE
        cell = canvas(w, h, DANGER if horde else KEY_BODY)
        cell[..., :3] = np.clip(cell[..., :3] * (0.94 + 0.1 * np.clip(1 - np.hypot(x, y) * 0.8, 0, 1))[..., None], 0, 1)
        blend(cell, legend_at(i, h, w), KEY_BODY if horde else KEY_TEXT)
        img[y0:y1, x0:x1] = cell
    return img


def keys_lit_glow(size=1024):
    """Where a lit key glows, cell for cell with the keycaps atlas (the scene multiplies it by the key's colour):
    strongest over the top, a hair less towards its rim, the sides (the cell's corner) at 85 %, the
    legend not at all - a translucent cap lit from inside, its letter untouched."""
    img = canvas(size, size, np.array([0.85, 0.85, 0.85]))
    for i in range(len(KEY_LEGENDS)):
        y0, y1, x0, x1 = cell_box(i, size)
        h, w = y1 - y0, x1 - x0
        x, y = coords(w, h, -1, 1, -1, 1)
        d = (np.abs(x) ** 4 + np.abs(y) ** 4) ** 0.25          # a rounded-square distance from the middle
        g = 0.97 + 0.03 * np.clip(1 - (d / 0.7) ** 2, 0, 1)    # the top spans d < ~0.6, its bevel to ~0.66
        g = np.where(d > 0.9, 0.85, g)                         # the corner: the key's sides
        img[y0:y1, x0:x1, :3] = (g * (1 - np.clip(legend_at(i, h, w), 0, 1)))[..., None]
    return img


# The HUD's look (src/ui/palette.ts) as its pictures take it: flat shapes with a thin navy ink outline and a hard
# soft pink shadow down and to the right, on very light pink tiles with slightly rounded corners (UI_ROUND px of a 96 px
# slot), no glints. The controls card's icons (src/ui/Help.tsx) are drawn alike, seen from the front and a little above,
# lit from above, clear round them.
UI_TILE = hexc("fff0f7")
UI_SHADOW = hexc("ff6bbd")
UI_ROUND = 8
UI_INK = 0.05
UI_NAVY = hexc("241452")
# the card's icons' slate (the keycap's sides': the mouse, the aiming circle's disc)
UI_SLATE_LIT = (0.25, 0.25, 0.26)
# the icons' greys and blacks turned a little blue (the keycap, the mouse, the aiming circle's disc), towards the navy:
# scaled, then lifted (so the blacks turn too)
UI_COOL = np.array([0.9, 0.95, 1.15], np.float32)
UI_COOL_LIFT = np.array([0.0, 0.01, 0.045], np.float32)
# a near white: the aiming circle's light, the mouse's button
UI_LIGHT = (0.95, 0.93, 1.0)


def _ui_icon(size):
    """A clear picture, its coordinates (y down) and one pixel's size in them."""
    x, y = coords(size, size, -1.1, 1.1, -1.1, 1.1)
    return canvas(size, size, INK, 0.0), x, y, 2.2 / size


def _ui_over(img, mask, col):
    """Paint col over img where mask (0..1), the see-through parts too (colour and alpha composited)."""
    m = np.clip(mask, 0, 1)[..., None]
    a = img[..., 3:4]
    out = m + a * (1 - m)
    img[..., :3] = np.where(out > 0, (np.asarray(col, np.float32) * m + img[..., :3] * a * (1 - m)) / np.maximum(out, 1e-6),
                            img[..., :3])
    img[..., 3:4] = out


def _ui_shadow(img, sdf, px):
    """A shape's hard shadow, down and to the right, and its ink outline (its own colours painted over after)."""
    _ui_over(img, cover(sdf(0.1, 0.1) - UI_INK, px), UI_SHADOW)
    _ui_over(img, cover(sdf(0, 0) - UI_INK, px), UI_NAVY)


def _ui_lit(base, x, y, cx, cy, sx, sy, k=0.14):
    """base lighter towards (cx, cy) (sx by sy across), per pixel."""
    lit = 0.94 + k * np.clip(1 - np.hypot((x - cx) / sx, (y - cy) / sy) * 0.8, 0, 1)
    return np.clip(np.asarray(base, np.float32) * lit[..., None], 0, 1)


def _ui_cool(col):
    """A grey (or an image of them) turned a little blue (UI_COOL, UI_COOL_LIFT)."""
    return np.clip(np.asarray(col, np.float32) * UI_COOL + UI_COOL_LIFT, 0, 1)


def _ui_fill(img, mask, col):
    m = np.clip(mask, 0, 1)[..., None]
    img[..., :3] = img[..., :3] * (1 - m) + col * m


def ui_keycap(size=64):
    """A keyboard key (src/ui/parts/Keycap.tsx writes its number in the middle of the face), a black
    key with a blue cast (UI_COOL) seen from straight above, the same on its left and right: a rounded square with a hard shadow, a big dark top
    face (about 70 % of it across, 80 % down) close to its back edge, on narrow lighter sides and a front lip a little
    deeper; the back rim lightest, the sides lighter towards their outer edge, the lip darkest just under the face,
    lighter down to the floor, each meeting the next on a soft crease; a fine dark line round the face and a light one
    along its back edge. The face spans x -0.66..0.66, y -0.84..0.62 (y down)."""
    img, x, y, px = _ui_icon(size)
    outer = lambda dx, dy: sd_box(x - dx, y - dy, 0, 0, 0.97, 0.97, 0.16)    # noqa: E731
    _ui_shadow(img, outer, px)
    o = outer(0, 0)
    # the sides round the face: how far out across each (0 at the face, 1 at the outline)
    fx, fy0, fy1, e = 0.66, -0.84, 0.62, 0.97
    ts = np.clip((np.abs(x) - fx) / (e - fx), 0, 1)
    tb = np.clip((fy0 - y) / (fy0 + e), 0, 1)
    tf = np.clip((y - fy1) / (e - fy1), 0, 1)
    w = np.stack([ts, tb, tf]) ** 10 + 1e-9
    w /= w.sum(0)
    v = w[0] * (0.25 + 0.08 * ts) + w[1] * (0.36 + 0.03 * tb) + w[2] * (0.1 + 0.14 * tf ** 1.3)
    _ui_fill(img, cover(o, px), _ui_cool(np.stack([v, v, v], -1)))
    # the face
    face = sd_box(x, y, 0, (fy0 + fy1) / 2, fx, (fy1 - fy0) / 2, 0.13)
    blend(img, cover(face - 0.045, px), _ui_cool(hexc("060607")))
    fv = 0.12 - 0.03 * np.clip((y - fy0) / (fy1 - fy0), 0, 1)
    _ui_fill(img, cover(face, px), _ui_cool(np.stack([fv, fv, fv], -1)))
    blend(img, cover(np.abs(face + 0.03) - 0.018, px) * np.clip((fy0 + 0.22 - y) / 0.12, 0, 1) * 0.8, _ui_cool(hexc("5c5f66")))
    return img


def ui_marker(size=64):
    """The aiming circle as it looks in the fight (paint.target_ring), seen from the front and above (as the camera
    sees it, a few metres off), in the mouse's slate: a slate disc lying on the ground with a hard shadow, its bold
    edge in near white (UI_LIGHT: the fight's warm white circle) and a fainter ring inside it."""
    img, x, y, px = _ui_icon(size)
    # (in the middle of the picture, its shadow too)
    cy, rx, ry = -0.05, 0.9, 0.5

    def ellipse(dx, dy, sx, sy):
        """Distance (about) to an ellipse round (dx, cy + dy), sx by sy."""
        u, v = (x - dx) / sx, (y - cy - dy) / sy
        r = np.hypot(u, v) + 1e-6
        g = np.hypot(u / sx, v / sy) / r + 1e-6
        return (r - 1) / g

    _ui_shadow(img, lambda dx, dy: ellipse(dx, dy, rx, ry), px)

    def within(k):
        """Coverage of the ellipse k times the disc's size (the same shape: a ring of even width on the ground, seen
        tilted, is a band between two of these)."""
        return cover(ellipse(0, 0, rx * k, ry * k), px)

    def band(k0, k1):
        return np.clip(within(k1) - within(k0), 0, 1)

    _ui_fill(img, within(1), _ui_cool(_ui_lit(UI_SLATE_LIT, x, y, 0, cy - 0.1, rx, ry, 0.3)))
    blend(img, band(0.84, 1), UI_LIGHT)
    blend(img, band(0.51, 0.59) * 0.7, UI_LIGHT)
    return img


def ui_mouse(size=64):
    """A mouse, its left button near white (UI_LIGHT: click), in the keycap's slate with a hard shadow: a dark
    blue-grey body, lighter towards its upper middle, its buttons split by a dark line down from the top and one
    across, a soft sheen across the light button."""
    img, x, y, px = _ui_icon(size)
    body = lambda dx, dy: sd_box(x - dx, y - dy, 0, 0.02, 0.6, 0.92, 0.58)   # noqa: E731
    _ui_shadow(img, body, px)
    b = body(0, 0)
    _ui_fill(img, cover(b, px), _ui_cool(_ui_lit(UI_SLATE_LIT, x, y, 0.1, -0.2, 0.6, 0.9, 0.3)))
    left = np.maximum(b, np.maximum(x, y + 0.12))
    _ui_fill(img, cover(left, px), _ui_lit(UI_LIGHT, x, y, -0.3, -0.5, 0.4, 0.4, 0.1))
    blend(img, cover(np.maximum(b, np.abs(x) - 0.045), px) * (y < -0.12), _ui_cool(hexc("060607")))
    blend(img, cover(np.maximum(b, np.abs(y + 0.12) - 0.045), px), _ui_cool(hexc("060607")))
    blend(img, cover(np.maximum(left, np.abs(y + 0.62) - 0.05), px * 3) * 0.35, WHITE)
    return img


def ui_arrow(size=64):
    """The first attack's guide's arrow (src/ui/Guide.tsx), pointing right at the skill slots: a chunky arrow in white
    (the UI tints it, pulsing), a short thick shaft into a wide head, its corners a little round; clear round it."""
    img, x, y, px = _ui_icon(size)
    shaft = sd_box(x, y, -0.42, 0, 0.42, 0.24, 0.06)
    head = sd_poly(x, y, [(-0.05, -0.72), (0.9, 0), (-0.05, 0.72)]) - 0.06
    blend(img, cover(np.minimum(shaft, head), px), WHITE, alpha=1)
    return img


def scene_textures():
    """Textures no model uses, that the scene's code puts on models and particles: {file name: painted image}."""
    return {
        "fx_shield.png": shield(),
        "fx_speedlines.png": speed_lines(),
        # the HUD's pictures: the skills' icons, the controls card's (ui_atlas)
        "ui_skills.png": ui_atlas(),
        "ui_vignette.png": vignette(),
        # the boss's confetti as it bursts (src/client/boss/confetti.ts)
        "p_confetti.png": confetti(),
        # the keys' glow mask: the scene lights the floor's keys with it (src/client/floor/keyLook.ts)
        "keys_lit_glow.png": keys_lit_glow(),
    }


def spiral_band(w=512, h=128, seed=11):
    """The disco spin's spiral of glitter, along its ribbon (u along it, repeating; v across): a solid line of WARM
    white down its middle (across a tenth of it: about 0.1 m on the ribbon half way up, and on the bands round its
    foot; as wide as the glowing tube it replaced) in a soft glow, glitter twinkles and specks scattered round it,
    thickest near the line, whiter where brightest. Alpha carries it (blended)."""
    rng = np.random.default_rng(seed)
    img = canvas(w, h, WARM, 1.0)
    x, y = coords(w, h, 0, 1, -1, 1)
    line = np.clip((0.14 - np.abs(y)) / 0.04, 0, 1)
    a = np.exp(-(y / 0.3) ** 2) * 0.28
    for n, r0, r1 in ((70, 2.5, 7.0), (320, 0.6, 1.6)):
        for _ in range(n):
            cx, cy, r = rng.uniform(0, 1), float(np.clip(rng.normal(0, 0.36), -0.85, 0.85)), rng.uniform(r0, r1)
            dx = np.abs((x - cx + 0.5) % 1 - 0.5) * w / r       # (in the twinkle's own size, either way)
            dy = np.abs(y - cy) * h / 2 / r
            tw = np.exp(-(dx ** 2 + dy ** 2) * 1.5) + np.exp(-dx * 1.2 - dy * 9) + np.exp(-dy * 1.2 - dx * 9)
            a = np.maximum(a, np.clip(tw, 0, 1) * rng.uniform(0.6, 1.0))
    a *= np.clip((1 - np.abs(y)) / 0.12, 0, 1)
    k = np.clip(a - 0.6, 0, 0.4)[..., None] / 0.4
    img[..., :3] = img[..., :3] * (1 - k) + WHITE * k
    # the line over the glitter
    img[..., :3] = img[..., :3] * (1 - line[..., None]) + WARM * line[..., None]
    img[..., 3] = np.clip(np.maximum(a, line), 0, 1)
    return img


def tornado_strokes_map(w=512, h=512, seed=27):
    """The boss's tornadoes' brush strokes, painted on their inner sheet (u once round it, v up it: t, as
    arena_layout.tornado_strokes lays them out): each a soft see-through band of wind winding up it, curling over the
    splash and the crown, a round head swelling quickly and thinning to a sharp point, white down its middle, sky
    blue, then cyan, fading smoothly out to nothing at its edges (overlapping its neighbours', so they blend into one
    another), in a faint haze, a scatter of glitter either side of its middle (little white and sky blue twinkles, some
    faint). As wide in metres as it is drawn on the surface there (wider where the tornado is). Alpha carries it
    (blended); its colour fades out towards the edges with it (the material glows by this same picture, and in-world
    the glow takes no notice of how see-through it is: a colour out to the edges would glow out to them, a stripe)."""
    rng = np.random.default_rng(seed)
    v = 1 - (np.arange(h) + 0.5) / h                       # each row's height up the sheet (row 0 its top)
    u = (np.arange(w) + 0.5) / w
    mid = tornado_profile(0.5)
    sparkle_col = WHITE * 0.6 + SKY * 0.4
    glow = np.zeros((h, w, 3), np.float32)                  # each stroke's glow over the others (screened)
    clear = np.ones((h, w), np.float32)                     # how see-through, under all of them
    for s in tornado_strokes():
        rows = np.nonzero((v >= s["s0"]) & (v <= s["s1"]))[0]
        if not len(rows):
            continue
        t = v[rows]
        # how far along it each row is (by length along the surface, as its taper goes)
        dense = np.linspace(s["s0"], s["s1"], 400)
        r_d = np.array([tornado_profile(x) for x in dense])
        a_d = np.array([tornado_curl(x) for x in dense]) + (dense - s["s0"]) * s["turns"]
        seg = np.hypot(np.diff(r_d), np.hypot(np.diff(dense) * TORNADO_H, np.diff(a_d) * math.tau * r_d[1:]))
        run = np.concatenate([[0.0], np.cumsum(seg)])
        q = np.interp(t, dense, run / run[-1])
        r = np.array([tornado_profile(x) for x in t])
        turn = np.array([tornado_curl(x) for x in t]) - tornado_curl(s["s0"]) + (t - s["s0"]) * s["turns"]
        centre = (s["a0"] + turn) % 1
        width = s["w"] * (r / mid) ** 0.6 * np.sin(np.pi * q) ** 0.75 * (1 - 0.35 * q)
        # its half width across a row (it crosses the row slanting: wider across it than square to its way)
        rise = np.gradient(t) * TORNADO_H
        rise = np.hypot(rise, np.gradient(r))
        round_ = np.gradient(turn) * math.tau * r
        slant = np.abs(rise) / np.maximum(np.hypot(rise, round_), 1e-6)
        half = width / 2 / np.maximum(slant, 0.15) / (math.tau * r)          # (in u)
        du = np.abs((u[None, :] - centre[:, None] + 0.5) % 1 - 0.5)
        d = du / np.maximum(half[:, None], 1e-6)
        line = np.exp(-(d / 0.36) ** 2)
        k1 = np.clip((d - 0.06) / 0.2, 0, 1)[..., None]
        k2 = np.clip((d - 0.22) / 0.25, 0, 1)[..., None]
        col = WHITE * (1 - k1) + SKY * k1
        col = col * (1 - k2) + CYAN * k2
        col = col * (np.exp(-(d / 0.62) ** 2) * np.clip((1 - d) / 0.2, 0, 1))[..., None]
        haze = 0.22 * np.exp(-(d / 0.7) ** 2) * np.clip((1 - d) / 0.3, 0, 1)
        a = np.maximum(line * 0.45, haze)
        # its glitter: twinkles either side of its middle, about as many as before along it (46 every 3 m)
        n = int(46 * run[-1] / 3)
        for _ in range(n):
            k = rng.integers(0, len(rows))
            side = rng.choice([-1, 1]) * rng.uniform(0.3, 0.9)
            cx = (centre[k] + side * half[k]) % 1
            m_px = math.tau * r[k] / w                       # metres a texel round, here
            rad = rng.uniform(1.0, 2.6) * width[k] / 2 / 32 / max(m_px, 1e-3) + 0.6
            strength = rng.uniform(0.4, 0.85)
            x0, y0 = int(cx * w), k
            for dy in range(-3, 4):
                yy = y0 + dy
                if yy < 0 or yy >= len(rows):
                    continue
                for dx in range(-3, 4):
                    xx = (x0 + dx) % w
                    ex, ey = abs(dx) / rad, abs(dy) / rad
                    tw = math.exp(-(ex * ex + ey * ey) * 1.6) + 0.6 * (math.exp(-ex * 1.4 - ey * 7)
                                                                         + math.exp(-ey * 1.4 - ex * 7))
                    sp = min(1.0, tw) * strength * (1 - line[yy, xx])
                    if sp > a[yy, xx]:
                        a[yy, xx] = sp
                        col[yy, xx] = np.maximum(col[yy, xx], sparkle_col * sp)
        glow[rows] = 1 - (1 - glow[rows]) * (1 - col)
        clear[rows] *= 1 - a
    img = canvas(w, h, WHITE, 1.0)
    img[..., :3] = glow
    img[..., 3] = 1 - clear
    return img


def tornado_column(w=256, h=256, seed=23):
    """The tornadoes' see-through column of wind (u round it, twice; v up it): deep blue, bands of brighter blue and
    cyan winding up it, more see-through low down, out over the splash at its foot and the crown at its top too (a
    little fainter there, fading only at its very edges). Alpha carries it (blended)."""
    rng = np.random.default_rng(seed)
    deep, blue = hexc("1c2a9e"), hexc("2f6bff")
    img = canvas(w, h, deep, 1.0)
    x, y = coords(w, h, 0, 1, 0, 1)                         # y: 0 at the top of the image (the column's top)
    band = np.zeros_like(x)
    for _ in range(6):
        f, p, wd = rng.uniform(1.5, 3.0), rng.uniform(0, 1), rng.uniform(0.04, 0.1)
        s = np.abs(((x + f * y * 0.5 + p) % 1) - 0.5)
        band = np.maximum(band, np.exp(-(s / wd) ** 2) * rng.uniform(0.6, 1.0))
    k = band[..., None]
    img[..., :3] = deep * (1 - k) + blue * k
    kc = np.clip(band - 0.75, 0, 0.25)[..., None] / 0.25
    img[..., :3] = img[..., :3] * (1 - kc) + CYAN * kc
    ends = np.clip(y / 0.04, 0, 1) * np.clip((1 - y) / 0.03, 0, 1)
    ends *= 0.7 + 0.3 * np.exp(-((y - 0.55) / 0.3) ** 2)
    img[..., 3] = np.clip((0.22 + 0.4 * band) * (0.6 + 0.4 * (1 - y)) * ends, 0, 1)
    return img


def wall_glow(color, w=128, h=128, seed=5):
    """A see-through wall of light standing round a mark on the floor (u round it, v up): `color`, strongest at the
    floor and fading out upwards, a few brighter streaks running up it. Alpha carries it (blended)."""
    rng = np.random.default_rng(seed)
    img = canvas(w, h, color, 1.0)
    x, y = coords(w, h, 0, 1, 0, 1)                  # y: 0 at the top of the image (the wall's top)
    streak = np.zeros_like(x)
    for _ in range(10):
        c, wd = rng.uniform(0, 1), rng.uniform(0.01, 0.03)
        streak = np.maximum(streak, np.exp(-((np.abs((x - c + 0.5) % 1 - 0.5)) / wd) ** 2))
    img[..., 3] = np.clip((0.5 + 0.5 * streak) * y ** 1.7 * 0.8, 0, 1)
    img[:2, :, 3] = 0.0
    return img


def vignette(w=256, h=144):
    """A frame round the screen's edge (the UI tints it: red as a player is hit, grey while they are out): white,
    clear over the middle, thickening out to a solid band along the edges."""
    img = canvas(w, h, WHITE, 0.0)
    x, y = coords(w, h, -1, 1, -1, 1)
    d = (np.abs(x) ** 3 + np.abs(y) ** 3) ** (1 / 3)
    img[..., 3] = np.clip((d - 0.5) / 0.38, 0, 1) ** 1.2
    return img


def confetti(size=128):
    """The confetti's sprite: a little cluster of pieces (strips, squares, dots) scattered at angles, white on clear
    with no outline (the particle system tints it)."""
    img = canvas(size, size, WHITE, 0.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    px = 2.5 / size
    r = np.random.default_rng(7)
    a = np.zeros_like(x)
    # (spread over a disc, none touching another)
    spots = []
    while len(spots) < 8:
        p = r.uniform(-0.68, 0.68, 2)
        if math.hypot(*p) < 0.7 and all(math.hypot(p[0] - q[0], p[1] - q[1]) > 0.42 for q in spots):
            spots.append(p)
    for k, (cx, cy) in enumerate(spots):
        t = r.uniform(0, math.pi)
        u = (x - cx) * math.cos(t) + (y - cy) * math.sin(t)
        v = -(x - cx) * math.sin(t) + (y - cy) * math.cos(t)
        kind = k % 3
        if kind == 0:
            d = sd_box(u, v, 0, 0, 0.2, 0.065, 0.03)
        elif kind == 1:
            d = sd_box(u, v, 0, 0, 0.1, 0.1, 0.025)
        else:
            d = sd_circle(u, v, 0, 0, 0.085)
        a = np.maximum(a, cover(d, px))
    img[..., 3] = a
    return img


def shock_ring(size=256):
    """The Shockwave's shockwave, seen from above (fitted): a bright thin ring at its edge with a soft glow trailing inside
    it. White (the scene tints it)."""
    img = canvas(size, size, WHITE, 0.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    ring = cover(np.abs(r - 0.9) - 0.025, 0.02)
    inner = np.clip((r - 0.45) / 0.45, 0, 1) ** 3 * (r < 0.9) * 0.5
    img[..., 3] = np.clip(np.maximum(ring, inner), 0, 1)
    return img


# how far the circle pictures reach across their cell, of the mark's radius: a clear margin round the bold ring (its
# soft edge cut off by the cell's edge, and bleeding into the cell next to it, when it went right to it); the circle in
# the model is as much bigger (arena.py mark_wall), so the ring still meets the wall at radius 1
TARGET_PAD = 1.1


def target_ring(color, size=256):
    """A mark on the floor, seen from above: a bold ring right at its edge (meeting the wall of light round it:
    Arena_WallAim, Arena_WallDanger), a fainter one inside, a soft wash between; `color`; the mark's radius TARGET_PAD
    in from the picture's edges."""
    img = canvas(size, size, color, 0.0)
    x, y = coords(size, size, -TARGET_PAD, TARGET_PAD, -TARGET_PAD, TARGET_PAD)
    r = np.hypot(x, y)
    a = cover(np.abs(r - 0.95) - 0.05, 0.02) * 0.95                   # the edge
    a = np.maximum(a, cover(np.abs(r - 0.55) - 0.018, 0.02) * 0.6)    # the inner ring
    a = np.maximum(a, cover(r - 0.95, 0.02) * 0.22)                   # the wash
    img[..., 3] = np.clip(a, 0, 1)
    return img


def speed_lines(w=128, h=1024, cols=11, seed=7):
    """The speed lines round the party falling into the arena (src/client/player/drop.ts): streaks in their own colour
    (WARM, shown as it is: the scene glows them by this picture), on transparent, mostly short, a few long, thin to
    wide; each fades in at its head and out down its tail. Seamless both ways."""
    rng = np.random.default_rng(seed)
    img = canvas(w, h, WARM, 0.0)
    x, y = coords(w, h)
    for c in range(cols):
        for _ in range(2):
            cx = (c + 0.5 + rng.uniform(-0.3, 0.3)) / cols
            top = rng.uniform(0, 1)
            length = rng.choice([rng.uniform(0.04, 0.12), rng.uniform(0.12, 0.25), rng.uniform(0.25, 0.4)],
                                p=[0.5, 0.35, 0.15])
            px = rng.choice([1.6, 2.2, 3.0, 4.0], p=[0.3, 0.35, 0.2, 0.15])       # half width, in pixels
            t = (y - top) % 1 / length                      # 0 at the head, 1 at the tail's end (wraps round)
            fade = np.clip(t / 0.2, 0, 1) ** 1.5 * np.clip(1 - t, 0, 1) ** 1.4 * rng.uniform(0.7, 1.0) * 1.6
            line = np.clip((px + 0.5 - np.abs(x - cx) * w) / 2.0, 0, 1) ** 0.8   # soft edged
            img[..., 3] = np.maximum(img[..., 3], np.clip(line * fade, 0, 1))
    return img


# --- the boss fight ---------------------------------------------------------------------------------------------------
# The effects' atlas (fx_atlas.png, FX_SIZE square): where each picture is (x, y, w, h px, top row first). Keep in step
# with src/client/player/skillFx.ts FX. The walls of light (on models: mats.ATLAS) have a gutter round them of their own
# edges (FX_GUTTER), so a sample just past one never picks up a neighbour.
FX_SIZE = 1024
FX_GUTTER = 16
FX_CELLS = {
    "flash": (0, 0, 512, 512),            # the way in's flash (src/ui/Flash.tsx)
    "glint": (512, 0, 512, 512),          # the boss's glint (glint)
    "target_danger": (0, 512, 256, 256),  # the circle on the floor of the boss's warnings (red)
    "target_aim": (0, 768, 256, 256),     # and of the players' aiming circles (warm white)
    "shock": (256, 512, 256, 256),        # the shockwave ring (also over the launch pad)
    "wall_danger": (528, 528, 128, 128),  # the walls of light round the warnings (red)
    "wall_aim": (688, 528, 128, 128),     # and round the players' aiming circles (warm white)
}


def fx_cell_uv(name):
    """A cell of the effects' atlas as Blender UVs (u0, v0, u1, v1; v up)."""
    x, y, w, h = FX_CELLS[name]
    return (x / FX_SIZE, 1 - (y + h) / FX_SIZE, (x + w) / FX_SIZE, 1 - y / FX_SIZE)


def fx_atlas():
    """The effects' pictures on one sheet (FX_CELLS), clear between them."""
    img = np.zeros((FX_SIZE, FX_SIZE, 4), np.float32)
    pics = {"flash": flash_burst(), "glint": glint(), "target_danger": target_ring(DANGER),
            "target_aim": target_ring(WARM),
            "shock": shock_ring(), "wall_danger": wall_glow(DANGER), "wall_aim": wall_glow(WARM)}
    for name, pic in pics.items():
        x, y, w, h = FX_CELLS[name]
        assert pic.shape[:2] == (h, w), name
        if name.startswith("wall"):
            g = FX_GUTTER
            img[y - g:y + h + g, x - g:x + w + g] = np.pad(pic, ((g, g), (g, g), (0, 0)), mode="edge")
        else:
            img[y:y + h, x:x + w] = pic
    return img


# The boss's face atlas (boss_face.jpg: its evil eye and its belly heart side by side, FACE_CELL square each, on one
# material: mats.ATLAS): each picture inside a gutter of its own edges (FACE_PAD), so a sample just past it (its rim, a
# smaller mip level, the JPEG's blocks) never picks up the other's colour.
FACE_CELL = 512
FACE_PAD = 32


def face_atlas():
    s = FACE_CELL - 2 * FACE_PAD
    p = ((FACE_PAD, FACE_PAD), (FACE_PAD, FACE_PAD), (0, 0))
    return np.concatenate([np.pad(boss_eye(s), p, mode="edge"), np.pad(heart_core(s), p, mode="edge")], axis=1)


def face_cell_uv(i):
    """Picture i (0 the eye, 1 the heart) of the face atlas, inside its gutter, as Blender UVs (u0, v0, u1, v1)."""
    w = 2 * FACE_CELL
    return ((i * FACE_CELL + FACE_PAD) / w, FACE_PAD / FACE_CELL, ((i + 1) * FACE_CELL - FACE_PAD) / w,
            1 - FACE_PAD / FACE_CELL)


def heart_core(size=256):
    """The panda's weak point: a glossy glowing heart."""
    img = canvas(size, size, PINK)
    x, y = coords(size, size)
    g = np.clip(1 - np.hypot(x - 0.5, y - 0.45) * 1.6, 0, 1)
    blend(img, g * 0.5, BUBBLE)
    blend(img, cover(sd_circle(x, y, 0.33, 0.33, 0.08), 0.01), WHITE)
    blend(img, cover(sd_circle(x, y, 0.45, 0.27, 0.035), 0.01), WHITE)
    return img


# the shields' picture: hexagons across, rows down (once top to bottom on the bubble), and how many rows at each end
# its lines fade out over
SHIELD_CELLS = (6, 12)
SHIELD_CAP = 2.0


def shield(w=512, h=1024):
    """The shields (the headphones-on bubble round the panda, the players' Shield bubbles: src/client/boss/boss.ts
    shieldOf, src/client/player/shields.ts, shown as it is), in WARM white: an energy shield, a faint film a
    little lighter and darker across, with a honeycomb of bright lines over it (pointy-top hexagons, SHIELD_CELLS
    across and down), each cell glowing a little towards its edges. Repeats across; once down, top to bottom on the
    bubble (twice as tall as wide, so its cells come out as even as they are drawn): towards its top and bottom
    (SHIELD_CAP rows) the lines and the cells' glow fade out, so where they all meet at the bubble's poles they leave
    no pinched star."""
    n, m = SHIELD_CELLS
    img = canvas(w, h, WARM, 0.16)
    x, y = coords(w, h)
    img[..., :3] = (0.82 + 0.18 * np.cos(2 * np.pi * (x + y)))[..., None] * np.asarray(WARM, np.float32)[:3]
    a = math.sqrt(3) / 2                          # a cell's apothem (its radius 1)
    X, Y = x * n * 2 * a, y * m * 1.5
    best = np.full_like(x, 9.0)
    for j in range(-1, m + 2):
        for i in range(-1, n + 2):
            dx, dy = X - (i + 0.5 * (j % 2)) * 2 * a, Y - j * 1.5
            d = np.maximum(np.abs(dx), np.maximum(np.abs(dx / 2 + dy * a), np.abs(-dx / 2 + dy * a))) / a
            best = np.minimum(best, d)
    cap = np.clip(np.minimum(y, 1 - y) * m / SHIELD_CAP, 0, 1) ** 1.5      # 0 at the poles, 1 away from them
    img[..., 3] = np.maximum(img[..., 3], np.clip((best - 0.55) / 0.45, 0, 1) ** 2 * 0.4 * cap)
    blend(img, cover(np.abs(best - 1) - 0.03, 0.025) * cap, WARM, 0.95)
    return img


def glint(size=512):
    """The glitter strike's star: a sharp four-point glint (long thin rays across, the level one longest, two faint
    short ones on the diagonals, a white-hot core) with a thin ring round it, its edges fading off softly as the
    rays' do, in WARM white on clear (shown as it is: src/client/boss/attackFx.ts)."""
    img = canvas(size, size, WARM, 0.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    ax, ay = np.abs(x), np.abs(y)
    r = np.hypot(x, y)
    core = np.exp(-(r / 0.09) ** 2) * 1.4 + np.exp(-(r / 0.25) ** 2) * 0.45
    rays = np.exp(-ax * 3.2 - ay * 36) + np.exp(-ay * 4.5 - ax * 36) * 0.9
    u, v = (x + y) / math.sqrt(2), (x - y) / math.sqrt(2)
    diag = (np.exp(-np.abs(u) * 9 - np.abs(v) * 80) + np.exp(-np.abs(v) * 9 - np.abs(u) * 80)) * 0.45
    ring = np.exp(-np.abs(r - 0.52) / 0.0144) * 0.7 * np.clip(1 - r, 0, 1) * 2
    a = np.clip(core + rays + diag + ring, 0, 1)
    a *= np.clip((1 - r) / 0.08, 0, 1)                 # nothing reaching the edge
    img[..., 3] = a
    return img



def flash_burst(size=512, rays=14):
    """The drop's flash, bursting out from the middle of the screen: a white core through a soft cream (the flash's
    screen: src/client/player/drop.ts FLASH) to a pale sand, with rays, fading to clear at the edge."""
    img = canvas(size, size, WHITE, 0.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    ray = (np.cos(a * rays) * 0.5 + 0.5) ** 3 * 0.35 + (np.cos(a * rays * 2 + 1.3) * 0.5 + 0.5) ** 4 * 0.2
    reach = np.clip(1 - r / (0.55 + ray), 0, 1)        # the rays reach further than the round glow
    t = np.clip(r / 0.75, 0, 1)[..., None]
    cream, sand = hexc("fff5e8"), hexc("ffe9cc")
    img[..., :3] = np.where(t < 0.35, WHITE * (1 - t / 0.35) + cream * (t / 0.35),
                            cream * (1 - (t - 0.35) / 0.65) + sand * ((t - 0.35) / 0.65))
    img[..., 3] = np.clip(reach * 1.6, 0, 1) ** 0.8
    return img


def aura(w=256, h=128, seed=3):
    """Every glow of light (the boss's entrance, the launch pad's ring, the spotlights' beams; u once round it, v up from
    its base): pink, lilac and cyan flowing
    into each other three times round, soft rays of light brighter than the rest (so its turning shows), strongest at
    the floor and fading out upwards. Alpha carries the glow (blended)."""
    rng = np.random.default_rng(seed)
    img = canvas(w, h, WHITE, 1.0)
    x, y = coords(w, h, 0, 1, 0, 1)                  # y: 0 at the top of the image (the glow's top)
    cols = [PINK, LAV, CYAN]
    t = (x * 3) % 1 * 3
    i = np.floor(t).astype(int) % 3
    f = (t % 1)[..., None]
    a = np.stack([np.asarray(cols[k], np.float32) for k in range(3)])
    img[..., :3] = a[i] * (1 - f) + a[(i + 1) % 3] * f
    img[..., :3] = img[..., :3] * 0.94 + WHITE * 0.06               # the colours kept strong (glowing, they pale)
    ray = np.zeros_like(x)
    for _ in range(9):
        c, wd = rng.uniform(0, 1), rng.uniform(0.012, 0.035)
        d = np.abs((x - c + 0.5) % 1 - 0.5)
        ray = np.maximum(ray, np.exp(-(d / wd) ** 2))
    img[..., 3] = np.clip((0.3 + 0.7 * ray) * y ** 1.4 * 0.85, 0, 1)
    img[:2, :, 3] = 0.0
    return img


VINYL_SIZE = 512
VINYL_INK = 32        # px: a square of ink in the vinyl picture's top left corner (outside the disc), the colour of the
                      # records' outlines (mats.INK_PATCH): big enough that its middle stays pure ink down the mipmaps


def vinyl_ink_uv():
    """The middle of the vinyl picture's ink square, as UVs (v up)."""
    return VINYL_INK / 2 / VINYL_SIZE, 1 - VINYL_INK / 2 / VINYL_SIZE


def vinyl(size=VINYL_SIZE):
    """A record seen from above (fitted to its disc): glossy black grooves with two sheen wedges, a pink label with a
    white ring and a black heart round the spindle hole; a square of ink in a corner (VINYL_INK)."""
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    img = canvas(size, size, PBLACK)
    groove = 0.5 + 0.5 * np.sin(r * 260)
    sheen = np.clip(np.cos(2 * (a - 0.7)), 0, 1) ** 6
    shade = 1.0 + 0.18 * groove * (r > 0.36) + 1.4 * sheen * (r > 0.36) * (r < 0.96)
    img[..., :3] = np.clip(PBLACK[None, None, :] * shade[..., None] + 0.22 * sheen[..., None] * (r > 0.36)[..., None] * (r < 0.96)[..., None], 0, 1)
    blend(img, cover(np.abs(r - 0.37) - 0.012, 0.004), INK)
    blend(img, cover(r - 0.34, 0.004), PINK)
    blend(img, cover(np.abs(r - 0.28) - 0.012, 0.004), WHITE)
    blend(img, cover(sd_heart(x, y, 0.0, 0.02, 0.24), 0.004), PBLACK)
    blend(img, cover(r - 0.035, 0.004), WHITE)
    blend(img, cover(np.abs(r - 0.985) - 0.015, 0.004), INK2)
    img[:VINYL_INK, :VINYL_INK, :3] = INK
    return img


def swirl(size=512):
    """A lollipop swirl: pink, white and lemon bands winding out from the middle."""
    img = canvas(size, size, WHITE)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    t = (a / (2 * np.pi) + r * 2.2) % 1
    k = np.floor(t * 3).astype(int) % 3
    img[k == 0, :3] = PINK
    img[k == 2, :3] = LEMON
    blend(img, cover(np.abs(r - 0.97) - 0.03, 0.01), INK)
    return img


def skill_icons(size=128):
    """The skills' icons for their slots at the bottom of the screen, side by side in the skills' order (the Shockwave,
    the Lightning, the Spikes, the Shield; the UI crops each), each filling its square, in the HUD's look (UI_TILE:
    flat shapes outlined in thin navy ink with a hard soft pink shadow on a very light pink tile), its corners rounded as
    the slots' (src/ui/SkillBar.tsx); each in its skill's effect's colour (src/client/player/skillFx.ts) nudged towards
    the HUD's (src/ui/palette.ts: pink, cyan, lilac, dark purple)
    - Shockwave: a spiky pink star (a touch redder than its pink shadow, the ink between them), lighter at its heart, white in the middle (the burst it makes)
    - Lightning: a blue bolt (a touch cyan) striking down into a dark purple cloud
    - Spikes: a fan of five green spikes shooting up, the middle one tallest, a lighter streak up each
    - Shield: a knight's shield in the Lightning's blue, its top edge dipping a little, straight sides curving in to a point at the
      bottom, a light tint of that blue round it and a star of it on it"""
    out = canvas(size * 4, size, WHITE, 1.0)
    # y runs down; the shapes drawn from -1 to 1, the tile reaching a little past that (room round them)
    x, y = coords(size, size, -1.2, 1.2, -1.2, 1.2)
    px = 3 / size

    def sticker(img, sdf, fill):
        """A shape: its hard shadow down and to the right, its ink, then its colour."""
        blend(img, cover(sdf(x - 0.09, y - 0.09) - UI_INK, px), UI_SHADOW)
        blend(img, cover(sdf(x, y) - UI_INK, px), UI_NAVY)
        blend(img, cover(sdf(x, y), px), fill)

    def tile():
        return canvas(size, size, UI_TILE)

    # the Shockwave
    img = tile()
    sticker(img, lambda a, b: sd_star(a, b, 0, 0.02, 0.9, 0.42, n=8, rot=0.2), PINK)
    blend(img, cover(sd_star(x, y, 0, 0.02, 0.52, 0.26, n=8, rot=0.2), px), BUBBLE)
    blend(img, cover(sd_circle(x, y, 0, 0.02, 0.15), px), WHITE)
    out[:, :size] = img
    # the Lightning
    img = tile()
    bolt = [(-0.1, -0.9), (0.42, -0.9), (0.14, -0.26), (0.44, -0.26), (-0.12, 0.62), (-0.02, 0.0), (-0.36, 0.0)]
    sticker(img, lambda a, b: sd_poly(a, b, bolt), hexc("4cc2ff"))
    # a white streak down its upper part (light catching it)
    blend(img, cover(sd_poly(x, y, [(0.0, -0.8), (0.12, -0.8), (-0.08, -0.36), (-0.16, -0.36)]), px), WHITE)

    def cloud(a, b):
        d = sd_box(a, b, 0.0, 0.86, 0.78, 0.1, 0.08)
        for cx, cy, r in ((-0.52, 0.74, 0.22), (-0.18, 0.64, 0.3), (0.22, 0.66, 0.27), (0.56, 0.76, 0.2)):
            d = np.minimum(d, sd_circle(a, b, cx, cy, r))
        return d
    sticker(img, cloud, hexc("44306a"))
    for cx, cy, r in ((-0.24, 0.56, 0.1), (0.16, 0.6, 0.08)):                 # lighter lumps on its top
        blend(img, cover(sd_circle(x, y, cx, cy, r), px) * 0.8, hexc("654a94"))
    out[:, size:2 * size] = img
    # the Spikes
    img = tile()
    fan = [(0.0, -0.95, 0.2), (-0.42, -0.6, 0.17), (0.42, -0.6, 0.17), (-0.78, -0.2, 0.14), (0.78, -0.2, 0.14)]

    def spikes(a, b):
        d = sd_box(a, b, 0.0, 0.82, 0.9, 0.1, 0.06)                # the floor they burst out of
        for tx, ty, w in fan:
            bx = tx * 0.55
            d = np.minimum(d, sd_poly(a, b, [(tx, ty), (bx + w, 0.8), (bx - w, 0.8)]))
        return d
    sticker(img, spikes, hexc("3dff5a"))
    for tx, ty, w in fan:                                            # a lighter streak up each
        bx = tx * 0.55
        blend(img, cover(sd_poly(x, y, [(tx, ty + 0.12), (bx + w * 0.3, 0.7), (bx - w * 0.15, 0.7)]), px) * 0.8,
              hexc("c8ffc8"))
    out[:, 2 * size:3 * size] = img
    # the Shield
    img = tile()

    def crest(s):
        """The shield's outline at size s: the top dipping a little to its middle, the sides straight down a way, then
        curving in to the point (a curve from the side's foot, pulled on down, to the point)."""
        top = [(-0.76 + 1.52 * t, -0.84 + 0.1 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 9)]
        side = [(0.76 * (1 - t * t), -0.05 + 1.0 * (2 * t * (1 - t) * 0.55 + t * t)) for t in np.linspace(0, 1, 11)]
        side = [(0.76, -0.84)] + side
        pts = top + side[1:] + [(-px_, py_) for px_, py_ in reversed(side[:-1])]
        return [(px_ * s, py_ * s + 0.04 * (1 - s)) for px_, py_ in pts]
    sticker(img, lambda a, b: sd_poly(a, b, crest(1.0)) - 0.03, hexc("bfeaff"))
    blend(img, cover(sd_poly(x, y, crest(0.8)), px), hexc("4cc2ff"))
    blend(img, cover(sd_star(x, y, 0, -0.1, 0.34, 0.15, n=5) - 0.02, px), hexc("bfeaff"))
    out[:, 3 * size:] = img
    # rounded corners, as the slot's frame (UI_ROUND of 96 px round): the UI does not round a picture with its frame
    round_corners = cover(sd_box(x, y, 0, 0, 1.2, 1.2, 2.4 * UI_ROUND / 96), px)
    for k in range(4):
        out[:, k * size:(k + 1) * size, 3] *= round_corners
    return out


# the small icons' cells in ui_skills.png (UI_CELL px each, UI_GAP px apart and below the skills' row, so none bleeds
# into another): the controls card's keycap, aiming circle and mouse, the first attack's guide's arrow
UI_CELL, UI_GAP = 64, 8


def ui_atlas():
    """The HUD's pictures in one atlas, 512 x 256, painted near the size the HUD shows them (a picture shrunk much
    further shows its thin lines ragged): the skills' icons along its top (skill_icons: 128 px tiles, the slots 96 px);
    under them, UI_GAP px down, the small icons in a row (src/ui/parts/Keycap.tsx, src/ui/Help.tsx: ui_keycap, ui_marker,
    ui_mouse; src/ui/Guide.tsx: ui_arrow); clear elsewhere. The UI crops each with its uvs."""
    out = canvas(512, 256, WHITE, 0.0)
    out[:128] = skill_icons(128)
    for k, img in enumerate((ui_keycap(UI_CELL), ui_marker(UI_CELL), ui_mouse(UI_CELL), ui_arrow(UI_CELL))):
        x0, y0 = k * (UI_CELL + UI_GAP), 128 + UI_GAP
        out[y0:y0 + UI_CELL, x0:x0 + UI_CELL] = img
    return out

