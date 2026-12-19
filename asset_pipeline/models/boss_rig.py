"""Megapaw as one model: its pieces (boss.py) joined into one mesh on a skeleton, with its moves as animation clips,
all in assets/scene/models/Boss.glb (the scene plays the clips: src/client/boss/boss.ts). Pose it and add clips in Blender
by hand too: the rig is an ordinary armature (asset_pipeline/library.blend has it, with its clips as actions).

The skeleton is the usual humanoid one, named as Mixamo's and Decentraland's avatar's are (so retargeting tools know
it), plus a tail. In the model's axes (boss.py: y up, the face towards -z), Left the panda's own
left (+x):
- Hips (the pelvis; the root) > Spine > Spine1 > Neck > Head (pivoting at the neck)
- Hips > Tail
- Spine1 > LeftShoulder > LeftArm (from the arm's pivot in the shoulder) > LeftForeArm > LeftHand (the paw); Right...
- Hips > LeftUpLeg > LeftLeg > LeftFoot (from the ankle, where the leg goes into the sneaker); Right...

Each vertex follows the bones near it: the head and the tail one bone each, the belly heart the spine, each sneaker (with its sole
and laces; a piece of its own, as each leg is) all the foot (it stays whole as the ankle bends), each sock the leg; the rest of the body and the arms
blended between their bones by how close each is (its distance from the bone's line, less the limb's thickness
there), so a knee, an elbow or the spine bends smoothly. The ink outlines follow the same bones.

The clips (32 frames a second; the dances in time with the music, 125 BPM: a beat is 15.36 frames; the Walk's
beat 15 frames, 128 BPM):
- Jump: its dance (standing still in a fight), 8 beats, looping: a rave jump on every beat, landing in a crouch: a
  fist pumping up on each jump (the right, then the left) for 4 beats, then both arms up waving
- Walk: a heavy, waddling stomp, one step every two beats (its left foot down on the first, its right on the
  third), each 2.2 m: the hips rocking over the planted foot and dipping as it lands, the swinging leg lifted high at
  the knee, the sneakers kept flat, the arms swinging against the legs, the head bobbing and kept level, the tail
  wiggling; looping (the scene plays it while the server walks it at shared/fight.ts CHASE.speed)
- Defeat: knocked out: rocked by a hit, dizzy (wobbling round, the head spinning), toppling over backwards stiff,
  the arms flung up and out, bouncing on its back, lying there, then shrinking away to nothing (the scene pours
  confetti out of it from when it lands, and hides it at the end: DEFEAT)
- Shuffle: a dance in the keyboard's collapse (or the Robot), 4 beats, looping: a hopping running-man shuffle, up off the floor between
  beats with a knee up while the other foot slides back, landing on each beat, the arms pumping
- Spin: a chunky ballerina on its left leg, the right one tucked up at the knee (a passe), the arms up and rounded in
  over its head (wide: its head is big), bobbing; looping (the scene turns it round)
- Slam: its paw slam, once (0.9 s, shared/attacks.ts ATK.slam): the arms up over its head leaning back (0.33 s), then
  bent right over, the arms stretching out long and the paws (swelling) slammed down on the floor far in front of
  it (0.1 s), held, and back up
- SlamWide: the same, the paws slammed down far out to either side of it
- Stand: standing straight, still (as it glitches)
- Robot: the other dance in the collapse, 8 beats, looping: stiff, a new pose snapped into on every beat (boxy arms, arms out with
  the forearms hanging, an arm pointing, the body turning in steps, the head ticking round), the knees popping as
  each locks in
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

import boss as B
import cleanup as C
import geo as G

NAME = "Boss"
FPS = 32
BEAT = 15             # frames a beat of the Walk (128 BPM)
MUSIC_BEAT = FPS * 60 / 125     # frames a beat of the music (125 BPM): the dances'
SIDES = (("Left", 1), ("Right", -1))
ANKLE_Y = -6.95       # where the leg goes into the sneaker
SNEAKER_Y = -6.6      # below this (off the body's middle) the sneaker: all the foot's
SOCK = (1.28, -6.8, 0.3)    # boss.py's sock: a ring (radius, height, thickness) round each leg


def to_b(p):
    """Model axes to Blender's (z up)."""
    return (G.TO_B @ Vector(p).to_4d()).to_3d()


def from_b(v):
    """Blender's axes back to the model's."""
    return Vector((-v.x, v.z, -v.y))


