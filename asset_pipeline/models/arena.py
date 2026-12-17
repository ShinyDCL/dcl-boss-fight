"""The arena: a giant keyboard as the dance floor - a 76.8 x 57.6 m grid of dark slate keycaps with white letters
(spelling DECENTRALAND, GAMEOVER2026 and THEFINALBOSS over and over) in a dark case, floating over a candy cloud sea, ringed by speaker towers, light trusses
and floating inflatables. All in the arena's frame: origin at the floor's centre, the keys' tops at y 0. Only the
static set for now: what stands in the arena all the time.

- Arena_Tile_00..03: a tile of 3 x 3 keys on its plate, about its centre, all one material (the plate takes the
  keycaps' slate from their atlas), so the code can light a tile, turn it red and drop it as one (src/client/floor/floor.ts:
  the keyboard collapsing, the light show). The floor is 16 x 12 tiles, each its own entity (tile_centre()); every
  row of keys spells one of DECENTRALAND, GAMEOVER2026, THEFINALBOSS in turn (arena_layout.py WORDS, letter()),
  each band of 3 rows shifted 3 keys along from the band before, so tile model k's rows show letters 3k..3k+2 of
  the three words
  The keys have no case round them and nothing under them: off their edge, or through a fallen tile, is a fall
- Arena_Respawn: the respawn cloud off the south rim, up over the floor, where a knocked out player waits (unable
  to move) watching the fight until they are back in (src/client/player/health.ts); its flat top at its origin
- Arena_Pad: a jump pad, a round blank key with a glowing ring on its top, a little in from its edge
  (src/client/floor/keys.ts throws a player standing on it up); placed at arena_layout.PADS
- Arena_KeyLit: one floor key a hair larger all round, its top the whole image: src/client/floor/keys.ts lays copies over the keys
  players stand on and gives each its letter and a glowing colour (keys_lit_glow.png, painted for the scene)
- Arena_Decor: speaker towers and light trusses on clouds (no colliders)
- Arena_Floaties: the floating puffy hearts, stars and notes in three groups bobbing out of step (its clip,
  shapes.BOB)
- Arena_DiscoBall: one disco ball of radius 1, placed (and scaled) at every disco spot; each turns
- Clouds: candy clouds well out all round the floor, from level with it upwards; the lobby's too (scene.py places it
  round each, at its floor, shown with it)
- Arena_Stage: the key the panda stands on while the keyboard collapses: one wide blank dark keycap, like a space
  bar (src/client/floor/floor.ts raises it under it, turned the way it faces; no collider), its top at its origin
- Arena_Spiral: the disco spin's spiral of light round the panda (src/client/boss/attackFx.ts shows it, grows it in
  and out): a ribbon of glitter winding up round it, a warm white line of light down its middle (painted in it),
  narrowing as it rises, two bands of glitter on the floor round its foot, each its line of light; origin on the floor
  at its axis; a still root, the spiral turning under it in its clip (SPIRAL_CLIP)
- Arena_WallDanger, Arena_WallAim: a mark on the floor, a circle in a see-through wall of light standing round it: red,
  the boss's warnings (src/client/boss/attackFx.ts), warm white, the players' aiming circles (src/client/player/skills.ts):
  radius 1 and 1 m tall (the code scales it to the mark), on the origin, the circle just over it (MARKS)
- Arena_SpikesRing: a ring of the players' Spikes skill's crystal spikes (src/client/player/skillFx.ts stretches it to
  each of the skill's rings and pushes it up out of the floor): 11 spikes round a circle 1 m round, each six flat
  glowing facets in electric greens (lighter and darker, cloudy: the Spike texture) rising from a short collar to a
  point, about 1 m tall, leaning outwards from its foot; the circle's middle on the origin
- Arena_RollerLong, Arena_RollerShort: the boss's candy roller (src/client/boss/attackFx.ts rolls them over the floor),
  across the floor's width and across its depth: lying along x, a red and a white stripe spiralling round it, its rims
  rounded; origin on its axis at its middle
- Arena_RollerWallsLong, Arena_RollerWallsShort: the warnings' red walls of light along both sides of a roller (not
  rolling with it), as tall as where it hurts, seen from both sides; along x, their foot on the origin at their middle
- Arena_Tornado: the boss's tornado (src/client/boss/tornado.ts moves them over the floor and turns them): two
  see-through sheets of wind along one smooth surface, splashing out over the floor at its foot, a column, flaring out
  into a crown at its top: the inner one painted with white and cyan brush strokes in a scatter of glitter winding up
  it, the deep blue one wrapped round it. One model (the two sheets drawn in the same order every time: as two models
  at one spot, which of them is drawn over the other could change from one moment to the next). Origin on the floor
  at the axis

Where things stand (the floor's grid, the stands, the floaties, the pads) is in arena_layout.py, shared with the scene.

The shared pieces are the lobby's (shapes.py): its clouds, speaker cabinets, inflatables and balloons.
"""
import math
import random

