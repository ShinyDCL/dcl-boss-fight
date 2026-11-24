"""The lobby's black-and-white decorations (the panda's colours, with candy accents), in the lobby's frame (lobby.py:
origin at the plaza's centre, floor top at y 0, the altar north at z ALTAR_Z, players spawn at z -16..-13).

- Lobby_Pandas: baby panda plushies in pairs (hugging lollipops, wearing headphones, one chewing bamboo) with a
  scowl, and the panda sofas of the two cafe corners by the boards (avatar-sized: the seat is 0.5 m up), three
  round each gift-box table, two small plushies sitting on the west one
- Lobby_Music: the piano-key path from the spawn to the altar, black speaker stacks in pairs round the rim,
  headphones on stands, and the cradles of the two standing records
- Lobby_Party: bamboo groves (black-and-white striped stalks, pink leaves) and stacked gift boxes (the cafes' tables
  too)
- Lobby_Vinyl: one giant record lying flat (radius 3.2); the scene stands it in the cradles and floats it tilted over
  the plaza (VINYLS / VINYL_STANDS, kept in step with ../scene.py)
"""
import math
import random

import geo as G
from shapes import BLACK, mirror_u, on_surface
from lobby import ALTAR_Z, DAIS, polar

VINYL_R = 3.2
# floating records: (x, y, z, tilt degrees, yaw degrees)
VINYLS = [(-14, 13.0, 2, 25, 40), (14, 14.5, 2, 25, -40), (0, 15.0, -26, 22, 0), (-24, 17.0, -10, 28, 70),
          (26, 16.0, -14, 28, -60)]
# standing records in their cradles: (x, z, yaw); the disc's centre is VINYL_R + 0.35 above the floor
VINYL_STANDS = [(-17.5, 30.5, 150), (17.5, 30.5, -150)]

CAFES = [(-17.5, -8.5), (17.5, -8.5)]
HEADPHONES = [(-10, -20), (27, -3)]
SPEAKERS = [polar(47, 33.5), polar(313, 33.5), polar(135.5, 33), polar(180, 34)]
GROVES = [(22, 14, 7), (-22.5, 13, 7), (-23, -23.5, 6)]
GIFTS = [(-10.5, 25.0), (10.5, 25.0), (-4.5, -21), (4.5, -21)]
# the piano path: from the spawn to the foot of the altar's steps (keys about 1 m apart)
PIANO_Z = (-12.0, ALTAR_Z - DAIS[0][0] - 0.3)
# the cafe sofas: avatar-sized (a 0.5 m seat), three round each table, their open side towards the path
SOFA_K = 0.55


def face(x, z, tx, tz):
    """The yaw (degrees, as G.move takes it) that turns a part's front (-z) at (x, z) towards (tx, tz)."""
    return math.degrees(math.atan2(-(tx - x), -(tz - z)))


def loc(x, z, yaw, lx, lz):
    """A point given in the frame of a part at (x, z) turned by yaw (its front is local -z)."""
    a = math.radians(yaw)
    return x + lx * math.cos(a) + lz * math.sin(a), z - lx * math.sin(a) + lz * math.cos(a)


def stamp(m, t, pos=(0, 0, 0), yaw=0.0, scale=1.0):
    """Move a temporary model's parts (built about the origin, facing -z) into m."""
    for bm, mat in t.parts:
        G.move(bm, pos, rot=(0, yaw, 0), scale=scale)
        m.parts.append((bm, mat))
    t.parts = []


# ---------------------------------------------------------------------------------------------------------------------
# baby panda plushies
# ---------------------------------------------------------------------------------------------------------------------
HR = (3.75, 3.2, 3.3)      # the head's radii, at full size: the plushie wears it scaled down by HEAD_K
HEAD_K = 0.147


