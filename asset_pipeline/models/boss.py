"""The boss: MEGAPAW, a chubby giant rave panda standing on two legs, cute but a little evil (a scowl,
glowing pink heart-pupil eyes under heavy lids, little devil horns and a devil tail). Its pieces below are built
here and joined into one rigged model, Boss, with its clips in boss_rig.py (src/client/boss/boss.ts plays them). Its face looks at -z (the scene turns it to every viewer). In the boss's
frame: origin at the centre of its hit sphere, FEET below it on the floor.

- Boss_Body: a pear-shaped white torso, the panda's black shoulder band, a pale pink belly, a crop top and shorts of
  disco-ball mirror tiles (its skin stepped out at their hems, one surface with the fur), a
  black spiked choker with a heart tag, black legs, platform sneakers on black and white candy soles
- Boss_Head: a big round white head (origin at its centre, HEAD from the body's): black round ears, slanted black eye
  patches (a scowl) with evil eyes (a glowing pink iris, a slit pupil, a heavy lid slanting down to the nose), a black
  heart nose, a smug ':3' mouth, blush, two berry devil horns, cyan headphones. Its face is the lobby plushies' (the same
  head, models/lobby_props.py): the eye patches, the blush and the mouth flat decals hugging it (no ink), only finer
- Boss_Tail: a panda's tail, a short round white puff low on its back; origin at its base (TAIL)
- Boss_Core: a glowing heart on its belly (CORE; only how it looks)
- Boss_Arm_L, Boss_Arm_R: a chubby black arm hanging at the side (shoulder and arm one seamless mesh; origin at the
  shoulder's pivot, SHOULDER on the body) going into a candy cuff and a round paw: toes down, the palm (a pink heart
  pad, pink toe beans) turned half to the thigh, half forward; the scene swings it about the shoulder
- Boss_HeartTower: a heart of the panda's headphones-on shield (three of them hold it up) on its stand (origin on the
  floor): a big glowing red heart, ink outlined, in a glow of red light round its edge (the warnings' walls of light,
  fading out from it), held in four black claws coming out of a small black stand; the heart (its child) turning:
  its clip (TOWER_CLIP), the scene plays it
- Boss_Aura: a glowing wall of light standing round it on the floor (origin at its centre, on the floor), seen
  from inside and out: the scene shows it and turns it on the boss's entrance
- Boss_HeartLine: the straight red line of light from each heart to the panda (the code stretches it)
- Boss_Minion: one of the horde the panda calls: three keycaps as big as the floor's huddled together, each with an
  X on its top (origin on the floor at the trio's middle, its front at -z). The keys are the
  floor's (the keys' atlas, its horde X cell: a slate X on a red key)

Keep FEET, HEAD, TAIL, CORE and SHOULDER in step with src/shared/fight.ts and src/client/boss/boss.ts (and ../scene.py).
"""
import math
import random

import bmesh
from mathutils import Matrix, Vector

import geo as G
import paint
from arena import KEY_HALF, KEY_LEVELS, beam_cone, disco_tiles, keycap
from lobby_props import HR, decal, laid_on_head, rim_band, smile_arc
from shapes import BLACK, mirror_u, soft_sides, sticker_quad

INK_W = 0.12
FEET = -9.0
HEAD = (0.0, 3.25, 0.0)
TAIL = (0.0, -5.1, 2.85)
CORE = (0.0, -3.3, -3.68)      # its back sunk into the clothes
SHOULDER = (2.45, -1.0, 0.0)    # inside the body, under the shoulder band: each arm grows out of it


def spike(length, radius):
    """A cone along +y from the origin."""
    return G.lathe([(radius, 0.0), (radius * 0.55, length * 0.5), (0.0, length)], 8)


TORSO = [(0.0, -5.7), (2.3, -5.6), (3.35, -4.9), (3.75, -3.7), (3.6, -2.4), (3.1, -1.2), (2.3, -0.2), (1.5, 0.45),
         (0.0, 0.6)]


def torso_r(y):
    """The torso's radius at height y (its front is 0.92 of it)."""
    for (r0, y0), (r1, y1) in zip(TORSO, TORSO[1:]):
        if y0 <= y <= y1:
            return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
    return 0.0


