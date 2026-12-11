"""Small shape helpers shared by the models: cartoon clouds, candy speaker cabinets, floating inflatables, floor
stickers, and placing parts on an ellipsoid (a face's features)."""
import math

import geo as G
import paint

BLACK = "pblack"      # the panda's black (a swatch)


def balloon_heart(w, h, half, rings=3, detail=36):
    """An inflated heart balloon w wide, h tall, half thick each side, lying in the xz plane, its tip at -z. rings,
    detail: inflate()'s edge_rings and detail (lower for far-away ones)."""
    return G.balloon(G.heart_outline(w, h, 28, soft=0.08, notch=0.18), half, (0.0, h * 0.08), rings, detail)


def balloon_star(r_out, r_in, half, rings=3, detail=36):
    """An inflated five-pointed star balloon with rounded tips, lying in the xz plane, a tip at +z."""
    return G.balloon(G.star_outline(r_out, r_in, round_k=0.1, round_seg=3, round_in=0.18, round_in_seg=3), half, (0.0, 0.0), rings, detail)


def puff_star(r_out, r_in, half, n=40):
    """A low-poly puffy five-pointed star (6 n triangles), lying in the xz plane, a tip at +z, half thick each side:
    its rim n points spread round the outline (more at the tips and inner corners, so each tip stays round), a
    ring raised either side (half way between a smaller star and a circle: a star-shaped one creases the face where
    it fans in) and a point in the middle of each face."""
    rim = G.spread(G.star_outline(r_out, r_in, round_k=0.1, round_seg=8, round_in=0.18, round_in_seg=6), n)
    bm = G.new()
    edge = [bm.verts.new((x, 0, z)) for x, z in rim]
    ring = 0.7 * r_in                                   # the circle
    for side in (1, -1):
        mid = []
        for x, z in rim:
            r = math.hypot(x, z)
            k = (0.5 * 0.7 * r + 0.5 * ring) / r
            mid.append(bm.verts.new((x * k, side * half * 0.8, z * k)))
        top = bm.verts.new((0, side * half, 0))
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((edge[i], edge[j], mid[j], mid[i]))
            bm.faces.new((mid[i], mid[j], top))
    G.fix(bm)
    return bm


def heart_badge(w, h, thick):
    """A small flat heart (a slab thick deep, lying in the xz plane, tip at -z): low-poly (60 triangles), crisp
    edges, for paw pads, noses, buttons and badges, too small to need an ink outline."""
    return G.prism(G.heart_outline(w, h, 16), -thick / 2, thick / 2, sharp=40)


def cloud_puff(m, cx, cy, cz, size, rng, n=None, seg=10, rings=6):
    """A cartoon cloud: overlapping flattened balls (seg x rings each), white on top, lilac halftone underneath."""
    n = n or rng.randint(4, 7)
    for i in range(n):
        r = size * (0.45 + rng.random() * 0.4)
        px = cx + (i - (n - 1) / 2) * size * 0.55 + rng.uniform(-0.2, 0.2) * size
        pz = cz + rng.uniform(-0.4, 0.4) * size
        py = cy + rng.uniform(0, 0.35) * size * (1 if 0 < i < n - 1 else 0.3)
        b = G.sphere(r, r * 0.8, r, seg, rings)
        G.move(b, (px, py, pz))
        uv = b.loops.layers.uv.active
        for f in b.faces:
            for l in f.loops:
                l[uv].uv = ((l.vert.co.x - px) / (r * 4) + 0.5, (l.vert.co.y - (py - r * 0.8)) / (r * 1.6))
        m.add(b, "Cloud", size * 0.04)


