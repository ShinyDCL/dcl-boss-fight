"""Small shape helpers shared by the models: cartoon clouds, candy speaker cabinets, floating inflatables, floor
stickers, and placing parts on an ellipsoid (a face's features)."""
import math

import geo as G
import paint

BLACK = "pblack"      # the panda's black (a swatch)


def balloon_heart(w, h, half, rings=3, detail=36):
    """An inflated heart balloon w wide, h tall, half thick each side, lying in the xz plane, its tip at -z. rings,
    detail: inflate()'s edge_rings and detail (lower for far-away ones)."""
    return G.balloon(G.heart_outline(w, h, 28, soft=0.08, notch=0.18), half, (0.0, h * 0.08), rings, detail)


def puff_heart(h):
    """The puffy heart (the floating ones, the balloons on strings), h tall, lying in the xz plane, its tip at -z: as
    thick as the puffy star."""
    return balloon_heart(h * 1.1, h, h * 0.18, 2, 36)


# the puffy star's inner tips' radius and thickness each side (shares of its tips' radius) and its two rings either
# side, rim first: (how far from the rim towards the inner ring, height as a share of half), rolling the rim over (as
# softly as the old balloon star's) to where its gentle dome starts. (A flat middle, inside a ring reaching out into
# the arms, showed streaks to the tips: its points' normals lean out with the rim, the middle's points straight up.)
STAR = {"in": 0.28 / 0.6, "half": 0.3, "rings": ((0.22, 0.6), (1.0, 0.86))}


