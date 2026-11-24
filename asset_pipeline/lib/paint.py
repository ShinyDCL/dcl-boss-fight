"""Every model texture of the hyperpop look (model_textures), painted from numpy; nothing is hand-made."""
import math

import numpy as np

from tex import (BLUSH, BUBBLE, COBALT, CREAM, CYAN, INK, INK2, LAV, LEMON, LILAC, LIME, MINT, PEACH, PINK, PURPLE, SKY,
                 WHITE, blend, canvas, checker, coords, cover, gradient_v, hexc, polka, sd_box, sd_circle, sd_heart,
                 sd_poly, sd_sparkle, sd_star, stripes)

PBLACK = hexc("231a36")      # the panda's black: a deep plum, so it reads as black next to the navy ink
BERRY = hexc("c2187a")


# --- flat swatches (one 256 px atlas, 16 px cells) --------------------------------------------------------------------
SWATCHES = {
    "pink": PINK, "bubble": BUBBLE, "blush": BLUSH, "cyan": CYAN, "sky": SKY, "cobalt": COBALT, "lav": LAV,
    "lilac": LILAC, "purple": PURPLE, "lemon": LEMON, "lime": LIME, "mint": MINT, "peach": PEACH, "white": WHITE,
    "cream": CREAM, "ink": INK, "ink2": INK2, "grey": hexc("8d84b8"), "navy": hexc("2c2a6e"), "rose": hexc("ff5d7a"),
    "orange": hexc("ff9a3d"), "teal": hexc("27c9c0"), "berry": BERRY, "pblack": PBLACK,
    # glowing (the Glow material)
    "glow_pink": PINK, "glow_cyan": CYAN, "glow_lemon": LEMON, "glow_lav": LAV, "glow_white": WHITE, "glow_mint": MINT,
    "glow_peach": PEACH, "glow_bubble": BUBBLE, "glow_lime": LIME, "glow_sky": SKY,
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
    """The panda's eye, as the viewer sees it on its right-hand eye (the +x eye; the left one mirrors it):
    a glossy hot-pink iris shading to peach, a heart-shaped pupil, big white sparkle catchlights (the cute), under a
    heavy lid that slants down towards the nose (the evil). Outside the iris and under the lid: the eye patch's black."""
    img = canvas(size, size, PBLACK, 1.0)
    x, y = coords(size, size, -1, 1, -1, 1)
    r = np.hypot(x, y)
    blend(img, cover(r - 0.97, 0.01), INK)
    t = np.clip((y + 0.8) / 1.6, 0, 1)
    iris = BERRY[None, None, :] * (1 - t[..., None]) + PINK[None, None, :] * np.clip(t * 1.6, 0, 1)[..., None]
    iris = iris * (1 - np.clip(t - 0.6, 0, 1)[..., None]) + PEACH[None, None, :] * np.clip(t - 0.6, 0, 1)[..., None]
    m = cover(r - 0.9, 0.01)
    img[..., :3] = img[..., :3] * (1 - m[..., None]) + iris * m[..., None]
    blend(img, cover(np.abs(r - 0.62) - 0.025, 0.01), BUBBLE * 0.5 + PINK * 0.5)
    # the heart pupil
    blend(img, cover(sd_heart(x, y, 0.0, 0.12, 0.78) - 0.04, 0.01), INK)
    blend(img, cover(sd_heart(x, y, 0.0, 0.12, 0.78), 0.01), PBLACK)
    # catchlights
    blend(img, cover(sd_circle(x, y, -0.36, 0.1, 0.2), 0.01), WHITE)
    blend(img, cover(sd_circle(x, y, 0.34, 0.5, 0.09), 0.01), WHITE)
    blend(img, cover(sd_sparkle(x, y, 0.45, 0.05, 0.18), 0.01), WHITE)
    # the lid: everything above a line that drops towards the inner (left) corner, with a pink lash line
    line = -0.12 - 0.42 * x
    d = y - line
    blend(img, cover(np.abs(d) - 0.09, 0.012) * cover(r - 0.98, 0.01), PINK)
    blend(img, cover(d + 0.05, 0.012), PBLACK)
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


def sticker(kind, size, fill, accent=WHITE):
    """One sticker: the shape, a white die-cut border, an ink outline."""
    img = canvas(size, size, WHITE, 0.0)
    x, y = coords(size, size)
    if kind == "star":
        d = sd_star(x, y, 0.5, 0.53, 0.42, 0.19)
    elif kind == "heart":
        d = sd_heart(x, y, 0.5, 0.5, 0.82)
    elif kind == "bolt":
        d = sd_poly(x, y, [(0.58, 0.06), (0.24, 0.55), (0.46, 0.55), (0.36, 0.94), (0.78, 0.4), (0.55, 0.4), (0.7, 0.06)])
    elif kind == "sparkle":
        d = sd_sparkle(x, y, 0.5, 0.5, 0.44)
    elif kind == "panda":
        d = np.minimum(sd_circle(x, y, 0.5, 0.56, 0.32),
                       np.minimum(sd_circle(x, y, 0.24, 0.28, 0.12), sd_circle(x, y, 0.76, 0.28, 0.12)))
    elif kind == "note":
        d = np.minimum(np.minimum(sd_circle(x, y, 0.36, 0.72, 0.15), sd_box(x, y, 0.49, 0.42, 0.045, 0.3)),
                       sd_poly(x, y, [(0.45, 0.12), (0.8, 0.24), (0.8, 0.4), (0.45, 0.28)]))
    elif kind == "crown":
        d = sd_poly(x, y, [(0.12, 0.78), (0.12, 0.3), (0.32, 0.52), (0.5, 0.2), (0.68, 0.52), (0.88, 0.3), (0.88, 0.78)])
    elif kind == "flower":
        d = sd_circle(x, y, 0.5, 0.5, 0.14)
        for k in range(5):
            a = k / 5 * 2 * math.pi
            d = np.minimum(d, sd_circle(x, y, 0.5 + math.sin(a) * 0.24, 0.5 - math.cos(a) * 0.24, 0.17))
    elif kind == "moon":
        d = np.maximum(sd_circle(x, y, 0.5, 0.5, 0.38), -sd_circle(x, y, 0.66, 0.38, 0.3))
    elif kind == "gem":
        d = sd_poly(x, y, [(0.2, 0.36), (0.36, 0.16), (0.64, 0.16), (0.8, 0.36), (0.5, 0.86)])
    elif kind == "cloud":
        d = np.minimum(np.minimum(sd_circle(x, y, 0.32, 0.58, 0.18), sd_circle(x, y, 0.52, 0.45, 0.24)),
                       np.minimum(sd_circle(x, y, 0.72, 0.58, 0.17), sd_box(x, y, 0.52, 0.66, 0.3, 0.1, 0.08)))
    elif kind == "pow":
        d = sd_star(x, y, 0.5, 0.5, 0.46, 0.3, 9, 0.2)
    else:
        d = sd_circle(x, y, 0.5, 0.5, 0.4)
    blend(img, cover(d - 0.055, 0.008), INK, 1.0)
    blend(img, cover(d - 0.04, 0.008), WHITE, 1.0)
    blend(img, cover(d - 0.005, 0.008), INK, 1.0)
    blend(img, cover(d + 0.012, 0.008), fill, 1.0)
    # a little shine
    if kind in ("star", "heart", "gem", "moon"):
        blend(img, cover(sd_circle(x, y, 0.36, 0.36, 0.05), 0.008) * cover(d + 0.03, 0.008), accent)
    if kind == "panda":
        for cx in (0.24, 0.76):
            blend(img, cover(sd_circle(x, y, cx, 0.28, 0.08), 0.006), PBLACK)
        for sx in (-1, 1):
            # slanted eye patches (inner ends low: a scowl) with a pink eye
            px, py = 0.5 + sx * 0.13, 0.53
            u, v = x - px, y - py
            a = sx * 0.45
            ru, rv = u * math.cos(a) + v * math.sin(a), -u * math.sin(a) + v * math.cos(a)
            blend(img, cover(np.hypot(ru / 0.1, rv / 0.065) - 1, 0.08), PBLACK)
            blend(img, cover(sd_circle(x, y, px, py, 0.025), 0.006), PINK)
        blend(img, cover(sd_circle(x, y, 0.5, 0.66, 0.03), 0.006), PBLACK)
    if kind == "flower":
        blend(img, cover(sd_circle(x, y, 0.5, 0.5, 0.11), 0.008), LEMON)
    return img


STICKERS = [("star", LEMON), ("heart", PINK), ("bolt", CYAN), ("sparkle", WHITE), ("panda", WHITE), ("note", MINT),
            ("crown", LEMON), ("flower", BUBBLE), ("moon", SKY), ("gem", CYAN), ("cloud", WHITE), ("pow", PEACH),
            ("heart", CYAN), ("star", PINK), ("bolt", LEMON), ("heart", LAV)]


def sticker_atlas(size=1024):
    img = canvas(size, size, WHITE, 0.0)
    s = size // 4
    for i, (k, c) in enumerate(STICKERS):
        _cell(img, i)[...] = sticker(k, s, c)
    return img


def sticker_uv(i):
    """The (u0, v0, u1, v1) of sticker i in the atlas (v up)."""
    r, c = divmod(i, 4)
    return c / 4, 1 - (r + 1) / 4, (c + 1) / 4, 1 - r / 4


# --- model texture registry -----------------------------------------------------------------------------------------
def model_textures():
    return {
        "swatch": swatch_atlas(),
        "polka_pink": polka(256, PINK, WHITE, 0.17, 4),
        "polka_cyan": polka(256, CYAN, WHITE, 0.17, 4),
        "polka_lav": polka(256, LAV, LEMON, 0.15, 4),
        "polka_lemon": polka(256, LEMON, WHITE, 0.17, 4),
        "polka_bubble": polka(256, BUBBLE, WHITE, 0.15, 4),
        "checker_floor": checker(512, BLUSH * 0.5 + BUBBLE * 0.5, WHITE, 2, stars=SKY),
        "stripes_candy": stripes(256, [PINK, WHITE], 4, 45),
        "grille": grille(256),
        "eye": panda_eye(),
        "cloud": cloud_grad(),
        "stickers": sticker_atlas(),
        "swirl": swirl(512),
        # black and white (the panda's colours): bamboo, gifts, speakers, records
        "checker_bw": checker(256, WHITE, PBLACK, 4),
        "stripes_bw": stripes(256, [PBLACK, WHITE], 4, 45),
        "stripes_bw_v": stripes(256, [WHITE, PBLACK], 4, 0),
        "polka_bw": polka(256, WHITE, PBLACK, 0.15, 4),
        "polka_black": polka(256, PBLACK, WHITE, 0.12, 4),
        "vinyl": vinyl(),
    }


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