def plush_head(t, phones):
    """The panda's face at full size (scaled down by the caller): scowling eye patches, heart eyes, horns, nose, ':3'
    mouth and fang."""
    head = G.superellipsoid(HR[0], HR[1], HR[2], 2.3, 20, 12)
    t.add(head, "white", 0.2)
    for sx in (-1, 1):
        ear = G.sphere(1.3, 1.3, 0.75, 12, 6)
        inner = G.sphere(0.72, 0.72, 0.2, 10, 5)
        G.move(inner, (0, -0.05, -0.68))
        for bm in (ear, inner):
            G.move(bm, (sx * 2.7, 2.5, -0.35), rot=(0, sx * 12, -sx * 22))
        t.add(ear, BLACK, 0.2)
        t.add(inner, "bubble")
        pts = [(sx * (1.15 + 0.55 * u + 0.25 * u * u), 2.7 + 1.55 * u, -0.9 - 0.25 * u + 0.55 * u * u) for u in (i / 6 for i in range(7))]
        horn = G.tube(pts, [0.42 * (1 - i / 6) + 0.05 for i in range(7)], 8)
        t.add(horn, "berry", 0.14)
        patch = G.sphere(1.38, 1.05, 0.6, 12, 6)
        G.move(patch, (0, 0, 0), rot=(0, 0, sx * 22))
        on_surface(patch, (0, 0, 0), HR, sx * 27, 4, -0.34)
        t.add(patch, BLACK, 0.12)
        r = 0.92
        eye = G.lathe([(r, 0.0), (r * 0.8, 0.1), (r * 0.4, 0.17), (0.0, 0.19)], 20)
        G.move(eye, (0, 0, 0), rot=(-90, 0, 0))
        G.uv_fit(eye, "z", (-r, r, -r, r, -1, 1))
        if sx < 0:
            mirror_u(eye)
        G.move(eye, (0, 0, 0), scale=(1.0, 1.12, 1.0))
        on_surface(eye, (0, 0, 0), HR, sx * 27, 4, 0.2)
        t.add(eye, "Eye", 0.12)
        bl = G.sphere(0.62, 0.32, 0.1, 10, 5)
        on_surface(bl, (0, 0, 0), HR, sx * 52, -24, 0.08)
        t.add(bl, "bubble")
        arc = G.torus(0.3, 0.075, 10, 4, math.pi, math.pi)
        G.move(arc, (0, 0, 0), rot=(-90, 0, 0))
        G.move(arc, (sx * 0.3, -1.42 + (0.05 if sx > 0 else 0.0), -3.6))
        t.add(arc, "ink")
    muz = G.sphere(1.5, 0.95, 0.8, 12, 6)
    G.move(muz, (0, -1.35, -2.85))
    t.add(muz, "white", 0.12)
    nose = G.puffy(G.heart_outline(0.75, 0.62), 0.16, res=0.12)
    G.move(nose, (0, 0, 0), rot=(-90, 0, 0))
    G.move(nose, (0, -0.95, -3.62))
    t.add(nose, BLACK, 0.06)
    fang = G.prism([(-0.2, 0.0), (0.2, 0.0), (0.0, -0.5)], -0.08, 0.08)
    G.move(fang, (0, 0, 0), rot=(-90, 0, 0))
    G.move(fang, (0.45, -1.62, -3.6))
    t.add(fang, "white", 0.06)
    if phones:
        band = G.torus(3.95, 0.36, 24, 6, math.pi)
        G.move(band, (0, 0, 0), rot=(-90, 0, 0))
        G.uv_cyl(band, 6, 1)
        G.move(band, (0, 0, 0.95))
        t.add(band, "CandyBW", 0.2)
        for sx in (-1, 1):
            cup = G.lathe([(1.35, -0.5), (1.5, -0.25), (1.5, 0.3), (1.25, 0.5), (0.0, 0.58)], 16)
            G.move(cup, (0, 0, 0), rot=(0, 0, -sx * 90))
            G.uv_box(cup, 1.6)
            G.move(cup, (sx * 3.85, -0.1, 0.7))
            t.add(cup, "PolkaBlack", 0.2)
            ring = G.torus(1.42, 0.2, 16, 5)
            G.move(ring, (0, 0, 0), rot=(0, 0, 90))
            G.move(ring, (sx * 3.45, -0.1, 0.7))
            t.add(ring, "pink")


def leaf(length, width):
    """A pointed lens-shaped leaf lying flat, from the origin along +x."""
    n = 6
    up = [(length * i / n, width * math.sin(math.pi * i / n)) for i in range(n + 1)]
    lo = [(length * i / n, -width * math.sin(math.pi * i / n)) for i in range(n - 1, 0, -1)]
    return G.prism(up + lo, -0.02, 0.02)