def speaker_box(m, w, h, d, cones, y0):
    """A polka speaker cabinet about the y axis (a box with rounded edges), a grille panel and cones facing -z,
    glowing rims on the cones."""
    box = G.rounded_box(w, h, d, 0.35, 1, y0)
    G.uv_box(box, 2.0)
    m.add(box, "PolkaCyan" if cones == 1 else "PolkaLav", 0.12)
    plate = G.rounded_box(w - 0.5, 0.16, h - 0.5, 0.05, 1)
    G.move(plate, (0, 0, 0), rot=(-90, 0, 0))         # stood up, its face towards -z
    G.move(plate, (0, y0 + h / 2, -d / 2 + 0.04))
    G.uv_planar(plate, "z", 1.2)
    m.add(plate, "Grille")
    rr = min(w, h / cones) * 0.36
    for c in range(cones):
        cy = y0 + h / 2 + h * (c + 0.5 - cones / 2) / cones * 0.86     # (two cones: a little closer)
        glow = ("glow_pink", "glow_cyan", "glow_lemon")[c % 3]
        for cone, mat in cone_bands(rr, ("ink2", "lilac", glow)):
            G.move(cone, (0, cy, -d / 2 - 0.08))
            m.add(cone, mat)
        rim = G.torus(rr, rr * 0.12, 16, 5)
        G.move(rim, (0, cy, -d / 2 - 0.1), rot=(90, 0, 0))
        m.add(rim, glow)


def cone_bands(rr, mats, seg=16):
    """A speaker cone of radius rr facing -z (its back at z = 0): rising to a ridge, dipping into a trough and
    rising again to a peak at the centre. Each of those three bands is its own part, so each can take its own colour
    (mats, outer to centre) and the rings read from afar. Returns [(bm, mat)]."""
    prof = [(rr, 0.0), (rr * 0.6, 0.12), (rr * 0.25, 0.05), (0.0, 0.12)]
    out = []
    for (a, b), mat in zip(zip(prof, prof[1:]), mats):
        bm = G.lathe([a, b], seg, cap_bottom=False, cap_top=False)
        bm.normal_update()
        for f in bm.faces:                       # one-sided bands: face out of the cabinet (+y, -z once stood up)
            if f.normal.y < 0:
                f.normal_flip()
        bm.normal_update()
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        out.append((bm, mat))
    return out


def floaty(kind, s):
    """A floating inflatable of size s, lying in the xz plane (the callers stand it up): 0 a puffy heart, 1 a puffy
    star, 2 a music note."""
    # far away (56 m out and more): coarser balloons
    if kind == 0:
        return balloon_heart(s * 1.1, s, s * 0.22, 2, 36)
    if kind == 1:
        return balloon_star(s * 0.6, s * 0.28, s * 0.18, 2, 36)
    # an eighth note as written, seen from the front (-z here; the model's axes mirror x): an oval head tilted up
    # to the right, the stem rising from its right side, and a flag curling from the stem's top out to the right
    # and down. The stem and flag are one extruded outline (overlapping parts made their ink outlines cross).
    m = -1                                                     # x mirrored, so it reads the right way round
    head_ = G.sphere(s * 0.35, s * 0.26, s * 0.25, 12, 6)
    G.move(head_, (0, 0, 0), rot=(0, 0, 25 * m))
    x0, x1, top = s * 0.17, s * 0.29, s * 1.15

    def bez(a, b, c, d, n=8):
        return [tuple(a[k] * (1 - u) ** 3 + b[k] * 3 * u * (1 - u) ** 2 + c[k] * 3 * u * u * (1 - u) + d[k] * u ** 3
                      for k in (0, 1)) for u in (j / n for j in range(n + 1))]

    # the flag's outer edge swells out and down to a blunt tip (a sharp one is too thin for the ink); its inner
    # edge curls back up to the stem. Its root starts a touch right of the stem's side (three points in one line
    # down that side made a sliver triangle in the end face, a crack)
    outer = bez((x1 + s * 0.03, top), (x1 + s * 0.1, top - s * 0.22), (x1 + s * 0.42, top - s * 0.3),
                (x1 + s * 0.34, top - s * 0.72))
    # it ends heading straight up the stem (its last handle right below its end), so the corner it makes with the
    # stem is a smooth fillet: a sharp inside corner pinches the ink outline there
    inner = bez((x1 + s * 0.27, top - s * 0.7), (x1 + s * 0.3, top - s * 0.45),
                (x1, top - s * 0.5), (x1, top - s * 0.36))
    outline = [(x0, s * 0.06), (x1, s * 0.06)] + inner[::-1] + outer[::-1] + [(x0, top)]
    outline = [(x * m, y) for x, y in outline]
    stem = G.prism(outline, -s * 0.06, s * 0.06, sharp=40)
    G.move(stem, (0, 0, 0), rot=(-90, 0, 0))                     # the outline's z becomes the note's y
    bm = G.join([head_, stem])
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