def bones():
    """{name: (head, tail, parent, thickness)} in the model's axes; thickness: the limb's radius round the
    bone (for the weights)."""
    out = {
        "Hips": ((0, -5.6, 0), (0, -4.6, 0), None, 3.0),
        "Spine": ((0, -4.6, 0), (0, -2.6, 0), "Hips", 3.5),
        "Spine1": ((0, -2.6, 0), (0, -0.6, 0), "Spine", 3.4),
        "Neck": ((0, -0.6, 0), (0, 0.3, 0), "Spine1", 2.2),
        "Head": ((0, 0.3, 0), (0, 6.6, 0), "Neck", 3.3),
        "Tail": (B.TAIL, (0, B.TAIL[1] + 0.2, B.TAIL[2] + 1.2), "Hips", 0.3),
    }
    for side, sx in SIDES:
        ankle = (sx * 1.78, ANKLE_Y, 0.05)
        ball = (sx * 1.85, -8.2, -1.5)
        out[side + "UpLeg"] = ((sx * 1.75, -5.0, 0.1), (sx * 1.75, -6.3, 0.1), "Hips", 1.3)
        out[side + "Leg"] = ((sx * 1.75, -6.3, 0.1), ankle, side + "UpLeg", 1.25)
        out[side + "Foot"] = (ankle, ball, side + "Leg", 1.0)
        shoulder = (sx * B.SHOULDER[0], B.SHOULDER[1], B.SHOULDER[2])
        out[side + "Shoulder"] = ((sx * 0.9, -0.5, 0), shoulder, "Spine1", 1.0)
        out[side + "Arm"] = (B.arm_point(sx, 0.0), B.arm_point(sx, B.ELBOW_Y), side + "Shoulder", 1.25)
        out[side + "ForeArm"] = (B.arm_point(sx, B.ELBOW_Y), B.arm_point(sx, B.WRIST_Y), side + "Arm", 1.05)
        out[side + "Hand"] = (B.arm_point(sx, B.WRIST_Y), B.arm_point(sx, B.PAW_TIP_Y), side + "ForeArm", 1.1)
    return out


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / (ab.length_squared or 1)))
    return (p - (a + ab * t)).length


def nearest(v, segs):
    """The bones near a vertex (Blender axes) and how much each: by distance less thickness, the 3 nearest."""
    sc = sorted(((max(seg_dist(v, a, b) - r, 0.05) ** -4, n) for n, a, b, r in segs), reverse=True)[:3]
    tot = sum(s for s, _ in sc)
    return [(n, s / tot) for s, n in sc if s / tot > 0.02]


def body_bones(v, segs):
    """The body's weights: each sneaker all its foot, each sock all its leg, the rest by nearness."""
    m = from_b(v)
    if m.y < SOCK[1] + 0.6:          # (only the legs and sneakers reach down here; the socks' inner sides nearly to x 0)
        side = "Left" if m.x > 0 else "Right"
        r = math.hypot(abs(m.x) - 1.75, m.z - 0.1)
        if abs(math.hypot(r - SOCK[0], m.y - SOCK[1]) - SOCK[2]) < 0.14:
            return [(side + "Leg", 1.0)]
        if m.y < SNEAKER_Y:
            return [(side + "Foot", 1.0)]
    return nearest(v, segs)


def weigh(obj, names, bs, rule=None):
    """Each vertex of obj (Blender axes, in place) to the bones `names` (one: all of it; more: blended by nearness,
    or by `rule`)."""
    groups = {n: obj.vertex_groups.new(name=n) for n in names}
    if len(names) == 1:
        groups[names[0]].add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        return
    segs = [(n, to_b(bs[n][0]), to_b(bs[n][1]), bs[n][3]) for n in names]
    for v in obj.data.vertices:
        for n, w in (rule or nearest)(v.co, segs):
            groups[n].add([v.index], w, "REPLACE")


def clean(obj):
    checked, wrong, opened = C.check_normals(obj)
    before, after = C.strip_hidden(obj)
    print("CLEAN %-22s %7d -> %7d tris (hidden faces gone); normals: %d closed pieces, %d wrong, %d open"
          % (obj.name, before, after, checked, len(wrong), opened))
    for mat, faces in wrong:
        print("  WRONG NORMALS %s: a %s piece of %d faces points inwards" % (obj.name, mat, faces))