def bamboo_bits(t, a, b, radius, leaves, rng, ink=0.03):
    """A straight striped bamboo stalk from a to b with pink nodes and a tuft of pink leaves at b."""
    ax, ay, az = a
    bx, by, bz = b
    d = math.dist(a, b)
    stalk = G.cylinder(radius, 0.0, d, 10)
    G.uv_cyl(stalk, 2, 0.9)
    parts = [(stalk, "CandyBW", ink)]
    k = 1
    while k * 1.3 < d - 0.1:
        node = G.torus(radius + 0.01, radius * 0.22, 10, 4)
        G.move(node, (0, k * 1.3, 0))
        parts.append((node, "pink", 0.0))
        k += 1
    # stand the stalk along a -> b
    dx, dy, dz = bx - ax, by - ay, bz - az
    pitch = math.degrees(math.acos(max(-1.0, min(1.0, dy / d))))
    yaw = math.degrees(math.atan2(dx, dz))
    for bm, mat, w in parts:
        G.move(bm, (0, 0, 0), rot=(pitch, yaw, 0))
        G.move(bm, a)
        t.add(bm, mat, w)
    for i in range(leaves):
        lf = leaf(rng.uniform(0.9, 1.3) * radius * 6.0, radius * 1.4)
        G.move(lf, b, rot=(0, rng.uniform(0, 360) + i * (360 / leaves), -rng.uniform(15, 40)))
        t.add(lf, ("pink", "bubble")[i % 2], 0.02)


def plushie(m, x, z, yaw, prop, y0=0.0, s=1.0):
    """A chubby baby panda sitting (about 1.8 m tall to its ears), facing yaw. prop: lolli / phones / bamboo."""
    t = G.Model("_plush")
    body = G.sphere(0.5, 0.52, 0.44, 18, 10)
    G.move(body, (0, 0.5, 0))
    t.add(body, "white", 0.03)
    belly = G.sphere(0.3, 0.3, 0.1, 14, 6)
    G.move(belly, (0, 0.42, -0.4))
    t.add(belly, "blush")
    for sx in (-1, 1):
        arm = G.tube([(sx * 0.36, 0.8, 0.02), (sx * 0.44, 0.62, -0.2), (sx * 0.27, 0.5, -0.42)], [0.17, 0.16, 0.15], 10)
        t.add(arm, BLACK, 0.03)
        paw = G.sphere(0.16, 0.15, 0.15, 10, 6)
        G.move(paw, (sx * 0.25, 0.5, -0.45))
        t.add(paw, BLACK, 0.03)
        leg = G.sphere(0.2, 0.19, 0.3, 10, 6)
        G.move(leg, (sx * 0.27, 0.19, -0.3))
        t.add(leg, BLACK, 0.03)
        pad = G.puffy(G.heart_outline(0.2, 0.18), 0.02, res=0.04)
        G.move(pad, (0, 0, 0), rot=(-90, 0, 0))
        G.move(pad, (sx * 0.27, 0.2, -0.6))
        t.add(pad, "bubble")
    h = G.Model("_head")
    plush_head(h, prop == "phones")
    stamp(t, h, (0, 1.22, -0.02), 0.0, HEAD_K)
    rng = random.Random(int(x * 7 + z * 13))
    if prop == "lolli":
        stick = G.tube([(0.3, 0.42, -0.5), (0.8, 1.2, -0.4)], 0.035, 6)
        t.add(stick, "white", 0.02)
        disc = G.cylinder(0.3, -0.05, 0.05, 20)
        G.move(disc, (0, 0, 0), rot=(90, 0, 0))
        G.uv_fit(disc, "z")
        G.move(disc, (0.9, 1.42, -0.38), rot=(0, -15, 0))
        t.add(disc, "Swirl", 0.025)
    elif prop == "bamboo":
        bamboo_bits(t, (0.38, 0.05, -0.66), (-0.08, 1.03, -0.6), 0.06, 4, rng, 0.02)
    stamp(m, t, (x, y0, z), yaw, s)