import bmesh

import geo as G
import paint
from arena_layout import (DISCO, FLOAT_GROUPS, HX, HZ, PAD_RADIUS, PITCH, STAND_Y, TILE, TOWERS, WORD_LEN,
                          RESPAWN, RESPAWN_DIR, TORNADO_H, TRUSSES, disco_radius, floaty_spots,
                          letter, ring_pt, tornado_profile)
from shapes import BOB, bobbing, cloud_puff, floaty, speaker_box, turning

# a key: half its base, how far its sides lean in, its height; the plate under the keys
KEY_HALF = PITCH / 2 - 0.07
KEY_LEVELS = [(0.0, -0.62), (0.17, -0.07), (0.23, 0.0)]
TOP_FROM = 1
PLATE = (-0.95, -0.6)
# the letters, row by row from the south: the keyboard's rows over and over

TRUSS_K = 1.4         # the light trusses' size
TRUSS_COLOUR = "case_hi"   # slate, like the keyboard's case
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


TILES = WORD_LEN // TILE      # the tile models


def tile(m, k):
    """Tile model k: its 3 x 3 keys (letters 3k..3k+2 of the three words west to east, bottom row to top: letter())
    on their plate, about its centre. The plate is the keys' own material, pinned to the slate of their atlas (a
    cell's corner, as the keys' sides), so the whole tile is one material. Returns its size."""
    for i in range(TILE):
        for j in range(TILE):
            x, z = (i - TILE / 2 + 0.5) * PITCH, (j - TILE / 2 + 0.5) * PITCH
            m.add(keycap(KEY_HALF, KEY_HALF, x, z, letter(k * TILE + i, j)), "Keycaps")
    size = TILE * PITCH
    plate = G.box(size - 0.002, PLATE[1] - PLATE[0], size - 0.002, (0, (PLATE[0] + PLATE[1]) / 2, 0))
    u0, v0, sz = legend_uv("")
    G.uv_point(plate, u0 + sz * 0.03, v0 + sz * 0.03)
    m.add(plate, "Keycaps")
    return size


def tile_collider(size):
    """The collider under a size x size patch of the floor's keys (a tile's: its keys and plate as one slab)."""
    return G.box(size, -PLATE[0], size, (0, PLATE[0] / 2, 0))


def build_tiles(col):
    out = []
    for k in range(TILES):
        m = G.Model("Arena_Tile_%02d" % k)
        size = tile(m, k)
        obj = m.build(col)
        G.collider(obj.name, tile_collider(size), obj, col)
        out.append(obj)
    return out


# --- decor ------------------------------------------------------------------------------------------------------------
def place(bm, x, y, z, yaw):
    return G.move(bm, (x, y, z), rot=(0, yaw, 0))


def speaker_tower(t, rng):
    """A speaker tower about the origin, its cones facing -z: three polka cabinets on a cloud."""
    cloud_puff(t, 0, -3.2, 0, 3.4, rng, 4)
    speaker_box(t, 5.0, 5.2, 3.6, 2, -1.5)
    speaker_box(t, 4.2, 3.6, 3.2, 1, 3.7)
    speaker_box(t, 3.2, 2.6, 2.6, 1, 7.3)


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
    # speaker towers facing the floor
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


# the floaties' colours by kind (heart, star, note), as the lobby's (models/lobby.py FLOAT_COLOURS; as many entries as
# before, so each floaty keeps its turn)
FLOAT_COLOURS = (["bubble", "pink", "bubble", "pink"], ["lemon", "butter", "butter", "lemon"], ["lav", "violet", "lav"])


