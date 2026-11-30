"""The lobby: a big round floating plaza (76 m across) of pink-and-white checkers with a puffy polka rim, on candy
clouds, in the lobby's frame (origin at its centre, floor top at y 0; players spawn south of the centre, the panda's
launch pad stands north at the end of the piano path).

- Lobby_Plaza: the disc, its rim, its underside, the clouds it sits on and big floor stickers (collider: the disc's top).
  A model of its own: much of it is under the floor, which the cleanup of the things standing on the floor (GROUNDED)
  would take for hidden
- Lobby_Static: everything standing still on the plaza's floor, as one model (one file, each material drawn once):
  - the panda's launch pad at z LAUNCH_Z: a round dais of three low steps whose top step (radius LAUNCH_TOP_R, ringed
    with a pink glow) is meant as the place players gather, and at its back two speaker-tower pillars under a candy
    arch, a lemon marquee ringed with bulbs (its name: ../scene.py lobby:Sign), and a big panda plushie in headphones
    on a pedestal between them
  - lollipops, gumdrops, stars on springs, candy canes and the two leaderboards (blank screens: the scene writes on
    them, src/client/lobby/leaderboards.ts)
  - the black-and-white decorations: plushies, the piano path's plate, speakers, headphones, record cradles, bamboo
    and gifts (lobby_props.py)
- Lobby_Sky: clouds all round (scenery)
- Lobby_Floaties_0..2: inflatable hearts, stars and music notes floating all round, and the heart balloons on strings
  over the plaza's edge, in three groups (each bobs on its own; scenery)
- lobby_library.py: every distinct piece of the above once, for the library .blend
- the black-and-white decorations' pieces, and the models code moves (the records, the piano keys): lobby_props.py

The numbers the scene places things by (LAUNCH_Z, DAIS_TOP, ...) are mirrored in ../scene.py.
"""
import math
import random

import geo as G
from shapes import balloon_heart, balloon_star, cloud_puff, floaty, speaker_box, sticker_quad

R = 38.0
# the launch pad (keep in step with ../scene.py): three low steps an avatar walks up
LAUNCH_Z = 20.0
DAIS = [(7.4, 0.25, "PolkaBlack"), (6.5, 0.5, "white"), (5.6, 0.75, "PolkaPink")]
DAIS_TOP = 0.75
LAUNCH_TOP_R = 5.6
# the pillars, the arch and the panda stand at the back of the top step, leaving its front free to stand on
BACK = 2.0
# the models standing on the plaza's floor (build.py strips faces lying face down on it)
GROUNDED = ("Lobby_Static",)
PILLAR_X = 3.3
PILLAR_TOP = DAIS_TOP + 7.4


def plaza_disc(m):
    """The plaza itself: the checker disc, its puffy polka rim and its underside."""
    outline = G.circle_outline(R, 112)
    top = G.prism(outline, -0.7, 0.0)
    G.uv_planar(top, "y", 4.0)
    m.add(top, "CheckerFloor")
    pts = [(x, 0.2, z) for x, z in outline]
    rim = G.tube(pts, 0.85, 8, closed=True)
    # 45 tiles round the 239 m ring and one round the 5.3 m tube: dots about 1.3 m apart both ways, so they stay round
    G.uv_ring(rim, R, 0.2, 45, 1)
    m.add(rim, "PolkaPink", 0.12)
    under = G.prism(G.circle_outline(R - 1.5, 64), -4.0, -0.6, bevel=1.4, bevel_steps=3)
    m.add(under, "lav", 0.15)


def _clouds(seed, n, r0, r1, size0, size1, y, balls, edge=None):
    """n random clouds round the centre, r0..r1 out: (x, y, z, size, seed of its shape, balls) each. y(size, rng):
    the cloud's height. Each has its own seed, so the library can build each one alone, just as it is here."""
    rng = random.Random(seed)
    out = []
    for _ in range(n):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(r0, r1)
        size = rng.uniform(size0, size1)
        if edge:
            # keep the whole cloud inside the scene: it spreads about 2.2 x size either way along its length (turned
            # to face the plaza, that can lie any way)
            hx = hz = 2.2 * size
            r = min(r, (edge - hx) / max(abs(math.sin(a)), 1e-6), (edge - hz) / max(abs(math.cos(a)), 1e-6))
        out.append((math.sin(a) * r, y(size, rng), math.cos(a) * r, size, rng.randrange(1 << 30), balls))
    return out