def build_mesh(col, bs):
    """The pieces, each cleaned on its own (a piece buried in another at rest may come out when it moves, so only
    its own hidden faces go), put where they sit on the body, weighted to their bones and joined."""
    # the legs and sneakers apart from the body and from each other: at rest the body hides the legs' tops, a leg
    # the inside of its sneaker's top; cleaned together those faces would go, and show as holes once they move
    body = ["Hips", "Spine", "Spine1", "Neck"] + [s + n for s, _ in SIDES for n in ("UpLeg", "Shoulder")]
    pieces = [(B.build_body(col, feet=False), (0, 0, 0), body, body_bones),
              (B.build_head(col), B.HEAD, ["Head"], None),
              (B.build_tail(col), B.TAIL, ["Tail"], None),
              (B.build_core(col), B.CORE, ["Spine"], None)]
    for side, sx in SIDES:
        pieces.append((B.build_feet(col, sx, "Leg"), (0, 0, 0), ["Hips", side + "UpLeg", side + "Leg", side + "Foot"],
                       body_bones))
        pieces.append((B.build_feet(col, sx, "Sneaker"), (0, 0, 0), [side + "Foot"], None))
        pieces.append((B.build_arm(col, sx), (sx * B.SHOULDER[0], B.SHOULDER[1], B.SHOULDER[2]),
                       [side + n for n in ("Arm", "ForeArm", "Hand")], None))
    for obj, at, names, rule in pieces:
        clean(obj)
        obj.data.transform(Matrix.Translation(to_b(at)))
        weigh(obj, names, bs, rule)
    objs = [p[0] for p in pieces]
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs,
                                   selected_editable_objects=objs):
        bpy.ops.object.join()
    mesh = objs[0]
    mesh.name = NAME + "_Mesh"
    return mesh


def build_rig(col, bs):
    data = bpy.data.armatures.new(NAME + "_Rig")
    rig = bpy.data.objects.new(NAME, data)
    col.objects.link(rig)
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    rig.select_set(True)
    vl.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for n, (h, t, _, _) in bs.items():
        b = data.edit_bones.new(n)
        b.head, b.tail = to_b(h), to_b(t)
        eb[n] = b
    for n, (_, _, parent, _) in bs.items():
        if parent:
            eb[n].parent = eb[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


# --- the clips ---------------------------------------------------------------------------------------------------
# A pose: {bone: {"loc": (x, y, z), "rot": [(axis, degrees), ...], "scale": (x, y, z)}}, the moves in Blender's
# axes (z up, the panda facing +y, its left towards -x), each about the bone's own joint, as if its parent were at
# rest (so a forearm's turn is about its elbow, whatever the arm does); bones left out rest. Every clip keys every
# bone, so switching clips leaves nothing behind.
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)      # X: a nod (+ forwards for a limb hanging down), Y: a roll / sway


def out_sign(side):
    """The roll (about Y) that swings an arm or a leg out from the body."""
    return 1 if side == "Left" else -1


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def rest_pose():
    return {n: {} for n in bones()}


def mix(a, b, w):
    """Two poses blended (w: how much of b): turns scaled and stacked, shifts and sizes in between."""
    out = {}
    for n in sorted(set(a) | set(b)):     # (in order: the same clips, keyed the same, every build)
        pa, pb = a.get(n, {}), b.get(n, {})
        la, lb = Vector(pa.get("loc", (0, 0, 0))), Vector(pb.get("loc", (0, 0, 0)))
        sa, sb = Vector(pa.get("scale", (1, 1, 1))), Vector(pb.get("scale", (1, 1, 1)))
        out[n] = {"loc": tuple(la.lerp(lb, w)), "scale": tuple(sa.lerp(sb, w)),
                  "rot": [(ax, d * (1 - w)) for ax, d in pa.get("rot", [])] + [(ax, d * w) for ax, d in pb.get("rot", [])]}
    return out


def legs_bend(p, dip, extra=None):
    """Both knees bent by dip (0..1): thighs forwards, shins back, feet flat."""
    for side, _ in SIDES:
        e = (extra or {}).get(side, [])
        p[side + "UpLeg"] = {"rot": [(X, 16 * dip)] + e}
        p[side + "Leg"] = {"rot": [(X, -32 * dip)]}
        p[side + "Foot"] = {"rot": [(X, 16 * dip)]}