def build_floaties(col):
    """The floating hearts, stars and notes (arena_layout.floaty_spots, all but the disco balls): one model placed at
    the arena's centre, its FLOAT_GROUPS groups bobbing (floaty i in group i % FLOAT_GROUPS)."""
    rng = random.Random(33)
    groups = [G.Model("Arena_Floaties_%d" % g) for g in range(FLOAT_GROUPS)]
    for i, (x, y, z, s, a, kind) in enumerate(floaty_spots()):
        if kind == DISCO:
            continue
        bm = floaty(kind, s)
        mat = rng.choice(FLOAT_COLOURS[kind])
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        G.move(bm, (0, 0, 0), rot=(rng.uniform(-20, 20), a + rng.uniform(-30, 30), rng.uniform(-25, 25)))
        G.move(bm, (x, y, z))
        groups[i % FLOAT_GROUPS].add(bm, mat, s * 0.04)
    return [bobbing(col, "Arena_Floaties", groups)]


def build_disco(col):
    """One disco ball of radius 1 (the scene places it at each disco spot, scaled to disco_radius)."""
    m = G.Model("Arena_DiscoBall")
    disco_ball(m, 1.0)
    return m.build(col)


PAD_RING_IN = 0.35   # the pad's glowing ring: this far in from its edge (to the ring's middle)


def pad_collider():
    """A jump pad's collider: a squat 6-sided cylinder, its top level with the pad's."""
    return G.cylinder(PAD_RADIUS, -0.1, 0.18, 6)


def build_pad(col):
    """A jump pad: a round blank key (its top 0.18 m over the floor keys) with a glowing ring on its top."""
    m = G.Model("Arena_Pad")
    pad(m)
    obj = m.build(col)
    G.collider("Arena_Pad", pad_collider(), obj, col)
    return obj


def pad(m):
    """The jump pad's parts: the round blank key, and the glowing ring half sunk in its flat top (which spans 0.2 m
    in from the edge), PAD_RING_IN in from the edge."""
    lv = [(0.0, -0.7), (0.12, -0.05), (0.2, 0.0), (0.4, 0.0)]
    m.add(keycap(PAD_RADIUS, PAD_RADIUS, 0, 0, "", y0=0.18, rc=PAD_RADIUS, nc=6, levels=lv), "Keycaps")
    ring = G.torus(PAD_RADIUS - PAD_RING_IN, 0.06, 48, 6)
    G.move(ring, (0, 0.18, 0))
    m.add(ring, "glow_cyan")


def key_lit(m, uv_cell=(0.0, 0.0, 1.0)):
    """The lit key: a floor key 2 cm larger every way, its top the whole image (the scene gives it a letter's cell of
    the keycaps atlas and a glowing colour). uv_cell: what its top shows instead (the library shows a letter, as
    in-world)."""
    lv = [(inset - 0.02, y + (0.018 if i else -0.02)) for i, (inset, y) in enumerate(KEY_LEVELS)]
    m.add(keycap(KEY_HALF, KEY_HALF, 0, 0, "", levels=lv, uv_cell=uv_cell), "Keycaps")


# seen from inside: the build's hidden-face cleanup (which looks from outside) would strip their inner faces (and the
# rollers' walls of light: two layers back to back)
SEEN_FROM_INSIDE = ("Arena_Spiral", "Arena_WallDanger", "Arena_WallAim", "Arena_Tornado", "Arena_RollerWallsLong",
                    "Arena_RollerWallsShort")
# the spiral's clip (asset_pipeline/scene.py plays it, looping): one turn clockwise seen from above, `seconds` long
SPIRAL_CLIP = {"clip": "Spin", "seconds": 3.0, "fps": 32}
# models of a few parts moving in a clip (keyed on the parts, merged into one clip)
ANIMATED = {"Arena_Floaties": BOB["clip"], "Arena_Spiral": SPIRAL_CLIP["clip"]}


def build_key_lit(col):
    m = G.Model("Arena_KeyLit")
    key_lit(m)
    return m.build(col)


STAGE = (2.3, 1.3)    # the panda's key: half its width (across its feet: about 2.2 m apart) and half its depth


def stage(m):
    """The panda's key: one wide blank keycap in the keys' dark slate, like a space bar (its top at y 0.03, a hair
    over the floor keys'), closed underneath (seen from below when the keys round it have fallen)."""
    m.add(keycap(STAGE[0], STAGE[1], 0, 0, "", y0=0.03, rc=0.2, bottom=True), "Keycaps")