# under the plaza: a puff's top reaches ~1.05 x size above its centre, so keep it inside the underside (below y -1)
PLAZA_CLOUDS = _clouds(12, 24, 0, 32, 6, 9, lambda size, rng: -1.0 - 1.05 * size - rng.uniform(0, 2), 4)
# all round the plaza, out beyond it and below its floor
SKY_CLOUDS = _clouds(9, 26, 66, 120, 5, 9, lambda size, rng: rng.uniform(3, 24), 5, edge=95.0)


def add_clouds(m, clouds, seg=10, rings=6):
    """Each cloud turned side-on to the plaza: its length runs round the plaza, its broad side faces the centre."""
    for x, y, z, size, seed, balls in clouds:
        t = G.Model("_cloud")
        cloud_puff(t, 0, 0, 0, size, random.Random(seed), balls, seg, rings)
        yaw = math.degrees(math.atan2(x, z))         # (the cloud's length, x, then runs across the line to the centre)
        for bm, mat in t.parts:
            G.move(bm, (x, y, z), rot=(0, yaw, 0))
            m.parts.append((bm, mat))


def build_plaza(col):
    m = G.Model("Lobby_Plaza")
    plaza_disc(m)
    add_clouds(m, PLAZA_CLOUDS, 8, 5)        # under the floor, seen from afar: coarser balls
    # big stickers on the floor
    spots = ((-16, -12, 4.4, 20), (17, -10, 4.0, -15), (-24, 6, 3.8, 40), (25, 8, 4.2, -30), (-10, 26, 3.6, 10),
             (11, 27, 3.4, -20), (0, -30, 3.6, 0), (-28, -14, 3.4, 60), (29, -12, 3.6, -50), (-20, 22, 3.2, 25),
             (21, 21, 3.4, -35), (0, -24, 4.4, 0))
    for i, (x, z, s, rot) in enumerate(spots):
        st = sticker_quad((1, 0, 4, 2, 6, 7, 8, 3, 5, 9, 10, 1)[i], s, s)
        G.move(st, (0, 0, 0), rot=(90, 0, 0))
        G.move(st, (x, 0.03, z), rot=(0, rot, 0))
        m.add(st, "Stickers")
    obj = m.build(col, smooth=True)
    # the floor, and the puffy rim round it (a tube 0.85 thick round y 0.2)
    G.collider("Lobby_Plaza", G.join([G.prism(G.circle_outline(R, 48), -1.0, 0.0),
                                      G.arc_wall(R - 0.85, R + 0.85, -0.65, 1.05, n=48)]), obj, col)
    return obj


def speaker_tower(t, y0=0.0):
    """A candy speaker tower (one of the launch pad's two pillars): three polka cabinets standing at y0, cones facing
    -z."""
    speaker_box(t, 2.6, 3.2, 2.2, 2, y0)
    speaker_box(t, 2.3, 2.4, 2.0, 1, y0 + 3.2)
    speaker_box(t, 2.0, 1.8, 1.8, 1, y0 + 5.6)