def walk(f):
    """The stomp: s goes once round over two steps (4 beats); the left foot plants at s = 0, the right at pi."""
    s = math.tau * f / (4 * BEAT)
    c, sn = math.cos(s), math.sin(s)
    land = (1 - abs(sn)) ** 3                     # 1 as a foot lands, 0 mid-step
    roll = -6 * c                                 # leaning over the planted foot (left: towards -x)
    p = rest_pose()
    p["Hips"] = {"loc": (0, 0, 0.12 * abs(sn) - 0.15 * land), "rot": [(Y, roll), (Z, 6 * sn)]}
    p["Spine"] = {"rot": [(Y, -roll * 0.5), (Z, -4 * sn)], "scale": (1 + land * 0.04, 1 - land * 0.05, 1 + land * 0.04)}
    p["Spine1"] = {"rot": [(Y, -roll * 0.3)]}
    p["Head"] = {"rot": [(Y, -roll * 0.3), (X, -6 * land)]}
    p["Tail"] = {"rot": [(Z, 14 * sn)]}
    for side, k in (("Left", 1), ("Right", -1)):
        swing = 24 * c * k                        # the thigh forwards (+) / back (-): forwards as its foot lands
        rising = max(0.0, -sn * k)                # this leg in the air (moving forwards)
        thigh = swing + 18 * rising
        knee = -45 * rising
        # the hips' rock and twist taken out of the legs: they swing straight
        p[side + "UpLeg"] = {"rot": [(Y, -roll), (Z, -6 * sn), (X, thigh)]}
        p[side + "Leg"] = {"rot": [(X, knee)]}
        p[side + "Foot"] = {"rot": [(X, -(thigh + knee) - 8 * rising)]}
        p[side + "Arm"] = {"rot": [(X, -18 * c * k), (Y, out_sign(side) * 6)]}
        p[side + "ForeArm"] = {"rot": [(X, 12 + 10 * math.cos(s - 0.5) * k)]}
        p[side + "Hand"] = {"rot": [(X, -8 * math.cos(s - 1.0) * k)]}
    return p


# the Defeat clip (src/client/boss/boss.ts DEFEAT; the scene times its confetti and hiding by it): a knockout. Rocked by
# a hit (snapped back, the arms flung forwards), dizzy (wobbling round in circles on buckling knees, turning this way
# and that, the head rolling and spinning round twice, the arms hanging), a moment stiff, then toppling over backwards
# stiff as a board (about a point on the floor behind its heels), the arms flung up and out wide, landing flat on its
# back and bouncing high twice (rocking back up off the floor), its legs kicking up, lying there twitching, and
# shrinking away to `tiny` where it lies from `pop` over `shrink` seconds (an ease in back: a little bigger first),
# held there to its `end` (the scene hides it before). Times in seconds (each phase's end); `lie`: how far over it goes
# (degrees); `lift`: its bounce; `rest`: how far up it is held lying there, so its back and head lie on the floor, not
# in it.
FLOOR = -9.0          # the floor under it (its soles), model y
DEFEAT = {"reel": 0.35, "dizzy": 3.3, "stiff": 3.55, "fall": 0.7, "bounce": 0.9, "pop": 5.6, "shrink": 0.5,
          "tiny": 0.01, "end": 6.3, "pivot": (0, FLOOR, 2.4), "lie": 92, "lift": 5.0, "rest": 2.35}
# where it lies (the middle of it; where it shrinks away to, and the scene's confetti pours out), model axes
DEFEAT_LIES = (0, -4.7, 10.5)


def whole(rots=(), pivot=(0, 0, 0), size=1.0, shift=(0, 0, 0)):
    """The Hips (its root) for the whole of it turned by `rots` (Blender axes, as a pose's) and sized by `size`, both
    about `pivot` (model axes), then moved by `shift` (Blender axes): the hips' own turn and size are about their joint,
    so their shift makes up the difference."""
    q = Quaternion()
    for axis, deg in rots:
        q = Quaternion(Vector(axis), math.radians(deg)) @ q
    h = to_b(bones()["Hips"][0])
    pv = to_b(pivot)
    loc = pv + Vector(shift) - h + size * (q @ (h - pv))
    return {"loc": tuple(loc), "rot": list(rots), "scale": (size, size, size)}


def pop_size(t):
    """1 until the Defeat's `pop`, then shrinking away (an ease in back), relative to its size then."""
    D = DEFEAT
    if t < D["pop"]:
        return 1.0
    k = min(1.0, (t - D["pop"]) / D["shrink"])
    return 1 + (D["tiny"] - 1) * (2.70158 * k ** 3 - 1.70158 * k ** 2)


