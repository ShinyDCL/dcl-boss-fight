"""The boss: MEGAPAW, a chubby giant rave panda standing on two legs, cute but a little evil (a scowl,
glowing pink heart-pupil eyes under heavy lids, little devil horns and a devil tail). Its pieces below are built
here and joined into one rigged model, Boss, with its clips in boss_rig.py (src/client/boss.ts plays them). Its face looks at -z (the scene turns it to every viewer). In the boss's
frame: origin at the centre of its hit sphere, FEET below it on the floor.

- Boss_Body: a pear-shaped white torso, the panda's black shoulder band, a pale pink belly, a crop top and shorts of
  disco-ball mirror tiles, a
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
- Boss_Amp: a floating heart (origin at its centre): three of them hold up the panda's headphones-on shield
- Boss_Aura: a glowing wall of light standing round it on the floor (origin at its centre, on the floor), seen
  from inside and out: the scene shows it and turns it on the boss's entrance
- Boss_Minion, Boss_MinionKeys: one of the horde the panda calls: three keycaps as big as the floor's huddled
  together, each with an X on its top, on little black feet (origin on the floor at
  the trio's middle, its front at -z). The feet and the keys are two models: the keys are the floor's (the keys'
  atlas, its horde X cell), and the scene lights them up red as it does the floor's tiles about to fall
  (src/client/horde.ts), which would light the feet too in one model

Keep FEET, HEAD, TAIL, CORE and SHOULDER in step with src/shared/fight.ts and src/client/boss.ts (and ../scene.py).
"""
import math
import random

import bmesh
from mathutils import Matrix, Vector

import geo as G
import paint
from arena import KEY_HALF, KEY_LEVELS, beam_cone, disco_tiles, keycap
from lobby_props import HR, decal, smile_arc
from shapes import BLACK, mirror_u, on_surface, sticker_quad

INK_W = 0.12
FEET = -9.0
HEAD = (0.0, 3.25, 0.0)
TAIL = (0.0, -5.1, 2.85)
CORE = (0.0, -3.3, -3.68)      # its back sunk into the clothes
SHOULDER = (2.45, -1.0, 0.0)    # inside the body, under the shoulder band: each arm grows out of it


def spike(length, radius):
    """A cone along +y from the origin."""
    return G.lathe([(radius, 0.0), (radius * 0.55, length * 0.5), (0.0, length)], 12)


TORSO = [(0.0, -5.7), (2.3, -5.6), (3.35, -4.9), (3.75, -3.7), (3.6, -2.4), (3.1, -1.2), (2.3, -0.2), (1.5, 0.45),
         (0.0, 0.6)]


def torso_r(y):
    """The torso's radius at height y (its front is 0.92 of it)."""
    for (r0, y0), (r1, y1) in zip(TORSO, TORSO[1:]):
        if y0 <= y <= y1:
            return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
    return 0.0


def torso_front(x, y, out=0.0):
    """A point on the front of the torso at (x, y), out metres proud of it."""
    r = torso_r(y) + out
    return (x, y, -math.sqrt(max(0.0, r * r - x * x)) * 0.92)


def torso_slice(y0, y1, out, n=40, steps=6):
    """A sleeve of the torso from y0 to y1, out metres proud of it (clothes on it)."""
    prof = [(torso_r(y0 + (y1 - y0) * i / steps) + out, y0 + (y1 - y0) * i / steps) for i in range(steps + 1)]
    bm = G.lathe(prof, n, cap_bottom=False, cap_top=False)
    G.move(bm, (0, 0, 0), scale=(1.0, 1.0, 0.92))
    return bm


def torso_patch(rx, ry, cy, out, rings=6, seg=32):
    """A flat oval patch hugging the front of the torso (rx by ry, centred at height cy), out metres proud of it."""
    bm = G.new()
    centre = bm.verts.new(torso_front(0, cy, out))
    rows = [[bm.verts.new(torso_front(rx * j / rings * math.cos(a), cy + ry * j / rings * math.sin(a), out))
             for a in (i / seg * math.tau for i in range(seg))] for j in range(1, rings + 1)]
    for i in range(seg):
        bm.faces.new((centre, rows[0][i], rows[0][(i + 1) % seg]))
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) > 0:          # facing the front (-z)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
    return bm