def build_stage(col):
    m = G.Model("Arena_Stage")
    stage(m)
    return m.build(col)


# the respawn cloud's rim: how many puffs round it, their size, their centres' height (under its flat top)
RESPAWN_PUFFS = {"n": 7, "size": 1.6, "y": -0.8}


def respawn(m):
    """The respawn cloud: a round cloud with a flat white top (at y 0) to stand on, puffs all round its rim and
    under it."""
    r = RESPAWN["r"]
    rng = random.Random(9)
    top = G.cylinder(r, -0.7, 0.0, 32)
    m.add(top, "white", 0.06)
    for k in range(RESPAWN_PUFFS["n"]):
        yaw = 360 * k / RESPAWN_PUFFS["n"]
        t = G.Model("_puff")
        cloud_puff(t, 0, 0, 0, RESPAWN_PUFFS["size"], rng, 2)
        for bm, mat in t.parts:
            G.move(bm, (0, RESPAWN_PUFFS["y"], r))        # (its length, x, along the rim)
            G.move(bm, (0, 0, 0), rot=(0, yaw, 0))
            m.parts.append((bm, mat))
    cloud_puff(m, 0, -1.7, 0, 2.6, rng, 3)


def respawn_collider():
    """The respawn cloud's collider: a flat cylinder under its top."""
    return G.cylinder(RESPAWN["r"], -0.7, 0.0, 16)


def build_respawn(col):
    m = G.Model("Arena_Respawn")
    respawn(m)
    obj = m.build(col)
    G.collider("Arena_Respawn", respawn_collider(), obj, col)
    return obj


SPIRAL = {"r0": 4.4, "r1": 2.2, "h": 9.0, "turns": 3.0, "w": 1.0, "tile": 2.5, "rings": (4.9, 4.0)}


def _ribbon(pts, widths, tile, u0=0.0):
    """A ribbon standing along a path (points (x, y, z) round the y axis), each point's width up and down, as two
    layers (one facing out from the axis, one in, so it shows from both sides): u along it (one texture tile every
    `tile` metres, from u0), v across."""
    out = []
    along = [0.0]
    for i in range(1, len(pts)):
        along.append(along[-1] + math.dist(pts[i - 1], pts[i]))
    for inward in (False, True):
        bm = G.new()
        uv = bm.loops.layers.uv.active
        lo = [bm.verts.new((x, y - w / 2, z)) for (x, y, z), w in zip(pts, widths)]
        hi = [bm.verts.new((x, y + w / 2, z)) for (x, y, z), w in zip(pts, widths)]
        for i in range(len(pts) - 1):
            f = bm.faces.new((lo[i], lo[i + 1], hi[i + 1], hi[i]))
            f.normal_update()
            c = f.calc_center_median()
            if (c.x * f.normal.x + c.z * f.normal.z > 0) == inward:
                f.normal_flip()
            for l in f.loops:
                k = i if l.vert in (lo[i], hi[i]) else i + 1
                l[uv].uv = (u0 + along[k] / tile, 0.0 if l.vert in (lo[i], lo[i + 1]) else 1.0)
        bm.normal_update()
        out.append(bm)
    return out


def spiral(m):
    """The disco spin's spiral: a ribbon of glitter winding up round the panda, a warm white line of light down its
    middle (the Spiral texture's), narrowing as it rises; two bands of it lying round its foot, flat on the floor."""
    S = SPIRAL
    n = 132                          # steps up the ribbon (44 a turn)
    pts, widths = [], []
    for i in range(n + 1):
        t = i / n
        a = t * S["turns"] * math.tau
        r = S["r0"] + (S["r1"] - S["r0"]) * t
        pts.append((math.sin(a) * r, 0.25 + t * S["h"], math.cos(a) * r))
        widths.append(S["w"] * (1 - 0.45 * t))
    for bm in _ribbon(pts, widths, S["tile"]):
        m.add(bm, "Spiral")
    for r in S["rings"]:
        # a band of glitter lying on the floor round it (u round it, a whole number of tiles), its line of light in it
        tiles = max(1, round(math.tau * r / S["tile"]))
        band = G.new()
        uv = band.loops.layers.uv.active
        seg = 38
        vs = [(band.verts.new((math.sin(a) * (r - 0.45), 0.04, math.cos(a) * (r - 0.45))),
               band.verts.new((math.sin(a) * (r + 0.45), 0.04, math.cos(a) * (r + 0.45))))
              for a in (math.tau * k / seg for k in range(seg))]
        for k in range(seg):
            (a0, b0), (a1, b1) = vs[k], vs[(k + 1) % seg]
            f = band.faces.new((a0, a1, b1, b0))
            f.normal_update()
            if f.normal.y < 0:
                f.normal_flip()
            for l in f.loops:
                u = (k + (1 if l.vert in (a1, b1) else 0)) / seg * tiles
                l[uv].uv = (u, 0.0 if l.vert in (a0, a1) else 1.0)
        band.normal_update()
        m.add(band, "Spiral")