def torso_band(y0, y1, out=0.0, steps=1):
    """The torso's skin from y0 to y1 (open at both ends: the bands meet edge to edge), out metres proud of it (its
    clothes: stepping out of the fur at a hem and back in at the other; `steps` even rows high, for their tiles).
    The lowest band closes over its bottom (in rings, tiles there too), the highest over its top."""
    ys = {y0 + (y1 - y0) * i / steps for i in range(steps + 1)}
    if not out:
        ys |= {y for _, y in TORSO if y0 < y < y1}      # (clothes keep even rows: no thin row of tiles)
    prof = [(torso_r(y) + out, y) for y in sorted(ys)]
    bottom = y0 <= TORSO[1][1]
    if out:
        prof = ([] if bottom else [(torso_r(y0), y0)]) + prof + [(torso_r(y1), y1)]
    if bottom:
        (r1, y1_), y_pole = prof[0], TORSO[0][1] - out
        prof = [(0.0, y_pole)] + [(r1 * k, y_pole + (y1_ - y_pole) * k * k) for k in (0.25, 0.5, 0.75)] + prof
    bm = G.lathe(prof, 40, cap_bottom=False, cap_top=False)
    G.move(bm, (0, 0, 0), scale=(1.0, 1.0, 0.92))
    return bm


BELLY = (2.1, 1.9, -3.55)        # the pale pink belly: an oval (half as wide, half as high, its middle's height)