def outfit_disco(m):
    """A crop top over the chest and shorts over the hips and the tops of the legs, of disco-ball mirror tiles (about
    0.35 m square, like the arena's disco balls')."""
    rng = random.Random(11)

    def tiled(bm):
        m.parts.append((G.outline_shell(bm, 0.06), "Ink"))
        disco_tiles(m, bm, rng)

    tiled(torso_slice(-2.95, -1.05, 0.16, n=64, steps=6))
    tiled(torso_slice(-5.4, -4.25, 0.16, n=64, steps=4))
    for sx in (-1, 1):
        leg = G.lathe([(1.62, -5.75 + 1.3 * i / 4) for i in range(5)], 28, cap_bottom=False, cap_top=False)
        G.move(leg, (sx * 1.75, 0, 0.1))
        tiled(leg)


def leg_parts(sx):
    """A black leg with its candy sock (parts: bmesh, material, ink), on side sx."""
    leg = G.lathe([(1.25, FEET + 1.4), (1.18, FEET + 2.6), (1.35, -4.9), (1.5, -4.3)], 24)
    G.move(leg, (sx * 1.75, 0, 0.1))
    sock = G.torus(1.28, 0.3, 24, 8)
    G.move(sock, (sx * 1.75, FEET + 2.2, 0.1))
    G.uv_cyl(sock, 6, 1)
    return [(leg, BLACK, 0.09), (sock, "CandyCyan", 0.05)]


def sneaker_parts(sx):
    """A platform sneaker (parts: bmesh, material, ink), on side sx: the shoe, its sole, laces, a sticker."""
    shoe = G.superellipsoid(1.55, 0.85, 2.15, 3.2, 24, 8)
    G.move(shoe, (sx * 1.85, FEET + 1.45, -0.45))
    G.uv_box(shoe, 1.6)
    sole = G.superellipsoid(1.7, 0.42, 2.3, 5.0, 24, 6)
    G.move(sole, (sx * 1.85, FEET + 0.42, -0.45))
    G.uv_cyl(sole, 7, 1.0, center=(sx * 1.85, -0.45))   # candy-cane stripes slanting round its rim
    out = [(shoe, "PolkaPink", 0.1), (sole, "CandyBW", 0.1)]
    for k in range(3):
        lace = G.tube([(-0.6, 0, 0), (0.6, 0, 0)], 0.09, 6)
        G.move(lace, (sx * 1.85, FEET + 2.05 - k * 0.12, -1.2 - k * 0.42), rot=(-30, 0, 0))
        out.append((lace, "white", 0.0))
    st = sticker_quad(0 if sx < 0 else 1, 0.9, 0.9)
    G.move(st, (sx * (1.85 + 1.56), FEET + 1.5, -0.4), rot=(0, -sx * 90, 0))
    out.append((st, "Stickers", 0.0))
    return out


def build_feet(col, sx, what):
    """One leg (what "Leg") or sneaker ("Sneaker") as a piece of its own (the rig moves them apart)."""
    m = G.Model("Boss_%s_%s" % (what, "L" if sx > 0 else "R"))
    for bm, mat, ink in (leg_parts if what == "Leg" else sneaker_parts)(sx):
        m.add(bm, mat, ink)
    return m.build(col)


def build_body(col, feet=True):
    """The body; feet: with its legs and sneakers (without: built apart, build_feet)."""
    m = G.Model("Boss_Body")
    torso = G.lathe(TORSO, 40)
    G.move(torso, (0, 0, 0), scale=(1.0, 1.0, 0.92))
    G.uv_cyl(torso, 4, 2.2)
    m.add(torso, "white", INK_W)
    # the panda's black shoulder band (a little proud of the torso)
    band = G.lathe([(3.38, -1.85), (3.2, -1.2), (2.38, -0.2), (1.56, 0.47), (0.0, 0.66)], 40, cap_bottom=False)
    G.move(band, (0, 0, 0), scale=(1.0, 1.0, 0.92))
    m.add(band, BLACK, 0.1)
    # the belly: a flat pale pink patch on the fur, under the clothes (the heart core sits on it)
    m.add(torso_patch(2.1, 1.9, -3.55, 0.04), "blush")
    outfit_disco(m)
    # a black spiked choker with a heart tag
    ch = G.torus(1.75, 0.32, 32, 8)
    G.move(ch, (0, 0.1, 0))
    m.add(ch, BLACK, 0.05)
    for k in range(10):
        a = k / 10 * 360 + 18
        sp = spike(0.55, 0.2)
        G.move(sp, (0, 0, 0), rot=(90, a, 0))
        r = math.radians(a)
        G.move(sp, (math.sin(r) * 1.98, 0.1, math.cos(r) * 1.98))
        m.add(sp, "white", 0.04)
    tag = G.puffy(G.heart_outline(0.8, 0.72), 0.08)
    G.move(tag, (0, 0, 0), rot=(-90, 0, 0))
    G.move(tag, (0, -0.5, -2.05))
    m.add(tag, "pink", 0.04)
    # black legs, candy socks and platform sneakers
    for sx in (-1, 1) if feet else ():
        for bm, mat, ink in leg_parts(sx) + sneaker_parts(sx):
            m.add(bm, mat, ink)
    return m.build(col)