def launch_pad(m, coll, pillars=True):
    """The launch pad's parts into m and its colliders into coll; pillars=False leaves out the two speaker towers."""
    zb = LAUNCH_Z + BACK
    # the dais: three low round steps
    for r, y, mat in DAIS:
        d = G.cylinder(r, 0.0, y, 32)
        G.uv_box(d, 1.6)
        G.move(d, (0, 0, LAUNCH_Z))
        m.add(d, mat, 0.1)
        c = G.cylinder(r, 0.0, y, 24)
        G.move(c, (0, 0, LAUNCH_Z))
        coll.append(c)
    # a ring of light rising from the top step, see-through and fading upwards: the spot to go to (at the step's edge,
    # flush with the glow ring's outside)
    light_ring(m, LAUNCH_TOP_R - 0.05, DAIS_TOP + 0.02, 4.5, (0, LAUNCH_Z))
    # a pink glow ring round the top step's edge
    glow = G.torus(LAUNCH_TOP_R - 0.12, 0.07, 36, 6)
    G.move(glow, (0, DAIS_TOP + 0.01, LAUNCH_Z))
    m.add(glow, "glow_pink")
    # the pillars: speaker towers at the back, cones facing the path
    for sx in ((-1, 1) if pillars else ()):
        t = G.Model("_t")
        speaker_tower(t, DAIS_TOP)
        for bm, mat in t.parts:
            G.move(bm, (sx * PILLAR_X, 0, zb))
            m.parts.append((bm, mat))
        t.parts = []
        coll.append(G.box(2.6, 7.4, 2.2, (sx * PILLAR_X, DAIS_TOP + 3.7, zb)))
    # the arch: a tube, so its stripes follow it round like a candy cane's
    arc = [(math.cos(a) * PILLAR_X, PILLAR_TOP + math.sin(a) * PILLAR_X, zb) for a in (i / 16 * math.pi for i in range(17))]
    m.add(G.tube(arc, 0.5, 12, uv=1), "Candy", 0.12)
    marquee = G.rounded_box(6.8, 1.6, 0.7, 0.25, 1, PILLAR_TOP + 0.2)
    G.move(marquee, (0, 0, zb - 0.45))
    m.add(marquee, "lemon", 0.12)
    for k in range(20):
        u = (k % 10) / 9
        bulb = G.sphere(0.15, 0.15, 0.1, 8, 5)
        G.move(bulb, (-3.15 + 6.3 * u, PILLAR_TOP + (1.72 if k < 10 else 0.28), zb - 0.8))
        m.add(bulb, ("glow_pink", "glow_white")[k % 2])
    # a big panda plushie in headphones on a pedestal, between the pillars, facing the path
    from lobby_props import plushie       # (here: lobby_props imports this module)
    ped = G.lathe([(1.5, 0.0), (1.45, 0.15), (0.95, 0.3), (0.85, 1.0), (1.25, 1.15), (1.3, 1.35), (0.0, 1.4)], 24)
    G.move(ped, (0, DAIS_TOP, zb))
    m.add(ped, "white", 0.05)
    plushie(m, 0, zb, 0, "phones", y0=DAIS_TOP + 1.4, s=2.6)
    coll.append(G.cylinder(1.4, DAIS_TOP, DAIS_TOP + 1.4, 12))
    G.move(coll[-1], (0, 0, zb))
    coll.append(G.box(2.8, 4.2, 2.8, (0, DAIS_TOP + 1.4 + 2.1, zb - 0.3)))


def light_ring(m, r, y0, h, c, seg=36):
    """An open wall of light, radius r, h tall from y0, round c = (x, z): the Aura glow (u round it twice; v up,
    fading out). Two layers, one facing out and one in, so it shows from inside as well."""
    for inward in (False, True):
        bm = G.lathe([(r, y0), (r, y0 + h)], seg, cap_bottom=False, cap_top=False)
        bm.normal_update()
        for f in bm.faces:
            out = f.calc_center_median().x * f.normal.x + f.calc_center_median().z * f.normal.z > 0
            if out == inward:
                f.normal_flip()
        bm.normal_update()
        G.uv_cyl(bm, 2, 1.0)
        uv = bm.loops.layers.uv.active
        for f in bm.faces:
            for l in f.loops:
                # (kept off the texture's very top and bottom: it repeats, and its top row filtered with the
                # bottom one drew a thin bright line along the ring's top)
                l[uv].uv = (l[uv].uv[0], 0.03 + 0.94 * (l.vert.co.y - y0) / h)
        G.move(bm, (c[0], 0, c[1]))
        m.add(bm, "Aura")


