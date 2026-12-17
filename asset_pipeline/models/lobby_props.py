"""The lobby's black-and-white decorations (the panda's colours, with candy accents), in the lobby's frame (lobby.py:
origin at the plaza's centre, floor top at y 0, the launch pad north at z LAUNCH_Z, players spawn at z -7.5..-6.5,
right at the foot of the piano path).

- into Lobby_Static (lobby.py build_static): cute baby panda plushies in pairs (hugging lollipops, wearing
  headphones, one chewing bamboo: pandas()); the piano path's pink plate from the spawn to the launch pad (its
  collider: one flat slab at the keys' pressed height), black speaker stacks in pairs round the rim, headphones on
  stands, and the cradles of the two standing records (music()); bamboo groves (black-and-white striped stalks, pink
  leaves) and stacked gift boxes (party())
- Lobby_PianoWhite, Lobby_PianoBlack: one piano key each, its bottom at the origin; the scene places one entity per key
  of the path (lobby_layout.py piano_keys(); src/client/lobby/piano.ts sinks and lights the keys under the feet)
- Lobby_Vinyl: one giant record lying flat (radius 3.2); the scene stands it in the cradles and floats it tilted over
  the plaza (VINYLS / VINYL_STANDS, kept in step with ../scene.py)
"""
import math
import random

from mathutils import Vector

import geo as G
import paint
from shapes import BLACK, cone_bands, heart_badge, mirror_u, on_surface, soft_sides
from lobby import LAUNCH_Z, DAIS, polar
import lobby_layout as LL

VINYL_R = 3.2
# floating records: (x, y, z, tilt degrees, yaw degrees)
VINYLS = [(-14, 13.0, 2, 25, 40), (14, 14.5, 2, 25, -40), (0, 15.0, -26, 22, 0), (-24, 17.0, -10, 28, 70),
          (26, 16.0, -14, 28, -60)]
# standing records in their cradles: (x, z, yaw); the disc's centre is VINYL_R + 0.35 above the floor
VINYL_STANDS = [(-17.5, 30.5, 150), (17.5, 30.5, -150)]

PLUSH_S = 1.3      # the plushies standing round the plaza (the launch pad's big one has its own size)
HEADPHONES = [(-10, -20), (27, -3)]
SPEAKERS = [polar(47, 33.5), polar(313, 33.5), polar(135.5, 33), polar(180, 34)]
GROVES = [(22, 14, 7), (-22.5, 13, 7), (-23, -23.5, 6)]
GIFTS = [(-10.5, 25.0), (10.5, 25.0), (-4.5, -21), (4.5, -21)]
# the piano path: from the spawn to the foot of the launch pad's steps (keys about 1 m apart): lobby_layout.py
PIANO_Z = LL.PIANO_Z
assert PIANO_Z[1] == LAUNCH_Z - DAIS[0][0] - 0.3, "lobby_layout.PIANO_Z: keep in step with the launch pad"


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
    """The panda's face at full size (scaled down by the caller), cute: droopy eye patches (their inner ends high, as
    on a real panda), big sparkly eyes, a heart nose and a ':3' mouth."""
    head = G.superellipsoid(HR[0], HR[1], HR[2], 2.3, 16, 10)
    t.add(head, "white", 0.2)
    for sx in (-1, 1):
        ear = G.sphere(1.3, 1.3, 0.75, 10, 5)
        inner = G.sphere(0.72, 0.72, 0.2, 8, 4)
        G.move(inner, (0, -0.05, -0.68))
        for bm in (ear, inner):
            G.move(bm, (sx * 2.7, 2.5, -0.35), rot=(0, sx * 12, -sx * 22))
        t.add(ear, BLACK, 0.2)
        t.add(inner, "bubble")
        # the eye patch: a flat decal hugging the head (no ink), tilted droopy
        t.add(decal(sx * 29, 1, 1.55, 1.15, -sx * 22, 22, 2), BLACK)
        # the eye: a low dome laid onto the head (its rim on the patch, following the head's curve), a flat ink edge
        # running out from its rim at the same height (no ink shell round the whole eye)
        r = 0.92
        eye = G.lathe([(r, 0.0), (r * 0.8, 0.1), (r * 0.4, 0.17), (0.0, 0.19)], 14)
        G.move(eye, (0, 0, 0), rot=(-90, 0, 0))
        G.uv_fit(eye, "z", (-r, r, -r, r, -1, 1))
        if sx < 0:
            mirror_u(eye)
        G.move(eye, (0, 0, 0), scale=(1.0, 1.12, 1.0))
        t.add(rim_band(eye, 0.12, sx * 27, 4, 0.07), "ink")
        t.add(laid_on_head(eye, sx * 27, 4, 0.07), "Eye")
        t.add(decal(sx * 52, -24, 0.62, 0.32, 0.0, 12), "bubble")
    muz = G.sphere(1.5, 0.95, 0.8, 10, 5)
    G.move(muz, (0, -1.35, -2.85))
    t.add(muz, "white", 0.12)
    # the ':3' mouth: two flat ink arcs lying on the muzzle
    for sx in (-1, 1):
        t.add(smile_arc((sx * 0.3, -1.42), 0.3, 0.13, (0, -1.35, -2.85), (1.5, 0.95, 0.8)), "ink")
    nose = soft_sides(heart_badge(0.75, 0.62, 0.2))       # (its side wall shaded smooth, its faces flat)
    G.move(nose, (0, 0, 0), rot=(-90, 0, 0))
    G.move(nose, (0, -0.95, -3.62))
    t.add(nose, BLACK)
    if phones:
        arc = [(math.cos(a) * 3.95, math.sin(a) * 3.95, 0.95) for a in (i / 20 * math.pi for i in range(21))]
        t.add(G.tube(arc, 0.36, 8, uv=1), "CandyBW", 0.2)      # a tube: its stripes follow it round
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