def defeat(f):
    t = f / FPS
    K = DEFEAT
    p = rest_pose()
    hit = smooth(t / 0.12) * (1 - smooth((t - K["reel"]) / 0.5))          # the hit's snap back, easing off
    dizzy = smooth((t - K["reel"] + 0.15) / 0.5) * (1 - smooth((t - K["dizzy"]) / 0.2))
    stiff = smooth((t - K["dizzy"]) / 0.15)
    ft = t - K["stiff"]
    k = min(1.0, max(0.0, ft / K["fall"]))
    b = ft - K["fall"]
    lying = b >= 0
    bounce = abs(math.sin(math.pi * b / (K["bounce"] / 2))) * math.exp(-b * 3) if 0 < b < K["bounce"] else 0.0
    loose = 1 - stiff                                # moving freely (stiff from the pause on)
    w = math.tau * 1.1 * t                           # the dizzy wobble's turn

    # the dizzy knees: one buckling, then the other; the hips down as far as the straighter leg lets them
    bend = {"Left": 30 * dizzy * (0.5 + 0.5 * math.sin(w * 0.5)), "Right": 30 * dizzy * (0.5 - 0.5 * math.sin(w * 0.5))}
    drop = 1.95 * (1 - math.cos(math.radians(min(bend.values()))))

    tilt = K["lie"] * k * k - 22 * bounce
    turn = 25 * math.sin(w * 0.45) * dizzy
    lift = K["lift"] * bounce + K["rest"] * k * k - drop
    body = whole([(Z, turn), (X, tilt)], K["pivot"], 1.0, (0, 0, lift))
    s = pop_size(t)
    if s < 1:                                        # shrinking away about its middle as it lies
        h = to_b(bones()["Hips"][0])
        c = to_b(DEFEAT_LIES)
        at = h + Vector(body["loc"])
        body["loc"] = tuple(c + s * (at - c) - h)
        body["scale"] = (s, s, s)
    p["Hips"] = body
    # the hit snapping it back; wobbling round in circles when dizzy
    p["Spine"] = {"rot": [(X, 16 * hit * loose + 12 * math.cos(w) * dizzy), (Y, 12 * math.sin(w) * dizzy)]}
    p["Spine1"] = {"rot": [(X, 8 * hit + 8 * math.cos(w - 0.6) * dizzy), (Y, 8 * math.sin(w - 0.6) * dizzy)]}
    p["Neck"] = {"rot": [(X, 6 * hit)]}
    # (spinning round twice over the dizzy spell, round to where it started)
    spin = 720 * smooth((t - K["reel"]) / (K["dizzy"] - K["reel"] - 0.1))
    p["Head"] = {"rot": [(X, 12 * hit + 25 * math.sin(w * 1.3) * dizzy + 20 * k),
                         (Y, 25 * math.cos(w * 1.3) * dizzy), (Z, spin)]}
    p["Tail"] = {"rot": [(X, 30 * hit - 25 * dizzy + 40 * bounce), (Z, 30 * math.sin(t * 7))]}
    twitch = 18 * max(0.0, math.sin(t * 8)) ** 8 if lying else 0.0
    for side, _ in SIDES:
        o = out_sign(side)
        kick = 85 * bounce * (1.0 if side == "Left" else 0.75)
        bd = bend[side]
        p[side + "UpLeg"] = {"rot": [(X, bd * loose + kick), (Y, o * 12 * k)]}
        p[side + "Leg"] = {"rot": [(X, -2 * bd * loose - 0.6 * kick)]}
        p[side + "Foot"] = {"rot": [(X, bd * loose + (twitch if side == "Right" else 0))]}
        # flung forwards by the hit, then hanging, snapped to its sides stiff, flung up and out wide to the sides as it
        # goes over (raised out sideways: a wide V), flopping as it bounces
        up = smooth(k * 1.3)
        arm_x = 70 * hit * loose + 20 * up
        arm_y = o * ((35 * hit + 12) * loose + 120 * up - 30 * bounce)
        p[side + "Arm"] = {"rot": [(X, arm_x), (Y, arm_y)]}
        p[side + "ForeArm"] = {"rot": [(X, (30 * hit + 10) * loose + 25 * bounce)]}
        p[side + "Hand"] = {"rot": [(Y, o * twitch)]}
    return p


def shuffle(f):
    """A running-man shuffle, one hopping step a beat: up off the floor between beats (a knee lifting high while the
    other foot slides back) and landing on each in a dip, the arms pumping against the legs, the body leaning in a
    little."""
    b = f / MUSIC_BEAT                             # beats, 0..4
    step = math.sin(math.pi * b)                   # + the left knee up, - the right
    dip = 0.5 + 0.5 * math.cos(math.tau * b)       # 1 on each beat: down
    air = math.sin(math.pi * min(1.0, max(0.0, (b % 1 - 0.12) / 0.76))) ** 0.7     # the hop, landing on the beat
    bend = 6 + 24 * dip                            # the standing knee, bent most landing on the beat
    # (the standing thigh back 12 degrees: how far the hips must come down for its foot to stay on the floor)
    sink = 1.95 - 1.3 * math.cos(math.radians(bend - 12)) - 0.65 * math.cos(math.radians(bend + 12))
    p = rest_pose()
    p["Hips"] = {"loc": (0.12 * step, 0, -sink + 1.4 * air), "rot": [(Z, 6 * step)]}
    p["Spine"] = {"rot": [(X, -6), (Z, -5 * step)]}
    p["Spine1"] = {"rot": [(Y, 3 * step)]}
    p["Head"] = {"rot": [(X, -8 * dip), (Y, -4 * step)]}
    p["Tail"] = {"rot": [(Z, 15 * step)]}
    for s_name, k in (("Left", 1), ("Right", -1)):
        o = out_sign(s_name)
        lift = max(0.0, step * k)
        plant = 1 - lift
        # the standing leg sliding back, its foot flat (toes down in the air), the other's knee up
        p[s_name + "UpLeg"] = {"rot": [(X, 55 * lift + (bend - 12) * plant)]}
        p[s_name + "Leg"] = {"rot": [(X, -75 * lift - 2 * bend * plant)]}
        p[s_name + "Foot"] = {"rot": [(X, 20 * lift + (12 + bend - 18 * air) * plant)]}
        p[s_name + "Arm"] = {"rot": [(X, 10 - 28 * step * k), (Y, o * 8)]}
        p[s_name + "ForeArm"] = {"rot": [(X, 75)]}
        p[s_name + "Hand"] = {"rot": [(X, 5)]}
    return p