def lollipop(m, x, z, h, r, yaw):
    stick = G.lathe([(0.18, 0.0), (0.18, h)], 8, cap_bottom=False)      # (its foot on the floor: no cap)
    G.uv_cyl(stick, 1, 1.13)     # one square tile round the 1.13 m stick: broad stripes wrapping at 45 degrees
    G.move(stick, (x, 0, z))
    m.add(stick, "Candy", 0.05)
    disc = G.cylinder(r, -0.25, 0.25, 22)
    G.move(disc, (0, 0, 0), rot=(90, 0, 0))
    G.uv_fit(disc, "z", (-r, r, -r, r, -1, 1))       # its true radius (fitted to its bounds, the swirl stretched)
    G.move(disc, (x, h + r * 0.9, z), rot=(0, yaw, 0))
    m.add(disc, "Swirl", 0.1)


GUMDROP_MATS = ["PolkaLemon", "PolkaCyan", "PolkaBubble", "PolkaLav"]


def gumdrop(m, x, z, s, mat):
    """A round gumdrop s wide (radius) and 1.1 s tall: a dome that rises steeply from the floor and rounds over."""
    prof = [(s * math.cos(t) ** 0.8, 1.1 * s * math.sin(t) ** 0.8) for t in (i / 5 * math.pi / 2 for i in range(6))]
    prof[-1] = (0.0, 1.1 * s)
    g = G.lathe(prof, 16)
    G.uv_dome(g, prof, 1.4 * s)
    G.move(g, (x, 0, z))
    m.add(g, mat, 0.08)


STAR_Y = 8.2


def spring_star(m, x, z, c, yaw, roll):
    """A puffy star in colour c on a white coil spring, its centre STAR_Y up. The spring rises in 0.35 m turns, then
    narrows onto the star's centre line and ends 0.35 m below its centre, inside the star (its lowest notch is 0.6 m
    below the centre)."""
    top = STAR_Y - 0.35
    coil = []
    for k in range(round(top / 0.24) + 1):
        y = k * 0.24                                 # a turn every 2.2 m, 9 points a turn, a 4-sided wire
        r = 0.35 * min(1.0, (top - y) / 0.9)
        a = y / 2.2 * math.tau
        coil.append((math.sin(a) * r + x, y, math.cos(a) * r + z))
    m.add(G.soft_all(G.tube(coil, 0.07, 4)), "white")          # shaded smooth: it reads round
    star = balloon_star(1.3, 0.6, 0.28)
    G.move(star, (0, 0, 0), rot=(-90, 0, 0))
    G.move(star, (x, STAR_Y, z), rot=(0, yaw, roll))
    m.add(star, c, 0.1)


def candy_cane(m, x, z, yaw=0.0):
    """A giant candy cane, 5.3 m tall, striped along its length, its hook curling towards +x turned yaw about y (180:
    towards -x)."""
    post = [(0.0, y, 0.0) for y in (0.0, 4.5)]
    hook = [(0.8 - math.cos(a) * 0.8, 4.5 + math.sin(a) * 0.8, 0.0) for a in [i / 9 * math.pi for i in range(1, 10)]]
    cane = G.tube(post + hook, 0.22, 10, uv=1)
    G.move(cane, (x, 0, z), rot=(0, yaw, 0))
    m.add(cane, "Candy", 0.06)


def heart_balloon(m, x, y, z, c, yaw, roll):
    """A heart balloon in colour c, its centre y up, on a string from the floor that curves gently up into it (ending
    0.35 m above its tip, inside it)."""
    turn = (-90, yaw, roll)
    h = balloon_heart(2.6, 2.4, 0.55)
    G.move(h, (0, 0, 0), rot=turn)
    G.move(h, (x, y, z))
    m.add(h, c, 0.12)
    ex, ey, ez = G.point((0, 0, -1.2 + 0.35), (x, y, z), turn)
    n = 3                                            # nearly straight: three segments, a 6-sided string
    string = [(x + (ex - x) * u + 0.5 * math.sin(math.pi * u), ey * u, z + (ez - z) * u) for u in (k / n for k in range(n + 1))]
    m.add(G.soft_all(G.tube(string, 0.05, 6)), "white")