def decal(yaw, pitch, rx, ry, roll=0.0, n=10, rings=1, lift=0.04):
    """A flat oval patch (blush, eye patch) for the plush head, rx by ry, turned roll degrees in its plane, laid on
    the head at yaw / pitch: a fan of n triangles inside rings - 1 bands of quads, each point pushed onto the head's
    surface (the superellipsoid) and lift above it, so it hugs the face. One-sided, no ink outline."""
    bm = G.new()
    c = bm.verts.new((0, 0, 0))
    rows = [[bm.verts.new((math.cos(k / n * math.tau) * rx * q, math.sin(k / n * math.tau) * ry * q, 0))
             for k in range(n)] for q in ((i + 1) / rings for i in range(rings))]
    for k in range(n):
        bm.faces.new((c, rows[0][(k + 1) % n], rows[0][k]))
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    G.move(bm, (0, 0, 0), rot=(0, 0, roll))
    on_surface(bm, (0, 0, 0), HR, yaw, pitch, 0.0)
    lay_on_head(bm, lambda v: lift)
    G.fix(bm)
    return bm


def lay_on_head(bm, lift):
    """Push every point of bm out from the head's middle onto its surface (the superellipsoid) and lift(vertex)
    above it."""
    for v in bm.verts:
        d = v.co.normalized()
        k = sum(abs(d[i] / HR[i]) ** 2.3 for i in range(3)) ** (-1 / 2.3)
        v.co = d * (k + lift(v))


def laid_on_head(bm, yaw, pitch, lift):
    """A low -z facing part (built on z 0, standing out towards -z) laid onto the plush head at yaw / pitch: its base
    bent to follow the head's curve lift above it, every point keeping its height over the base."""
    height = {v: -v.co.z for v in bm.verts}
    for v in bm.verts:
        v.co.z = 0.0
    on_surface(bm, (0, 0, 0), HR, yaw, pitch, 0.0)
    lay_on_head(bm, lambda v: lift + height[v])
    G.fix(bm)
    return bm