def sofa(t):
    """A panda sofa about the origin, its seat facing -z (3.9 m wide with its arms, back 1.9 m tall, unscaled)."""
    base = G.superellipsoid(1.7, 0.24, 0.66, 4, 24, 8)
    G.move(base, (0, 0.34, 0))
    t.add(base, BLACK, 0.04)
    for sx in (-1, 1):
        for sz in (-1, 1):
            foot = G.sphere(0.13, 0.1, 0.13, 10, 6)
            G.move(foot, (sx * 1.45, 0.1, sz * 0.45))
            t.add(foot, "pink")
        # a seat cushion with a heart button
        cush = G.superellipsoid(0.8, 0.17, 0.56, 3, 20, 8)
        G.move(cush, (sx * 0.82, 0.74, -0.06))
        t.add(cush, "white", 0.03)
        btn = G.puffy(G.heart_outline(0.2, 0.18), 0.03, res=0.04)
        G.move(btn, (0, 0, 0), rot=(0, 180, 0))
        G.move(btn, (sx * 0.82, 0.92, -0.06))
        t.add(btn, "pink")
        # a rolled arm ending in a paw: a pink heart pad and three toe beans
        arm = G.superellipsoid(0.29, 0.34, 0.66, 3, 16, 8)
        G.move(arm, (sx * 1.68, 0.78, 0.0))
        t.add(arm, BLACK, 0.04)
        pad = G.puffy(G.heart_outline(0.3, 0.27), 0.04, res=0.05)
        G.move(pad, (0, 0, 0), rot=(-90, 0, 0))
        G.move(pad, (sx * 1.68, 0.74, -0.67))
        t.add(pad, "bubble")
        for k in (-1, 0, 1):
            bean = G.sphere(0.07, 0.07, 0.03, 8, 4)
            G.move(bean, (sx * 1.68 + k * 0.12, 0.98 - abs(k) * 0.04, -0.66))
            t.add(bean, "bubble")
        # round ears on the back's top corners
        ear = G.sphere(0.34, 0.34, 0.16, 14, 7)
        G.move(ear, (sx * 1.1, 1.82, 0.47))
        t.add(ear, BLACK, 0.04)
        inner = G.sphere(0.18, 0.18, 0.05, 10, 5)
        G.move(inner, (sx * 1.1, 1.8, 0.32))
        t.add(inner, "bubble")
        # the face: scowling eye patches with pink heart eyes, blush
        patch = G.sphere(0.32, 0.22, 0.06, 14, 6)
        G.move(patch, (0, 0, 0), rot=(0, 0, -sx * 25))
        G.move(patch, (sx * 0.45, 1.32, 0.23))
        t.add(patch, BLACK)
        eye = G.puffy(G.heart_outline(0.2, 0.18), 0.03, res=0.04)
        G.move(eye, (0, 0, 0), rot=(-90, 0, 0))
        G.move(eye, (sx * 0.47, 1.31, 0.17))
        t.add(eye, "pink")
        blush = G.sphere(0.16, 0.08, 0.03, 10, 4)
        G.move(blush, (sx * 0.78, 1.08, 0.22))
        t.add(blush, "bubble")
    back = G.superellipsoid(1.58, 0.62, 0.22, 3, 24, 10)
    G.move(back, (0, 1.2, 0.47))
    t.add(back, "white", 0.04)
    nose = G.puffy(G.heart_outline(0.24, 0.2), 0.04, res=0.05)
    G.move(nose, (0, 0, 0), rot=(-90, 0, 0))
    G.move(nose, (0, 1.12, 0.2))
    t.add(nose, BLACK)


