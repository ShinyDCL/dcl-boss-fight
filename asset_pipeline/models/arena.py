"""The arena: a giant keyboard as the dance floor - a 76.8 x 57.6 m grid of dark slate keycaps with white letters
(QWERTY rows over and over) in a dark case, floating over a candy cloud sea, ringed by speaker towers, light trusses
and floating inflatables. All in the arena's frame: origin at the floor's centre, the keys' tops at y 0. Only the
static set for now: what stands in the arena all the time.

- Arena_Wedge: one block of 12 x 12 keys on its plate, about its centre. The floor is twelve of it (4 across west to
  east, 3 deep south to north; block k = row * 4 + column, block_centre(k)), each placed as its own entity (so a
  block can later be moved on its own); the letters repeat every block, so every block is the same model
- Arena_Floor: the keyboard's case round the keys (the rim, south by the bridge) and the tray under them
- Arena_Backstage: the little lounge off the south rim (its own frame: local +z runs over its bridge onto the floor;
  the exit arch at z 4.25, EXIT in 3D letters on top, is the way back to the lobby)
- Arena_Pad: a jump pad, a round key with an up icon on a glowing ring (src/client/arena.ts throws a player standing on it up); placed
  at arena_layout.PADS
- Arena_KeyLit: one floor key a hair larger all round, its top the whole image: src/client/arena.ts lays copies over the keys
  players stand on and gives each its letter and a glowing colour (keys_lit_glow.png, painted for the scene)
- Arena_Decor: speaker towers and light trusses on clouds (no colliders)
- Arena_Floaties_0..2: the floating puffy hearts, stars and notes in three groups (each bobs on its own)
- Arena_DiscoBall: one disco ball of radius 1, placed (and scaled) at every disco spot; each turns
- Arena_Clouds: candy clouds well out all round the floor, from level with it upwards

Where things stand (the floor's grid, the stands, the floaties, the pads) is in arena_layout.py, shared with the scene.

The shared pieces are the lobby's (shapes.py): its clouds, speaker cabinets, inflatables and balloons.
"""
import math
import random

import bmesh

import geo as G
import paint
from arena_layout import (BLOCK, BRIDGE, DISCO, FLOAT_GROUPS, HX, HZ, PAD_RADIUS, PITCH, STAND_Y, TOWERS, TRUSSES,
                          TUBE_H, TUBE_R, disco_radius, floaty_spots, ring_pt)
from shapes import balloon_star, cloud_puff, floaty, speaker_box

RIM = 1.8
# a key: half its base, how far its sides lean in, its height; the plate under the keys
KEY_HALF = PITCH / 2 - 0.07
KEY_LEVELS = [(0.0, -0.62), (0.17, -0.07), (0.23, 0.0)]
TOP_FROM = 1
PLATE = (-0.95, -0.6)
# the letters, row by row from the south: the keyboard's rows over and over
QWERTY = ["ZXCVBNM", "ASDFGHJKL", "QWERTYUIOP", "1234567890"]

BACKSTAGE_OFF = 12.0  # the backstage's centre: this far past the floor's edge (the keys') towards BRIDGE
BACKSTAGE_R = 6.0     # its round floor's radius
ARCH_Z = 4.25         # the exit arch, in the backstage's frame
TRUSS_K = 1.4         # the light trusses' size
TRUSS_COLOUR = "case_hi"   # slate, like the keyboard's case
BRIDGE_W = 4.2
BRIDGE_FROM = BACKSTAGE_R - 0.3                 # its lounge end, just inside the lounge's floor
BRIDGE_TO = BACKSTAGE_OFF - RIM                 # its floor end: the case's outer edge (the lounge's frame)
BRIDGE_Y = -0.12      # its top: level with the case's rim (case_rim)
LOUNGE_Y = BRIDGE_Y - 0.01   # the lounge's floor: a hair under the bridge's top (no step, no faces in one plane)
# the arena's centre in the scene (asset_pipeline/scene.py ARENA): the clouds keep inside the scene's 192 m square
ARENA_AT = (96.0, 96.0)
SCENE = 192.0