def rim_band(part, width, yaw, pitch, lift):
    """The ink edge of a -z facing part built on z 0 (its rim at z 0, round the z axis), before it is laid on the
    head: a flat band running width out from its rim, laid on the head as the part will be (laid_on_head, the same
    yaw / pitch / lift), so it starts right at the part's rim, at the same height."""
    bm = G.new()
    # (the rim: its points at z 0, not its base's middle point, also at z 0)
    rim = sorted((v.co.copy() for v in part.verts if abs(v.co.z) < 1e-6 and v.co.xy.length > 1e-6),
                 key=lambda p: math.atan2(p.y, p.x))
    inner = [bm.verts.new(p) for p in rim]
    outer = [bm.verts.new(p + Vector((p.x, p.y, 0)).normalized() * width) for p in rim]
    for k in range(len(rim)):
        j = (k + 1) % len(rim)
        bm.faces.new((inner[k], inner[j], outer[j], outer[k]))
    laid_on_head(bm, yaw, pitch, lift)
    for f in bm.faces:                                    # facing out of the head (an open band: fix may turn it in)
        if f.normal.dot(f.calc_center_median()) < 0:
            f.normal_flip()
    bm.normal_update()
    return bm


def smile_arc(c, r, width, centre, radii, n=8, lift=0.03):
    """Half a ring (the lower half, a U) of radius r and width wide about c = (x, y), a flat strip facing -z, laid
    onto the front of an ellipsoid (centre, radii) lift in front of it."""
    bm = G.new()
    rows = []
    for rad in (r - width / 2, r + width / 2):
        row = []
        for k in range(n + 1):
            a = math.pi + k / n * math.pi
            x, y = c[0] + math.cos(a) * rad, c[1] + math.sin(a) * rad
            u = ((x - centre[0]) / radii[0]) ** 2 + ((y - centre[1]) / radii[1]) ** 2
            row.append(bm.verts.new((x, y, centre[2] - radii[2] * math.sqrt(max(0.0, 1 - u)) - lift)))
        rows.append(row)
    a, b = rows
    for k in range(n):
        bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    bm.normal_update()
    for f in bm.faces:                                    # face -z (towards the viewer)
        if f.normal.z > 0:
            f.normal_flip()
    bm.normal_update()
    return bm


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
    # the striped side (no caps: the stripes' wrap smeared across a cap), its top a plain pink disc
    stalk = G.lathe([(radius, 0.0), (radius, d)], 10, cap_bottom=False, cap_top=False)
    G.uv_cyl(stalk, 2, 0.9)
    top = G.lathe([(radius, d), (0.0, d)], 10)
    parts = [(stalk, "CandyBW", ink), (top, "pink", 0.0)]
    k = 1
    while k * 1.3 < d - 0.1:
        # a flat pink band round the stalk (a ring: an open sleeve a touch wider than the stalk)
        node = G.lathe([(radius + 0.012, -radius * 0.18), (radius + 0.012, radius * 0.18)], 10, cap_bottom=False,
                       cap_top=False)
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
    # the tuft: rooted a little below the stalk's top (rooted at the top, the leaves poked through its end), spread
    # evenly round it with a little jitter
    root = tuple(b[i] - (b[i] - a[i]) / d * radius * 0.9 for i in range(3))
    start = rng.uniform(0, 360)
    for i in range(leaves):
        lf = leaf(rng.uniform(0.9, 1.3) * radius * 6.0, radius * 1.4)
        G.move(lf, root, rot=(0, start + i * (360 / leaves) + rng.uniform(-15, 15), -rng.uniform(15, 40)))
        t.add(lf, ("pink", "bubble")[i % 2])        # thin and small: no ink outline