def build_pandas(col):
    m = G.Model("Lobby_Pandas")
    coll = []
    pairs = []
    # greeters at the foot of the piano path, facing the spawn
    for sx, prop in ((-1, "lolli"), (1, "phones")):
        pairs.append((sx * 4.3, -12.5, face(sx * 4.3, -12.5, 0, -16), prop))
    # either side of the altar's steps
    for sx, prop in ((-1, "phones"), (1, "lolli")):
        pairs.append((sx * 8.5, 13.0, face(sx * 8.5, 13.0, 0, -6), prop))
    # in front of the north-east bamboo grove: one chewing a stalk
    gx, gz, _ = GROVES[0]
    for lx, prop in ((-1.0, "bamboo"), (1.0, "lolli")):
        yaw = face(gx, gz, 0, -10)
        px, pz = loc(gx, gz, yaw, lx, -3.6)
        pairs.append((px, pz, face(px, pz, 0, -10), prop))
    for px, pz, yaw, prop in pairs:
        plushie(m, px, pz, yaw, prop)
        coll.append(G.box(1.1, 1.6, 1.1, (px, 0.8, pz)))
    # the cafe corners: three sofas round a gift-box table, open towards the path; two small plushies sit on the
    # west cafe's back sofa
    for ci, (cx, cz) in enumerate(CAFES):
        out = 1 if cx > 0 else -1
        for k, (lx, lz) in enumerate(((out * 1.55, 0.0), (0.0, 1.55), (0.0, -1.55))):
            x, z = cx + lx, cz + lz
            yaw = face(x, z, cx, cz)
            t = G.Model("_sofa")
            sofa(t)
            stamp(m, t, (x, 0, z), yaw, SOFA_K)
            for bm in (G.box(3.9 * SOFA_K, 1.0 * SOFA_K, 1.4 * SOFA_K, (0, 0.5 * SOFA_K, 0)),
                       G.box(3.4 * SOFA_K, 1.9 * SOFA_K, 0.5 * SOFA_K, (0, 0.95 * SOFA_K, 0.47 * SOFA_K))):
                G.move(bm, (x, 0, z), rot=(0, yaw, 0))
                coll.append(bm)
            if ci == 0 and k == 0:
                for side, prop in ((-1, "lolli"), (1, "phones")):
                    px, pz = loc(x, z, yaw, side * 0.82 * SOFA_K, -0.1 * SOFA_K)
                    plushie(m, px, pz, yaw, prop, y0=0.86 * SOFA_K, s=0.5)
    obj = m.build(col)
    G.collider("Lobby_Pandas", G.join(coll), obj, col)
    return obj


# ---------------------------------------------------------------------------------------------------------------------
# music
# ---------------------------------------------------------------------------------------------------------------------
def piano(m, coll):
    """Black and white keys across the walk from the spawn to the foot of the altar's steps, on a pink plate; the
    black keys on the west."""
    z0, z1 = PIANO_Z
    n = round(z1 - z0)
    pitch = (z1 - z0) / n
    plate = G.box(5.9, 0.05, z1 - z0 + 0.5, (0, 0.025, (z0 + z1) / 2))
    m.add(plate, "pink", 0.03)
    for k in range(n):
        zc = z0 + (k + 0.5) * pitch
        key = G.box(5.3, 0.08, pitch - 0.08, (0, 0.09, zc))
        m.add(key, "white", 0.025)
    for k in range(n - 1):
        if k % 7 not in (0, 1, 3, 4, 5):
            continue
        zb = z0 + (k + 1) * pitch
        key = G.box(3.0, 0.14, 0.56, (-1.15, 0.2, zb))
        m.add(key, BLACK, 0.025)
        coll.append(G.box(3.0, 0.14, 0.56, (-1.15, 0.2, zb)))
    coll.append(G.box(5.9, 0.13, z1 - z0 + 0.5, (0, 0.065, (z0 + z1) / 2)))


def bw_cab(t, w, h, d, cones, y0):
    """A black speaker cabinet with white cones and pink dust caps."""
    box = G.superellipsoid(w / 2, h / 2, d / 2, 6, 16, 8)
    G.move(box, (0, y0 + h / 2, 0))
    t.add(box, BLACK, 0.08)
    rr = min(w, h / cones) * 0.36
    for c in range(cones):
        cy = y0 + h * (c + 0.5) / cones
        cone = G.lathe([(rr, 0.0), (rr * 0.6, 0.12), (rr * 0.25, 0.05), (0.0, 0.12)], 20)
        G.move(cone, (0, 0, 0), rot=(-90, 0, 0))
        G.move(cone, (0, cy, -d / 2 - 0.08))
        t.add(cone, "white")
        rim = G.torus(rr, rr * 0.11, 20, 5)
        G.move(rim, (0, cy, -d / 2 - 0.1), rot=(90, 0, 0))
        t.add(rim, "white")
        cap = G.sphere(rr * 0.22, rr * 0.22, rr * 0.1, 10, 5)
        G.move(cap, (0, cy, -d / 2 - 0.2))
        t.add(cap, "pink")


def bw_stack(t):
    """One black speaker stack about the origin, cones facing -z: a two-cone cabinet under a one-cone one."""
    bw_cab(t, 2.6, 3.0, 2.2, 2, 0.0)
    bw_cab(t, 2.1, 2.0, 1.9, 1, 3.0)


