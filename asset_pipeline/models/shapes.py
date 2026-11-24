"""Small shape helpers shared by the models: cartoon clouds, candy speaker cabinets, floating inflatables, floor
stickers, and placing parts on an ellipsoid (a face's features)."""
import math

import geo as G
import paint

BLACK = "pblack"      # the panda's black (a swatch)


def cloud_puff(m, cx, cy, cz, size, rng, n=None):
    """A cartoon cloud: overlapping flattened balls, white on top, lilac halftone underneath."""
    n = n or rng.randint(4, 7)
    for i in range(n):
        r = size * (0.45 + rng.random() * 0.4)
        px = cx + (i - (n - 1) / 2) * size * 0.55 + rng.uniform(-0.2, 0.2) * size
        pz = cz + rng.uniform(-0.4, 0.4) * size
        py = cy + rng.uniform(0, 0.35) * size * (1 if 0 < i < n - 1 else 0.3)
        b = G.sphere(r, r * 0.8, r, 12, 8)
        G.move(b, (px, py, pz))
        uv = b.loops.layers.uv.active
        for f in b.faces:
            for l in f.loops:
                l[uv].uv = ((l.vert.co.x - px) / (r * 4) + 0.5, (l.vert.co.y - (py - r * 0.8)) / (r * 1.6))
        m.add(b, "Cloud", size * 0.04)


def speaker_box(m, w, h, d, cones, y0):
    """A puffy polka speaker cabinet about the y axis, its grille and cones facing -z, glowing rims on the cones."""
    box = G.superellipsoid(w / 2, h / 2, d / 2, 6, 24, 12)
    G.move(box, (0, y0 + h / 2, 0))
    G.uv_box(box, 2.0)
    m.add(box, "PolkaCyan" if cones == 1 else "PolkaLav", 0.12)
    plate = G.superellipsoid(w / 2 - 0.25, h / 2 - 0.25, 0.12, 6, 24, 8)
    G.move(plate, (0, y0 + h / 2, -d / 2 - 0.02))
    G.uv_planar(plate, "z", 1.2)
    m.add(plate, "Grille")
    rr = min(w, h / cones) * 0.36
    for c in range(cones):
        cy = y0 + h * (c + 0.5) / cones
        cone = G.lathe([(rr, 0.0), (rr * 0.6, 0.12), (rr * 0.25, 0.05), (0.0, 0.12)], 28)
        G.move(cone, (0, 0, 0), rot=(-90, 0, 0))
        G.move(cone, (0, cy, -d / 2 - 0.08))
        m.add(cone, "ink2")
        rim = G.torus(rr, rr * 0.12, 28, 6)
        G.move(rim, (0, cy, -d / 2 - 0.1), rot=(90, 0, 0))
        m.add(rim, ("glow_pink", "glow_cyan", "glow_lemon")[c % 3])


def floaty(kind, s):
    """A floating inflatable of size s, lying in the xz plane (the callers stand it up): 0 a puffy heart, 1 a puffy
    star, 2 a music note."""
    if kind == 0:
        return G.puffy(G.heart_outline(s * 1.1, s), s * 0.22)
    if kind == 1:
        return G.puffy(G.star_outline(s * 0.6, s * 0.28), s * 0.18)
    head_ = G.sphere(s * 0.35, s * 0.28, s * 0.25, 14, 8)
    G.move(head_, (0, 0, 0), rot=(0, 0, 25))
    stem = G.box(s * 0.12, s * 1.1, s * 0.12, (s * 0.28, s * 0.55, 0))
    flag = G.box(s * 0.55, s * 0.18, s * 0.12, (s * 0.52, s * 1.02, 0))
    G.move(flag, (0, 0, 0), rot=(0, 0, -20))
    bm = G.join([head_, stem, flag])
    G.move(bm, (0, 0, 0), rot=(90, 0, 0))
    return bm


def sticker_quad(i, w, h):
    """A sticker decal (a quad facing -z) from the sticker atlas."""
    bm = G.new()
    uv = bm.loops.layers.uv.active
    u0, v0, u1, v1 = paint.sticker_uv(i)
    vs = [bm.verts.new(p) for p in ((-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0))]
    f = bm.faces.new((vs[0], vs[3], vs[2], vs[1]))     # normal towards -z
    for l, (u, v) in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
        l[uv].uv = (u, v)
    bm.normal_update()
    return bm


def on_surface(bm, center, radii, yaw, pitch, lift=0.03):
    """Place a -z facing part on an ellipsoid (centre, radii) in direction yaw (around y, 0 = front -z, + towards +x)
    and pitch (up), turned to face out along that direction."""
    cy, sy = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    d = (sy * cp, sp, -cy * cp)
    p = tuple(center[i] + d[i] * (radii[i] + lift) for i in range(3))
    return G.move(bm, p, rot=(-pitch, -yaw, 0))


def mirror_u(bm):
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (1 - l[uv].uv[0], l[uv].uv[1])