def plushie(m, x, z, yaw, prop, y0=0.0, s=1.0):
    """A chubby baby panda sitting (about 1.8 m tall to its ears), facing yaw. prop: lolli / phones / bamboo."""
    t = G.Model("_plush")
    # the body, its pole on the belly (forward, 11 degrees down), its rings drawn round it: the second ring is the
    # belly's round edge, cut into the body, the faces inside it pink (rings at 18.5 and 37 degrees from the pole,
    # the rest spread evenly on to the back)
    body = G.sphere(1, 1, 1, 14, 8)
    edge = 37.0
    for v in body.verts:
        a = math.degrees(math.acos(max(-1.0, min(1.0, v.co.y))))
        a = a * edge / 45 if a <= 45 else edge + (a - 45) * (180 - edge) / 135
        side = Vector((v.co.x, 0, v.co.z))
        side = side.normalized() * math.sin(math.radians(a)) if side.length > 1e-9 else side
        v.co = (side.x, math.cos(math.radians(a)), side.z)
    belly = [f for f in body.faces if all(v.co.y > math.cos(math.radians(edge)) - 1e-6 for v in f.verts)]
    G.move(body, (0, 0, 0), rot=(-90 - 11, 0, 0))
    G.move(body, (0, 0.5, 0), scale=(0.5, 0.52, 0.44))
    t.add(body, "white", 0.03)
    uv = body.loops.layers.uv.active
    for f in belly:
        for l in f.loops:
            l[uv].uv = paint.swatch_uv("blush")
    for sx in (-1, 1):
        # the arm and its paw in one: a tube from the shoulder, round the belly, swelling into a round paw at its end
        arm = G.round_tube([(sx * 0.36, 0.8, 0.02), (sx * 0.44, 0.62, -0.2), (sx * 0.31, 0.53, -0.36),
                            (sx * 0.26, 0.5, -0.44)], [0.17, 0.16, 0.145, 0.175], 10)
        t.add(arm, BLACK, 0.03)
        leg = G.sphere(0.2, 0.19, 0.3, 10, 6)
        G.move(leg, (sx * 0.27, 0.19, -0.3))
        t.add(leg, BLACK, 0.03)
        pad = soft_sides(heart_badge(0.2, 0.18, 0.03))      # (its side wall shaded smooth, its faces flat)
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


def pandas(m, coll):
    """The panda plushies into m, their colliders into coll."""
    pairs = []
    # greeters at the foot of the piano path, facing the spawn
    for sx, prop in ((-1, "lolli"), (1, "phones")):
        pairs.append((sx * 4.3, -6.5, face(sx * 4.3, -6.5, 0, -10), prop))
    # either side of the launch pad's steps
    for sx, prop in ((-1, "phones"), (1, "lolli")):
        pairs.append((sx * 8.5, 13.0, face(sx * 8.5, 13.0, 0, -6), prop))
    # in front of the north-east bamboo grove: one chewing a stalk
    gx, gz, _ = GROVES[0]
    for lx, prop in ((-1.0, "bamboo"), (1.0, "lolli")):
        yaw = face(gx, gz, 0, -10)
        px, pz = loc(gx, gz, yaw, lx, -3.6)
        pairs.append((px, pz, face(px, pz, 0, -10), prop))
    for px, pz, yaw, prop in pairs:
        plushie(m, px, pz, yaw, prop, s=PLUSH_S)
        coll.append(G.move(plushie_collider(PLUSH_S), (px, 0, pz)))


def plushie_collider(s):
    """A panda plushie of size s: a box round it."""
    return G.box(1.1 * s, 1.6 * s, 1.1 * s, (0, 0.8 * s, 0))


# ---------------------------------------------------------------------------------------------------------------------
# music
# ---------------------------------------------------------------------------------------------------------------------
def piano_key(m, kind, depth):
    """One piano key, its bottom at the origin: white, or black (shorter, taller)."""
    if kind == "white":
        m.add(G.box(LL.WHITE_W, LL.WHITE_H, depth, (0, LL.WHITE_H / 2, 0)), "white", 0.025)
    else:
        m.add(G.box(LL.BLACK_W, LL.BLACK_H, depth, (0, LL.BLACK_H / 2, 0)), BLACK, 0.025)