def spin(f):
    a = math.tau * f / FPS                         # a 1 s loop
    bob = 0.5 + 0.5 * math.sin(a * 2)
    p = rest_pose()
    # over the left leg (its left: towards -x), up a little
    p["Hips"] = {"loc": (-0.55, 0, 0.15 + 0.12 * bob), "rot": [(Y, 4)]}
    p["Spine"] = {"rot": [(Y, -6), (X, 4)]}
    p["Spine1"] = {"rot": [(Y, -3)]}
    p["Head"] = {"rot": [(X, 8), (Y, 6 * math.sin(a))]}
    p["Tail"] = {"rot": [(Z, 18 * math.sin(a * 2))]}
    # the left leg straight under it, the right tucked up: thigh forward and out, knee bent back, toes pointed
    p["LeftUpLeg"] = {"rot": [(Y, -4)]}
    p["LeftFoot"] = {"rot": [(X, -10)]}
    p["RightUpLeg"] = {"rot": [(X, 85), (Y, out_sign("Right") * 40)]}
    p["RightLeg"] = {"rot": [(X, -125)]}
    p["RightFoot"] = {"rot": [(X, 35)]}
    # the arms up and out, rounded in over the head (its head is too big to reach over: a wide fifth position)
    for s_name, _ in SIDES:
        o = out_sign(s_name)
        p[s_name + "Arm"] = {"rot": [(X, 10), (Y, o * (108 + 4 * bob))]}
        p[s_name + "ForeArm"] = {"rot": [(Y, o * 45)]}
        p[s_name + "Hand"] = {"rot": [(Y, o * 15)]}
    return p


def squat(p, bend, spread=0.0, tilt=0.0):
    """Both legs bent by `bend` degrees, feet flat (thighs forwards, shins back twice as far, feet back again), spread
    out by `spread` degrees (the feet turned back flat), their thighs turned back by `tilt` (the hips' own forward
    tilt, so the legs keep straight under it). How far down the hips must go for the feet to stay on the floor."""
    for side, _ in SIDES:
        o = out_sign(side)
        p[side + "UpLeg"] = {"rot": [(Y, o * spread), (X, bend + tilt)]}
        p[side + "Leg"] = {"rot": [(X, -2 * bend)]}
        p[side + "Foot"] = {"rot": [(X, -bend), (Y, -o * spread), (X, 2 * bend)]}
    t = math.radians(-tilt)
    # the hip joints sit 0.6 above the hips' pivot and 0.1 behind it: tilting forwards lowers them (the hips go down
    # less)
    socket = 0.6 - (-0.1 * math.sin(t) + 0.6 * math.cos(t))
    return -socket + 1.95 * (1 - math.cos(math.radians(spread)) * math.cos(math.radians(bend)))


