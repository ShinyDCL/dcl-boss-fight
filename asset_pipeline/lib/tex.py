"""Procedural textures for the hyperpop look, painted with numpy (sRGB, 0..1, RGBA; row 0 is the TOP of the image).

The style: flat candy colours, thick navy ink, halftone dots, polka dots, checkers, stripes, sparkles and stickers.
Shapes are drawn from signed distance fields (negative inside), so edges are anti-aliased and inked outlines are a
second, wider fill of the same field.
"""
import math

import numpy as np

# --- the palette (sRGB) ---------------------------------------------------------------------------------------------
def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


PINK = hexc("ff3ea5")
BUBBLE = hexc("ff8fd0")
BLUSH = hexc("ffc2e6")
CYAN = hexc("35e3ff")
SKY = hexc("8ef0ff")
LAV = hexc("b28cff")
LILAC = hexc("dcc8ff")
LEMON = hexc("ffe94a")
MINT = hexc("7dffc9")
PEACH = hexc("ffb38a")
WHITE = hexc("ffffff")
CREAM = hexc("fff5fb")
INK = hexc("241452")
INK2 = hexc("3a1f7a")


def canvas(w, h, color, alpha=1.0):
    img = np.zeros((h, w, 4), np.float32)
    img[..., :3] = color
    img[..., 3] = alpha
    return img


def coords(w, h, x0=0.0, x1=1.0, y0=0.0, y1=1.0):
    """Pixel-centre coordinates: x left->right, y TOP->bottom (image rows)."""
    xs = x0 + (np.arange(w) + 0.5) / w * (x1 - x0)
    ys = y0 + (np.arange(h) + 0.5) / h * (y1 - y0)
    return np.meshgrid(xs, ys)


def blend(img, mask, color, alpha=None):
    """Paint `color` over img where mask (0..1). alpha: also write coverage into the alpha channel."""
    m = np.clip(mask, 0, 1)[..., None]
    img[..., :3] = img[..., :3] * (1 - m) + np.asarray(color, np.float32) * m
    if alpha is not None:
        img[..., 3] = np.maximum(img[..., 3], np.clip(mask, 0, 1) * alpha)
    return img


def cover(sdf, px):
    """Coverage of a field (negative inside) with an anti-aliased edge `px` units wide."""
    return np.clip(0.5 - sdf / px, 0, 1)