def piano(m, coll, keys=True):
    """The walk from the spawn to the foot of the launch pad's steps: a pink plate and on it (keys: in this model, as the
    library shows them; in-world each key is its own entity) black and white keys across it, the black ones on the
    west. Its collider: one flat slab at the keys' pressed height (the keys under a runner sink to it), so running on
    it is running on flat ground."""
    z0, z1 = PIANO_Z
    plate = G.box(5.9, LL.PLATE_TOP, z1 - z0 + 0.5, (0, LL.PLATE_TOP / 2, (z0 + z1) / 2))
    m.add(plate, "pink", 0.03)
    if keys:
        for kind, x, y, z, d in LL.piano_keys():
            t = G.Model("_key")
            piano_key(t, kind, d)
            for bm, mat in t.parts:
                G.move(bm, (x, y, z))
                m.parts.append((bm, mat))
    coll.append(G.box(5.9, LL.PRESSED_TOP, z1 - z0 + 0.5, (0, LL.PRESSED_TOP / 2, (z0 + z1) / 2)))


def build_piano_keys(col):
    out = []
    for name, kind, depth in (("Lobby_PianoWhite", "white", LL.white_depth()),
                              ("Lobby_PianoBlack", "black", LL.BLACK_D)):
        m = G.Model(name)
        piano_key(m, kind, depth)
        out.append(m.build(col))
    return out


def bw_cab(t, w, h, d, cones, y0):
    """A black speaker cabinet (a box with rounded edges) with white cones and pink dust caps."""
    box = G.rounded_box(w, h, d, 0.35, 1, y0)
    t.add(box, BLACK, 0.08)
    rr = min(w, h / cones) * 0.36
    for c in range(cones):
        cy = y0 + h / 2 + h * (c + 0.5 - cones / 2) / cones * 0.86     # (two cones: a little closer)
        for cone, mat in cone_bands(rr, ("white", "bubble", "white")):
            G.move(cone, (0, cy, -d / 2 - 0.08))
            t.add(cone, mat)
        rim = G.torus(rr, rr * 0.11, 16, 5)
        G.move(rim, (0, cy, -d / 2 - 0.1), rot=(90, 0, 0))
        t.add(rim, "pink")
        cap = G.sphere(rr * 0.22, rr * 0.22, rr * 0.1, 8, 4)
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
        coll.append(G.move(stack_collider(), (px, 0, pz), rot=(0, yaw - sx * 8, 0)))


def stack_collider():
    """A speaker stack (bw_stack): a box round it."""
    return G.box(2.6, 5.0, 2.2, (0, 2.5, 0))


def headphones(m, x, z, coll):
    """Giant headphones hung on a stand: a black base, a white pole, a striped band, polka cups with white cushions
    and pink hearts."""
    yaw = face(x, z, 0, -8)
    t = G.Model("_hp")
    base = G.cylinder(0.85, 0.0, 0.18, 16)
    t.add(base, BLACK, 0.05)
    pole = G.cylinder(0.11, 0.18, 3.95, 8)
    t.add(pole, "white", 0.04)
    rest = G.sphere(0.2, 0.12, 0.2, 8, 4)
    G.move(rest, (0, 3.95, 0))
    t.add(rest, "pink")
    # the band: a tube (its stripes follow it round, like a candy cane's) resting on the pole, its ends buried in
    # the middle of the cups, so it can't be seen through the cushions' holes
    yb = 2.83
    arc = [(math.cos(a) * 1.38, yb + math.sin(a) * 1.38, 0) for a in (i / 12 * math.pi for i in range(13))]
    t.add(G.tube(arc, 0.2, 8, uv=1), "CandyBW", 0.06)
    for sx in (-1, 1):
        prof = [(0.63, -0.24), (0.7, -0.12), (0.7, 0.14), (0.59, 0.24), (0.0, 0.27)]
        cup = G.lathe(prof, 16)
        G.uv_dome(cup, prof, 0.8)                     # the dots run on unbroken from the face round the side
        G.move(cup, (0, 0, 0), rot=(0, 0, -sx * 90))
        G.move(cup, (sx * 1.38, 2.75, 0))
        t.add(cup, "PolkaBlack", 0.06)
        cush = G.soft_all(G.torus(0.52, 0.14, 16, 6))   # (6 sides round: 60 degree bends, split sharp unless soft)
        G.move(cush, (0, 0, 0), rot=(0, 0, 90))
        G.move(cush, (sx * 1.1, 2.75, 0))
        t.add(cush, "white")
        heart = soft_sides(heart_badge(0.5, 0.45, 0.08))       # (its side wall shaded smooth, its faces flat)
        G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
        G.move(heart, (sx * 1.68, 2.75, 0), rot=(0, -sx * 90, 0))
        t.add(heart, "pink")
    stamp(m, t, (x, 0, z), yaw)
    c = G.cylinder(0.85, 0.0, 4.2, 8)
    G.move(c, (x, 0, z))
    coll.append(c)