def belly_band(y0, y1):
    """The torso's skin from y0 to y1 with the belly in it: (the fur, the belly), two pieces meeting edge to edge
    along the belly's oval (each row's points on it), so the belly is the skin itself, not a patch on it."""
    rx, ry, cy = BELLY
    ys = sorted({y0, y1} | {y for _, y in TORSO if y0 < y < y1} | {y0 + (y1 - y0) * i / 3 for i in range(4)})
    fur, belly = G.new(), G.new()
    rows = ([], [])
    for y in ys:
        r = torso_r(y)
        half = math.asin(min(0.99, rx * math.sqrt(max(0.0, 1 - ((y - cy) / ry) ** 2)) / r))
        front = -math.pi / 2                         # (the front: -z)
        pts = lambda bm, a0, a1, n: [bm.verts.new((r * math.cos(a), y, r * math.sin(a) * 0.92))
                                    for a in (a0 + (a1 - a0) * i / n for i in range(n + 1))]
        rows[0].append(pts(fur, front + half, front - half + math.tau, 28))
        rows[1].append(pts(belly, front - half, front + half, 8))
    for bm, rs in zip((fur, belly), rows):
        for a, b in zip(rs, rs[1:]):
            for i in range(len(a) - 1):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.normal_update()
        bm.faces.ensure_lookup_table()
        f = bm.faces[len(bm.faces) // 2]
        c = f.calc_center_median()
        if f.normal.dot(Vector((c.x, 0, c.z))) < 0:     # facing out
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.normal_update()
    return fur, belly


def disco_cloth(m, bm, rng):
    """Clothes of disco-ball mirror tiles (about 0.35 m square, like the arena's disco balls'), inked: bm's faces."""
    m.parts.append((G.outline_shell(bm, 0.06), "Ink"))
    disco_tiles(m, bm, rng)


def torso(m):
    """The torso, its fur and its clothes one skin: white fur, the shorts over the hips (from under the body up to
    its hem), white fur again with the pale pink belly in it (the heart core sits on it), the crop top over the chest,
    the panda's black shoulder band up to the neck. The clothes are the skin stepped out (16 cm) at their hems, of
    disco-ball mirror tiles."""
    rng = random.Random(11)
    disco_cloth(m, torso_band(-5.6, -4.25, 0.16, 3), rng)
    # (its edges tucked a little under the clothes' hems: its rows are not theirs)
    fur, belly = belly_band(-4.3, -2.9)
    m.add(fur, "white", INK_W)
    m.add(belly, "blush", INK_W)
    disco_cloth(m, torso_band(-2.95, -1.05, 0.16, 4), rng)
    m.add(torso_band(-1.05, TORSO[-1][1]), BLACK, INK_W)


LEG = [(1.25, FEET + 1.4), (1.18, FEET + 2.6), (1.35, -4.9), (1.5, -4.3)]
HEM_Y = -5.75         # the shorts' legs end here
HEM_R = 1.62          # and are this wide


def leg_r(y):
    for (r0, y0), (r1, y1) in zip(LEG, LEG[1:]):
        if y0 <= y <= y1:
            return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
    return LEG[-1][0]


def leg_parts(sx):
    """A black leg (up to the shorts' hem) with its candy sock (parts: bmesh, material, ink), on side sx."""
    leg = G.lathe([p for p in LEG if p[1] < HEM_Y] + [(leg_r(HEM_Y), HEM_Y)], 16, cap_top=False)
    G.move(leg, (sx * 1.75, 0, 0.1))
    sock = G.torus(1.28, 0.3, 16, 5)
    G.move(sock, (sx * 1.75, FEET + 2.2, 0.1))
    G.uv_cyl(sock, 6, 1)
    return [(leg, BLACK, 0.09), (sock, "CandyCyan", 0.05)]


def sneaker_parts(sx):
    """A platform sneaker (parts: bmesh, material, ink), on side sx: the shoe, its sole, laces, a sticker."""
    shoe = G.superellipsoid(1.55, 0.85, 2.15, 3.2, 18, 8)
    G.move(shoe, (sx * 1.85, FEET + 1.45, -0.45))
    G.uv_box(shoe, 1.6)
    sole = G.superellipsoid(1.7, 0.42, 2.3, 5.0, 18, 6)
    G.move(sole, (sx * 1.85, FEET + 0.42, -0.45))
    G.uv_cyl(sole, 7, 1.0, center=(sx * 1.85, -0.45))   # candy-cane stripes slanting round its rim
    out = [(shoe, "PolkaPink", 0.1), (sole, "CandyBW", 0.1)]
    for k in range(3):
        lace = G.tube([(-0.6, 0, 0), (0.6, 0, 0)], 0.09, 4)
        G.move(lace, (sx * 1.85, FEET + 2.05 - k * 0.12, -1.2 - k * 0.42), rot=(-30, 0, 0))
        out.append((lace, "white", 0.0))
    st = sticker_quad(0 if sx < 0 else 1, 0.9, 0.9)
    G.move(st, (sx * (1.85 + 1.56), FEET + 1.5, -0.4), rot=(0, -sx * 90, 0))
    out.append((st, "Stickers", 0.0))
    return out


def leg_shorts(m, sx):
    """The shorts' leg on side sx: the leg's skin stepped out at the hem, going up into the body, of disco-ball
    mirror tiles."""
    bm = G.lathe([(leg_r(HEM_Y), HEM_Y)] + [(HEM_R, HEM_Y + (LEG[-1][1] - HEM_Y) * i / 3) for i in range(4)]
                 + [(0.0, LEG[-1][1])], 16, cap_bottom=False)     # (as many sides as the leg: its hem on it)
    G.move(bm, (sx * 1.75, 0, 0.1))
    disco_cloth(m, bm, random.Random(12 + sx))


def build_feet(col, sx, what):
    """One leg (what "Leg": with the shorts' leg) or sneaker ("Sneaker") as a piece of its own (the rig moves them
    apart)."""
    m = G.Model("Boss_%s_%s" % (what, "L" if sx > 0 else "R"))
    for bm, mat, ink in (leg_parts if what == "Leg" else sneaker_parts)(sx):
        m.add(bm, mat, ink)
    if what == "Leg":
        leg_shorts(m, sx)
    return m.build(col)


def build_body(col, feet=True):
    """The body; feet: with its legs and sneakers (without: built apart, build_feet)."""
    m = G.Model("Boss_Body")
    torso(m)
    # a black spiked choker with a heart tag
    ch = G.torus(1.75, 0.32, 20, 6)
    G.move(ch, (0, 0.1, 0))
    m.add(ch, BLACK, 0.05)
    for k in range(10):
        a = k / 10 * 360 + 18
        sp = spike(0.55, 0.2)
        G.move(sp, (0, 0, 0), rot=(90, a, 0))
        r = math.radians(a)
        G.move(sp, (math.sin(r) * 1.98, 0.1, math.cos(r) * 1.98))
        m.add(sp, "white", 0.04)
    # (a slab, no ink: its side wall shaded smooth, its faces flat), lying on the fur under the choker: tilted back
    # as the chest slopes there
    tag = soft_sides(G.prism(G.heart_outline(0.8, 0.72, 16), -0.06, 0.06, sharp=40))
    ty = -0.5
    tilt = math.atan(0.92 * (torso_r(ty - 0.05) - torso_r(ty + 0.05)) / 0.1)
    G.move(tag, (0, 0, 0), rot=(-90 + math.degrees(tilt), 0, 0))
    G.move(tag, (0, ty + 0.06 * math.sin(tilt), -0.92 * torso_r(ty) - 0.06 * math.cos(tilt)))
    m.add(tag, "pink")
    # black legs, candy socks and platform sneakers
    for sx in (-1, 1) if feet else ():
        for bm, mat, ink in leg_parts(sx) + sneaker_parts(sx):
            m.add(bm, mat, ink)
        leg_shorts(m, sx)
    return m.build(col)


def build_head(col):
    m = G.Model("Boss_Head")
    R = (3.75, 3.2, 3.3)
    assert R == HR, "the face decals are laid on the plushies' head: keep the two the same"
    head = G.superellipsoid(R[0], R[1], R[2], 2.3, 32, 20)
    m.add(head, "white", INK_W)
    # round black ears with pink insides
    for sx in (-1, 1):
        ear = G.sphere(1.3, 1.3, 0.75, 16, 10)
        inner = G.sphere(0.72, 0.72, 0.2, 12, 6)
        G.move(inner, (0, -0.05, -0.68))
        for bm in (ear, inner):
            G.move(bm, (sx * 2.7, 2.5, -0.35), rot=(0, sx * 12, -sx * 22))
        m.add(ear, BLACK, INK_W)
        m.add(inner, "bubble")
    # little devil horns, curling up and out
    for sx in (-1, 1):
        pts = [(sx * (1.15 + 0.55 * t + 0.25 * t * t), 2.7 + 1.55 * t, -0.9 - 0.25 * t + 0.55 * t * t) for t in (i / 7 for i in range(8))]
        horn = G.tube(pts, [0.42 * (1 - t / 7) + 0.04 for t in range(8)], 8)
        m.add(horn, "berry", 0.08)
    # the eye patches: flat black ovals hugging the head (no ink), slanting down towards the nose (a scowl), the eyes
    # on them: low domes laid onto the head as the plushies' (their rims following its curve), a flat ink edge
    # running out from each rim at the same height
    for sx in (-1, 1):
        m.add(decal(sx * 29, 1, 1.55, 1.15, sx * 22, 28, 3), BLACK)
        r = 0.92
        eye = G.lathe([(r, 0.0), (r * 0.8, 0.1), (r * 0.4, 0.17), (0.0, 0.19)], 24)
        G.move(eye, (0, 0, 0), rot=(-90, 0, 0))
        G.uv_fit(eye, "z", (-r, r, -r, r, -1, 1))
        if sx < 0:
            mirror_u(eye)
        G.move(eye, (0, 0, 0), scale=(1.0, 1.12, 1.0))
        m.add(rim_band(eye, 0.12, sx * 27, 4, 0.07), "ink")
        m.add(laid_on_head(eye, sx * 27, 4, 0.07), "EyeEvil")
    # the muzzle, a black heart nose (a crisp slab, no ink), a smug ':3' mouth (two flat ink arcs on the muzzle)
    muz = G.sphere(1.5, 0.95, 0.8, 16, 8)
    G.move(muz, (0, -1.35, -2.85))
    m.add(muz, "white", 0.06)
    nose = G.prism(G.heart_outline(0.75, 0.62, 24), -0.1, 0.1, sharp=40)
    G.move(nose, (0, 0, 0), rot=(-90, 0, 0))
    G.move(nose, (0, -0.95, -3.62))
    m.add(nose, BLACK)
    for sx in (-1, 1):
        m.add(smile_arc((sx * 0.3, -1.42 + (0.05 if sx > 0 else 0.0)), 0.3, 0.13, (0, -1.35, -2.85), (1.5, 0.95, 0.8),
                        n=14), "ink")
    # blush: flat ovals hugging the cheeks
    for sx in (-1, 1):
        m.add(decal(sx * 52, -24, 0.62, 0.32, 0.0, 20, 2), "bubble")
    # headphones: a candy band over the top (behind the ears): a tube, so its stripes follow it round; polka cups on
    # the sides
    arc = [(math.cos(a) * 3.95, math.sin(a) * 3.95, 0.95) for a in (i / 24 * math.pi for i in range(25))]
    m.add(G.tube(arc, 0.36, 8, uv=2), "CandyCyan", INK_W)
    for sx in (-1, 1):
        cup = G.lathe([(1.35, -0.5), (1.5, -0.25), (1.5, 0.3), (1.25, 0.5), (0.0, 0.58)], 20)
        G.move(cup, (0, 0, 0), rot=(0, 0, -sx * 90))
        G.uv_box(cup, 1.6)
        G.move(cup, (sx * 3.85, -0.1, 0.7))
        m.add(cup, "PolkaCyan", INK_W)
        st = sticker_quad(1 if sx < 0 else 7, 1.4, 1.4)
        G.move(st, (sx * (3.85 + 0.62), -0.1, 0.7), rot=(0, -sx * 90, 0))
        m.add(st, "Stickers")
        led = G.torus(1.5, 0.08, 20, 4)
        G.move(led, (0, 0, 0), rot=(0, 0, 90))
        G.move(led, (sx * 4.05, -0.1, 0.7))
        m.add(led, "glow_pink")
    return m.build(col)


def build_tail(col):
    """A panda's tail: a short round white puff (a big ball, two smaller ones tufting it), poking out of the back."""
    m = G.Model("Boss_Tail")
    for (x, y, z), (rx, ry, rz) in (((0, 0.05, 0.5), (0.95, 0.85, 0.75)), ((-0.35, 0.35, 0.75), (0.5, 0.45, 0.45)),
                                    ((0.4, -0.25, 0.75), (0.5, 0.45, 0.45))):
        ball = G.sphere(rx, ry, rz, 14, 8)
        G.move(ball, (x, y, z))
        m.add(ball, "white", 0.08)
    return m.build(col)


def build_core(col):
    m = G.Model("Boss_Core")
    # a soft tip (a sharp one is too thin for the ink to follow), a little low in the ring: a heart's weight is in
    # its top, so centred by its bounds it looks high
    heart = G.puffy(G.heart_outline(2.5, 2.25, soft=0.1), 0.28, res=0.3)
    G.move(heart, (0, -0.16, 0), rot=(-90, 0, 0))
    G.uv_fit(heart, "z")
    m.add(heart, "Heart", 0.1)
    return m.build(col)


# the arm, hanging from the shoulder's pivot (the origin), before it is bent and tilted: (radius, height) from its
# end (inside the paw) up over the shoulder's dome: a chunky panda arm, broad at the shoulder, tapering to the wrist;
# its joints (heights down it: the rig's bones follow them), the paw's centre PAW_Y below the pivot, PAW_SCALE times
# the paw's size
ARM = [(0.0, -4.0), (0.6, -3.9), (0.92, -3.65), (1.0, -3.2), (1.05, -2.6), (1.12, -1.9), (1.2, -1.2), (1.28, -0.5),
       (1.3, -0.05), (1.27, 0.15), (1.18, 0.35), (1.0, 0.52), (0.72, 0.65), (0.38, 0.72), (0.0, 0.74)]   # a round
# dome on top, half buried in the body
ELBOW_Y, WRIST_Y, PAW_TIP_Y = -1.6, -3.2, -5.9
PAW_Y = -4.35         # its cuff (1.35 above its centre, scaled) round the wrist
PAW_SCALE = 0.85
TWIST = -10           # the palm turned this far forward from the thigh
BEND_IN, BEND_FWD = -18, 12     # the slouch: the forearm bent in towards the belly and forward at the elbow
OUT, FWD = 34, 3      # the whole arm out from the side and forward
ARM_INNER = 0.55      # the arm's side facing the body flattened to this of its depth (slim against the body)
ARM_OUTER = 0.9       # and its outer side to this, over the upper arm (fading out by the elbow)


def arm_bend(p):
    """A point of the hanging arm (twisted, not yet tilted) with the elbow's slouch: below the elbow bent in and
    forward, blended over the elbow so the arm curves."""
    t = min(1.0, max(0.0, (ELBOW_Y + 0.6 - p[1]) / 1.2))
    a = t * t * (3 - 2 * t)
    pivot = Vector((0.0, ELBOW_Y, 0.0))
    rot = Matrix.Rotation(math.radians(BEND_FWD * a), 3, "X") @ Matrix.Rotation(math.radians(BEND_IN * a), 3, "Z")
    return pivot + rot @ (Vector(p) - pivot)


def arm_point(sx, y):
    """A point down the arm's middle (its height y as it hangs) in the model's axes, the arm on side sx."""
    p = G.point(tuple(arm_bend((0.0, y, 0.0))), rot=(FWD, 0, OUT))
    return (SHOULDER[0] * sx + p[0] * sx, SHOULDER[1] + p[1], SHOULDER[2] + p[2])


def densify(profile, step=0.2):
    """A lathe profile with points at most `step` apart (so the bent arm curves smoothly)."""
    out = [profile[0]]
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        n = max(1, int(math.hypot(r1 - r0, y1 - y0) / step))
        out += [(r0 + (r1 - r0) * k / n, y0 + (y1 - y0) * k / n) for k in range(1, n + 1)]
    return out


def paw():
    """A high-five paw (its parts: bmesh, material, ink): palm (with its toe beans) facing -z, toes up, a candy cuff
    below, about its centre."""
    out = []
    palm = G.sphere(1.45, 1.35, 0.85, 18, 10)
    out.append((palm, BLACK, 0.1))
    for a in (-42, -14, 14, 42):
        r = math.radians(a)
        tx, ty = math.sin(r) * 1.25, 0.95 + math.cos(r) * 0.35
        toe = G.sphere(0.5, 0.52, 0.5, 10, 6)
        G.move(toe, (tx, ty, 0.05))
        out.append((toe, BLACK, 0.08))
        bean = G.sphere(0.27, 0.3, 0.12, 8, 5)
        G.move(bean, (tx, ty + 0.02, -0.45))
        out.append((bean, "pink", 0.0))
    pad = G.puffy(G.heart_outline(1.45, 1.25, 24), 0.1, res=0.2)
    G.move(pad, (0, 0, 0), rot=(-90, 0, 180))
    G.move(pad, (0, -0.25, -0.8))
    out.append((pad, "pink", 0.0))
    cuff = G.torus(1.22, 0.2, 20, 5)        # round the wrist (the arm's 1.0 there, at PAW_SCALE)
    G.uv_cyl(cuff, 5, 1)
    G.move(cuff, (0, -1.35, 0.1))
    out.append((cuff, "Candy", 0.08))
    return out


def build_arm(col, sx):
    """A chubby arm hanging at the side going into the paw (upside down: toes down, the cuff round the wrist), sx +1
    the right-hand one (+x), -1 the left (the right one mirrored)."""
    m = G.Model("Boss_Arm_" + ("R" if sx > 0 else "L"))
    arm = G.lathe(densify(ARM, 0.32), 20)
    for v in arm.verts:
        if v.co.x < 0:
            v.co.x *= ARM_INNER
        else:
            t = min(1.0, max(0.0, (v.co.y - ELBOW_Y) / 1.0))
            v.co.x *= 1 - (1 - ARM_OUTER) * t * t * (3 - 2 * t)
    parts = [(arm, BLACK, 0.1)]
    for bm, mat, ink in paw():
        G.move(bm, (0, 0, 0), rot=(0, 0, 180), scale=PAW_SCALE)     # toes down, the palm still facing -z
        G.move(bm, (0, PAW_Y, 0), rot=(0, 90, 0))                     # the palm to the thigh (-x)
        parts.append((bm, mat, ink))
    for bm, mat, ink in parts:
        G.move(bm, (0, 0, 0), rot=(0, TWIST, 0))
        for v in bm.verts:
            v.co = arm_bend(v.co)
        G.move(bm, (0, 0, 0), rot=(FWD, 0, OUT))
        if sx < 0:
            for v in bm.verts:
                v.co.x = -v.co.x
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.normal_update()
        m.add(bm, mat, ink)
    return m.build(col)


# how far the glow round a shield's heart reaches out from its edge (m)
HEART_AURA = 0.75


def heart_aura_from_ink(heart, ink, reach, smooth=6):
    """The glow round a heart with an ink outline (the heart lying in the xz plane, as built): a band from the ink's
    outer edge (the rim of its outline shell: the very same points, so no gap and no overlap) out `reach`, pushed
    straight out of the edge (as if extruded from it) where the edge faces out from the heart's middle, turning to
    straight out from its middle where it doesn't (the notch's sides, whose pushes out of the edge cross), the pushes
    smoothed round its bends (`smooth` passes)."""
    shell = G.outline_shell(heart, ink)
    rim = [Vector((v.co.x, v.co.z)) for v in shell.verts if abs(v.co.y) < 1e-4]
    shell.free()
    rim.sort(key=lambda p: math.atan2(p.y, p.x))                        # round it counter-clockwise
    n = len(rim)
    dirs = []
    for i in range(n):
        e = rim[(i + 1) % n] - rim[i - 1]
        normal = Vector((e.y, -e.x)).normalized()                       # out of the edge
        radial = rim[i].normalized()                                     # out from the middle
        k = max(0.0, normal.dot(radial)) ** 4
        dirs.append((normal * k + radial * (1 - k)).normalized())
    for _ in range(smooth):
        dirs = [(dirs[i - 1] + dirs[i] * 2 + dirs[(i + 1) % n]).normalized() for i in range(n)]
    pairs = [((p.x, 0, p.y), (p.x + d.x * reach, 0, p.y + d.y * reach)) for p, d in zip(rim, dirs)]
    return G.glow_strip(pairs, lambda c: (0, 1, 0))


def shield_heart(m, y=0.0):
    """The shield's heart into m, its middle y up: a big puffy heart in the boss's danger red (its attacks' marks:
    paint.DANGER) standing upright, in a glow of red light round its ink outline (keep its size in step with
    src/shared/fight.ts SHIELD.heartRadius)."""
    ink = 0.07
    heart = G.puffy_mirrored(G.heart_outline(3.48, 3.18, soft=0.16, notch=0.08), 0.7)    # (a rounder tip)
    # (the glow from its ink's very rim: worked out on the heart as built, lying flat)
    glows = heart_aura_from_ink(heart, ink, HEART_AURA - ink)
    G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
    G.move(heart, (0, y + 0.17, 0))
    m.add(heart, "glow_red", ink)
    # (its own material on the red: Glow's glow and shine washed it out to a pale pink)
    m.parts[-2] = (m.parts[-2][0], "BossHeartRed")
    for glow in glows:
        G.move(glow, (0, 0, 0), rot=(-90, 0, 0))
        G.move(glow, (0, y + 0.17, 0))
        m.add(glow, "WallDanger")


# --- the shield's hearts' stand (Boss_HeartTower): it stands on its origin, the heart in it.

TOWER_DISH = 2.25        # the tower's dish top over the floor
TOWER_HEART = TOWER_DISH + 1.65   # and the heart's middle
# the stand, one lathe (out, up): a small foot, a straight neck, the dish (its side 0.42 deep, the claws coming out of
# it), flat on top; its segments round
TOWER_STAND = [(1.3, 0.0), (1.3, 0.2), (0.38, 0.5), (0.38, TOWER_DISH - 0.75), (1.0, TOWER_DISH - 0.42),
              (1.0, TOWER_DISH), (0.0, TOWER_DISH)]
TOWER_SEG = 16
# its claws: each an arc of a circle (out from the axis, up from the floor: its centre; its radius; from and to,
# degrees from straight out): starting level in the dish (its root's middle halfway down the dish's side), out of the
# dish's side and up round the heart, the tip curling in over it; its segments along and round (6 round: smooth, they
# read round); their thickness from root to tip; the ball on each tip: its radius, segments and rings
CLAW_ARC = {"c": (0.6, TOWER_DISH + 2.06), "r": 2.3, "a": (-90, 78), "n": 14, "sides": 6, "thick": (0.18, 0.06)}
CLAW_BALL = (0.2, 8, 4)
# the red glow along their inner side: how far in it reaches
CLAW_GLOW = 0.6
# its heart's clip (TOWER_CLIP): one turn about the upright, steady, so it loops without a jump (60 degrees a second),
# at the scene's frame rate (the rig's too, boss_rig.FPS: every clip is exported at it)
TOWER_CLIP = "Spin"
TOWER_SECONDS = 6
CLIP_FPS = 32


def claw_arc():
    """The tower's claw: [(out, up)] along its arc, evenly spaced, and its radius at each."""
    A = CLAW_ARC
    pts, radii = [], []
    for i in range(A["n"] + 1):
        u = i / A["n"]
        t = math.radians(A["a"][0] + (A["a"][1] - A["a"][0]) * u)
        pts.append((A["c"][0] + A["r"] * math.cos(t), A["c"][1] + A["r"] * math.sin(t)))
        radii.append(A["thick"][0] + (A["thick"][1] - A["thick"][0]) * u ** 1.5)
    return pts, radii


def claws(m, ink):
    """The four black claws along claw_arc (no caps on their ends: one is in the dish, the other in its ball), a black
    ball on each tip."""
    pts, radii = claw_arc()
    pts = [(0, up, out) for out, up in pts]
    for k in range(4):
        a = 45 + k * 90
        claw = G.tube(pts, radii, CLAW_ARC["sides"], caps=False)
        G.move(claw, (0, 0, 0), rot=(0, a, 0))
        m.add(claw, BLACK, ink)
        r, seg, rings = CLAW_BALL
        ball = G.sphere(r, r, r, seg, rings)
        G.move(ball, G.point(pts[-1], rot=(0, a, 0)))
        m.add(ball, BLACK, 0.03)


def claw_glows(m, ink):
    """The red glow along each claw's inner side (towards its arc's centre), on the claw's own points (its edge
    following the claw's bends), from the first out of the dish to its tip, from its ink's rim inwards
    CLAW_GLOW, narrowing to nothing at both ends, in the claw's plane (as the heart's glow is in its)."""
    pts, radii = claw_arc()
    keep = [i for i, p in enumerate(pts) if p[0] > TOWER_STAND[-2][0]]      # (out past the dish's side)
    pts, radii = pts[keep[0]:], radii[keep[0]:]
    c = Vector(CLAW_ARC["c"])
    # (the claw's sides: one of its flat faces is the inner one, in its plane, so the ink's edge there is nearer
    # than its round radius)
    flat = math.cos(math.pi / CLAW_ARC["sides"])
    pairs = []
    for i, (p, r) in enumerate(zip(pts, radii)):
        p = Vector(p)
        d = (c - p).normalized()
        reach = CLAW_GLOW * max(0.0, math.sin(math.pi * i / (len(pts) - 1))) ** 0.5
        a, b = p + d * (r + ink) * flat, p + d * ((r + ink) * flat + reach)
        pairs.append(((0, a.y, a.x), (0, b.y, b.x)))
    for k in range(4):
        for glow in G.glow_strip(pairs, lambda f: (1, 0, 0), closed=False):
            G.move(glow, (0, 0, 0), rot=(0, 45 + k * 90, 0))
            m.add(glow, "WallDanger")


def _turn(obj, seconds):
    """Key obj turning once about the upright (Blender z) over a clip `seconds` long, linearly (a key every 45 degrees:
    the export turns them into quaternions, which must not jump a half turn between keys; it gives each its own sign,
    flipping one every half turn, which glTF's blend between keys takes the short way round; short steps keep an even
    speed however a player blends them)."""
    obj.rotation_mode = "XYZ"
    for k in range(9):
        obj.rotation_euler[2] = math.tau * k / 8
        obj.keyframe_insert("rotation_euler", index=2, frame=CLIP_FPS * seconds * k / 8)
    obj.rotation_euler[2] = 0.0
    act = obj.animation_data.action
    curves = getattr(act, "fcurves", None) or [c for layer in act.layers for strip in layer.strips
                                               for bag in strip.channelbags for c in bag.fcurves]
    for c in curves:
        for key in c.keyframe_points:
            key.interpolation = "LINEAR"             # (a steady turn, no easing at each key)


def build_heart_tower(col):
    """A heart tower: a small black stand (TOWER_STAND) with a flat dish on top, four slim black claws each a round arc
    (CLAW_ARC) coming out of the dish's side, up round the heart and curling in over it, black balls on their tips, a
    red glow along their inner sides (CLAW_GLOW). One model: the stand and claws its root, the heart its child,
    turning about the upright (its clip, TOWER_CLIP)."""
    import bpy
    bpy.context.scene.render.fps = CLIP_FPS
    bpy.context.scene.frame_start = 0
    m = G.Model("Boss_HeartTower")
    m.add(G.lathe(TOWER_STAND, TOWER_SEG, cap_bottom=False), BLACK, 0.06)
    claws(m, 0.07)
    claw_glows(m, 0.07)
    root = m.build(col)
    t = G.Model("Boss_HeartTower_Heart")
    shield_heart(t)
    obj = t.build(col, parent=root)
    obj.location = (0, 0, TOWER_HEART)              # (Blender axes: z up) its middle over the dish
    _turn(obj, TOWER_SECONDS)
    obj.animation_data.action.name = TOWER_CLIP + "_Heart"
    return root


# --- what ties the panda to its shield's hearts: from each a straight red line of light (src/client/boss/heartLines.ts
# stretches it from the heart to the panda)

# the column of the walls of light's picture the line's cards read all along (its streaks, stretched over a line
# metres long, would show as broad bands): a bright, steady one
LINE_U = 52.5 / 128


def build_heart_line(col):
    """A heart's line of light, a metre long along +z from its origin (the code stretches it): two crossed cards of red
    light (the heart's glow's walls of light, one even column of it: LINE_U), each strongest on its middle line, fading
    out 0.3 either side: a narrow red glow seen from any side."""
    m = G.Model("Boss_HeartLine")
    for side in (1, -1):
        for across, facing in (((side, 0, 0), (0, 1, 0)), ((0, side, 0), (1, 0, 0))):
            pairs = [((0, 0, z), (across[0] * 0.3, across[1] * 0.3, z)) for z in (0.0, 1.0)]
            for glow in G.glow_strip(pairs, lambda f, d=facing: d, closed=False):
                uv = glow.loops.layers.uv.active
                for f in glow.faces:
                    for loop in f.loops:
                        loop[uv].uv = (LINE_U, loop[uv].uv[1])
                m.add(glow, "WallDanger")
    return m.build(col)


# open cones, seen from inside as well: the build's hidden-face cleanup (which looks from outside) would strip them
SEEN_FROM_INSIDE = ("Boss_Aura",)


def build_aura(col):
    m = G.Model("Boss_Aura")
    for bm in beam_cone(7.0, 10.5, 0.0, 15.0, 0.0, 1.0, seg=40):
        m.add(bm, "Aura")
    return m.build(col)


# the panda itself: its pieces joined into one mesh on a skeleton, with its clips (boss_rig.py); built and cleaned
# there, piece by piece, and exported with its skeleton and clips
RIGGED = ("Boss",)
# models of a few parts moving in a clip of their own (keyed on the parts, merged into one clip)
ANIMATED = {"Boss_HeartTower": TOWER_CLIP}


MINION_KEYS = ((0.0, -0.93), (-0.81, 0.47), (0.81, 0.47))   # the trio's keys (x, z): one in front, two behind
MINION_LIFT = 0.16    # their bottoms this far over the floor


def minion_keys(m):
    """One of the horde's keys: three keycaps as big as the floor's (KEY_HALF; arena.py), huddled in a triangle, red
    with a slate X on each top (the keys' atlas, its horde cell); no outline, as the floor's."""
    top = -KEY_LEVELS[0][1]
    for x, z in MINION_KEYS:
        m.add(keycap(KEY_HALF, KEY_HALF, x, z, paint.HORDE, y0=top + MINION_LIFT, bottom=True), "Keycaps")


def build_minion(col):
    m = G.Model("Boss_Minion")
    minion_keys(m)
    return m.build(col)


def build_all(col):
    import boss_rig
    return [boss_rig.build_megapaw(col), build_aura(col), build_minion(col),
            build_heart_tower(col), build_heart_line(col)]
