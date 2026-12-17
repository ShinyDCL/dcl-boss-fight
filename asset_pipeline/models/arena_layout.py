"""Where things stand in the arena, in plain Python (no Blender): read by the models (arena.py) and by the scene
(../scene.py), so the two always agree. All in the arena's frame: origin at the floor's centre, the keys' tops at
y 0, angles in degrees clockwise from north (+z). Keep the floor's numbers in step with src/client/world/arenaLoader.ts.
"""
import math
import random

# the floor: NX x NZ keys PITCH apart, in tiles of TILE x TILE keys (each its own entity; src/shared/attacks.ts TILE,
# TC, TR). The rows take turns at the WORDS (a tile's bottom row the first, its middle the second, its top the third),
# each spelt over and over (4 times across), each band of TILE rows shifted TILE keys along from the band before (so
# the south-west corner reads the three words up its first three rows): a tile is one of WORD_LEN / TILE tile models
PITCH = 1.6
NX, NZ = 48, 36
TILE = 3
WORDS = ("DECENTRALAND", "GAMEOVER2026", "THEFINALBOSS")
WORD_LEN = len(WORDS[0])
# the keys' legends, in the order of the keys' atlas's cells (drawn by ../legends.py, painted by lib/paint.py keycaps;
# src/client/floor/keyLook.ts works the cells out the same way): each character of the WORDS once, in the order they first
# come, then a blank (the tiles' plates and the jump pads take its slate) and the horde's X (lower case: a cell of
# its own, drawn dark)
HORDE = "x"
KEY_LEGENDS = list(dict.fromkeys("".join(WORDS))) + ["", HORDE]
# the atlas is LEGEND_GRID x LEGEND_GRID cells: as few as hold them all, so each is as big as it can be
LEGEND_GRID = math.ceil(math.sqrt(len(KEY_LEGENDS)))
HX, HZ = NX * PITCH / 2, NZ * PITCH / 2
RESPAWN_DIR = 180     # the respawn cloud's direction from the floor's centre (south)
# the respawn cloud: its centre this far past the floor's edge that way, its top this high over the keys, its
# radius (src/client/player/health.ts RESPAWN)
RESPAWN = {"off": 12.0, "up": 8.0, "r": 4.5}
TOWERS = (0, 50, 90, 130, 230, 270, 310)   # the speaker towers' directions (9.5 m past the floor's edge)
TRUSSES = (35, 145, 215, 325)              # the light trusses' (6 m past it)
STAND_Y = 2.5         # the towers and trusses (and their clouds) stand this much higher than the floor
# the jump pads: how many, how far they reach; where they stand: pad_spots() (PADS)
PAD_COUNT = 10
PAD_RADIUS = 1.6
# where the party lands (src/client/player/drop.ts FALL) and where the boss starts (src/shared/fight.ts BOSS): no pad by the
# landing or in the landing shots' lane between the two (out past the boss), LANE wide on each side
LANDING = (2.4, -16.8)
BOSS_START = (0.0, 4.8)
LANE = 8.0
# the floating things: how many, in how many groups (bobbing out of step: models/shapes.py bobbing)
FLOATIES = 32
FLOAT_GROUPS = 3
DISCO = 3             # every DISCO + 1th floaty is a disco ball (its own entity: it turns)
DISCO_GAP = 14.0      # disco balls at least this far apart


def tile_centre(c, r):
    """Tile (c, r)'s centre (x, z): c across west to east, r deep south to north."""
    return (c * TILE + TILE / 2 - NX / 2) * PITCH, (r * TILE + TILE / 2 - NZ / 2) * PITCH