def vinyl_cradle(m, x, z, yaw, coll):
    t = G.Model("_cr")
    # (a record stands in it, between the two lips) boxes with rounded edges, like the speakers
    base = G.rounded_box(4.4, 0.6, 1.5, 0.2, 1, 0.0)
    G.uv_rounded_box(base, 4.4, 0.6, 1.5, 0.2, 0.0, 1.6)      # the dots run on unbroken round its sides
    t.add(base, "PolkaPink", 0.06)
    for sx in (-1, 1):
        lip = G.rounded_box(0.7, 0.9, 0.9, 0.2, 1, 0.3)
        G.move(lip, (sx * 1.6, 0, 0))
        t.add(lip, "pink", 0.05)
    stamp(m, t, (x, 0, z), yaw)
    c = G.box(6.4, 7.0, 1.0, (0, 3.5, 0))
    G.move(c, (x, 0, z), rot=(0, yaw, 0))
    coll.append(c)


def music(m, coll):
    """The piano path's plate, the speakers, headphones and record cradles into m, their colliders into coll."""
    piano(m, coll, keys=False)
    for x, z in SPEAKERS:
        speaker_pair(m, x, z, coll)
    for x, z in HEADPHONES:
        headphones(m, x, z, coll)
    for x, z, yaw in VINYL_STANDS:
        vinyl_cradle(m, x, z, yaw, coll)


def vinyl_disc(m):
    disc = G.cylinder(VINYL_R, -0.06, 0.06, 32)
    G.uv_fit(disc, "y")
    m.add(disc, "Vinyl", 0.05)


def vinyl_collider():
    """A floating record: a thin 8-sided disc."""
    return G.cylinder(VINYL_R, -0.06, 0.06, 8)


def build_vinyl(col):
    m = G.Model("Lobby_Vinyl")
    vinyl_disc(m)
    obj = m.build(col)
    G.collider("Lobby_Vinyl", vinyl_collider(), obj, col)
    return obj


# ---------------------------------------------------------------------------------------------------------------------
# party
# ---------------------------------------------------------------------------------------------------------------------
GIFT_MATS = ["CheckerBW", "HeartsBW", "PolkaBW", BLACK]


def gift(t, w, h, d, y0, mat, yaw, bow=True):
    """A gift box with a pink ribbon cross and (optionally) a bow of four flat hearts round a knot, turned yaw about
    the stack's axis."""
    parts = []
    b = G.box(w, h, d, (0, y0 + h / 2, 0))
    G.uv_box(b, 1.6)
    parts.append((b, mat, 0.05))
    rw = min(w, d) * 0.16
    parts.append((G.box(w + 0.03, h + 0.03, rw, (0, y0 + h / 2, 0)), "pink", 0.0))
    parts.append((G.box(rw, h + 0.03, d + 0.03, (0, y0 + h / 2, 0)), "pink", 0.0))
    if bow:
        k = min(w, d) / 1.5
        top = y0 + h
        # a big pair leaning out along x and a smaller pair across it, more upright; each heart's tip a little out
        # from the centre, so the pairs don't cut into each other
        for size, turn, lean, out in ((0.8, 0, 42, 0.07), (0.6, 90, 28, 0.06)):
            for sx in (-1, 1):
                hb = soft_sides(heart_badge(size * k, size * 0.92 * k, 0.07 * k))   # (its side wall shaded smooth)
                G.move(hb, (0, 0, 0), rot=(-90, 0, 0))                  # standing, its tip down
                G.move(hb, (0, size * 0.4 * k, 0))                     # its tip on the origin
                G.move(hb, (sx * out * k, 0, 0), rot=(0, 0, -sx * lean))
                G.move(hb, (0, top + 0.03 * k, 0), rot=(0, turn, 0))
                parts.append((hb, "pink", 0.02))
        # the knot: a low dome sitting on the lid (half a ball: its lower half was inside the box)
        knot = G.lathe([(0.14 * k, 0.0), (0.12 * k, 0.07 * k), (0.07 * k, 0.12 * k), (0.0, 0.14 * k)], 8,
                       cap_bottom=False)
        G.move(knot, (0, top, 0))
        parts.append((knot, "pink", 0.03))
    for bm, mt, ink in parts:
        G.move(bm, (0, 0, 0), rot=(0, yaw, 0))
        t.add(bm, mt, ink)