def rrect(hw, hd, rc, ne=0, nc=2):
    """A rounded rectangle (t across, d along) of half sizes hw, hd, corners rc (nc+1 points each), ne extra points
    along the two d = +-hd edges. Counter-clockwise."""
    rc = max(0.02, min(rc, hw - 1e-3, hd - 1e-3))
    cs = [(hw - rc, hd - rc, 0), (-(hw - rc), hd - rc, 90), (-(hw - rc), -(hd - rc), 180), (hw - rc, -(hd - rc), 270)]
    pts = []
    for i, (cx, cy, a0) in enumerate(cs):
        for k in range(nc + 1):
            a = math.radians(a0 + 90 * k / nc)
            pts.append((cx + math.cos(a) * rc, cy + math.sin(a) * rc))
        if i in (0, 2):
            nx, ny, na = cs[i + 1]
            ex, ey = pts[-1]
            sx, sy = nx + math.cos(math.radians(na)) * rc, ny + math.sin(math.radians(na)) * rc
            for k in range(1, ne + 1):
                u = k / (ne + 1)
                pts.append((ex + (sx - ex) * u, ey + (sy - ey) * u))
    out = []
    for p in pts:
        if not out or math.dist(p, out[-1]) > 1e-4:
            out.append(p)
    if math.dist(out[0], out[-1]) < 1e-4:
        out.pop()
    return out