def letter(c, r):
    """The legend of floor key (c, r) (column west to east, row south to north): the row's word along it, shifted TILE
    keys along every band of TILE rows (src/client/floor/keys.ts letter())."""
    return WORDS[r % len(WORDS)][(c + TILE * (r // TILE)) % WORD_LEN]


def tile_model(c, r):
    """Which tile model tile (c, r) is: where in the words its rows start (model k: its rows
    show letters k * TILE.. of each word)."""
    return (c + r) % (WORD_LEN // TILE)


def ring_pt(a, off):
    """The point `off` metres outside the floor's edge in direction a."""
    r = math.radians(a)
    s, c = math.sin(r), math.cos(r)
    t = min(HX / abs(s) if abs(s) > 1e-6 else 1e9, HZ / abs(c) if abs(c) > 1e-6 else 1e9)
    return s * (t + off), c * (t + off)


def in_view(x, y, z, s):
    """Whether a floaty of size s at (x, y, z) stays clear of the stands: not in a speaker tower (about 7 m across
    with its cloud, its star's top STAND_Y + 13 m up) or a truss, and not behind a tower seen from the floor (looked
    at from the floor's middle, with a wide margin for players standing elsewhere)."""
    top = STAND_Y + 13.5 + s * 0.5
    d = math.hypot(x, z)
    for a in TOWERS:
        tx, tz = ring_pt(a, 9.5)
        if y < top and math.hypot(x - tx, z - tz) < 4.5 + s * 0.7:
            return False
        dt = math.hypot(tx, tz)
        turn = abs((math.degrees(math.atan2(x, z) - math.atan2(tx, tz)) + 180) % 360 - 180)
        if y < top and d > dt - 2 and turn < 1.6 * math.degrees(math.atan((3.5 + s * 0.6) / dt)):
            return False
    for a in TRUSSES:
        tx, tz = ring_pt(a, 6)
        if math.hypot(x - tx, z - tz) < 2.0 + s * 0.7:
            return False
    return True


def floaty_spots():
    """The floating hearts, stars, notes and disco balls: (x, y, z, size, direction, kind) each, kind i % 4 (0 heart,
    1 star, 2 note, 3 disco ball), near the lobby's sizes (they are closer), none in or behind a stand, none piled
    into another. Floaty i goes in group i % FLOAT_GROUPS."""
    rng = random.Random(32)
    spots = []
    for _ in range(5000):
        if len(spots) == FLOATIES:
            break
        a = rng.uniform(0, 360)
        if abs(((a - RESPAWN_DIR) + 180) % 360 - 180) < 14:
            continue
        off, y, s = rng.uniform(6, 20), rng.uniform(2, 26), rng.uniform(2.5, 5.0)
        x, z = ring_pt(a, off)
        kind = len(spots) % (DISCO + 1)
        if not in_view(x, y, z, s) or any(math.dist((x, y, z), q[:3]) < (s + q[3]) * 0.9 for q in spots):
            continue
        if kind == DISCO and any(q[5] == DISCO and math.dist((x, y, z), q[:3]) < DISCO_GAP for q in spots):
            continue                                        # (disco balls side by side read as a pair)
        spots.append((x, y, z, s, a, kind))
    return spots


def pad_spots(count=PAD_COUNT, gap=12.0, middle=8.0, seed=41):
    """The jump pads' centres (x, z): each in the middle of a tile (it falls with its tile in the keyboard collapse:
    src/client/floor/floor.ts), at random but evenly spread over the whole floor - each at least `gap` from the others and
    from where the party lands, `middle` from where the boss starts, and out of the landing shots' lane (random tiles,
    kept when far enough: no rows, no corners), not on the two outermost rings of tiles."""
    rng = random.Random(seed)
    tc, tr = NX // TILE, NZ // TILE
    for _ in range(200):                       # (a draw that boxes itself in starts again)
        taken = [LANDING]
        for _ in range(2000):
            p = tuple(round(v, 2) for v in tile_centre(rng.randint(2, tc - 3), rng.randint(2, tr - 3)))
            if math.dist(p, BOSS_START) >= middle and lane_dist(p) >= LANE and all(math.dist(p, q) >= gap for q in taken):
                taken.append(p)
                if len(taken) == count + 1:
                    return taken[1:]
    raise ValueError("no room for %d pads %g m apart" % (count, gap))



def lane_dist(p, past=8.0):
    """How far p is from the landing shots' lane: the line from the landing to the boss's start, on `past` beyond it."""
    (ax, az), (bx, bz) = LANDING, BOSS_START
    length = math.hypot(bx - ax, bz - az)
    ux, uz = (bx - ax) / length, (bz - az) / length
    t = max(0.0, min(length + past, (p[0] - ax) * ux + (p[1] - az) * uz))
    return math.dist(p, (ax + ux * t, az + uz * t))


PADS = pad_spots()


def disco_radius(s):
    """A disco ball's radius for a floaty of size s."""
    return s * 0.6


# the boss's tornadoes (models/arena.py builds them, lib/paint.py paints their strokes; src/shared/tornado.ts
# TORNADO: keep the sizes in step): their height; the strokes winding up them, painted on their inner sheet: how many,
# how much of the height each runs (from, to), how many turns it winds over the whole height, its width at its
# thickest (m, on the column; wider where the tornado is wider)
TORNADO_H = 13.0
TORNADO_STROKES = {"n": 18, "len": (0.45, 1.0), "turns": (1.0, 1.35), "w": (1.5, 2.4)}


def tornado_profile(t):
    """A tornado's radius t (0..1) of the way up it: splashing out over the floor at its foot (6 m), its column
    (about 2.3 m, a touch wider higher up), flaring out to a crown at its top (7.5 m)."""
    return 2.2 + 0.2 * t + 3.8 * math.exp(-t / 0.07) + 5.1 * max(0.0, (t - 0.55) / 0.45) ** 2.2


def tornado_curl(t):
    """How far round (turns) its strokes wind over the splash and the crown, besides their steady winding: curling
    round as they spread out over the floor and as they sweep out at the top."""
    return 0.3 * (1 - math.exp(-t / 0.07)) + 0.25 * max(0.0, (t - 0.6) / 0.4) ** 1.5


def tornado_strokes():
    """Its strokes: each from s0 to s1 of the way up, starting a0 turns round, winding `turns` turns over the whole
    height (and the curl), `w` m wide at its thickest. A third start at the floor's splash, a third end up in the
    crown, the rest somewhere between; each third spread evenly round (give or take: none bunched up on one side)."""
    S = TORNADO_STROKES
    rnd = random.Random(41)
    per = math.ceil(S["n"] / 3)
    out = []
    for i in range(S["n"]):
        length = rnd.uniform(*S["len"])
        s0 = (0.0, 1.0 - length, rnd.uniform(0.0, 1.0 - length))[i % 3]
        a0 = (i // 3 + (i % 3) / 3 + rnd.uniform(-0.25, 0.25)) / per
        turns, w = rnd.uniform(*S["turns"]), rnd.uniform(*S["w"])
        rnd.uniform(0.0, 0.25)          # (how far out of the surface each was, when they were models of their own)
        out.append({"s0": s0, "s1": s0 + length, "a0": a0, "turns": turns, "w": w})
    return out