def speaker_pair(m, x, z, coll):
    yaw = face(x, z, 0, 0)
    for sx in (-1, 1):
        t = G.Model("_spk")
        bw_stack(t)
        px, pz = loc(x, z, yaw, sx * 1.6, 0)
        stamp(m, t, (px, 0, pz), yaw - sx * 8)
        c = G.box(2.6, 5.0, 2.2, (0, 2.5, 0))
        G.move(c, (px, 0, pz), rot=(0, yaw - sx * 8, 0))
        coll.append(c)


def headphones(m, x, z, coll):
    """Giant headphones hung on a stand: a black base, a white pole, a striped band, polka cups with white cushions
    and pink hearts."""
    yaw = face(x, z, 0, -8)
    t = G.Model("_hp")
    base = G.cylinder(0.85, 0.0, 0.18, 24)
    t.add(base, BLACK, 0.05)
    pole = G.cylinder(0.11, 0.18, 3.95, 10)
    t.add(pole, "white", 0.04)
    rest = G.sphere(0.2, 0.12, 0.2, 10, 6)
    G.move(rest, (0, 3.95, 0))
    t.add(rest, "pink")
    band = G.torus(1.25, 0.2, 24, 8, math.pi)
    G.move(band, (0, 0, 0), rot=(-90, 0, 0))
    G.uv_cyl(band, 6, 1)
    G.move(band, (0, 2.95, 0))
    t.add(band, "CandyBW", 0.06)
    for sx in (-1, 1):
        cup = G.lathe([(0.63, -0.24), (0.7, -0.12), (0.7, 0.14), (0.59, 0.24), (0.0, 0.27)], 20)
        G.move(cup, (0, 0, 0), rot=(0, 0, -sx * 90))
        G.uv_box(cup, 0.8)
        G.move(cup, (sx * 1.38, 2.75, 0))
        t.add(cup, "PolkaBlack", 0.06)
        cush = G.torus(0.52, 0.14, 16, 5)
        G.move(cush, (0, 0, 0), rot=(0, 0, 90))
        G.move(cush, (sx * 1.1, 2.75, 0))
        t.add(cush, "white")
        heart = G.puffy(G.heart_outline(0.5, 0.45), 0.06, res=0.08)
        G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
        G.move(heart, (sx * 1.68, 2.75, 0), rot=(0, -sx * 90, 0))
        t.add(heart, "pink", 0.02)
    stamp(m, t, (x, 0, z), yaw)
    c = G.cylinder(0.85, 0.0, 4.2, 8)
    G.move(c, (x, 0, z))
    coll.append(c)


def vinyl_cradle(m, x, z, yaw, coll):
    t = G.Model("_cr")
    base = G.superellipsoid(2.2, 0.3, 0.75, 4, 16, 6)
    G.move(base, (0, 0.3, 0))
    t.add(base, "PolkaPink", 0.06)
    for sx in (-1, 1):
        lip = G.superellipsoid(0.35, 0.45, 0.45, 3, 10, 6)
        G.move(lip, (sx * 1.6, 0.75, 0))
        t.add(lip, "pink", 0.05)
    stamp(m, t, (x, 0, z), yaw)
    c = G.box(6.4, 7.0, 1.0, (0, 3.5, 0))
    G.move(c, (x, 0, z), rot=(0, yaw, 0))
    coll.append(c)


def build_music(col):
    m = G.Model("Lobby_Music")
    coll = []
    piano(m, coll)
    for x, z in SPEAKERS:
        speaker_pair(m, x, z, coll)
    for x, z in HEADPHONES:
        headphones(m, x, z, coll)
    for x, z, yaw in VINYL_STANDS:
        vinyl_cradle(m, x, z, yaw, coll)
    obj = m.build(col)
    G.collider("Lobby_Music", G.join(coll), obj, col)
    return obj


def vinyl_disc(m):
    disc = G.cylinder(VINYL_R, -0.06, 0.06, 64)
    G.uv_fit(disc, "y")
    m.add(disc, "Vinyl", 0.05)


def build_vinyl(col):
    m = G.Model("Lobby_Vinyl")
    vinyl_disc(m)
    obj = m.build(col, smooth=False)
    G.collider("Lobby_Vinyl", G.cylinder(VINYL_R, -0.06, 0.06, 16), obj, col)
    return obj