def legend_uv(text):
    """The atlas cell of a legend: (u0, v0, size)."""
    i = paint.KEY_LEGENDS.index(text)
    n = paint.LEGEND_GRID
    return (i % n) / n, 1 - (i // n + 1) / n, 1 / n


def keycap(hw, hd, cx, cz, legend, y0=0.0, rc=0.12, ne=0, nc=2, bottom=False, levels=KEY_LEVELS, uv_cell=None):
    """A sculpted keycap at (cx, cz): sides leaning in to a rounded top edge and a flat top printed with `legend`
    (its top towards +z). uv_cell: (u0, v0, size) of the image its top shows, instead of the legend's atlas cell."""
    bm = G.new()
    uv = bm.loops.layers.uv.active
    rows, td = [], {}
    for inset, y in levels:
        ring = []
        for t, d in rrect(hw - inset, hd - inset, rc - inset * 0.5, ne, nc):
            v = bm.verts.new((cx + t, y0 + y, cz + d))
            td[v] = (t, d)
            ring.append(v)
        rows.append(ring)
    centre = bm.verts.new((cx, y0 + levels[-1][1], cz))    # level with the top ring: a flat top
    td[centre] = (0.0, 0.0)
    n = len(rows[0])
    faces = []
    for L in range(len(rows) - 1):
        for k in range(n):
            f = bm.faces.new((rows[L][k], rows[L][(k + 1) % n], rows[L + 1][(k + 1) % n], rows[L + 1][k]))
            faces.append((f, L >= TOP_FROM))
    fan = []
    for k in range(n):
        f = bm.faces.new((rows[-1][k], rows[-1][(k + 1) % n], centre))
        faces.append((f, True))
        fan.append(f)
    # the flat top's rim is a crisp edge: smoothing it into the sides would shade the top like a dip
    top_y = levels[-1][1]
    for L, (_, y) in enumerate(levels):
        if abs(y - top_y) < 1e-6:
            for k in range(n):
                bm.edges.get((rows[L][k], rows[L][(k + 1) % n])).smooth = False
    if bottom:
        faces.append((bm.faces.new(list(reversed(rows[0]))), False))
    bm.normal_update()
    if fan[0].normal.y < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
    u0, v0, sz = uv_cell or legend_uv(legend)
    span = max(hw, hd) / 0.86
    for f, top in faces:
        for l in f.loops:
            if top:
                t, d = td[l.vert]
                l[uv].uv = (u0 + sz * (0.5 + t / (2 * span)), v0 + sz * (0.5 + d / (2 * span)))
            else:
                l[uv].uv = (u0 + sz * 0.03, v0 + sz * 0.03)
    if bottom:
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    return bm


def letter(c, r):
    """The legend of the key in column c, row r of a block (the keyboard's rows over and over, shifted along every
    few rows)."""
    row = QWERTY[r % len(QWERTY)]
    return row[(c + 2 * (r // len(QWERTY))) % len(row)]


def wedge(m):
    """One block: 12 x 12 keys on their plate, about the block's centre. Returns its size."""
    for c in range(BLOCK):
        for r in range(BLOCK):
            x, z = (c - BLOCK / 2 + 0.5) * PITCH, (r - BLOCK / 2 + 0.5) * PITCH
            m.add(keycap(KEY_HALF, KEY_HALF, x, z, letter(c, r)), "Keycaps")
    size = BLOCK * PITCH
    m.add(G.box(size - 0.04, PLATE[1] - PLATE[0], size - 0.04, (0, (PLATE[0] + PLATE[1]) / 2, 0)), "case")
    return size


def build_wedges(col):
    m = G.Model("Arena_Wedge")
    size = wedge(m)
    obj = m.build(col)
    G.collider("Arena_Wedge", G.box(size, -PLATE[0], size, (0, PLATE[0] / 2, 0)), obj, col)
    return [obj]


def case_rim(top=-0.12):
    """The keyboard case's rim round the keys (its top a little under theirs)."""
    out = []
    for sx in (-1, 1):
        out.append(G.box(RIM, top + 1.0, 2 * (HZ + RIM), (sx * (HX + RIM / 2), (top - 1.0) / 2, 0)))
        out.append(G.box(2 * HX, top + 1.0, RIM, (0, (top - 1.0) / 2, sx * (HZ + RIM / 2))))
    return out


def build_floor(col):
    m = G.Model("Arena_Floor")
    # the case: a rim round the keys on a deep tray
    for bm in case_rim():
        m.add(bm, "case_hi")
    m.add(G.box(2 * (HX + RIM), 1.6, 2 * (HZ + RIM), (0, -1.8, 0)), "case")
    m.add(G.box(2 * (HX + RIM) - 3, 1.2, 2 * (HZ + RIM) - 3, (0, -3.2, 0)), "case")
    obj = m.build(col)
    G.collider("Arena_Floor", G.join(case_rim()), obj, col)
    return obj


CANDY_TILE = 0.95     # the candy stripes' tile (metres): the same on the lounge's ring and the arch's pillars


def candy_uv(r):
    """tube(uv=): the whole tiles round a tube of radius r closest to CANDY_TILE (each tile is square)."""
    return max(1, round(math.tau * r / CANDY_TILE))


def rail_posts():
    """The bridge rails' end posts (z in the lounge's frame); the rails run 0.3 m past them."""
    return BRIDGE_FROM + 0.6, BRIDGE_TO - 0.42


def backstage(m):
    """The lounge, in its own frame: +z runs over the bridge towards the floor; the exit arch stands at z ARCH_Z. Its
    floor's top at LOUNGE_Y, the bridge's at BRIDGE_Y."""
    first = len(m.parts)
    top = G.cylinder(6.0, -0.5, 0.0, 24)
    G.uv_planar(top, "y", 4.0)
    m.add(top, "CheckerFloor")
    base = G.lathe([(6.0, -0.5), (6.2, -0.8), (5.0, -1.8), (2.0, -2.6), (0.0, -2.8)], 24)
    m.add(base, "lav", 0.1)
    # the candy ring round its edge, broken where the bridge comes in (+z), its ends rounded (the stripes the same
    # size as the arch's pillars': CANDY_TILE)
    gap = math.asin((BRIDGE_W / 2 + 0.45) / 6.05)
    arc = [(math.cos(a) * 6.05, 0.0, math.sin(a) * 6.05)
           for a in (math.pi / 2 + gap + (math.tau - 2 * gap) * k / 28 for k in range(29))]
    ring = G.round_tube(arc, 0.3, 7, uv=candy_uv(0.3))
    m.add(ring, "Candy", 0.07)
    # the bridge: from just inside the lounge's edge to the case's outer edge (no further: it met the keys)
    z0, z1 = BRIDGE_FROM, BRIDGE_TO
    y = BRIDGE_Y
    bridge_from = len(m.parts)
    bridge = G.box(BRIDGE_W, 0.5, z1 - z0, (0, y - 0.25, (z0 + z1) / 2))
    G.uv_box(bridge, 2.0)
    m.add(bridge, "PolkaLemon", 0.08)
    for sx in (-1, 1):
        x = sx * (BRIDGE_W / 2 - 0.1)
        # posts near both ends and in the middle; the rail runs 0.3 m past the end posts both ways (its far tip flush
        # with the bridge's end)
        pa, pb = rail_posts()
        m.add(G.round_tube([(x, y + 0.9, pa - 0.3), (x, y + 0.9, pb + 0.3)], 0.12, 8), "glow_cyan")
        for z in (pa, (pa + pb) / 2, pb):
            post = G.cylinder(0.1, y, y + 0.9, 8)
            G.move(post, (x, 0, z))
            m.add(post, "white")
    bridge_to = len(m.parts)
    # the exit arch: one tube up a candy pillar, round a pink half circle and down the other pillar (one tube cut in
    # two at the pillars' tops: the same rings either side, seamless), EXIT on top
    path = [(-2.7, 0.0, ARCH_Z)] + [(math.cos(a) * 2.7, 4.2 + math.sin(a) * 2.7, ARCH_Z)
                                     for a in (math.pi * (1 - k / 16) for k in range(17))] + [(2.7, 0.0, ARCH_Z)]
    for keep, mat in ((lambda y: y < 4.2, "Candy"), (lambda y: y > 4.2, "pink")):
        part = G.tube(path, 0.45, 8, uv=candy_uv(0.45))
        bmesh.ops.delete(part, geom=[f for f in part.faces if not keep(f.calc_center_median().y)], context="FACES")
        m.add(part, mat)
    whole = G.tube(path, 0.45, 8)
    m.parts.append((G.outline_shell(whole, 0.08), "Ink"))
    whole.free()
    # EXIT in big glowing 3D letters standing on the arch's top, read from the floor (+z)
    word = G.text_mesh("EXIT", 1.5, 0.4, resolution=1)
    G.move(word, (0, 4.2 + 2.7 + 0.35, ARCH_Z))
    m.add(word, "glow_white", 0.07)
    # posts round the lounge (not on the bridge side)
    for k in range(14):
        a = math.radians(k / 14 * 360 + 12)
        if math.cos(a) > 0.6:                   # (not by the bridge)
            continue
        post = G.cylinder(0.16, 0.0, 1.0, 8)
        G.move(post, (math.sin(a) * 5.6, 0, math.cos(a) * 5.6))
        m.add(post, "white", 0.04)
        ball = G.sphere(0.3, 0.3, 0.3, 8, 5)
        G.move(ball, (math.sin(a) * 5.6, 1.2, math.cos(a) * 5.6))
        m.add(ball, ("glow_pink", "glow_cyan", "glow_lemon")[k % 3], 0.04)
    # the lounge (all but the bridge) built standing on y 0: down to LOUNGE_Y
    for i in range(first, len(m.parts)):
        if not bridge_from <= i < bridge_to:
            G.move(m.parts[i][0], (0, LOUNGE_Y, 0))


def build_backstage(col):
    m = G.Model("Arena_Backstage")
    backstage(m)
    obj = m.build(col)
    gap = math.asin((BRIDGE_W / 2 + 0.45) / 6.05)
    pa, pb = rail_posts()
    rails = [G.box(0.26, 1.03, pb - pa + 0.84, (sx * (BRIDGE_W / 2 - 0.1), BRIDGE_Y + 0.515, (pa + pb) / 2))
             for sx in (-1, 1)]
    G.collider("Arena_Backstage", G.join([G.cylinder(6.0, LOUNGE_Y - 0.5, LOUNGE_Y, 16),
                                          G.box(BRIDGE_W, 0.5, BRIDGE_TO - BRIDGE_FROM,
                                                (0, BRIDGE_Y - 0.25, (BRIDGE_FROM + BRIDGE_TO) / 2)),
                                          # the candy ring (a tube 0.3 thick round the edge, open at the bridge)
                                          G.arc_wall(5.75, 6.35, LOUNGE_Y - 0.3, LOUNGE_Y + 0.3,
                                                     math.pi / 2 + gap, math.pi / 2 + gap + math.tau - 2 * gap, 20)]
                                         + rails), obj, col)
    return obj


# --- decor ------------------------------------------------------------------------------------------------------------
def place(bm, x, y, z, yaw):
    return G.move(bm, (x, y, z), rot=(0, yaw, 0))


def speaker_tower(t, rng):
    """A speaker tower about the origin, its cones facing -z: three polka cabinets on a cloud, a glowing star on top."""
    cloud_puff(t, 0, -3.2, 0, 3.4, rng, 4)
    speaker_box(t, 5.0, 5.2, 3.6, 2, -1.5)
    speaker_box(t, 4.2, 3.6, 3.2, 1, 3.7)
    speaker_box(t, 3.2, 2.6, 2.6, 1, 7.3)
    star = balloon_star(1.3, 0.6, 0.25)
    G.move(star, (0, 0, 0), rot=(-90, 0, 0))
    G.move(star, (0, 11.4, 0))
    t.add(star, "glow_lemon", 0.08)


def light_truss(m, bx, bz, a, k=TRUSS_K, rng=None):
    """A white lattice truss at (bx, bz) turned a degrees, two spotlights on it leaning at the floor (-z), k times its
    first size, standing on a little cloud (its foot k x 3 m below the floor, sunk in the cloud)."""
    t = G.Model("_truss")
    _truss(t)
    cloud_puff(t, 0, -3.5, 0, 1.6, rng or random.Random(5), 3)
    for bm, mat in t.parts:
        G.move(bm, (0, 0, 0), scale=k)
        place(bm, bx, STAND_Y, bz, a)
        m.parts.append((bm, mat))


def beam_cone(r0, r1, y0, y1, u0, u1, seg=12):
    """An open cone of light along +y (radius r0 at y0 to r1 at y1): the Aura glow, u round it within u0..u1 (its
    colours), v out from the lamp. Two layers, one facing out and one in, so it shows from inside as well."""
    out = []
    for inward in (False, True):
        bm = G.lathe([(r0, y0), (r1, y1)], seg, cap_bottom=False, cap_top=False)
        bm.normal_update()
        for f in bm.faces:
            c = f.calc_center_median()
            if (c.x * f.normal.x + c.z * f.normal.z > 0) == inward:
                f.normal_flip()
        bm.normal_update()
        G.uv_cyl(bm, 1, 1.0)
        uv = bm.loops.layers.uv.active
        for f in bm.faces:
            for l in f.loops:
                l[uv].uv = (u0 + (u1 - u0) * l[uv].uv[0], 0.03 + 0.94 * (l.vert.co.y - y0) / (y1 - y0))
        out.append(bm)
    return out


def _truss(m):
    """The truss, unscaled: four legs 1.6 m apart, a rung every 2 m, two lamps on its front (-z) tilted down at the
    floor, each throwing a soft cone of light."""
    w = 0.8
    parts = []
    for sx in (-w, w):
        for sz in (-w, w):
            parts.append((G.cylinder(0.13, -3, 15, 6), (sx, 0, sz)))
    for y in range(-2, 15, 2):
        parts.append((G.box(2 * w + 0.1, 0.09, 0.09), (0, y, -w)))
        parts.append((G.box(2 * w + 0.1, 0.09, 0.09), (0, y, w)))
        parts.append((G.box(0.09, 0.09, 2 * w + 0.1), (-w, y, 0)))
        parts.append((G.box(0.09, 0.09, 2 * w + 0.1), (w, y, 0)))
    for bm, off in parts:
        G.move(bm, off)
        m.add(bm, TRUSS_COLOUR)
    for k, h in enumerate((14.0, 10.5)):
        lamp = G.lathe([(0.0, -0.9), (0.55, -0.9), (0.75, 0.6), (0.85, 0.7), (0.0, 0.7)], 12)
        lens = G.cylinder(0.72, 0.0, 0.08, 12)
        G.move(lens, (0, 0.62, 0))
        beams = beam_cone(0.7, 2.6, 0.72, 12.0, *((0.05, 0.4), (0.6, 0.95))[k])
        for bm in [lamp, lens] + beams:
            G.move(bm, (0, 0, 0), rot=(-120, 0, 0))
            G.move(bm, (0, h, -w - 0.3))
        m.add(lamp, "ink2", 0.05)
        m.add(lens, ("glow_pink", "glow_cyan")[k])
        for bm in beams:
            m.add(bm, "Aura")


def build_decor(col):
    rng = random.Random(31)
    m = G.Model("Arena_Decor")
    # speaker towers facing the floor (none towards the backstage's bridge)
    for a in TOWERS:
        t = G.Model("_tmp")
        speaker_tower(t, rng)
        px, pz = ring_pt(a, 9.5)
        for bm, mat in t.parts:
            place(bm, px, STAND_Y, pz, a)
            m.parts.append((bm, mat))
        t.parts = []
    # light trusses with spotlights tilted at the floor
    for a in TRUSSES:
        bx, bz = ring_pt(a, 6)
        light_truss(m, bx, bz, a, rng=rng)
    return m.build(col)


def build_floaties(col):
    """The floating hearts, stars and notes (arena_layout.floaty_spots, all but the disco balls), in FLOAT_GROUPS
    models by floaty i % FLOAT_GROUPS, each placed at the arena's centre."""
    rng = random.Random(33)
    groups = [G.Model("Arena_Floaties_%d" % g) for g in range(FLOAT_GROUPS)]
    for i, (x, y, z, s, a, kind) in enumerate(floaty_spots()):
        if kind == DISCO:
            continue
        bm = floaty(kind, s)
        mat = rng.choice((["pink", "bubble", "cyan", "lemon"], ["lemon", "mint", "sky", "white"],
                          ["lav", "cyan", "pink"])[kind])
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        G.move(bm, (0, 0, 0), rot=(rng.uniform(-20, 20), a + rng.uniform(-30, 30), rng.uniform(-25, 25)))
        G.move(bm, (x, y, z))
        groups[i % FLOAT_GROUPS].add(bm, mat, s * 0.04)
    return [g.build(col) for g in groups]


def build_disco(col):
    """One disco ball of radius 1 (the scene places it at each disco spot, scaled to disco_radius)."""
    m = G.Model("Arena_DiscoBall")
    disco_ball(m, 1.0)
    return m.build(col)


def build_pad(col):
    """A jump pad: a round key printed with two chevrons pointing up (its top 0.18 m over the floor keys) on a glowing
    ring."""
    m = G.Model("Arena_Pad")
    pad(m)
    obj = m.build(col)
    G.collider("Arena_Pad", G.cylinder(PAD_RADIUS, -0.1, 0.18, 12), obj, col)
    return obj


def pad(m):
    """The jump pad's parts: the round key and its glowing ring."""
    lv = [(0.0, -0.7), (0.12, -0.05), (0.2, 0.0), (0.4, 0.0)]
    m.add(keycap(PAD_RADIUS, PAD_RADIUS, 0, 0, "UP", y0=0.18, rc=PAD_RADIUS, nc=6, levels=lv), "Keycaps")
    ring = G.torus(PAD_RADIUS + 0.1, 0.08, 40, 6)
    G.move(ring, (0, 0.05, 0))
    m.add(ring, "glow_cyan")


def key_lit(m, uv_cell=(0.0, 0.0, 1.0)):
    """The lit key: a floor key 2 cm larger every way, its top the whole image (the scene gives it a letter's cell of
    the keycaps atlas and a glowing colour). uv_cell: what its top shows instead (the library shows a letter, as
    in-world)."""
    lv = [(inset - 0.02, y + (0.018 if i else -0.02)) for i, (inset, y) in enumerate(KEY_LEVELS)]
    m.add(keycap(KEY_HALF, KEY_HALF, 0, 0, "", levels=lv, uv_cell=uv_cell), "Keycaps")


# seen only from inside: the build's hidden-face cleanup (which looks from outside) would strip them
SEEN_FROM_INSIDE = ("Arena_Tube",)


def build_tube(col):
    """The drop tube (seen only from inside, while the party falls down it), turned by the scene: black and white
    candy-cane stripes winding round, sealed by a swirl lid at each end (no sky; the scene gives it no collider, so
    the party falls through the bottom one); origin at its bottom's centre. The speed lines inside are the scene's."""
    m = G.Model("Arena_Tube")
    round_ = 2 * math.pi * TUBE_R
    wall = G.lathe([(TUBE_R, 0.0), (TUBE_R, TUBE_H)], 48, cap_bottom=False, cap_top=False)
    G.uv_cyl(wall, 4, round_ / 4)                      # square tiles, four round
    bmesh.ops.reverse_faces(wall, faces=wall.faces)    # turned inside out: its faces look in
    m.add(wall, "CandyBWGlow")
    for y, facing in ((TUBE_H, -1), (0.0, 1)):
        lid = G.lathe([(0.0, y), (TUBE_R + 0.05, y)], 48, cap_bottom=False, cap_top=False)
        G.uv_planar(lid, "y", 2 * TUBE_R, (0.5, 0.5))
        wrong = [f for f in lid.faces if f.normal.y * facing < 0]
        if wrong:
            bmesh.ops.reverse_faces(lid, faces=wrong)  # each lid faces into the tube
        m.add(lid, "SwirlBW")
    return m.build(col)


def build_key_lit(col):
    m = G.Model("Arena_KeyLit")
    key_lit(m)
    return m.build(col)


def disco_tiles(m, b, rng):
    """Part b as disco-ball mirror tiles (its faces, flat): most of them silver mirrors (a few tinted lilac, sky, pink:
    the Mirror material, reflecting the sky), a few lit (glowing white, cyan, pink). Uses up b."""
    tiles = {}
    for i in range(len(b.faces)):
        tiles.setdefault(rng.choice(["white"] * 6 + ["lilac", "sky", "bubble", "glow_white", "glow_cyan", "glow_pink"]),
                         set()).add(i)
    for e in b.edges:
        e.smooth = False                     # mirror facets: flat (a real disco ball's tiles are)
    for mat, keep in tiles.items():
        t = b.copy()
        t.faces.ensure_lookup_table()
        bmesh.ops.delete(t, geom=[f for i, f in enumerate(t.faces) if i not in keep], context="FACES")
        if mat.startswith("glow_"):
            m.add(t, mat)
        else:
            G.uv_point(t, *paint.swatch_uv(mat))
            m.parts.append((t, "Mirror"))
    b.free()


def disco_ball(m, r=3.0, rng=None, at=(0.0, 0.0, 0.0)):
    """A disco ball of radius r centred at `at`: flat mirror facets like a real one's, most of them silver mirrors
    (a few tinted lilac, sky, pink: the Mirror material, reflecting the sky), a few lit (glowing white, cyan, pink)."""
    ball = G.sphere(r, r, r, 16, 12)
    G.move(ball, at)
    disco_tiles(m, ball, rng or random.Random(4))
    shell = G.sphere(r, r, r, 16, 12)
    G.move(shell, at)
    m.parts.append((G.outline_shell(shell, r * 0.04), "Ink"))
    shell.free()


def arena_clouds():
    """The clouds round the floor: (x, y, z, size, seed, balls) each, like the lobby's sky clouds - all round it, well
    out past the speaker towers and trusses (24 - 46 m past the floor's edge), never below the floor (the player can't
    see under it): each cloud's bottom from level with the floor to 14 m over it, inside the scene's square and clear
    of the backstage's side."""
    rng = random.Random(77)
    out = []
    for _ in range(2000):
        if len(out) == 28:
            break
        a = rng.uniform(0, 360)
        if abs(((a - BRIDGE) + 180) % 360 - 180) < 25:
            continue
        size = rng.uniform(4, 7)
        x, z = ring_pt(a, rng.uniform(24, 46))
        # the whole cloud inside the scene: it spreads about 2.2 x size every way (turned to face the floor)
        h = 2.2 * size + 1.0
        x = max(h - ARENA_AT[0], min(SCENE - h - ARENA_AT[0], x))
        z = max(h - ARENA_AT[1], min(SCENE - h - ARENA_AT[1], z))
        if max(abs(x) - HX, abs(z) - HZ) - h < 8:           # pulled in among the towers by the scene's edge
            continue
        y = 0.7 * size + rng.uniform(0, 14)                 # (its bottom about 0.7 x size under its centre)
        if any(math.dist((x, y, z), (c[0], c[1], c[2])) < 0.8 * (h + 2.2 * c[3] + 1) for c in out):
            continue                                        # not piled into another cloud
        out.append((x, y, z, size, rng.randrange(1 << 30), rng.randint(4, 6)))
    return out


def build_clouds(col):
    from lobby import add_clouds
    m = G.Model("Arena_Clouds")
    add_clouds(m, arena_clouds())
    return m.build(col)


def build_all(col):
    return (build_wedges(col) + [build_floor(col), build_pad(col), build_key_lit(col), build_backstage(col),
                                 build_decor(col), build_disco(col), build_clouds(col), build_tube(col)]
            + build_floaties(col))
