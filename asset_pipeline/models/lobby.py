"""The lobby: a big round floating plaza (76 m across) of pink-and-white checkers with a puffy polka rim, on candy
clouds, in the lobby's frame (origin at its centre, floor top at y 0; players spawn south of the centre, the panda's
altar stands north at the end of the piano path).

- Lobby_Plaza: the disc, its rim, its underside, the clouds it sits on and big floor stickers (collider: the disc's top)
- Lobby_Altar: the panda's altar at z ALTAR_Z: a round dais of three low steps whose top step (radius ALTAR_TOP_R,
  ringed with a pink glow) is meant as the place players gather, and at its back two speaker-tower pillars under a
  candy arch, a lemon marquee ringed with bulbs (room for a sign), and a big heart on a pedestal between them
- Lobby_Decor: lollipops, gumdrops, stars on springs, candy-cane lamps, heart balloons and two phone-shaped boards
  (blank screens, room for text)
- Lobby_Sky: inflatable hearts, stars, music notes and clouds floating all round (scenery)
- lobby_library.py: every distinct piece of the above once, for the library .blend
- the black-and-white decorations (plushies, panda sofas, the piano path, speakers, records, bamboo, gifts):
  lobby_props.py

The numbers the scene places things by (ALTAR_Z, DAIS_TOP, ...) are mirrored in ../scene.py.
"""
import math
import random

import geo as G
from shapes import cloud_puff, floaty, speaker_box, sticker_quad

R = 38.0
# the altar (keep in step with ../scene.py): three low steps an avatar walks up
ALTAR_Z = 20.0
DAIS = [(7.4, 0.25, "PolkaBlack"), (6.5, 0.5, "white"), (5.6, 0.75, "PolkaPink")]
DAIS_TOP = 0.75
ALTAR_TOP_R = 5.6
# the pillars, the arch and the heart stand at the back of the top step, leaving its front free to stand on
BACK = 2.0
PILLAR_X = 3.3
PILLAR_TOP = DAIS_TOP + 7.4


def plaza_disc(m):
    """The plaza itself: the checker disc, its puffy polka rim and its underside."""
    outline = G.circle_outline(R, 128)
    top = G.prism(outline, -0.7, 0.0)
    G.uv_planar(top, "y", 4.0)
    m.add(top, "CheckerFloor")
    pts = [(x, 0.2, z) for x, z in outline]
    pts.append(pts[0])
    rim = G.tube(pts, 0.85, 10, caps=False)
    G.uv_cyl(rim, 40, 2)
    m.add(rim, "PolkaPink", 0.12)
    under = G.prism(G.circle_outline(R - 1.5, 64), -4.0, -0.6, bevel=1.4, bevel_steps=3)
    m.add(under, "lav", 0.15)


def build_plaza(col):
    m = G.Model("Lobby_Plaza")
    plaza_disc(m)
    rng = random.Random(12)
    for i in range(24):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0, 32)
        size = rng.uniform(6, 9)
        # a puff's top reaches ~1.05 x size above its centre: keep it inside the underside (below y -1)
        cloud_puff(m, math.sin(a) * r, -1.0 - 1.05 * size - rng.uniform(0, 2), math.cos(a) * r, size, rng, 4)
    # big stickers on the floor
    spots = ((-16, -12, 4.4, 20), (17, -10, 4.0, -15), (-24, 6, 3.8, 40), (25, 8, 4.2, -30), (-10, 26, 3.6, 10),
             (11, 27, 3.4, -20), (0, -30, 3.6, 0), (-28, -14, 3.4, 60), (29, -12, 3.6, -50), (-20, 22, 3.2, 25),
             (21, 21, 3.4, -35), (0, -24, 4.4, 0))
    for i, (x, z, s, rot) in enumerate(spots):
        st = sticker_quad((1, 0, 4, 2, 7, 12, 13, 6, 9, 14, 15, 3)[i], s, s)
        G.move(st, (0, 0, 0), rot=(90, 0, 0))
        G.move(st, (x, 0.03, z), rot=(0, rot, 0))
        m.add(st, "Stickers")
    obj = m.build(col, smooth=True)
    G.collider("Lobby_Plaza", G.prism(G.circle_outline(R, 48), -1.0, 0.0), obj, col)
    return obj