def build_head(col):
    m = G.Model("Boss_Head")
    R = (3.75, 3.2, 3.3)
    assert R == HR, "the face decals are laid on the plushies' head: keep the two the same"
    head = G.superellipsoid(R[0], R[1], R[2], 2.3, 40, 26)
    m.add(head, "white", INK_W)
    # round black ears with pink insides
    for sx in (-1, 1):
        ear = G.sphere(1.3, 1.3, 0.75, 24, 14)
        inner = G.sphere(0.72, 0.72, 0.2, 18, 8)
        G.move(inner, (0, -0.05, -0.68))
        for bm in (ear, inner):
            G.move(bm, (sx * 2.7, 2.5, -0.35), rot=(0, sx * 12, -sx * 22))
        m.add(ear, BLACK, INK_W)
        m.add(inner, "bubble")
    # little devil horns, curling up and out
    for sx in (-1, 1):
        pts = [(sx * (1.15 + 0.55 * t + 0.25 * t * t), 2.7 + 1.55 * t, -0.9 - 0.25 * t + 0.55 * t * t) for t in (i / 10 for i in range(11))]
        horn = G.tube(pts, [0.42 * (1 - t / 10) + 0.04 for t in range(11)], 12)
        m.add(horn, "berry", 0.08)
    # the eye patches: flat black ovals hugging the head (no ink), slanting down towards the nose (a scowl), the eyes
    # on them
    for sx in (-1, 1):
        m.add(decal(sx * 29, 1, 1.55, 1.15, sx * 22, 28, 3), BLACK)
        r = 0.92
        eye = G.lathe([(r, 0.0), (r * 0.8, 0.1), (r * 0.4, 0.17), (0.0, 0.19)], 40)
        G.move(eye, (0, 0, 0), rot=(-90, 0, 0))
        G.uv_fit(eye, "z", (-r, r, -r, r, -1, 1))
        if sx < 0:
            mirror_u(eye)
        G.move(eye, (0, 0, 0), scale=(1.0, 1.12, 1.0))
        on_surface(eye, (0, 0, 0), R, sx * 27, 4, 0.2)
        m.add(eye, "EyeEvil", 0.07)
    # the muzzle, a black heart nose (a crisp slab, no ink), a smug ':3' mouth (two flat ink arcs on the muzzle)
    muz = G.sphere(1.5, 0.95, 0.8, 24, 12)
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
    arc = [(math.cos(a) * 3.95, math.sin(a) * 3.95, 0.95) for a in (i / 40 * math.pi for i in range(41))]
    m.add(G.tube(arc, 0.36, 12, uv=2), "CandyCyan", INK_W)
    for sx in (-1, 1):
        cup = G.lathe([(1.35, -0.5), (1.5, -0.25), (1.5, 0.3), (1.25, 0.5), (0.0, 0.58)], 32)
        G.move(cup, (0, 0, 0), rot=(0, 0, -sx * 90))
        G.uv_box(cup, 1.6)
        G.move(cup, (sx * 3.85, -0.1, 0.7))
        m.add(cup, "PolkaCyan", INK_W)
        st = sticker_quad(1 if sx < 0 else 7, 1.4, 1.4)
        G.move(st, (sx * (3.85 + 0.62), -0.1, 0.7), rot=(0, -sx * 90, 0))
        m.add(st, "Stickers")
        led = G.torus(1.5, 0.08, 32, 6)
        G.move(led, (0, 0, 0), rot=(0, 0, 90))
        G.move(led, (sx * 4.05, -0.1, 0.7))
        m.add(led, "glow_pink")
    return m.build(col)


