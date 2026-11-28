"""Where things stand in the arena, in plain Python (no Blender): read by the models (arena.py) and by the scene
(../scene.py), so the two always agree. All in the arena's frame: origin at the floor's centre, the keys' tops at
y 0, angles in degrees clockwise from north (+z). Keep the floor's numbers in step with src/client/arena.ts.
"""
import math
import random

# the floor: NX x NZ keys PITCH apart, in tiles of TILE x TILE keys (each its own entity); the letters repeat every
# BLOCK x BLOCK keys, so a block's tiles are the floor's 16 tile models (src/shared/attacks.ts TILE, TC, TR)
PITCH = 1.6
NX, NZ, BLOCK = 48, 36, 12
TILE = 3
HX, HZ = NX * PITCH / 2, NZ * PITCH / 2
RESPAWN_DIR = 180     # the respawn cloud's direction from the floor's centre (south)
# the respawn cloud: its centre this far past the floor's edge that way, its top this high over the keys, its
# radius (src/client/hearts.ts RESPAWN)
RESPAWN = {"off": 12.0, "up": 8.0, "r": 4.5}
TOWERS = (0, 50, 90, 130, 230, 270, 310)   # the speaker towers' directions (9.5 m past the floor's edge)
TRUSSES = (35, 145, 215, 325)              # the light trusses' (6 m past it)
STAND_Y = 2.5         # the towers and trusses (and their clouds) stand this much higher than the floor
# the jump pads: how many, how far they reach; where they stand: pad_spots() (PADS)
PAD_COUNT = 10
PAD_RADIUS = 1.6
# where players arrive on the floor (src/client/places.ts ARENA_ARRIVAL): no pad right there
ARRIVAL = (0.0, -24.0)
# the floating things: how many, in how many groups (each group one model, bobbing on its own)
FLOATIES = 32
FLOAT_GROUPS = 3
DISCO = 3             # every DISCO + 1th floaty is a disco ball (its own entity: it turns)
DISCO_GAP = 14.0      # disco balls at least this far apart
# the drop tube the party falls down into the arena (src/client/drop.ts): its centre (x, z) over the floor, its
# bottom's height over the keys, its height and radius
# (over the middle key of a tile of 3 x 3 keys: the party lands on that key, its tile round it)
TUBE_X, TUBE_Z = 2.4, -21.6
TUBE_BOTTOM, TUBE_H, TUBE_R = 14.0, 100.0, 6.0


def tile_centre(c, r):
    """Tile (c, r)'s centre (x, z): c across west to east, r deep south to north."""
    return (c * TILE + TILE / 2 - NX / 2) * PITCH, (r * TILE + TILE / 2 - NZ / 2) * PITCH


def tile_model(c, r):
    """Which of the 16 tile models tile (c, r) is (its place in its block: row * 4 + column)."""
    n = BLOCK // TILE
    return (r % n) * n + c % n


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
    src/client/floor.ts), at random but evenly spread over the whole floor, its middle too - each at least `gap` from
    the others and from where players arrive, and `middle` from the floor's middle (where the boss stands at the
    start; random tiles, kept when far enough: no rows, no corners), not on the two outermost rings of tiles."""
    rng = random.Random(seed)
    tc, tr = NX // TILE, NZ // TILE
    for _ in range(200):                       # (a draw that boxes itself in starts again)
        taken = [ARRIVAL]
        for _ in range(2000):
            p = tuple(round(v, 2) for v in tile_centre(rng.randint(2, tc - 3), rng.randint(2, tr - 3)))
            if math.dist(p, (0.0, 0.0)) >= middle and all(math.dist(p, q) >= gap for q in taken):
                taken.append(p)
                if len(taken) == count + 1:
                    return taken[1:]
    raise ValueError("no room for %d pads %g m apart" % (count, gap))


PADS = pad_spots()


def disco_radius(s):
    """A disco ball's radius for a floaty of size s."""
    return s * 0.6