# --- distance fields ------------------------------------------------------------------------------------------------
def sd_circle(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r


def sd_box(x, y, cx, cy, hw, hh, r=0.0):
    qx = np.abs(x - cx) - hw + r
    qy = np.abs(y - cy) - hh + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def sd_poly(x, y, pts):
    """Signed distance to a polygon (list of (x, y))."""
    pts = np.asarray(pts, np.float32)
    d = np.full(x.shape, 1e9, np.float32)
    inside = np.zeros(x.shape, bool)
    n = len(pts)
    for i in range(n):
        ax, ay = pts[i]
        bx, by = pts[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        wx, wy = x - ax, y - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1)
        d = np.minimum(d, np.hypot(wx - ex * t, wy - ey * t))
        cond = ((ay <= y) & (by > y)) | ((ay > y) & (by <= y))
        xi = ax + (y - ay) / (by - ay + 1e-12) * ex
        inside ^= cond & (x < xi)
    return np.where(inside, -d, d)


def star_pts(cx, cy, r_out, r_in, n=5, rot=0.0):
    return [(cx + math.sin(rot + math.pi * i / n) * (r_out if i % 2 == 0 else r_in),
             cy - math.cos(rot + math.pi * i / n) * (r_out if i % 2 == 0 else r_in)) for i in range(2 * n)]


def sd_star(x, y, cx, cy, r_out, r_in, n=5, rot=0.0):
    return sd_poly(x, y, star_pts(cx, cy, r_out, r_in, n, rot))


def sd_sparkle(x, y, cx, cy, r, k=0.18):
    """A four-point sparkle (concave diamond)."""
    dx = np.abs(x - cx) / r
    dy = np.abs(y - cy) / r
    # astroid-like: |x|^p + |y|^p = 1 with p < 1
    p = 0.55
    v = (dx ** p + dy ** p)
    return (v - 1) * r * k * 3


def heart_pts(cx, cy, s, n=48, rot=0.0):
    """A heart about s wide, point down in the image, centred on (cx, cy)."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        hx = 16 * math.sin(t) ** 3 / 32
        hy = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 32 + 0.06
        c, s_ = math.cos(rot), math.sin(rot)
        pts.append((cx + (hx * c - hy * s_) * s, cy + (hx * s_ + hy * c) * s))
    return pts


def sd_heart(x, y, cx, cy, s, rot=0.0):
    return sd_poly(x, y, heart_pts(cx, cy, s, rot=rot))


# --- patterns -----------------------------------------------------------------------------------------------------
def polka(size, bg, dot, r=0.16, n=4, ink=None):
    img = canvas(size, size, bg)
    x, y = coords(size, size, 0, n, 0, n)
    fx, fy = x % 1 - 0.5, y % 1 - 0.5
    d = np.hypot(fx, fy) - r
    # offset rows
    gx, gy = (x + 0.5) % 1 - 0.5, (y + 0.5) % 1 - 0.5
    d = np.minimum(d, np.hypot(gx, gy) - r)
    if ink is not None:
        blend(img, cover(d - 0.035, 0.02), ink)
    blend(img, cover(d, 0.02), dot)
    return img


def hearts(size, bg, fg, s=0.42, n=4):
    """Small hearts on bg, n a side, every other row offset half a step (like polka's dots), so the tile repeats."""
    img = canvas(size, size, bg)
    x, y = coords(size, size, 0, n, 0, n)
    d = np.minimum(sd_heart(x % 1 - 0.5, y % 1 - 0.5, 0.0, 0.0, s),
                   sd_heart((x + 0.5) % 1 - 0.5, (y + 0.5) % 1 - 0.5, 0.0, 0.0, s))
    blend(img, cover(d, 0.02), fg)
    return img


def checker(size, a, b, n=2):
    img = canvas(size, size, a)
    x, y = coords(size, size, 0, n, 0, n)
    m = ((np.floor(x) + np.floor(y)) % 2 == 1)
    img[m, :3] = b
    return img


def stripes(size, colors, n=6, angle=45, ink=None, ink_w=0.06):
    """n stripes across the tile at a multiple of 45 degrees; n a multiple of len(colors), so the tile repeats
    seamlessly: along each axis the stripe count from edge to edge is a whole number of colour cycles."""
    assert angle % 45 == 0 and n % len(colors) == 0
    img = canvas(size, size, colors[0])
    x, y = coords(size, size)
    a = math.radians(angle)
    c, s = round(math.cos(a)), round(math.sin(a))   # (1, 1) at 45 degrees, (1, 0) at 0
    t = (x * c + y * s) * n
    k = np.floor(t).astype(int) % len(colors)
    for i, c in enumerate(colors):
        img[k == i, :3] = c
    if ink is not None:
        f = t % 1
        blend(img, cover(np.minimum(f, 1 - f) - ink_w / 2, 0.02), ink)
    return img


def halftone(w, h, bg, dot, gradient="v", cell=0.05, rmin=0.0, rmax=0.62, flip=False):
    """Dots growing along a gradient (v: top -> bottom)."""
    img = canvas(w, h, bg)
    x, y = coords(w, h, 0, w / h, 0, 1)
    g = y if gradient == "v" else x / (w / h)
    if flip:
        g = 1 - g
    cx = (np.floor(x / cell) + 0.5) * cell
    cy = (np.floor(y / cell) + 0.5) * cell
    gc = (cy if gradient == "v" else cx / (w / h))
    if flip:
        gc = 1 - gc
    r = (rmin + (rmax - rmin) * gc) * cell * 0.5
    d = np.hypot(x - cx, y - cy) - r
    blend(img, cover(d, 0.0025) * (r > 0.0005), dot)
    return img


def gradient_v(w, h, stops):
    """stops: [(t, colour)] top (0) to bottom (1)."""
    img = canvas(w, h, stops[0][1])
    t = (np.arange(h) + 0.5) / h
    col = np.zeros((h, 3), np.float32)
    for c in range(3):
        col[:, c] = np.interp(t, [s[0] for s in stops], [s[1][c] for s in stops])
    img[..., :3] = col[:, None, :]
    return img
