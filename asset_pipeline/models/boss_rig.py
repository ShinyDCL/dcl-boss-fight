"""Megapaw as one model: its pieces (boss.py) joined into one mesh on a skeleton, with its moves as animation clips,
all in assets/scene/models/Boss.glb (the scene plays the clips: src/client/boss.ts). Pose it and add clips in Blender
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

The clips (32 frames a second; at the music's 128 BPM a beat is 15 frames):
- Dance: 8 beats, looping. A knee bounce on every beat (down on the beat, hips dipping, head nodding) all through;
  beats 1-4 a side-to-side groove (the weight shifting every two beats) with fist pumps, left then right; beats 5-8
  both arms up in a V swaying with the hips twisting, hands waving; gliding from one to the other in half a beat
- Walk: a heavy, waddling stomp, one step every two beats (its left foot down on the first, its right on the
  third), each 2.2 m: the hips rocking over the planted foot and dipping as it lands, the swinging leg lifted high at
  the knee, the sneakers kept flat, the arms swinging against the legs, the head bobbing and kept level, the tail
  wiggling; looping (the scene plays it while the server walks it at shared/fight.ts CHASE.speed)
- Dizzy: slumped forward, swaying and wobbling its head, arms dangling; looping
- Defeat: the head spinning round, the arms flung up (the scene then pops it)
- Shuffle: its glitter strike's dance, 4 beats, looping: a running-man shuffle, a knee up every beat while the
  other foot slides back, the arms pumping
- Spin: a chunky ballerina on its left leg, the right one tucked up at the knee (a passe), the arms up and rounded in
  over its head (wide: its head is big), bobbing; looping (the scene turns it round)
- Slam: its paw slam, once (0.9 s, shared/attacks.ts ATK.slam): the arms up over its head leaning back (0.33 s), then
  bent right over, the arms stretching out long and the paws (swelling) slammed down on the floor far in front of
  it (0.1 s), held, and back up
- SlamWide: the same, the paws slammed down far out to either side of it
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

import boss as B
import cleanup as C
import geo as G

NAME = "Boss"
FPS = 32
BEAT = 15             # frames a beat (128 BPM)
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
    if abs(m.x) > 0.3 and m.y < SOCK[1] + 0.6:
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
    for n in set(a) | set(b):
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


def dance(f):
    b = f / BEAT                                  # beats, 0..8
    dip = 0.5 + 0.5 * math.cos(math.tau * b)      # 1 on the beat: knees bent, hips down
    half = math.pi * b / 2                        # once round every 4 beats
    shift = math.sin(half)                        # the weight on the left (1, beat 1) / right (-1, beat 3)
    # beats 1-4: the groove and fist pumps
    a = rest_pose()
    a["Hips"] = {"loc": (-0.4 * shift, 0, -0.35 * dip), "rot": [(Y, -5 * shift)]}
    a["Spine"] = {"rot": [(Y, 4 * shift), (Z, 5 * shift)]}
    a["Spine1"] = {"rot": [(Y, 3 * shift)]}
    a["Head"] = {"rot": [(X, -9 * dip), (Y, 6 * shift)]}
    legs_bend(a, dip, {s: [(Y, 5 * shift)] for s, _ in SIDES})
    for side, _ in SIDES:
        o = out_sign(side)
        # the left fist pumps over beats 1-2, the right over 3-4 (up on the beat between)
        k = b % 4 if side == "Left" else (b + 2) % 4
        pump = math.sin(math.pi * k / 2) ** 2 if k < 2 else 0.0
        a[side + "Arm"] = {"rot": [(X, 75 * pump + 12 * dip * pump - 8 * (1 - pump)), (Y, o * 12 * pump)]}
        a[side + "ForeArm"] = {"rot": [(X, 55 * pump)]}
        a[side + "Hand"] = {"rot": [(X, 10 * pump)]}
    # beats 5-8: arms up in a V, swaying, the hips twisting
    c = rest_pose()
    c["Hips"] = {"loc": (0, 0, -0.35 * dip), "rot": [(Z, 14 * shift)]}
    c["Spine"] = {"rot": [(Z, -6 * shift), (Y, 3 * shift)]}
    c["Spine1"] = {"rot": [(Y, 4 * shift)]}
    c["Head"] = {"rot": [(X, -10 * dip), (Y, 8 * shift)]}
    legs_bend(c, dip, {s: [(Z, -14 * shift)] for s, _ in SIDES})
    for side, _ in SIDES:
        o = out_sign(side)
        c[side + "Arm"] = {"rot": [(Y, o * 120 + 12 * shift)]}   # up and out in a V (more: into the head)
        c[side + "ForeArm"] = {"rot": [(Y, o * 8)]}
        c[side + "Hand"] = {"rot": [(Y, 22 * math.sin(math.pi * b))]}
    w = smooth((b - 3.5) / 0.5) if b < 6 else smooth((8 - b) / 0.5)
    p = mix(a, c, w)
    p["Tail"] = {"rot": [(Z, 20 * math.sin(math.pi * b))]}
    return p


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


def dizzy(f):
    a = math.tau * f / FPS                        # a 1 s loop
    p = rest_pose()
    p["Spine"] = {"rot": [(X, -8), (Y, math.sin(a + 1.0) * 8)]}
    p["Spine1"] = {"rot": [(X, -4)]}
    p["Head"] = {"rot": [(Y, math.sin(a) * 22), (X, 8)]}
    p["Tail"] = {"rot": [(Z, math.sin(a) * 12)]}
    legs_bend(p, 0.4)
    for i, (side, _) in enumerate(SIDES):
        o = out_sign(side)
        p[side + "Arm"] = {"rot": [(Y, o * (2 + math.sin(a + i * math.pi) * 10))]}
        p[side + "ForeArm"] = {"rot": [(Y, o * math.sin(a + i * math.pi - 0.8) * 8)]}
        p[side + "Hand"] = {"rot": [(Y, o * math.sin(a + i * math.pi - 1.6) * 10)]}
    return p


def defeat(f, last):
    e = smooth(f / last)
    p = rest_pose()
    p["Tail"] = {"rot": [(Z, math.sin(f / 3) * 30)]}
    p["Head"] = {"rot": [(Z, 360 * f / FPS)]}
    for side, _ in SIDES:
        o = out_sign(side)
        p[side + "Arm"] = {"rot": [(Y, o * 110 * e)]}
        p[side + "ForeArm"] = {"rot": [(Y, o * 20 * e)]}
        p[side + "Hand"] = {"rot": [(Y, o * math.sin(f / 2) * 20 * e)]}
    return p


def shuffle(f):
    """A running-man shuffle, one step a beat: a knee lifting high while the other foot slides back, the hips dipping on
    every step, the arms pumping against the legs, the body leaning in a little."""
    b = f / BEAT                                   # beats, 0..4
    step = math.sin(math.pi * b)                   # + the left knee up, - the right
    dip = 0.5 + 0.5 * math.cos(math.tau * b)       # 1 on each beat: down
    p = rest_pose()
    p["Hips"] = {"loc": (0.12 * step, 0, -0.28 * dip), "rot": [(Z, 6 * step)]}
    p["Spine"] = {"rot": [(X, -6), (Z, -5 * step)]}
    p["Spine1"] = {"rot": [(Y, 3 * step)]}
    p["Head"] = {"rot": [(X, -8 * dip), (Y, -4 * step)]}
    p["Tail"] = {"rot": [(Z, 15 * step)]}
    for s_name, k in (("Left", 1), ("Right", -1)):
        o = out_sign(s_name)
        lift = max(0.0, step * k)
        plant = 1 - lift
        p[s_name + "UpLeg"] = {"rot": [(X, 55 * lift - 12 * plant + 10 * dip * plant)]}
        p[s_name + "Leg"] = {"rot": [(X, -75 * lift - 18 * dip * plant)]}
        p[s_name + "Foot"] = {"rot": [(X, 20 * lift + 8 * dip * plant)]}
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


def clips(rig):
    scene = bpy.context.scene
    scene.render.fps = FPS
    rig.animation_data_create()
    last = round(2.3 * FPS)
    slam_last = round(SLAM_MS[-1] * FPS / 1000)
    for name, frames, fn in (("Dance", range(0, 8 * BEAT + 1), dance),
                             ("Walk", range(0, 4 * BEAT + 1), walk),
                             ("Dizzy", range(0, FPS + 1), dizzy),
                             ("Defeat", range(0, last + 1), lambda f: defeat(f, last)),
                             ("Shuffle", range(0, 4 * BEAT + 1), shuffle),
                             ("Spin", range(0, FPS + 1), spin),
                             ("Slam", range(0, slam_last + 1), lambda f: slam(f, "front")),
                             ("SlamWide", range(0, slam_last + 1), lambda f: slam(f, "wide"))):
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