def altar_pillar(t, y0=0.0):
    """One pillar of the altar: a speaker tower of three cabinets standing at y0, cones facing -z."""
    speaker_box(t, 2.6, 3.2, 2.2, 2, y0)
    speaker_box(t, 2.3, 2.4, 2.0, 1, y0 + 3.2)
    speaker_box(t, 2.0, 1.8, 1.8, 1, y0 + 5.6)


def altar(m, coll, pillars=True):
    """The altar's parts into m and its colliders into coll; pillars=False leaves out the two speaker towers."""
    zb = ALTAR_Z + BACK
    # the dais: three low round steps
    for r, y, mat in DAIS:
        d = G.cylinder(r, 0.0, y, 64)
        G.uv_box(d, 1.6)
        G.move(d, (0, 0, ALTAR_Z))
        m.add(d, mat, 0.1)
        c = G.cylinder(r, 0.0, y, 24)
        G.move(c, (0, 0, ALTAR_Z))
        coll.append(c)
    # a pink glow ring round the top step's edge
    glow = G.torus(ALTAR_TOP_R - 0.12, 0.07, 72, 6)
    G.move(glow, (0, DAIS_TOP + 0.01, ALTAR_Z))
    m.add(glow, "glow_pink")
    # the pillars: speaker towers at the back, cones facing the path
    for sx in ((-1, 1) if pillars else ()):
        t = G.Model("_t")
        altar_pillar(t, DAIS_TOP)
        for bm, mat in t.parts:
            G.move(bm, (sx * PILLAR_X, 0, zb))
            m.parts.append((bm, mat))
        t.parts = []
        coll.append(G.box(2.6, 7.4, 2.2, (sx * PILLAR_X, DAIS_TOP + 3.7, zb)))
    arch = G.torus(PILLAR_X, 0.5, 40, 10, math.pi)
    G.move(arch, (0, 0, 0), rot=(-90, 0, 0))
    G.uv_cyl(arch, 10, 1)
    G.move(arch, (0, PILLAR_TOP, zb))
    m.add(arch, "Candy", 0.12)
    marquee = G.superellipsoid(3.4, 0.8, 0.35, 6, 32, 10)
    G.move(marquee, (0, PILLAR_TOP + 1.0, zb - 0.45))
    m.add(marquee, "lemon", 0.12)
    for k in range(20):
        u = (k % 10) / 9
        bulb = G.sphere(0.15, 0.15, 0.1, 8, 5)
        G.move(bulb, (-3.15 + 6.3 * u, PILLAR_TOP + (1.72 if k < 10 else 0.28), zb - 0.8))
        m.add(bulb, ("glow_pink", "glow_white")[k % 2])
    # the heart on its pedestal, between the pillars
    ped = G.lathe([(0.9, 0.0), (0.85, 0.15), (0.45, 0.3), (0.38, 1.4), (0.7, 1.55), (0.75, 1.75), (0.0, 1.8)], 24)
    G.move(ped, (0, DAIS_TOP, zb))
    m.add(ped, "white", 0.05)
    coll.append(G.cylinder(0.8, DAIS_TOP, DAIS_TOP + 1.8, 10))
    G.move(coll[-1], (0, 0, zb))
    heart = G.puffy(G.heart_outline(3.0, 2.7), 0.45)
    G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
    G.move(heart, (0, DAIS_TOP + 1.8 + 1.55, zb))
    m.add(heart, "pink", 0.12)


def build_altar(col):
    m = G.Model("Lobby_Altar")
    coll = []
    altar(m, coll)
    obj = m.build(col)
    G.collider("Lobby_Altar", G.join(coll), obj, col)
    return obj