def robot_pose(i):
    """The robot's pose on beat i (0..7): its arms boxy (bent at right angles, forearms forwards), out with the
    forearms hanging (bent at right angles), pointing or down, the body and head turned in steps."""
    box, post, point, down = "box", "out", "point", "down"
    # (left arm, right arm, body turn, head turn, head tilt, crouch)
    seq = [(box, box, 0, 0, 0, 0.3), (box, box, 30, 20, 0, 0.3), (post, box, 30, 0, 0, 0.3),
           (post, post, 0, 0, 12, 0.5), (box, point, -30, -25, 0, 0.3), (box, post, -30, 0, 0, 0.3),
           (down, down, 0, 0, -10, 0.6), (post, post, 0, 15, 0, 0.3)][i % 8]
    p = rest_pose()
    drop = squat(p, 40 * seq[5])
    p["Hips"] = {"loc": (0, 0, -drop), "rot": [(Z, seq[2] * 0.4)]}
    p["Spine"] = {"rot": [(Z, seq[2] * 0.6)]}
    p["Head"] = {"rot": [(Z, seq[3]), (Y, seq[4])]}
    for side, arm in (("Left", seq[0]), ("Right", seq[1])):
        o = out_sign(side)
        if arm == box:
            p[side + "Arm"] = {"rot": [(X, -10), (Y, o * 20)]}
            p[side + "ForeArm"] = {"rot": [(X, 90)]}
        elif arm == post:
            p[side + "Arm"] = {"rot": [(Y, o * 85), (X, 10)]}
            p[side + "ForeArm"] = {"rot": [(Y, -o * 90)]}
        elif arm == point:
            p[side + "Arm"] = {"rot": [(X, 88), (Y, o * 10)]}
        else:
            p[side + "Arm"] = {"rot": [(Y, o * 35)]}
            p[side + "ForeArm"] = {"rot": [(Y, -o * 80)]}
        p[side + "Hand"] = {"rot": [(X, -10)]}
    return p


def robot(f):
    b = f / MUSIC_BEAT                             # beats, 0..8
    i = min(7, int(b))
    k = (b - i) / 0.22                             # snapped into each pose over a fifth of a beat, then held
    p = mix(robot_pose(i - 1 if i else 7), robot_pose(i), smooth(k))
    # the knees popping as it locks in (down and back up), the body shaking for a moment
    jolt = math.sin(math.pi * min(1.0, max(0.0, (k - 1) / 1.2)))
    p["Hips"]["loc"] = tuple(Vector(p["Hips"]["loc"]) + Vector((0, 0, -0.12 * jolt)))
    p["Spine1"] = {"rot": [(Y, 2.5 * jolt * math.sin(b * 60))]}
    p["Tail"] = {"rot": [(Z, 25 if i % 2 else -25)]}
    return p


def jump(f):
    b = f / MUSIC_BEAT                             # beats, 0..8
    k = b % 1
    air = math.sin(math.pi * min(1.0, max(0.0, (k - 0.1) / 0.8))) ** 0.7     # up off the floor between beats
    crouch = math.exp(-(k / 0.16) ** 2) + math.exp(-((1 - k) / 0.16) ** 2)
    hands = smooth((b - 3.6) / 0.5) if b < 6 else smooth((8.2 - b) / 0.5)   # both arms up waving (beats 5-8)
    p = rest_pose()
    bend = 40 * crouch + 22 * air
    drop = squat(p, bend)
    for side, _ in SIDES:
        p[side + "Foot"] = {"rot": [(X, bend - 20 * air)]}     # the toes pointing down in the air
    p["Hips"] = {"loc": (0, 0, -drop + 1.8 * air)}
    p["Spine"] = {"rot": [(X, -10 * crouch + 4 * air)]}
    p["Head"] = {"rot": [(X, -14 * crouch + 10 * air)]}
    p["Tail"] = {"rot": [(X, 30 * air - 15 * crouch)]}
    fist = "Right" if (b % 2) < 1 else "Left"      # the fist pumping on this jump
    wave = math.sin(math.pi * b)
    for side, _ in SIDES:
        o = out_sign(side)
        pump = air if side == fist else 0.0
        one = {"Arm": [(X, 20 - 20 * crouch + 15 * pump), (Y, o * (12 + 100 * pump))],
               "ForeArm": [(X, 70 - 40 * pump), (Y, o * 20 * pump)], "Hand": [(X, 10)]}
        both = {"Arm": [(Y, o * (115 + 8 * air)), (X, 10)], "ForeArm": [(Y, o * 15)], "Hand": [(Y, 25 * wave)]}
        for part in ("Arm", "ForeArm", "Hand"):
            p[side + part] = mix({"x": {"rot": one[part]}}, {"x": {"rot": both[part]}}, hands)["x"]
    return p


SLAM_MS = (330, 430, 620, 900)        # up, down, held, back (shared/attacks.ts ATK.slam)
# each slam's arms held down (turns about X, Y, Z for the left arm, the right mirrored; how far they stretch): fitted so
# the paws land on the floor where shared/attacks.ts SLAM_PAWS has them (front: 10 m ahead at the scene's size; wide:
# 8 m either side)
SLAM_ARMS = {"front": ((141, -7, -40), 2.95), "wide": ((93, -9.5, 30.5), 2.55)}