def puff_star(r_out, n=40):
    """The puffy five-pointed star (the floating ones, the springs', the trophies', the speaker towers'), r_out to
    its tips, lying in the xz plane, a tip at +z, shaded smooth all over (a balloon): 8 n triangles. Its rim n points
    spread round the outline (more at the tips and inner corners, so each tip stays round; n a multiple of 10, so
    the five arms match); either side two rings (towards half way between a smaller star and a circle: a
    star-shaped one creases the face where it fans in), the second keeping every other point (the tips and inner
    corners among them), and a point in the middle."""
    r_in, half = r_out * STAR["in"], r_out * STAR["half"]
    rim = G.spread(G.star_outline(r_out, r_in, round_k=0.1, round_seg=8, round_in=0.18, round_in_seg=6), n)
    bm = G.new()
    edge = [bm.verts.new((x, 0, z)) for x, z in rim]
    ring = 0.7 * r_in                                   # the circle
    for side in (1, -1):
        rows = []
        for (blend, height), pts in zip(STAR["rings"], (rim, rim[::2])):
            row = []
            for x, z in pts:
                r = math.hypot(x, z)
                k = 1 + ((0.5 * 0.7 * r + 0.5 * ring) / r - 1) * blend
                row.append(bm.verts.new((x * k, side * half * height, z * k)))
            rows.append(row)
        a, b = rows
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((edge[i], edge[j], a[j], a[i]))
        for m in range(n // 2):                         # each of b's edges over two of a's: three triangles
            p, q, r = a[2 * m], a[2 * m + 1], a[(2 * m + 2) % n]
            u, v = b[m], b[(m + 1) % (n // 2)]
            bm.faces.new((p, q, u))
            bm.faces.new((q, r, v))
            bm.faces.new((q, v, u))
        top = bm.verts.new((0, side * half, 0))
        for m in range(n // 2):
            bm.faces.new((b[m], b[(m + 1) % (n // 2)], top))
    G.fix(bm)
    return G.soft_all(bm)


def heart_badge(w, h, thick):
    """A small flat heart (a slab thick deep, lying in the xz plane, tip at -z): low-poly (60 triangles), crisp
    edges, for paw pads, noses, buttons and badges, too small to need an ink outline."""
    return G.prism(G.heart_outline(w, h, 16), -thick / 2, thick / 2, sharp=40)


def soft_sides(bm):
    """A heart_badge (not moved yet) with its side wall shaded smooth round the outline (its edges marked soft), its
    flat faces kept flat (their rims stay sharp) and its real corners, the tip and the notch (on x 0), crisp."""
    layer = bm.edges.layers.int.get(G.SOFT) or bm.edges.layers.int.new(G.SOFT)
    bm.normal_update()
    for e in bm.edges:
        if all(abs(f.normal.y) < 0.5 for f in e.link_faces) and abs(e.verts[0].co.x) > 1e-6:
            e[layer] = 1
    return bm


def cloud_puff(m, cx, cy, cz, size, rng, n=None, seg=10, rings=6):
    """A cartoon cloud: overlapping flattened balls (seg x rings each), white on top, lilac halftone underneath."""
    n = n or rng.randint(4, 7)
    for i in range(n):
        r = size * (0.45 + rng.random() * 0.4)
        px = cx + (i - (n - 1) / 2) * size * 0.55 + rng.uniform(-0.2, 0.2) * size
        pz = cz + rng.uniform(-0.4, 0.4) * size
        py = cy + rng.uniform(0, 0.35) * size * (1 if 0 < i < n - 1 else 0.3)
        b = G.sphere(r, r * 0.8, r, seg, rings)
        G.move(b, (px, py, pz))
        uv = b.loops.layers.uv.active
        for f in b.faces:
            for l in f.loops:
                l[uv].uv = ((l.vert.co.x - px) / (r * 4) + 0.5, (l.vert.co.y - (py - r * 0.8)) / (r * 1.6))
        m.add(b, "Cloud", size * 0.04)


# a cabinet's edges' rounding; its front panel's margin, corners' rounding, front edge's rounding and how far it stands
# out of the cabinet's front (past the cabinet's ink outline, 0.12, so the outline does not show over its sides); a lone
# cone's rim's reach, of the panel's shorter side
SPEAKER = {"r": 0.35, "inset": 0.17, "panel_r": 0.2, "panel_bevel": 0.05, "panel_out": 0.14, "cone": 0.42}


def speaker_box(m, w, h, d, cones, y0):
    """A polka speaker cabinet about the y axis (a box with rounded edges, its dots running on round its sides with
    no seams), a light lilac front panel (paint.py SWATCHES panel_lilac: its corners and front edge rounded as the cabinet's edges, smooth shaded) and
    cones facing -z, glowing rims on the cones."""
    box = G.rounded_box(w, h, d, SPEAKER["r"], 1, y0)
    G.uv_rounded_box(box, w, h, d, SPEAKER["r"], y0, 2.0)
    m.add(box, "PolkaCyan" if cones == 1 else "PolkaLav", 0.12)
    # (its corners rounded in 2 steps, as the cabinet's edges: rounded_box seg 1; its front edge in 1)
    pw, ph = w - 2 * SPEAKER["inset"], h - 2 * SPEAKER["inset"]
    # (its back 0.08 into the cabinet: its edges reach over where the cabinet's front curves away)
    plate = G.prism(G.rounded_rect(pw, ph, SPEAKER["panel_r"], 2), 0.0, SPEAKER["panel_out"] + 0.08,
                    bevel=SPEAKER["panel_bevel"], bevel_steps=1, bevel_bottom=False)
    G.move(plate, (0, 0, 0), rot=(-90, 0, 0))         # stood up, its face towards -z
    G.move(plate, (0, y0 + h / 2, -d / 2 + 0.08))
    m.add(plate, "panel_lilac")
    front = -d / 2 - SPEAKER["panel_out"]
    # (a lone cone: its rim's outside SPEAKER["cone"] of the panel's shorter side across, a margin all round it)
    rr = min(w, h / cones) * 0.36 if cones > 1 else SPEAKER["cone"] * min(pw, ph) / 1.12
    for c in range(cones):
        cy = y0 + h / 2 + h * (c + 0.5 - cones / 2) / cones * 0.86     # (two cones: a little closer)
        glow = ("glow_pink", "glow_cyan", "glow_lemon")[c % 3]
        for cone, mat in cone_bands(rr, ("ink2", "lilac", glow)):
            G.move(cone, (0, cy, front + 0.04))
            m.add(cone, mat)
        rim = G.torus(rr, rr * 0.12, 16, 5)
        G.move(rim, (0, cy, front + 0.02), rot=(90, 0, 0))
        m.add(rim, glow)


def cone_bands(rr, mats, seg=16):
    """A speaker cone of radius rr facing -z (its back at z = 0): rising to a ridge, dipping into a trough and
    rising again to a peak at the centre. Each of those three bands is its own part, so each can take its own colour
    (mats, outer to centre) and the rings read from afar. Returns [(bm, mat)]."""
    prof = [(rr, 0.0), (rr * 0.6, 0.12), (rr * 0.25, 0.05), (0.0, 0.12)]
    out = []
    for (a, b), mat in zip(zip(prof, prof[1:]), mats):
        bm = G.lathe([a, b], seg, cap_bottom=False, cap_top=False)
        bm.normal_update()
        for f in bm.faces:                       # one-sided bands: face out of the cabinet (+y, -z once stood up)
            if f.normal.y < 0:
                f.normal_flip()
        bm.normal_update()
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        out.append((bm, mat))
    return out


def floaty(kind, s):
    """A floating inflatable of size s, lying in the xz plane (the callers stand it up): 0 a puffy heart, 1 a puffy
    star, 2 a music note (note_pair)."""
    # far away (56 m out and more): coarser balloons
    if kind == 0:
        return puff_heart(s)
    if kind == 1:
        return puff_star(s * 0.6)
    return note_pair(s)


# the floaties' bob: one clip (asset_pipeline/scene.py plays it) for all of a place's groups, each rising `rise` metres
# and falling back once a clip `seconds` long (sine-eased), keyed `keys` times at `fps` frames a second; group g a
# third of a bob (with three groups) after group g - 1, so they stay out of step
BOB = {"clip": "Bob", "rise": 3.0, "seconds": 5.0, "fps": 32, "keys": 40}


def bobbing(col, name, groups):
    """A place's floaties as one model `name`: a still root (an empty), each group (a geo.Model) a part under it,
    bobbing (BOB). Returns the root."""
    import bpy
    scene = bpy.context.scene
    scene.render.fps = BOB["fps"]
    scene.frame_start = 0
    root = bpy.data.objects.new(name, None)
    col.objects.link(root)
    for g, m in enumerate(groups):
        obj = m.build(col, parent=root)
        for k in range(BOB["keys"] + 1):
            t = k / BOB["keys"]
            obj.location[2] = BOB["rise"] * (1 - math.cos(math.tau * (t + g / len(groups)))) / 2   # (Blender: z up)
            obj.keyframe_insert("location", index=2, frame=BOB["fps"] * BOB["seconds"] * t)
        obj.location[2] = 0.0
        obj.animation_data.action.name = "%s_%d" % (BOB["clip"], g)
        linear_keys(obj)                             # (the keys close together trace the sine themselves)
    return root


def linear_keys(obj):
    """obj's keys joined by straight lines (exported LINEAR: no easing at each key)."""
    act = obj.animation_data.action
    curves = getattr(act, "fcurves", None) or [c for layer in act.layers for strip in layer.strips
                                               for bag in strip.channelbags for c in bag.fcurves]
    for c in curves:
        for key in c.keyframe_points:
            key.interpolation = "LINEAR"


def turning(obj, seconds, fps, way=1):
    """Key obj turning once about the upright (Blender z) over a clip `seconds` long at `fps` frames a second, steadily
    (so it loops without a jump); `way` 1: anticlockwise seen from above, -1: clockwise. A key every 45 degrees: the
    export turns them into quaternions, which must not jump a half turn between keys; it gives each its own sign,
    flipping one every half turn, which glTF's blend between keys takes the short way round; short steps keep an even
    speed however a player blends them."""
    import bpy
    bpy.context.scene.render.fps = fps
    bpy.context.scene.frame_start = 0
    obj.rotation_mode = "XYZ"
    for k in range(9):
        obj.rotation_euler[2] = way * math.tau * k / 8
        obj.keyframe_insert("rotation_euler", index=2, frame=fps * seconds * k / 8)
    obj.rotation_euler[2] = 0.0
    linear_keys(obj)


# the music note's parts (shares of its size): its heads' radii and tilt, its stems' and beam's round thickness
BLOB_NOTE = {"head": (0.36, 0.27, 0.26), "tilt": 25.0, "stem": 0.1, "beam": 0.12}


def note_pair(s, tris=440):
    """The music note: two eighth notes beamed together, size s, in one piece, a round inflatable: the heads, the
    stems and the beam melt into one another (blobs()), so each stem grows out of its head with no seam. Lying in the
    xz plane, centred between the heads. As written, seen from the front (-z here; the model's axes mirror x): two
    oval heads tilted up to the right, the right one a little higher, a stem rising from each one's right side, a
    thick beam across their tops rising to the right with them."""
    k = 0.75                                    # (wider than one note: a little smaller, about as much of it)
    heads = [(-0.52, -0.06), (0.52, 0.06)]       # (apart: heads that touch melt together)
    tops = [y + 1.1 for _, y in heads]
    parts = []
    for (x, y), t in zip(heads, tops):
        parts.append(G.blob_ellipsoid((-x, y, 0), BLOB_NOTE["head"], -BLOB_NOTE["tilt"]))
        parts += G.blob_row([(-(x + 0.24), y, 0), (-(x + 0.24), t, 0)], BLOB_NOTE["stem"])
    parts += G.blob_row([(-(x + 0.24), t, 0) for (x, _), t in zip(heads, tops)], BLOB_NOTE["beam"])
    bm = G.blobs(parts, 0.025, tris)
    G.move(bm, (0, 0, 0), rot=(90, 0, 0), scale=(s * k, s * k, s * k))
    return bm


def sticker_quad(i, w, h):
    """A sticker decal (a quad facing -z) from the sticker atlas."""
    bm = G.new()
    uv = bm.loops.layers.uv.active
    u0, v0, u1, v1 = paint.sticker_uv(i)
    vs = [bm.verts.new(p) for p in ((-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0))]
    f = bm.faces.new((vs[0], vs[3], vs[2], vs[1]))     # normal towards -z
    for l, (u, v) in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
        l[uv].uv = (u, v)
    bm.normal_update()
    return bm


def on_surface(bm, center, radii, yaw, pitch, lift=0.03):
    """Place a -z facing part on an ellipsoid (centre, radii) in direction yaw (around y, 0 = front -z, + towards +x)
    and pitch (up), turned to face out along that direction."""
    cy, sy = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    d = (sy * cp, sp, -cy * cp)
    p = tuple(center[i] + d[i] * (radii[i] + lift) for i in range(3))
    return G.move(bm, p, rot=(-pitch, -yaw, 0))


def mirror_u(bm):
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (1 - l[uv].uv[0], l[uv].uv[1])