def build_spiral(col):
    """The spiral (spiral) under a still root (an empty), turning (SPIRAL_CLIP)."""
    import bpy
    root = bpy.data.objects.new("Arena_Spiral", None)
    col.objects.link(root)
    m = G.Model("Arena_Spiral_Turning")
    spiral(m)
    turning(m.build(col, parent=root), SPIRAL_CLIP["seconds"], SPIRAL_CLIP["fps"], way=-1)
    return root


# the boss's tornadoes (src/shared/tornado.ts TORNADO: keep the sizes in step), shaped as the reference: one smooth
# surface (its radius up it: arena_layout.tornado_profile) splashing out over the floor at its foot, a column, flaring
# out into a crown at its top; two see-through sheets of wind along it: the inner one, `inner` out of the surface,
# with the brush strokes painted on it (paint.tornado_strokes_map), and the deep blue one wrapped round it, `sheet`
# out of the surface and `sheet_mid` further all along the column (easing out from the splash and back in to the
# crown: clear of the inner one there, meeting it at the ends)
TORNADO = {
    "inner": 0.12,
    "sheet": 0.4,
    "sheet_mid": 0.4,
}


def _ease(v):
    v = min(1.0, max(0.0, v))
    return v * v * (3 - 2 * v)


def _sheet(m, mat, out, ts, seg, u_tiles):
    """An open, see-through sheet of wind along the tornado's surface, `out(t)` out of it t of the way up, its rings
    at heights `ts` (0..1), `seg` round (seen from inside and out): u round it (`u_tiles` times), v up it (t)."""
    for outer in (True, False):
        bm = G.new()
        uv = bm.loops.layers.uv.active
        rows = []
        for t in ts:
            r = tornado_profile(t) + out(t)
            rows.append([bm.verts.new((math.sin(math.tau * k / seg) * r, 0.03 + t * TORNADO_H,
                                       math.cos(math.tau * k / seg) * r)) for k in range(seg + 1)])
        for j in range(len(ts) - 1):
            for k in range(seg):
                f = bm.faces.new((rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]))
                f.normal_update()
                c = f.calc_center_median()
                if (c.x * f.normal.x + c.z * f.normal.z > 0) != outer:
                    f.normal_flip()
                for l in f.loops:
                    jj = j if l.vert in (rows[j][k], rows[j][k + 1]) else j + 1
                    kk = k if l.vert in (rows[j][k], rows[j + 1][k]) else k + 1
                    l[uv].uv = (u_tiles * kk / seg, ts[jj])
        bm.normal_update()
        m.add(bm, mat)


# the sheets' rings (heights, 0..1): close together where the surface bends (out over the splash and up into the
# crown), few up the column's middle, which is all but straight
RINGS = (0.0, 0.015, 0.04, 0.075, 0.12, 0.19, 0.33, 0.5, 0.62, 0.71, 0.79, 0.86, 0.93, 1.0)


def tornado(m):
    """The inner sheet, the strokes painted on it once round it."""
    _sheet(m, "Tornado", lambda t: TORNADO["inner"], RINGS, 24, 1)


def tornado_core(m):
    """The deep blue sheet of wind wrapped round the inner one."""
    T = TORNADO

    def out(t):
        return T["sheet"] + T["sheet_mid"] * _ease((t - 0.04) / 0.22) * (1 - _ease((t - 0.66) / 0.26))

    _sheet(m, "TornadoCore", out, RINGS, 18, 2)