def build_tail(col):
    """A panda's tail: a short round white puff (a big ball, two smaller ones tufting it), poking out of the back."""
    m = G.Model("Boss_Tail")
    for (x, y, z), (rx, ry, rz) in (((0, 0.05, 0.5), (0.95, 0.85, 0.75)), ((-0.35, 0.35, 0.75), (0.5, 0.45, 0.45)),
                                    ((0.4, -0.25, 0.75), (0.5, 0.45, 0.45))):
        ball = G.sphere(rx, ry, rz, 20, 12)
        G.move(ball, (x, y, z))
        m.add(ball, "white", 0.08)
    return m.build(col)


def build_core(col):
    m = G.Model("Boss_Core")
    # a soft tip (a sharp one is too thin for the ink to follow), a little low in the ring: a heart's weight is in
    # its top, so centred by its bounds it looks high
    heart = G.puffy(G.heart_outline(2.5, 2.25, soft=0.1), 0.28)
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
    palm = G.sphere(1.45, 1.35, 0.85, 28, 16)
    out.append((palm, BLACK, 0.1))
    for a in (-42, -14, 14, 42):
        r = math.radians(a)
        tx, ty = math.sin(r) * 1.25, 0.95 + math.cos(r) * 0.35
        toe = G.sphere(0.5, 0.52, 0.5, 18, 10)
        G.move(toe, (tx, ty, 0.05))
        out.append((toe, BLACK, 0.08))
        bean = G.sphere(0.27, 0.3, 0.12, 14, 8)
        G.move(bean, (tx, ty + 0.02, -0.45))
        out.append((bean, "pink", 0.0))
    pad = G.puffy(G.heart_outline(1.45, 1.25), 0.1)
    G.move(pad, (0, 0, 0), rot=(-90, 0, 180))
    G.move(pad, (0, -0.25, -0.8))
    out.append((pad, "pink", 0.0))
    cuff = G.torus(1.22, 0.2, 28, 8)        # round the wrist (the arm's 1.0 there, at PAW_SCALE)
    G.uv_cyl(cuff, 5, 1)
    G.move(cuff, (0, -1.35, 0.1))
    out.append((cuff, "Candy", 0.08))
    return out


def build_arm(col, sx):
    """A chubby arm hanging at the side going into the paw (upside down: toes down, the cuff round the wrist), sx +1
    the right-hand one (+x), -1 the left (the right one mirrored)."""
    m = G.Model("Boss_Arm_" + ("R" if sx > 0 else "L"))
    arm = G.lathe(densify(ARM), 32)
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


def build_amp(col):
    """A big puffy glowing pink heart standing upright, a thin glowing ring tilted round it."""
    m = G.Model("Boss_Amp")
    heart = G.puffy(G.heart_outline(2.1, 1.9, soft=0.08), 0.42)
    G.move(heart, (0, 0, 0), rot=(-90, 0, 0))
    G.move(heart, (0, 0.1, 0))
    m.add(heart, "glow_pink", 0.07)
    ring = G.torus(1.5, 0.06, 40, 6)
    G.move(ring, (0, 0, 0), rot=(70, 0, 15))
    m.add(ring, "glow_cyan")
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


MINION_KEYS = ((0.0, -0.93), (-0.81, 0.47), (0.81, 0.47))   # the trio's keys (x, z): one in front, two behind
MINION_LIFT = 0.16    # their bottoms this far over the floor (on their feet)


def minion_keys(m):
    """One of the horde's keys: three keycaps as big as the floor's (KEY_HALF; arena.py), huddled in a triangle, an
    X on each top; no outline, as the
    floor's (the scene's red glow would cover it)."""
    top = -KEY_LEVELS[0][1]
    for x, z in MINION_KEYS:
        m.add(keycap(KEY_HALF, KEY_HALF, x, z, paint.HORDE, y0=top + MINION_LIFT, bottom=True), "Keycaps")


def minion_feet(m):
    """One of the horde's feet: two little black ones under each of its keys."""
    for x, z in MINION_KEYS:
        for sx in (-1, 1):
            foot = G.sphere(0.2, 0.13, 0.24, 12, 6)
            G.move(foot, (x + sx * 0.4, 0.13, z))
            m.add(foot, BLACK)


def build_minion(col):
    m = G.Model("Boss_Minion")
    minion_feet(m)
    return m.build(col)


def build_minion_keys(col):
    m = G.Model("Boss_MinionKeys")
    minion_keys(m)
    return m.build(col)


def build_all(col):
    import boss_rig
    return [boss_rig.build_megapaw(col), build_amp(col), build_aura(col), build_minion(col), build_minion_keys(col)]