def lollipop(m, x, z, h, r, yaw):
    stick = G.cylinder(0.18, 0.0, h, 10)
    G.uv_cyl(stick, 2, 1)
    G.move(stick, (x, 0, z))
    m.add(stick, "Candy", 0.05)
    disc = G.cylinder(r, -0.25, 0.25, 32)
    G.move(disc, (0, 0, 0), rot=(90, 0, 0))
    G.uv_fit(disc, "z")
    G.move(disc, (x, h + r * 0.9, z), rot=(0, yaw, 0))
    m.add(disc, "Swirl", 0.1)
    bow = G.puffy(G.heart_outline(0.9, 0.8), 0.1)
    G.move(bow, (0, 0, 0), rot=(-90, 0, 180))
    G.move(bow, (x, h - 0.1, z - 0.2), rot=(0, yaw, 0))
    m.add(bow, "cyan", 0.04)


def gumdrop(m, x, z, s, mat):
    g = G.lathe([(1.0 * s, 0.0), (1.0 * s, 0.25 * s), (0.85 * s, 0.9 * s), (0.5 * s, 1.35 * s), (0.0, 1.5 * s)], 24)
    G.uv_cyl(g, 3, 1.2 * s)
    G.move(g, (x, 0, z))
    m.add(g, mat, 0.08)


def spring_star(m, x, z, c, yaw, roll):
    """A puffy star in colour c on a white coil spring, 8.2 m up."""
    coil = [(math.sin(t * 0.5) * 0.35 + x, t * 0.12, math.cos(t * 0.5) * 0.35 + z) for t in range(0, 60)]
    m.add(G.tube(coil, 0.07, 6, caps=False), "white")
    star = G.puffy(G.star_outline(1.3, 0.6), 0.28)
    G.move(star, (0, 0, 0), rot=(-90, 0, 0))
    G.move(star, (x, 8.2, z), rot=(0, yaw, roll))
    m.add(star, c, 0.1)


def cane_lamp(m, x, z):
    """A candy-cane lamp post hooking towards +x, a glowing lemon bulb hanging from it."""
    cane = [(x, 0, z), (x, 4.5, z)] + [(x + 0.8 - math.cos(a) * 0.8, 4.5 + math.sin(a) * 0.8, z) for a in [i / 8 * math.pi for i in range(1, 9)]]
    tube = G.tube(cane, 0.22, 10)
    G.uv_cyl(tube, 2, 0.8)
    m.add(tube, "Candy", 0.06)
    bulb = G.sphere(0.45, 0.45, 0.45, 12, 8)
    G.move(bulb, (x + 1.6, 4.0, z))
    m.add(bulb, "glow_lemon", 0.05)


def heart_balloon(m, x, y, z, c, yaw, roll):
    """A puffy heart balloon in colour c, y up, on a string to the floor."""
    h = G.puffy(G.heart_outline(2.6, 2.4), 0.55)
    G.move(h, (0, 0, 0), rot=(-90, yaw, roll))
    G.move(h, (x, y, z))
    m.add(h, c, 0.12)
    m.add(G.tube([(x, y - 1.3, z), (x + 0.5, y * 0.5, z), (x, 0, z)], 0.05, 5), "white")


def phone_board(m, x, z, mat):
    """A phone-shaped board on two legs, its blank screen facing -z."""
    phone = G.superellipsoid(2.6, 3.6, 0.35, 6, 24, 10)
    G.move(phone, (x, 4.2, z))
    m.add(phone, mat, 0.12)
    screen = G.superellipsoid(2.25, 3.05, 0.1, 8, 20, 6)
    G.move(screen, (x, 4.3, z - 0.33))
    m.add(screen, "ink")
    cam = G.sphere(0.18, 0.18, 0.06, 8, 5)
    G.move(cam, (x, 7.45, z - 0.36))
    m.add(cam, "glow_cyan")
    for sx in (-1.1, 1.1):
        leg = G.cylinder(0.2, 0.0, 1.0, 8)
        G.move(leg, (x + sx, 0, z))
        m.add(leg, "white")


def polar(deg, r):
    """A point on the disc: deg clockwise from north (the altar), r metres out."""
    a = math.radians(deg)
    return math.sin(a) * r, math.cos(a) * r