def build_tornado(col):
    m = G.Model("Arena_Tornado")
    tornado_core(m)
    tornado(m)
    return [m.build(col)]


# the marks on the floor: each its circle's picture and its wall's (mats.ATLAS), and how high its circle lies over the
# wall's foot, of the wall's height (the code stands the wall a little into the floor and scales it up: the boss's
# warnings 1.1 m tall, the aiming circles 0.9 m, src/client/boss/attackFx.ts WALL_H, src/client/player/skills.ts WALL_H;
# the circle 4 cm, 5 cm over it, as when it was drawn on its own)
MARKS = {"Arena_WallDanger": ("TargetDanger", "MarkWallDanger", 0.04 / 1.1),
         "Arena_WallAim": ("TargetAim", "MarkWallAim", 0.05 / 0.9)}


def mark_wall(m, circle, wall, y):
    """A mark on the floor: a circle (radius 1, `y` up, facing up; its square paint.TARGET_PAD across each way, the
    picture's margin) in a see-through wall of light round it, an open cylinder (radius 1, 1 m tall) standing on the
    origin, brightest at the floor, fading out upwards, seen from inside and out. The circle first (so the wall blends
    over it: one material, drawn in order)."""
    bm = G.new()
    uv = bm.loops.layers.uv.active
    s = paint.TARGET_PAD
    f = bm.faces.new([bm.verts.new((x * s, y, z * s)) for x, z in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
    f.normal_update()
    if f.normal.y < 0:
        f.normal_flip()
    for lp in f.loops:
        lp[uv].uv = ((lp.vert.co.x / s + 1) / 2, (lp.vert.co.z / s + 1) / 2)
    m.add(bm, circle)
    for bm in beam_cone(1.0, 1.0, 0.0, 1.0, 0.0, 1.0, seg=28):
        m.add(bm, wall)


def spike(m):
    """A crystal spike, 1 m tall on the origin: six flat facets rising from a short collar to a point, in electric
    greens (the Spike texture: each facet its own green, from a white-hot lime to a deep green, cloudy, with bright
    wisps running up it)."""
    b = G.lathe([(0.2, 0.0), (0.24, 0.16), (0.0, 1.0)], seg=6)
    for e in b.edges:
        e.smooth = False                     # crystal facets: flat
    # each facet its sixth of the texture across (its corners at its edges, the point in its middle), its height up it
    uv = b.loops.layers.uv.active
    step = G.TAU / 6
    for f in b.faces:
        c = f.calc_center_median()
        i = int((math.atan2(c.z, c.x) % G.TAU) / step)      # (its middle half way between two corners)
        for lp in f.loops:
            x, y, z = lp.vert.co
            if math.hypot(x, z) < 1e-4:
                t = 0.5
            else:
                t = ((math.atan2(z, x) % G.TAU) - i * step) / step
                t = t + 6 if t < -0.01 else t
            lp[uv].uv = ((i + min(1.0, max(0.0, t))) / 6, y)
    return m.add(b, "Spike")


# the players' Spikes skill's ring (src/client/player/skillFx.ts SPIKES): `n` spikes round a circle 1 m round, 1 m tall
# (each a little different: `seed`), the code stretching it across to each ring's radius and up to its spikes' height:
# each spike `wide` across (of the model's own shape) and its tip `out` further out than its foot (stretched: on the
# middle ring about 0.67 m thick, thinner going in and thicker going out; on the outer ring leaning about 23 degrees)
SPIKE_RING = {"n": 11, "wide": 0.59, "out": 0.48, "seed": 11}


def spike_ring(m):
    S = SPIKE_RING
    rng = random.Random(S["seed"])
    for j in range(S["n"]):
        a = j / S["n"] * G.TAU
        h = 0.8 + rng.random() * 0.4
        b = G.move(spike(m), scale=(S["wide"], h, S["wide"]))
        # leaning out (its tip further out, its foot flat on the floor), then round to its place on the ring
        for v in b.verts:
            x, y, z = v.co
            x = x + S["out"] * y + 1.0
            v.co = (x * math.cos(a) - z * math.sin(a), y, x * math.sin(a) + z * math.cos(a))
        b.normal_update()


def build_spike_ring(col):
    m = G.Model("Arena_SpikesRing")
    spike_ring(m)
    return m.build(col)


def build_mark_walls(col):
    out = []
    for name, (circle, wall, y) in MARKS.items():
        m = G.Model(name)
        mark_wall(m, circle, wall, y)
        out.append(m.build(col))
    return out


# the boss's rollers (src/client/boss/attackFx.ts sweeps them over the floor, rolling): `r` round, as long as the floor
# is across their way and `over` past its sides at each end, between the warnings' red walls of light `gap` clear of
# them either side, as tall as where they hurt (`h`). Keep in step with src/shared/attacks.ts ATK.bars (h; thick: the
# walls' distance apart, 2 (r + gap)). Arena_Roller*Long sweeps north or south (across the floor's width), *Short east
# or west; the walls' panels about `panel` m wide (as wide as a warning's wall is round: the picture once a panel)
ROLLER = {"r": 0.39, "gap": 0.01, "h": 1.4, "over": 0.5, "rim": 0.12, "panel": 6.5}
ROLLERS = {"Long": 2 * (HX + ROLLER["over"]), "Short": 2 * (HZ + ROLLER["over"])}


def roller(m, length):
    """A candy roller lying along x, `length` long, its origin on its axis: a red and a white stripe spiralling round it
    (the stripes' tile once round it, square: at 45 degrees), 20 sides round, its rims bevelled in one step (smooth
    shaded: under SHARP_ANGLE either side, it reads rounded)."""
    half, R, rim = length / 2, ROLLER["r"], ROLLER["rim"]
    b = G.lathe([(0.0, -half), (R - rim, -half), (R, -half + rim), (R, half - rim), (R - rim, half), (0.0, half)], seg=20)
    G.uv_cyl(b, 1, math.tau * R)
    G.move(b, rot=(0, 0, 90))
    m.add(b, "CandyRed")


def roller_walls(m, length):
    """The warnings' red walls of light along both sides of a roller `length` long, `gap` clear of it, `h` tall, their
    foot on the origin; each side in panels (the picture once a panel), seen from both sides."""
    half, h, z = length / 2, ROLLER["h"], ROLLER["r"] + ROLLER["gap"]
    n = round(length / ROLLER["panel"])
    for side in (1, -1):
        for facing in (1, -1):
            bm = G.new()
            uv = bm.loops.layers.uv.active
            for i in range(n):
                x0, x1 = -half + length * i / n, -half + length * (i + 1) / n
                f = bm.faces.new([bm.verts.new(p) for p in ((x0, 0, side * z), (x1, 0, side * z), (x1, h, side * z),
                                                            (x0, h, side * z))])
                f.normal_update()
                if f.normal.z * facing < 0:
                    f.normal_flip()
                for lp in f.loops:
                    x, y, _ = lp.vert.co
                    lp[uv].uv = ((x - x0) / (x1 - x0), 0.03 + 0.94 * y / h)
            bm.normal_update()
            m.add(bm, "MarkWallDanger")


def build_rollers(col):
    out = []
    for size, length in ROLLERS.items():
        for name, fn in (("Arena_Roller" + size, roller), ("Arena_RollerWalls" + size, roller_walls)):
            m = G.Model(name)
            fn(m, length)
            out.append(m.build(col))
    return out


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
    m.parts.append(G.ink(G.outline_shell(shell, r * 0.04)))
    shell.free()


def arena_clouds():
    """The clouds round the floor (and round the lobby's plaza: the same model): (x, y, z, size, seed, balls) each,
    all round it, well out past the speaker towers and trusses (24 - 46 m past the floor's edge), never below the floor (the player can't
    see under it): each cloud's bottom from level with the floor to 14 m over it, inside the scene's square and clear
    of the respawn cloud's side."""
    rng = random.Random(77)
    out = []
    for _ in range(2000):
        if len(out) == 28:
            break
        a = rng.uniform(0, 360)
        if abs(((a - RESPAWN_DIR) + 180) % 360 - 180) < 25:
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
    m = G.Model("Clouds")
    add_clouds(m, arena_clouds())
    return m.build(col)


def build_all(col):
    return (build_tiles(col) + [build_pad(col), build_key_lit(col), build_respawn(col),
                                build_decor(col), build_disco(col), build_clouds(col),
                                build_stage(col), build_spiral(col), build_spike_ring(col)] + build_mark_walls(col)
            + build_rollers(col)
            + build_tornado(col)
            + build_floaties(col))