def slam_up():
    p = rest_pose()
    p["Hips"] = {"loc": (0, 0, -0.2)}
    p["Spine"] = {"rot": [(X, 10)]}
    p["Spine1"] = {"rot": [(X, 6)]}
    p["Head"] = {"rot": [(X, 10)]}
    legs_bend(p, 0.3)
    for s_name, _ in SIDES:
        o = out_sign(s_name)
        p[s_name + "Arm"] = {"rot": [(X, 150), (Y, o * 12)]}
        p[s_name + "ForeArm"] = {"rot": [(X, 25)]}
        p[s_name + "Hand"] = {"rot": [(X, 20)]}
    p["Tail"] = {"rot": [(X, 20)]}
    return p


def slam_down(squash=0.0, way="front"):
    p = rest_pose()
    p["Hips"] = {"loc": (0, 0.3, -0.9 - 0.1 * squash)}
    p["Spine"] = {"rot": [(X, -42 - 4 * squash)]}
    p["Spine1"] = {"rot": [(X, -22)]}
    p["Head"] = {"rot": [(X, 30)]}
    legs_bend(p, 0.9)
    # (the arms hang from a body bent right over, which swings them back: turned forwards as far again and on, and
    # stretched to nearly three times their length, so the paws come down on the floor far off)
    (ax, ay, az), stretch = SLAM_ARMS[way]
    for s_name, _ in SIDES:
        o = out_sign(s_name)
        p[s_name + "Arm"] = {"rot": [(X, ax), (Y, o * ay), (Z, o * az)], "scale": (1, stretch, 1)}
        p[s_name + "ForeArm"] = {"rot": [(X, 0)]}
        p[s_name + "Hand"] = {"rot": [(X, 20)], "scale": (1.2, 1.2, 1.2)}
    p["Tail"] = {"rot": [(X, -25)]}
    return p


def slam(f, way):
    ms = f * 1000 / FPS
    up, down, held, back = SLAM_MS
    if ms < up:
        return mix(rest_pose(), slam_up(), smooth(ms / up))
    if ms < down:
        k = (ms - up) / (down - up)
        return mix(slam_up(), slam_down(0, way), k * k)        # gathering speed down
    if ms < held:
        return slam_down(math.sin(math.pi * (ms - down) / (held - down)), way)
    return mix(slam_down(0, way), rest_pose(), smooth((ms - held) / (back - held)))


def key(rig, frame, pose, prev):
    for n, spec in pose.items():
        pb = rig.pose.bones[n]
        r_inv = pb.bone.matrix_local.to_3x3().inverted()
        pb.rotation_mode = "QUATERNION"
        pb.location = r_inv @ Vector(spec.get("loc", (0, 0, 0)))
        q = Quaternion()
        for axis, deg in spec.get("rot", []):
            q = Quaternion(r_inv @ Vector(axis), math.radians(deg)) @ q
        if n in prev:
            q.make_compatible(prev[n])
        prev[n] = q.copy()
        pb.rotation_quaternion = q
        pb.scale = spec.get("scale", (1, 1, 1))
        for path in ("location", "rotation_quaternion", "scale"):
            pb.keyframe_insert(path, frame=frame)


def music_frames(beats):
    """The frames of a clip `beats` of the music long: each whole one, and the last exactly (between two)."""
    n = beats * MUSIC_BEAT
    return list(range(0, math.ceil(n))) + [n]


def clips(rig):
    scene = bpy.context.scene
    scene.render.fps = FPS
    rig.animation_data_create()
    slam_last = round(SLAM_MS[-1] * FPS / 1000)
    for name, frames, fn in (("Jump", music_frames(8), jump),
                             ("Walk", range(0, 4 * BEAT + 1), walk),
                             ("Defeat", range(0, round(DEFEAT["end"] * FPS) + 1), defeat),
                             ("Shuffle", music_frames(4), shuffle),
                             ("Spin", range(0, FPS + 1), spin),
                             ("Slam", range(0, slam_last + 1), lambda f: slam(f, "front")),
                             ("SlamWide", range(0, slam_last + 1), lambda f: slam(f, "wide")),
                             ("Robot", music_frames(8), robot),
                             ("Stand", range(0, 2), lambda f: rest_pose())):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        slot = act.slots.new("OBJECT", NAME)
        rig.animation_data.action = act
        rig.animation_data.action_slot = slot
        prev = {}
        for f in frames:
            key(rig, f, fn(f), prev)
        for bag in act.layers[0].strips[0].channelbags:      # straight between keys (exported LINEAR, not cubic)
            for fc in bag.fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.location, pb.rotation_quaternion, pb.scale = (0, 0, 0), (1, 0, 0, 0), (1, 1, 1)


def build_megapaw(col):
    """The rig (its object named Boss, the joined mesh on it) with its clips."""
    bs = bones()
    mesh = build_mesh(col, bs)
    rig = build_rig(col, bs)
    mesh.parent = rig
    mod = mesh.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    clips(rig)
    return rig