# the leaderboards (keep in step with src/shared/layout.ts BOARDS: the scene writes on their screens): x either side of
# the walk to the launch pad (west and east) and z, each turned yaw degrees in towards the walk; the panel's width,
# height and bottom; the screen's inset from the panel's edges
BOARD = {"x": 11.0, "z": 5.0, "yaw": 30.0, "w": 4.2, "h": 3.9, "y0": 1.4, "inset": 0.25}


def info_board(m, x, z, mat, yaw=0.0):
    """A leaderboard: a polka panel (BOARD's size) with a blank dark screen facing -z, held up between two
    candy-striped posts topped with gumballs, a puffy heart on top; at (x, z), turned yaw degrees."""
    w, h, y0, k = BOARD["w"], BOARD["h"], BOARD["y0"], BOARD["inset"]
    top = y0 + h
    t = G.Model("_board")
    for sx in (-1, 1):
        px = sx * (w / 2 + 0.15)
        post = G.lathe([(0.2, 0.0), (0.2, top + 0.3)], 8, cap_bottom=False)
        G.uv_cyl(post, 1, 1.26)
        G.move(post, (px, 0, 0.05))
        t.add(post, "Candy", 0.05)
        ball = G.sphere(0.34, 0.34, 0.34, 10, 6)
        G.move(ball, (px, top + 0.5, 0.05))
        t.add(ball, "lemon", 0.05)
    panel = G.rounded_box(w, h, 0.4, 0.3, 2, y0)
    G.uv_box(panel, 2.0)
    t.add(panel, mat, 0.12)
    screen = G.rounded_box(w - 2 * k, 0.12, h - 2 * k, 0.05, 1)
    G.move(screen, (0, 0, 0), rot=(-90, 0, 0))              # stood up, its face towards -z
    G.move(screen, (0, y0 + h / 2, -0.2))
    t.add(screen, "ink")
    heart = balloon_heart(1.1, 1.0, 0.24, 3, 28)
    G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
    G.move(heart, (0, top + 0.45, 0))
    t.add(heart, "pink", 0.06)
    for bm, mt in t.parts:
        G.move(bm, (x, 0, z), rot=(0, yaw, 0))
        m.parts.append((bm, mt))


def polar(deg, r):
    """A point on the disc: deg clockwise from north (the launch pad), r metres out."""
    a = math.radians(deg)
    return math.sin(a) * r, math.cos(a) * r


LOLLIPOPS = [polar(a, r) + (h, rad) for a, r, h, rad in (
    (38, 30, 5.0, 1.8), (75, 31, 5.8, 2.0), (108, 30, 4.6, 1.6), (145, 29, 5.4, 1.9),
    (215, 29, 5.4, 1.9), (252, 30, 4.6, 1.6), (285, 31, 5.8, 2.0), (322, 30, 5.0, 1.8),
    (60, 19, 3.6, 1.3), (300, 19, 3.6, 1.3))]


