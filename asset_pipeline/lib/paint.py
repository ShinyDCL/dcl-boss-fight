"""Every model texture of the hyperpop look (model_textures), painted from numpy; nothing is hand-made."""
import math

import numpy as np

from tex import (BLUSH, BUBBLE, CREAM, CYAN, INK, INK2, LAV, LEMON, LILAC, MINT, PEACH, PINK, SKY,
                 WHITE, blend, canvas, checker, coords, cover, gradient_v, hexc, polka, sd_box, sd_circle, sd_heart,
                 sd_poly, sd_sparkle, sd_star, stripes, hearts)

PBLACK = hexc("231a36")      # the panda's black: a deep plum, so it reads as black next to the navy ink
BERRY = hexc("c2187a")


# --- flat swatches (one 256 px atlas, 16 px cells) --------------------------------------------------------------------
SWATCHES = {
    "pink": PINK, "bubble": BUBBLE, "blush": BLUSH, "cyan": CYAN, "sky": SKY, "lav": LAV, "lilac": LILAC,
    "lemon": LEMON, "mint": MINT, "peach": PEACH, "white": WHITE, "ink": INK, "ink2": INK2, "pblack": PBLACK,
    # the arena keyboard's case (not glowing)
    "case": hexc("1e2128"), "case_hi": hexc("363b45"),
    # glowing (the Glow material)
    "glow_pink": PINK, "glow_cyan": CYAN, "glow_lemon": LEMON, "glow_white": WHITE,
}
SW_SIZE, SW_CELL = 256, 16


def swatch_uv(name):
    i = list(SWATCHES).index(name)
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
def grille(size=256, bg=LAV, hole=INK2, n=12):
    img = canvas(size, size, bg)
    x, y = coords(size, size, 0, n, 0, n)
    d = np.hypot(x % 1 - 0.5, y % 1 - 0.5) - 0.3
    blend(img, cover(d, 0.03), hole)
    return img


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
        "grille": grille(256),
        "eye": panda_eye(),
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
        "beam": beam(),
        "spot_beam": spot_beam(),
        "keycaps": keycaps(),
    }


# --- the arena's keycaps: dark slate caps with white legends, like a real keyboard ---------------------------------
# The legends come from lib/legends.png (rendered by asset_pipeline/legends.py): LEGEND_GRID x LEGEND_GRID cells in
# the order of KEY_LEGENDS.
KEY_LEGENDS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") + ["UP", ""]
LEGEND_GRID = 8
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


def legend_at(i, size):
    """Legend i's coverage resampled to size x size."""
    m = legend_mask()
    c = m.shape[0] // LEGEND_GRID
    r, k = i // LEGEND_GRID, i % LEGEND_GRID
    m = m[r * c:(r + 1) * c, k * c:(k + 1) * c]
    if m.shape[0] != size:
        idx = (np.arange(size) * m.shape[0] / size).astype(int)
        m = m[idx][:, idx]
    return m


def keycaps(size=1024):
    """The keys' atlas: cell i (row-major, LEGEND_GRID per row, top row first) is KEY_LEGENDS[i] on a slate face a
    touch lighter towards the middle; each cell's corner is plain body colour (the keys' sides use it)."""
    c = size // LEGEND_GRID
    img = canvas(size, size, KEY_BODY)
    x, y = coords(c, c, -1, 1, -1, 1)
    shade = (0.94 + 0.1 * np.clip(1 - np.hypot(x, y) * 0.8, 0, 1))[..., None]
    for i in range(len(KEY_LEGENDS)):
        r, k = i // LEGEND_GRID, i % LEGEND_GRID
        cell = canvas(c, c, KEY_BODY)
        cell[..., :3] = np.clip(cell[..., :3] * shade, 0, 1)
        blend(cell, legend_at(i, c), KEY_TEXT)
        img[r * c:(r + 1) * c, k * c:(k + 1) * c] = cell
    return img


def keys_lit_glow(size=1024):
    """Where a lit key glows, cell for cell with the keycaps atlas (the scene multiplies it by the key's colour):
    strongest over the top, a hair less towards its rim, the sides (the cell's corner) at 85 %, the
    legend not at all - a translucent cap lit from inside, its letter untouched."""
    c = size // LEGEND_GRID
    x, y = coords(c, c, -1, 1, -1, 1)
    d = (np.abs(x) ** 4 + np.abs(y) ** 4) ** 0.25          # a rounded-square distance from the middle
    g = 0.97 + 0.03 * np.clip(1 - (d / 0.7) ** 2, 0, 1)    # the top spans d < ~0.6, its bevel to ~0.66
    g = np.where(d > 0.9, 0.85, g)                         # the corner: the key's sides
    img = canvas(size, size, np.array([0.85, 0.85, 0.85]))
    for i in range(len(KEY_LEGENDS)):
        r, k = i // LEGEND_GRID, i % LEGEND_GRID
        v = g * (1 - np.clip(legend_at(i, c), 0, 1))
        img[r * c:(r + 1) * c, k * c:(k + 1) * c, :3] = v[..., None]
    return img


def scene_textures():
    """Textures no model uses, that the scene's code puts on models: {file name: painted image}."""
    return {"keys_lit_glow.png": keys_lit_glow()}


def beam(w=64, h=128):
    """The launch pad's ring of light (u round it, v up): pink-white glowing light, brightest at the floor and fading out
    upwards, with soft brighter rays round it. Alpha carries the fade (blended)."""
    img = canvas(w, h, WHITE, 1.0)
    x, y = coords(w, h, 0, 1, 0, 1)                  # y: 0 at the top of the image (the ring's top), 1 at the bottom
    col = WHITE * 0.45 + PINK * 0.55
    img[..., :3] = col[None, None, :] * y[..., None] + (WHITE * 0.2 + PINK * 0.8)[None, None, :] * (1 - y[..., None])
    rays = 0.65 + 0.35 * (0.5 + 0.5 * np.cos(x * 2 * np.pi * 3))
    img[..., 3] = np.clip(y ** 1.6 * 0.7 * rays, 0, 1)
    img[:4, :, 3] = 0.0                              # the top rows fully clear (no line along the ring's top)
    return img


def spot_beam(w=64, h=128):
    """The arena spotlights' beams (u round the cone: its left half pink, its right half cyan, one per lens colour; v
    out from the lamp): soft light, brightest at the lamp (the image's bottom) and fading out to nothing (its top).
    Fainter than the launch pad's ring. Alpha carries the fade (blended)."""
    img = canvas(w, h, WHITE, 1.0)
    x, y = coords(w, h, 0, 1, 0, 1)                  # y: 0 at the top of the image (the beam's far end)
    pink, cyan = WHITE * 0.35 + PINK * 0.65, WHITE * 0.35 + CYAN * 0.65
    img[..., :3] = np.where((x < 0.5)[..., None], pink[None, None, :], cyan[None, None, :])
    img[..., 3] = np.clip(y ** 1.5 * 0.4, 0, 1)
    img[:4, :, 3] = 0.0                              # the far rows fully clear
    return img


def vinyl(size=512):
    """A record seen from above (fitted to its disc): glossy black grooves with two sheen wedges, a pink label with a
    white ring and a black heart round the spindle hole."""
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