def gift_stack(m, x, z, rng, coll, sizes):
    t = G.Model("_gift")
    y = 0.0
    mats = list(GIFT_MATS)
    rng.shuffle(mats)
    for i, (w, h) in enumerate(sizes):
        gift(t, w, h, w * rng.uniform(0.85, 1.0), y, mats[i % 4], rng.uniform(-30, 30), bow=(i == len(sizes) - 1))
        y += h
    stamp(m, t, (x, 0, z))
    coll.append(G.move(gift_stack_collider(sizes[0][0], y), (x, 0, z)))


def gift_stack_collider(w, h):
    """A stack of gifts h tall, its bottom one w wide: a box as wide as that, all the way up."""
    return G.box(w, h, w, (0, h / 2, 0))


def bamboo_stalk(t, x, z, h, lean, rad, rng):
    """One striped bamboo stalk h tall from (x, z), leaning by lean at its top, a tuft of leaves at the top and three
    more leaves on the way up."""
    bamboo_bits(t, (x, 0, z), (x + lean[0], h, z + lean[1]), rad, 4, rng, 0.04)
    for j in range(3):
        u = rng.uniform(0.55, 0.8)
        p = (x + lean[0] * u, h * u, z + lean[1] * u)
        lf = leaf(rng.uniform(1.2, 1.6), 0.32)
        G.move(lf, p, rot=(0, rng.uniform(0, 360), -rng.uniform(15, 40)))
        t.add(lf, ("pink", "bubble")[j % 2], 0.02)


def stalk_collider(h, rad):
    """A bamboo stalk h tall, rad thick: upright (its lean left out)."""
    return G.cylinder(rad, 0.0, h, 6)


def party(m, coll):
    """The bamboo groves and the gift stacks into m, their colliders into coll."""
    rng = random.Random(77)
    # bamboo groves
    for gx, gz, n in GROVES:
        t = G.Model("_grove")
        for i in range(n):
            a = rng.uniform(0, math.tau)
            r = 0.0 if i == 0 else rng.uniform(1.2, 2.8)
            x, z = gx + math.sin(a) * r, gz + math.cos(a) * r
            h = rng.uniform(5.0, 9.0)
            lean = (math.sin(a) * r * 0.25 + rng.uniform(-0.3, 0.3), math.cos(a) * r * 0.25 + rng.uniform(-0.3, 0.3))
            rad = rng.uniform(0.2, 0.28)
            bamboo_stalk(t, x, z, h, lean, rad, rng)
            coll.append(G.move(stalk_collider(h, rad), (x, 0, z)))
        stamp(m, t)
    # gift boxes: stacks either side behind the launch pad and behind the spawn
    for x, z in GIFTS:
        gift_stack(m, x, z, rng, coll, [(2.2, 1.6), (1.6, 1.2), (1.0, 0.85)][:3 if z > 0 else 2])


def build_all(col):
    return [build_vinyl(col)] + build_piano_keys(col)