LOLLIPOPS = [polar(a, r) + (h, rad) for a, r, h, rad in (
    (38, 30, 5.0, 1.8), (75, 31, 5.8, 2.0), (108, 30, 4.6, 1.6), (145, 29, 5.4, 1.9),
    (215, 29, 5.4, 1.9), (252, 30, 4.6, 1.6), (285, 31, 5.8, 2.0), (322, 30, 5.0, 1.8),
    (60, 19, 3.6, 1.3), (300, 19, 3.6, 1.3))]
BOARDS_X, BOARDS_Z = 13.0, -4.0


def build_decor(col):
    rng = random.Random(21)
    m = G.Model("Lobby_Decor")
    for x, z, h, r in LOLLIPOPS:
        lollipop(m, x, z, h, r, rng.uniform(-30, 30))
    mats = ["PolkaLemon", "PolkaCyan", "PolkaBubble", "PolkaLav"]
    drops = [polar(a, 34) + (1.0 + 0.25 * (i % 3),) for i, a in enumerate((20, 56, 92, 126, 162, 198, 234, 268, 304, 340))]
    drops += [polar(a, 22) + (0.8,) for a in (25, 95, 130, 230, 265, 335)]
    for i, (x, z, s) in enumerate(drops):
        gumdrop(m, x, z, s * 1.6, mats[i % 4])
    # stars on springs
    for (x, z), c in ((polar(130, 15), "lemon"), (polar(230, 15), "mint"), (polar(80, 24), "sky"), (polar(280, 24), "pink")):
        spring_star(m, x, z, c, rng.uniform(-25, 25), rng.uniform(-10, 10))
    # candy-cane lamp posts: along the walk from the spawn to the altar, and round the edge
    lamps = [(sx * 6, z) for z in (-10, -1, 8) for sx in (-1, 1)] + [polar(a, 35.5) for a in (90, 160, 200, 270)]
    for x, z in lamps:
        cane_lamp(m, x, z)
    # heart balloons on strings
    for (x, z), y, c in ((polar(250, 33), 9, "pink"), (polar(110, 33), 10, "cyan"), (polar(352, 30), 12, "lav"),
                         (polar(40, 24), 11, "pink"), (polar(318, 23), 10, "lemon"), (polar(170, 31), 9, "bubble"),
                         (polar(190, 31), 11, "mint")):
        heart_balloon(m, x, y, z, c, rng.uniform(-30, 30), rng.uniform(-12, 12))
    # phone-shaped boards
    for x in (-BOARDS_X, BOARDS_X):
        phone_board(m, x, BOARDS_Z, "PolkaLav" if x < 0 else "PolkaCyan")
    obj = m.build(col)
    coll = [G.box(5.2, 7.8, 0.7, (x, 3.9, BOARDS_Z)) for x in (-BOARDS_X, BOARDS_X)]
    for x, z, h, r in LOLLIPOPS:
        coll.append(G.cylinder(0.3, 0.0, h, 6))
        G.move(coll[-1], (x, 0, z))
    G.collider("Lobby_Decor", G.join(coll), obj, col)
    return obj


def build_sky(col):
    rng = random.Random(8)
    m = G.Model("Lobby_Sky")
    for i in range(30):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(56, 90)
        y = rng.uniform(-18, 34)
        s = rng.uniform(3, 7)
        kind = i % 3
        bm = floaty(kind, s)
        mat = rng.choice((["pink", "bubble", "cyan", "lemon", "lav"], ["lemon", "mint", "sky", "white", "peach"], ["lav", "cyan", "pink"])[kind])
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        G.move(bm, (0, 0, 0), rot=(rng.uniform(-20, 20), math.degrees(a) + 180 + rng.uniform(-30, 30), rng.uniform(-25, 25)))
        G.move(bm, (math.sin(a) * r, y, math.cos(a) * r))
        m.add(bm, mat, s * 0.04)
    for i in range(26):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(50, 88)
        cloud_puff(m, math.sin(a) * r, rng.uniform(-30, -6), math.cos(a) * r, rng.uniform(6, 12), rng, 5)
    return m.build(col)


def build_all(col):
    import lobby_props
    return [build_plaza(col), build_altar(col), build_decor(col), build_sky(col)] + lobby_props.build_all(col)