def decor(m, coll):
    """The candy decorations into m, their colliders into coll."""
    rng = random.Random(21)
    for x, z, h, r in LOLLIPOPS:
        lollipop(m, x, z, h, r, rng.uniform(-30, 30))
    mats = GUMDROP_MATS
    drops = [polar(a, 34) + (1.0 + 0.25 * (i % 3),) for i, a in enumerate((20, 56, 92, 126, 162, 198, 234, 268, 304, 340))]
    drops += [polar(a, 22) + (0.8,) for a in (25, 95, 130, 230, 265, 335)]
    for i, (x, z, s) in enumerate(drops):
        gumdrop(m, x, z, s * 1.6, mats[i % 4])
    # stars on springs
    for (x, z), c in ((polar(130, 15), "lemon"), (polar(230, 15), "mint"), (polar(80, 24), "sky"), (polar(280, 24), "pink")):
        spring_star(m, x, z, c, rng.uniform(-25, 25), rng.uniform(-10, 10))
    # candy canes: along the walk from the spawn to the launch pad, and round the edge
    # (the walk's canes all hook in over it)
    canes = [(sx * 6, z, 0 if sx < 0 else 180) for z in (-4, 2, 8) for sx in (-1, 1)]
    canes += [polar(a, 35.5) + (0,) for a in (90, 160, 200, 270)]
    for x, z, yaw in canes:
        candy_cane(m, x, z, yaw)
    # the leaderboards, turned in towards the walk (the west one lavender, the east one cyan)
    for sx in (-1, 1):
        x, z, yaw = sx * BOARD["x"], BOARD["z"], sx * BOARD["yaw"]
        info_board(m, x, z, "PolkaLav" if sx < 0 else "PolkaCyan", yaw)
        top = BOARD["y0"] + BOARD["h"]
        coll.append(G.move(G.box(BOARD["w"] + 0.8, top + 1.2, 0.7, (0, (top + 1.2) / 2, 0)), (x, 0, z), rot=(0, yaw, 0)))
    for x, z, h, r in LOLLIPOPS:
        coll.append(G.cylinder(0.3, 0.0, h, 6))
        G.move(coll[-1], (x, 0, z))
    for x, z, s in drops:              # each gumdrop: a squat 8-sided cylinder inside its dome
        coll.append(G.cylinder(s * 1.6 * 0.9, 0.0, s * 1.6 * 0.95, 8))
        G.move(coll[-1], (x, 0, z))


def build_static(col):
    """Lobby_Static: everything standing still on the plaza's floor, one model with one collider."""
    import lobby_props
    m = G.Model("Lobby_Static")
    coll = []
    launch_pad(m, coll)
    decor(m, coll)
    lobby_props.pandas(m, coll)
    lobby_props.music(m, coll)
    lobby_props.party(m, coll)
    obj = m.build(col)
    G.collider("Lobby_Static", G.join(coll), obj, col)
    return obj


FLOAT_GROUPS = 3     # the floaties' groups: one model each, bobbing on its own (src/client/world/motion.ts)
# the heart balloons on strings: ((x, z), y of the heart's centre, colour)
BALLOONS = [(polar(250, 33), 9, "pink"), (polar(110, 33), 10, "cyan"), (polar(352, 30), 12, "lav"),
            (polar(40, 24), 11, "pink"), (polar(318, 23), 10, "lemon"), (polar(170, 31), 9, "bubble"),
            (polar(190, 31), 11, "mint")]


def build_sky(col):
    """The clouds all round, and the floaties in FLOAT_GROUPS models (floaty i in group i % FLOAT_GROUPS)."""
    rng = random.Random(8)
    m = G.Model("Lobby_Sky")
    groups = [G.Model("Lobby_Floaties_%d" % g) for g in range(FLOAT_GROUPS)]
    for i in range(30):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(50, 82)
        y = rng.uniform(8, 40)
        s = rng.uniform(3, 7)
        kind = i % 3
        bm = floaty(kind, s)
        mat = rng.choice((["pink", "bubble", "cyan", "lemon", "lav"], ["lemon", "mint", "sky", "white", "peach"], ["lav", "cyan", "pink"])[kind])
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        G.move(bm, (0, 0, 0), rot=(rng.uniform(-20, 20), math.degrees(a) + 180 + rng.uniform(-30, 30), rng.uniform(-25, 25)))
        G.move(bm, (math.sin(a) * r, y, math.cos(a) * r))
        groups[i % FLOAT_GROUPS].add(bm, mat, s * 0.04)
    # the heart balloons on strings over the plaza's edge (balloon i in group i % FLOAT_GROUPS, its string bobbing
    # with it)
    hr = random.Random(23)
    for i, ((x, z), y, c) in enumerate(BALLOONS):
        heart_balloon(groups[i % FLOAT_GROUPS], x, y, z, c, hr.uniform(-30, 30), hr.uniform(-12, 12))
    add_clouds(m, SKY_CLOUDS)
    return [m.build(col)] + [g.build(col) for g in groups]


def build_all(col):
    import lobby_props
    return [build_plaza(col), build_static(col)] + build_sky(col) + lobby_props.build_all(col)