# ---------------------------------------------------------------------------------------------------------------------
# party
# ---------------------------------------------------------------------------------------------------------------------
def gift(t, w, h, d, y0, mat, yaw, bow=True):
    """A gift box with a pink ribbon cross and (optionally) a bow, turned yaw about the stack's axis."""
    parts = []
    b = G.box(w, h, d, (0, y0 + h / 2, 0))
    G.uv_box(b, 1.6 if mat != "StripesBW" else 1.2)
    parts.append((b, mat, 0.05))
    rw = min(w, d) * 0.16
    parts.append((G.box(w + 0.03, h + 0.03, rw, (0, y0 + h / 2, 0)), "pink", 0.0))
    parts.append((G.box(rw, h + 0.03, d + 0.03, (0, y0 + h / 2, 0)), "pink", 0.0))
    if bow:
        k = min(w, d) / 1.5
        for sx in (-1, 1):
            loop = G.torus(0.24 * k, 0.07 * k, 14, 5)
            G.move(loop, (0, 0, 0), rot=(90, 0, 0))
            G.move(loop, (sx * 0.2 * k, y0 + h + 0.17 * k, 0), rot=(0, 0, -sx * 35))
            parts.append((loop, "pink", 0.03))
        knot = G.sphere(0.11 * k, 0.1 * k, 0.11 * k, 10, 6)
        G.move(knot, (0, y0 + h + 0.06 * k, 0))
        parts.append((knot, "pink", 0.03))
    for bm, mt, ink in parts:
        G.move(bm, (0, 0, 0), rot=(0, yaw, 0))
        t.add(bm, mt, ink)


def gift_stack(m, x, z, rng, coll, sizes):
    t = G.Model("_gift")
    y = 0.0
    mats = ["CheckerBW", "StripesBW", "PolkaBW", BLACK]
    rng.shuffle(mats)
    for i, (w, h) in enumerate(sizes):
        gift(t, w, h, w * rng.uniform(0.85, 1.0), y, mats[i % 4], rng.uniform(-30, 30), bow=(i == len(sizes) - 1))
        y += h
    stamp(m, t, (x, 0, z))
    c = G.box(sizes[0][0], y, sizes[0][0], (x, y / 2, z))
    coll.append(c)


def bamboo_stalk(t, x, z, h, lean, rad, rng):
    """One striped bamboo stalk h tall from (x, z), leaning by lean at its top, a tuft of leaves at the top and three
    more leaves on the way up."""
    bamboo_bits(t, (x, 0, z), (x + lean[0], h, z + lean[1]), rad, 6, rng, 0.04)
    for j in range(3):
        u = rng.uniform(0.55, 0.8)
        p = (x + lean[0] * u, h * u, z + lean[1] * u)
        lf = leaf(rng.uniform(1.2, 1.6), 0.32)
        G.move(lf, p, rot=(0, rng.uniform(0, 360), -rng.uniform(15, 40)))
        t.add(lf, ("pink", "bubble")[j % 2], 0.02)


def build_party(col):
    rng = random.Random(77)
    m = G.Model("Lobby_Party")
    coll = []
    # bamboo groves
    for gx, gz, n in GROVES:
        t = G.Model("_grove")
        for i in range(n):
            a = rng.uniform(0, math.tau)
            r = 0.0 if i == 0 else rng.uniform(0.8, 2.0)
            x, z = gx + math.sin(a) * r, gz + math.cos(a) * r
            h = rng.uniform(5.0, 9.0)
            lean = (math.sin(a) * r * 0.25 + rng.uniform(-0.3, 0.3), math.cos(a) * r * 0.25 + rng.uniform(-0.3, 0.3))
            rad = rng.uniform(0.2, 0.28)
            bamboo_stalk(t, x, z, h, lean, rad, rng)
            c = G.cylinder(rad, 0.0, h, 6)
            G.move(c, (x, 0, z))
            coll.append(c)
        stamp(m, t)
    # gift boxes: stacks either side behind the altar and behind the spawn, single boxes as the cafes' tables
    for x, z in GIFTS:
        gift_stack(m, x, z, rng, coll, [(2.2, 1.6), (1.6, 1.2), (1.0, 0.85)][:3 if z > 0 else 2])
    for x, z in CAFES:
        gift_stack(m, x, z, rng, coll, [(1.15, 0.75)])
    obj = m.build(col)
    G.collider("Lobby_Party", G.join(coll), obj, col)
    return obj


def build_all(col):
    return [build_pandas(col), build_music(col), build_party(col), build_vinyl(col)]
