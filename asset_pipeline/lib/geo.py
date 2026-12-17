"""Mesh building for the hyperpop look, in Decentraland scene axes (x east, y up, z north).

Every shape is a bmesh built in DCL axes; `to_object` moves it into Blender axes (DCL (x, y, z) -> Blender (-x, -z, y),
a reflection, so faces are flipped back) and makes an object. Parts carry a material name per face; `Model` gathers
parts and joins them, and can add the comic outline: an inverted hull (the mesh pushed out along its normals and turned
inside out), drawn in flat navy, so every silhouette gets a thick ink line like the reference illustrations.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector, geometry

# Shading: every surface is smooth-shaded; an edge is split sharp only where its faces meet at more than SHARP_ANGLE
# (real corners: a box's edges, a cylinder's rim, 90 degrees) or a generator marks it (prism(sharp=)). Curved shapes
# - spheres, tori, tubes, rings, cushions - bend at most 72 degrees between neighbouring faces even at 5 sides
# round, so they always shade smooth however few sides they get (cutting sides to save triangles once split a 6-sided
# cushion into facets at the old 50). Wires of 4 sides or fewer: soft_all().
SHARP_ANGLE = 80.0
MERGE_DIST = 1e-4     # each part's vertices closer than this are merged (Model.build)

TO_B = Matrix(((-1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
TAU = math.tau
SOFT = "soft"         # an edge int layer: 1 = keep smooth whatever the angle (to_object)


# ---------------------------------------------------------------------------------------------------------------------
# primitives (DCL axes)
# ---------------------------------------------------------------------------------------------------------------------
def new():
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    return bm


def grid_surface(bm, rows, closed_u=True, cap_start=None, cap_end=None):
    """rows: list of rings (lists of verts). Faces between consecutive rings; caps fan to a point/centre."""
    n = len(rows[0])
    for r in range(len(rows) - 1):
        a, b = rows[r], rows[r + 1]
        for i in range(n if closed_u else n - 1):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_start is not None:
        c = bm.verts.new(cap_start)
        ring = rows[0]
        for i in range(n):
            bm.faces.new((ring[(i + 1) % n], ring[i], c))
    if cap_end is not None:
        c = bm.verts.new(cap_end)
        ring = rows[-1]
        for i in range(n):
            bm.faces.new((ring[i], ring[(i + 1) % n], c))


def lathe(profile, seg=24, phase=0.0, cap_bottom=True, cap_top=True):
    """Revolve (radius, y) pairs (bottom to top) about the y axis. An end on the axis (radius 0) becomes one point
    the last ring closes onto, not a ring of seg points all in one place."""
    bm = new()
    on_axis = [p[0] <= 1e-4 for p in (profile[0], profile[-1])]
    body = profile[1 if on_axis[0] else 0:len(profile) - 1 if on_axis[1] else len(profile)]
    rows = []
    for r, y in body:
        rows.append([bm.verts.new((math.cos(phase + k / seg * TAU) * r, y, math.sin(phase + k / seg * TAU) * r))
                     for k in range(seg)])
    grid_surface(bm, rows, cap_start=(0, profile[0][1], 0) if on_axis[0] or cap_bottom else None,
                 cap_end=(0, profile[-1][1], 0) if on_axis[1] or cap_top else None)
    fix(bm)
    return bm


def cylinder(r, y0, y1, seg=24, r_top=None):
    return lathe([(r, y0), (r if r_top is None else r_top, y1)], seg)


def sphere(rx, ry=None, rz=None, seg=24, rings=14):
    ry = rx if ry is None else ry
    rz = rx if rz is None else rz
    bm = new()
    top = bm.verts.new((0, ry, 0))
    bot = bm.verts.new((0, -ry, 0))
    rows = []
    for i in range(1, rings):
        th = math.pi * i / rings
        rows.append([bm.verts.new((math.sin(th) * math.cos(k / seg * TAU) * rx, math.cos(th) * ry,
                                   math.sin(th) * math.sin(k / seg * TAU) * rz)) for k in range(seg)])
    grid_surface(bm, rows)
    for k in range(seg):
        j = (k + 1) % seg
        bm.faces.new((rows[0][j], rows[0][k], top))
        bm.faces.new((rows[-1][k], rows[-1][j], bot))
    fix(bm)
    return bm


def superellipsoid(sx, sy, sz, p=4.0, seg=32, rings=20):
    """A rounded box (|x|^p + |y|^p + |z|^p = 1 scaled): the puffy, inflatable look."""
    bm = sphere(1, 1, 1, seg, rings)
    for v in bm.verts:
        x, y, z = v.co
        n = (abs(x) ** p + abs(y) ** p + abs(z) ** p) ** (1 / p) or 1
        v.co = Vector((x / n * sx, y / n * sy, z / n * sz))
    fix(bm)
    return bm


def torus(R, r, seg=32, rings=12, arc=TAU, a0=0.0):
    bm = new()
    rows = []
    closed = arc >= TAU - 1e-6
    n = seg if closed else seg + 1
    for i in range(n):
        a = a0 + arc * i / seg
        c = Vector((math.cos(a) * R, 0, math.sin(a) * R))
        out = Vector((math.cos(a), 0, math.sin(a)))
        rows.append([bm.verts.new(c + out * math.cos(k / rings * TAU) * r + Vector((0, math.sin(k / rings * TAU) * r, 0)))
                     for k in range(rings)])
    if closed:
        rows.append(rows[0])
    grid_surface(bm, rows)
    fix(bm)
    return bm


def tube(points, radius, seg=12, caps=True, closed=False, uv=None):
    """A tube along a polyline (radius: number or list per point). closed: the polyline is a loop (don't repeat its
    first point at the end): the last ring joins the first, with no seam and no caps.

    Each ring's orientation is carried along from the one before (parallel transport), so the tube never twists,
    however the path bends. uv: tiles round the tube; tiles along it are sized to match (square tiles), so a pattern
    follows the tube and keeps its proportions round bends."""
    bm = new()
    rows = []
    pts = [Vector(p) for p in points]
    n = len(pts)
    a = None
    dist = [0.0]
    for i in range(1, n):
        dist.append(dist[-1] + (pts[i] - pts[i - 1]).length)
    for i, p in enumerate(pts):
        if closed:
            t = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        else:
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        if a is None:
            up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            a = t.cross(up).normalized()
        else:
            a = t_prev.rotation_difference(t) @ a
            a = (a - t * a.dot(t)).normalized()
        t_prev = t
        b = t.cross(a).normalized()
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        rows.append([bm.verts.new(p + (a * math.cos(k / seg * TAU) + b * math.sin(k / seg * TAU)) * r) for k in range(seg)])
    if closed:
        rows.append(rows[0])
        caps = False
    grid_surface(bm, rows, cap_start=tuple(pts[0]) if caps else None, cap_end=tuple(pts[-1]) if caps else None)
    if uv:
        r = sum(radius) / len(radius) if isinstance(radius, (list, tuple)) else radius
        tile = TAU * r / uv
        where = {v: (k / seg * uv, dist[i] / tile) for i, row in enumerate(rows[:n]) for k, v in enumerate(row)}
        lay = bm.loops.layers.uv.active
        for f in bm.faces:
            got = [where.get(l.vert) for l in f.loops]
            us = [g[0] for g in got if g]
            if max(us) - min(us) > uv / 2:       # the face across the seam: lift its start to the end
                got = [(g[0] + uv, g[1]) if g and g[0] < uv / 2 else g for g in got]
            known = [g for g in got if g]
            mid = (sum(g[0] for g in known) / len(known), sum(g[1] for g in known) / len(known))
            for l, g in zip(f.loops, got):
                l[lay].uv = g or mid           # a cap's centre: the middle of its triangle
    fix(bm)
    return bm


def round_tube(points, radius, seg=8, uv=None, ends=(30, 60)):
    """tube() with round ends instead of flat caps: past each end of the polyline, rings at `ends` degrees round a
    half ball of the tube's radius there (the tube's own sides, so the end fits it) and one point at the very tip.
    radius: a number or one per point. uv: as tube()'s, running on over the ends."""
    pts = [Vector(p) for p in points]
    rs = list(radius) if isinstance(radius, (list, tuple)) else [radius] * len(pts)
    d0 = (pts[0] - pts[1]).normalized()
    d1 = (pts[-1] - pts[-2]).normalized()
    head = [pts[0] + d0 * rs[0] * math.sin(math.radians(t)) for t in reversed(ends)]
    tail = [pts[-1] + d1 * rs[-1] * math.sin(math.radians(t)) for t in ends]
    bm = tube(head + pts + tail, [rs[0] * math.cos(math.radians(t)) for t in reversed(ends)] + rs +
              [rs[-1] * math.cos(math.radians(t)) for t in ends], seg, caps=True, uv=uv)
    # the caps' centre points: out to the tips
    for v in bm.verts:
        for c, d, r in ((head[0], d0, rs[0]), (tail[-1], d1, rs[-1])):
            if (v.co - c).length < 1e-6:
                v.co = c + d * r * (1 - math.sin(math.radians(ends[-1])))
    fix(bm)
    return bm


def prism(outline, y0, y1, bevel=0.0, bevel_steps=3, sharp=None, bevel_bottom=True):
    """Extrude a 2D outline (x, z pairs, counter-clockwise seen from above) from y0 to y1, with a rounded (puffy)
    top and bottom edge of size `bevel`: rings shrink inwards towards the caps. sharp: split the edges whose faces
    meet at more than this angle (degrees), so smooth shading keeps flat faces flat. bevel_bottom=False: the top edge
    only rounded (the bottom out of sight)."""
    bm = new()
    pts = [Vector((x, z)) for x, z in ccw(list(outline))]
    n = len(pts)
    # outward normals of the outline (averaged per vertex)
    norms = []
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1 = (b - a).normalized()
        e2 = (c - b).normalized()
        n1 = Vector((e1.y, -e1.x))
        n2 = Vector((e2.y, -e2.x))
        nn = (n1 + n2)
        norms.append(nn.normalized() if nn.length > 1e-6 else n1)
    levels = []
    if bevel > 0:
        for s in range(bevel_steps + 1):
            a = (math.pi / 2) * s / bevel_steps
            levels.append((y0 + bevel - math.sin(a) * bevel, -bevel * (1 - math.cos(a))))
        levels.reverse()
        mid = [(y0 + bevel, 0.0), (y1 - bevel, 0.0)]
        top = []
        for s in range(bevel_steps + 1):
            a = (math.pi / 2) * s / bevel_steps
            top.append((y1 - bevel + math.sin(a) * bevel, -bevel * (1 - math.cos(a))))
        levels = levels[:-1] + mid + top[1:] if bevel_bottom else [(y0, 0.0)] + top
    else:
        levels = [(y0, 0.0), (y1, 0.0)]
    rows = []
    for y, inset in levels:
        rows.append([bm.verts.new((p.x + nm.x * inset, y, p.y + nm.y * inset)) for p, nm in zip(pts, norms)])
    grid_surface(bm, rows)
    # caps: triangles that follow the outline even where it is concave (bmesh's n-gon triangulate can cut across a
    # notch)
    for a, b, c in geometry.tessellate_polygon([[p.to_3d() for p in pts]]):
        bm.faces.new((rows[-1][a], rows[-1][b], rows[-1][c]))
        bm.faces.new((rows[0][a], rows[0][c], rows[0][b]))      # fix() below points every face outwards
    fix(bm)
    if sharp is not None:
        # marked, not split: the build merges every part's vertices by distance, which would undo a split
        lim = math.radians(sharp)
        for e in bm.edges:
            if e.is_manifold and e.calc_face_angle(0) > lim:
                e.smooth = False
    return bm


def box(sx, sy, sz, center=(0, 0, 0)):
    bm = new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx + center[0], v.co.y * sy + center[1], v.co.z * sz + center[2]))
    fix(bm)
    return bm


# ---------------------------------------------------------------------------------------------------------------------
# 2D outlines
# ---------------------------------------------------------------------------------------------------------------------
def heart_outline(w, h, n=64, soft=0.0, notch=None, even=False):
    """A heart (x, z) about the origin, width w, height h, its tip at -z. soft: round the tip over soft * w either
    side, and the notch over notch * w (default: soft). A sharp tip is too thin for the ink outline to follow, and a
    sharp notch makes a crease the ink outline shows through.

    even: n points spread along the outline (more where it bends), not evenly in the formula's own parameter (which
    at a few points squeezes the tip into a thin spike and the notch into a slit) nor bunched by the rounding."""
    if even:
        return spread(heart_outline(w, h, 256, soft, notch), n)
    pts = []
    for i in range(n):
        t = TAU * i / n
        x = 16 * math.sin(t) ** 3
        z = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x, z))
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    cx, cz = (max(xs) + min(xs)) / 2, (max(zs) + min(zs)) / 2
    sx, sz = w / (max(xs) - min(xs)), h / (max(zs) - min(zs))
    out = [((x - cx) * sx, (z - cz) * sz) for x, z in pts]
    if soft > 0:
        out = soften(out, [n // 2], soft * w)
        out = soften(out, [min(range(len(out)), key=lambda i: math.hypot(*out[i]) if out[i][1] > 0 else 1e9)],
                     (soft if notch is None else notch) * w)           # the notch: the top point nearest the centre
    return ccw(out)


def spread(pts, n, bend=0.5):
    """A closed, mirror-symmetric (about x 0) outline (x, z) redrawn with n points (n even): spaced by length along it
    and, a `bend` share of them, by how much it turns, so a bend gets more of them and a straight run fewer. It starts
    where the outline crosses the mirror line highest up (a point there, or one put in between two), so the points
    mirror each other."""
    pts = [Vector(p) for p in pts]
    best = None
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        if (a.x <= 0 <= b.x or b.x <= 0 <= a.x) and a.x != b.x:
            f = a.x / (a.x - b.x)
            y = a.y + (b.y - a.y) * f
            if best is None or y > best[0]:
                best = (y, i, f)
    _, i, f = best
    if f > 1 - 1e-6:
        s = (i + 1) % len(pts)
    elif f < 1e-6:
        s = i
    else:
        pts.insert(i + 1, pts[i].lerp(pts[i + 1], f))
        s = i + 1
    pts = pts[s:] + pts[:s]
    m = len(pts)
    tv = []                                         # how far the outline turns at each point
    for i in range(m):
        d1, d2 = (pts[i] - pts[i - 1]).normalized(), (pts[(i + 1) % m] - pts[i]).normalized()
        tv.append(abs(math.atan2(d1.x * d2.y - d1.y * d2.x, d1.dot(d2))))
    run, turn = [0.0], [0.0]                        # each stretch: its length, and half the turn at either end
    for i in range(m):
        run.append(run[-1] + (pts[(i + 1) % m] - pts[i]).length)
        turn.append(turn[-1] + (tv[i] + tv[(i + 1) % m]) / 2)
    meas = [(1 - bend) * run[i] / run[-1] + bend * turn[i] / turn[-1] for i in range(m + 1)]
    out, j = [], 0
    for k in range(n):
        q = k / n
        while meas[j + 1] < q:
            j += 1
        f = (q - meas[j]) / ((meas[j + 1] - meas[j]) or 1)
        p = pts[j].lerp(pts[(j + 1) % m], f)
        out.append((p.x, p.y))
    return ccw(out)


def soften(pts, corners, length, seg=6):
    """Round the corners (indices) of a closed outline: the stretch within `length` of each corner (measured along
    the outline) becomes a curve that leaves and rejoins the outline along its own direction (a cubic Bezier with
    its handles along the outline, half the gap between its ends long). Works for a cusp, whose two sides arrive
    almost parallel (a heart's notch): the curve turns in a U as wide as the gap."""
    pts = [Vector(p) for p in pts]
    where = [pts[c].copy() for c in corners]       # found again by position: each rounding renumbers the points
    for w in where:
        c = min(range(len(pts)), key=lambda i: (pts[i] - w).length)
        n = len(pts)

        def walk(step):
            """The first point kept beyond `length` from the corner, the cut point and the direction away from it."""
            i, d, prev = c, 0.0, pts[c]
            while True:
                i = (i + step) % n
                e = (pts[i] - prev).length
                if d + e >= length:
                    return i, prev.lerp(pts[i], (length - d) / (e or 1)), (pts[i] - prev).normalized()
                d += e
                prev = pts[i]

        ib, a, away_a = walk(-1)
        ia, b, away_b = walk(1)
        k = (b - a).length * 0.5
        h1, h2 = a - away_a * k, b - away_b * k
        curve = [a * (1 - u) ** 3 + h1 * 3 * u * (1 - u) ** 2 + h2 * 3 * u * u * (1 - u) + b * u ** 3
                 for u in (j / seg for j in range(seg + 1))]
        # rebuild starting after the curve, so wrapping round index 0 needs no special case
        keep = []
        i = ia
        while True:
            keep.append(pts[i])
            if i == ib:
                break
            i = (i + 1) % n
        pts = curve + keep
    return [tuple(p) for p in pts]


def star_outline(r_out, r_in, points=5, rot=0.0, round_k=0.0, round_seg=5, round_in=0.0, round_in_seg=6):
    """A star's outline. round_k: round each tip into an arc of radius round_k * r_out (sharp tips are too thin for
    the ink outline: it can't follow them and the colour pokes through). round_in: soften each inward corner over
    round_in * r_out either side (a sharp one makes a crease the ink shows through)."""
    pts = []
    for i in range(points * 2):
        a = rot + math.pi * i / points
        r = r_out if i % 2 == 0 else r_in
        pts.append(Vector((math.sin(a) * r, math.cos(a) * r)))
    if round_k <= 0:
        return ccw([tuple(p) for p in pts])
    rr = round_k * r_out
    out = []
    n = len(pts)
    for i, p in enumerate(pts):
        if i % 2:
            out.append(tuple(p))
            continue
        d1 = (pts[i - 1] - p).normalized()
        d2 = (pts[(i + 1) % n] - p).normalized()
        half = math.acos(max(-1.0, min(1.0, d1.dot(d2)))) / 2
        c = p + (d1 + d2).normalized() * (rr / math.sin(half))
        t1 = p + d1 * (rr / math.tan(half))
        t2 = p + d2 * (rr / math.tan(half))
        a1 = math.atan2(*(t1 - c))
        a2 = math.atan2(*(t2 - c))
        sweep = (a2 - a1 + math.pi) % TAU - math.pi        # the short way round, past the tip
        for k in range(round_seg + 1):
            a = a1 + sweep * k / round_seg
            out.append((c.x + math.sin(a) * rr, c.y + math.cos(a) * rr))
    if round_in > 0:
        out = soften(out, [j * (round_seg + 2) + round_seg + 1 for j in range(points)], round_in * r_out, round_in_seg)
    return ccw(out)


def circle_outline(r, n=32):
    return ccw([(math.sin(TAU * i / n) * r, math.cos(TAU * i / n) * r) for i in range(n)])


def rounded_rect(w, h, r, seg=4):
    """A w x h rectangle's outline (x, z) about the origin, its corners rounded to radius r in seg steps."""
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-(w / 2 - r), h / 2 - r, 90), (-(w / 2 - r), -(h / 2 - r), 180),
                       (w / 2 - r, -(h / 2 - r), 270)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    return ccw(pts)


def rounded_box(w, h, d, r, seg=3, y0=0.0):
    """A w x h x d box standing on y0, every edge rounded to radius r in 2 x seg segments (seg 1: 2 segments round
    each edge, seg 2: 4; the faces either side of an edge each take half its rounding): a low-poly
    cabinet. Built like a rounded cube: a grid over the box's faces, each vertex pulled onto the round shell of an
    inner box r smaller, so the corners are small patches of quads with no point where edges bunch up."""
    bm = new()
    half = (w / 2, h / 2, d / 2)
    inner = [hh - r for hh in half]
    def place(c):
        # c: per axis, a position in -2..2: -1..1 spans the flat middle, beyond it the rounded zone out to the face
        q = []
        for i in range(3):
            t = c[i]
            q.append(math.copysign(inner[i] + (abs(t) - 1) * r, t) if abs(t) > 1 else t * inner[i])
        p = Vector(q)
        cl = Vector([max(-inner[i], min(inner[i], p[i])) for i in range(3)])
        dv = p - cl
        return cl + dv.normalized() * r if dv.length > 1e-9 else p
    # the grid per axis: seg steps across the rounded zone at either end, one across the flat middle
    zs = [-2 + k / seg for k in range(seg + 1)] + [1 + k / seg for k in range(seg + 1)]
    verts = {}
    def vert(key):
        if key not in verts:
            verts[key] = bm.verts.new(place([zs[k] for k in key]))
        return verts[key]
    n = len(zs)
    for ax in range(3):
        for side in (0, n - 1):
            a1, a2 = [i for i in range(3) if i != ax]
            for i in range(n - 1):
                for j in range(n - 1):
                    ks = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        key = [0, 0, 0]
                        key[ax], key[a1], key[a2] = side, i + di, j + dj
                        ks.append(vert(tuple(key)))
                    bm.faces.new(ks)
    fix(bm)
    move(bm, (0, y0 + h / 2, 0))
    return bm


def ccw(pts):
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    # (x, z) seen from above (+y): x east, z north -> counter-clockwise means positive area in (x, z)
    return pts if area > 0 else list(reversed(pts))


# ---------------------------------------------------------------------------------------------------------------------
# transforms and UVs
# ---------------------------------------------------------------------------------------------------------------------
def fix(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()


def matrix(t=(0, 0, 0), rot=None, scale=None):
    """The transform move() applies: scale, then rot (rx, ry, rz) degrees as Y * X * Z (yaw last), then t."""
    m = Matrix.Identity(4)
    if scale is not None:
        s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
        m = Matrix.Diagonal((s[0], s[1], s[2], 1)) @ m
    if rot is not None:
        rx, ry, rz = rot
        m = (Matrix.Rotation(math.radians(ry), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X") @
             Matrix.Rotation(math.radians(rz), 4, "Z")) @ m
    return Matrix.Translation(Vector(t)) @ m


def point(p, t=(0, 0, 0), rot=None, scale=None):
    """Where move() with the same arguments takes the point p (to attach parts to a moved shape)."""
    return tuple(matrix(t, rot, scale) @ Vector(p))


def move(bm, t=(0, 0, 0), rot=None, scale=None):
    """rot: (rx, ry, rz) degrees, applied as Y * X * Z (yaw last)."""
    m = matrix(t, rot, scale)
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    if scale is not None and isinstance(scale, (tuple, list)) and scale[0] * scale[1] * scale[2] < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.normal_update()
    return bm


def uv_planar(bm, axis="y", scale=1.0, offset=(0, 0)):
    """Planar UVs: texture repeats every `scale` metres (axis: the projection direction)."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            x, y, z = l.vert.co
            if axis == "y":
                u, v = x, z
            elif axis == "z":
                u, v = -x, y
            else:
                u, v = z, y
            l[uv].uv = (u / scale + offset[0], v / scale + offset[1])
    return bm


def uv_box(bm, scale=1.0):
    """Triplanar-by-face UVs: each face projected along its dominant normal axis."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            x, y, z = l.vert.co
            u, v = ((z, y), (x, z), (x, y))[ax]
            if ax == 0 and n.x < 0:
                u = -u
            if ax == 2 and n.z > 0:
                u = -u
            l[uv].uv = (u / scale, v / scale)
    return bm


def uv_rounded_box(bm, w, h, d, r, y0=0.0, scale=1.0, cells=4):
    """UVs for a rounded_box (the same w, h, d, r, y0, not moved yet) with no seams round its sides: its four sides
    and every rounded edge unrolled as one band (u: the way round its middle, from the middle of its +z side; v:
    the height, carried on over the rounded top and bottom edges by their length), the texture repeating about every
    `scale` metres but fitted so a whole number of its `cells` (a pattern's repeats across the texture) go round, so
    it meets itself where the band closes. Only the flat top and bottom (out of sight under and over the boxes
    stacked on it, or seen from above) are projected on their own, so the pattern breaks only along their edges."""
    uv = bm.loops.layers.uv.active
    a, b, ih = w / 2 - r, d / 2 - r, h / 2 - r
    cy = y0 + h / 2
    q = math.pi / 2 * r                                         # a rounded corner's length round
    girth = 4 * a + 4 * b + 4 * q
    n = max(1, round(girth / (scale / cells)))
    scale = girth / n * cells
    eps = 1e-6

    def round_s(cx, cz, dx, dz):
        # the way round to the point leaving the inner rectangle's (cx, cz) in direction (dx, dz)
        at_x = 1 if cx > a - eps else -1 if cx < -a + eps else 0
        at_z = 1 if cz > b - eps else -1 if cz < -b + eps else 0
        if at_x == 0:
            return cx % girth if at_z > 0 else a + 2 * q + 2 * b + (a - cx)
        if at_z == 0:
            return a + q + (b - cz) if at_x > 0 else 3 * a + 3 * q + 2 * b + (cz + b)
        if at_x > 0 and at_z > 0:
            return a + r * math.atan2(dx, dz)
        if at_x > 0:
            return a + q + 2 * b + r * math.atan2(-dz, dx)
        if at_z < 0:
            return 3 * a + 2 * q + 2 * b + r * math.atan2(-dx, -dz)
        return 3 * a + 3 * q + 4 * b + r * math.atan2(dz, -dx)

    for f in bm.faces:
        if abs(f.normal.y) > 0.95:
            for l in f.loops:
                x, y, z = l.vert.co
                l[uv].uv = (x / scale, z / scale)
            continue
        out = []
        for l in f.loops:
            x, y, z = l.vert.co
            cx, cz = max(-a, min(a, x)), max(-b, min(b, z))
            dx, dz = x - cx, z - cz
            hl = math.hypot(dx, dz)
            if hl < eps:                                        # on the flat top's (or bottom's) rim: its face's way
                dx, dz = f.normal.x, f.normal.z
            s = round_s(cx, cz, dx, dz)
            dy = y - max(cy - ih, min(cy + ih, y))
            v = y if abs(dy) < eps else (cy + math.copysign(ih + r * math.atan2(abs(dy), hl), dy))
            out.append((l, s, v))
        lo = min(s for _, s, _ in out)
        for l, s, v in out:
            if max(s2 for _, s2, _ in out) - lo > girth / 2 and s < girth / 2:
                s += girth                                      # a face across where the band closes: one side of it
            l[uv].uv = (s / scale, v / scale)
    return bm


def uv_cyl(bm, scale_u=1.0, scale_v=1.0, center=(0, 0)):
    """Cylindrical UVs about the y axis: u wraps once round (times scale_u), v = height / scale_v."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        us = []
        for l in f.loops:
            x, y, z = l.vert.co
            us.append(math.atan2(x - center[0], z - center[1]) / TAU + 0.5)
        if max(us) - min(us) > 0.5:
            us = [u + 1 if u < 0.5 else u for u in us]
        for l, u in zip(f.loops, us):
            l[uv].uv = (u * scale_u, l.vert.co.y / scale_v)
    return bm


def uv_ring(bm, R, y, scale_u=1.0, scale_v=1.0):
    """UVs for a tube bent into a ring of radius R about the y axis at height y: u wraps once round the ring (times
    scale_u), v once round the tube's cross-section (times scale_v), so a pattern keeps its proportions all round."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        us, vs = [], []
        for l in f.loops:
            x, vy, z = l.vert.co
            us.append(math.atan2(x, z) / TAU + 0.5)
            vs.append(math.atan2(vy - y, math.hypot(x, z) - R) / TAU + 0.5)
        for w in (us, vs):
            if max(w) - min(w) > 0.5:
                w[:] = [c + 1 if c < 0.5 else c for c in w]
        for l, u, v in zip(f.loops, us, vs):
            l[uv].uv = (u * scale_u, v * scale_v)
    return bm


def uv_dome(bm, profile, scale=1.0):
    """UVs for a lathe() dome (profile: its (radius, y) pairs, bottom to top, ending on the axis) that a pattern
    covers without pinching at the top: unrolled from the top like a map centred on the pole, the distance from the
    pole stretched just enough (half way to an angle-true map) that dots far down stay nearly round and only shrink
    a little. A tile is `scale` metres at the top. Faces facing down (the bottom cap) get a plain top-down map."""
    # the profile from the pole down: arc length s and radius r; rho (the map's radius) grows as d rho / ds =
    # sqrt(rho / r), between distance-true (1) and angle-true (rho / r)
    prof = list(reversed(profile))
    ys, rhos = [prof[0][1]], [0.0]
    rho = 0.0
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
        ds = math.hypot(r1 - r0, y1 - y0)
        for k in range(8):
            r = r0 + (r1 - r0) * (k + 0.5) / 8
            rho += (math.sqrt(rho / r) if rho > 0 and r > 1e-6 else 1.0) * ds / 8
        ys.append(y1)
        rhos.append(rho)
    lay = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            x, y, z = l.vert.co
            r = math.hypot(x, z)
            if f.normal.y < -0.9:
                u, v = x, z
            else:
                i = min(range(len(ys)), key=lambda j: abs(ys[j] - y))
                q = rhos[i] / r if r > 1e-6 else 0.0
                u, v = x * q, z * q
            l[lay].uv = (u / scale, v / scale)
    return bm


def uv_point(bm, u, v):
    """Every loop at one texel (a flat swatch)."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (u, v)
    return bm


def uv_into(bm, u0, v0, u1, v1, inset=0.004):
    """The part's UVs (0..1) squeezed into a cell of an atlas. Any reaching past 0..1 (a face over its picture's edge)
    stop `inset` (of the cell) inside it, so they never show the next cell's picture."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            u, v = (min(1 - inset, max(inset, c)) for c in l[uv].uv)
            l[uv].uv = (u0 + u * (u1 - u0), v0 + v * (v1 - v0))
    return bm


def uv_fit(bm, axis="z", box=None):
    """Planar UVs fitted to the part's bounds (0..1): for decals and painted faces. axis z: seen from -z (the front)."""
    uv = bm.loops.layers.uv.active
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    if box is None:
        box = (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))
    x0, x1, y0, y1, z0, z1 = box
    for f in bm.faces:
        for l in f.loops:
            x, y, z = l.vert.co
            if axis == "z":       # front view: a viewer on the -z side looking north has +x on their right
                u, v = (x - x0) / ((x1 - x0) or 1), (y - y0) / ((y1 - y0) or 1)
            elif axis == "y":
                u, v = (x - x0) / ((x1 - x0) or 1), (z - z0) / ((z1 - z0) or 1)
            else:
                u, v = (z - z0) / ((z1 - z0) or 1), (y - y0) / ((y1 - y0) or 1)
            l[uv].uv = (u, v)
    return bm


# ---------------------------------------------------------------------------------------------------------------------
# models
# ---------------------------------------------------------------------------------------------------------------------
def join(parts):
    out = new()
    me = bpy.data.meshes.new("_tmp")
    for bm in parts:
        bm.to_mesh(me)
        out.from_mesh(me)
        bm.free()
    bpy.data.meshes.remove(me)
    return out


def outline_shell(bm, width):
    """The inverted hull: a copy pushed out along the (smoothed) vertex normals and turned inside out. In a tight
    inward bend (a heart's notch) neighbouring pushes cross and the hull folds over, a sliver of it in front of the
    surface: there the push shrinks until no face of the hull turns over (the ink thins into the bend)."""
    me = bpy.data.meshes.new("_tmp")
    bm.to_mesh(me)
    sh = bmesh.new()
    sh.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(sh, verts=sh.verts, dist=1e-4)
    sh.normal_update()
    sh.verts.index_update()
    ws = [width] * len(sh.verts)
    base = [(v.co.copy(), v.normal.copy()) for v in sh.verts]
    fn = [f.normal.copy() for f in sh.faces]
    for _ in range(8):
        for v, (co, nm), w in zip(sh.verts, base, ws):
            v.co = co + nm * w
        bad = set()
        for f, n0 in zip(sh.faces, fn):
            if f.calc_area() > 1e-12 and f.normal_update() is None and f.normal.dot(n0) < 0.0:
                bad.update(v.index for v in f.verts)
        if not bad:
            break
        for i in bad:
            ws[i] *= 0.6
        # spread each shrink over the neighbours, so the ink thins gradually instead of in teeth
        for _ in range(3):
            ws = [min(ws[v.index], (ws[v.index] + sum(ws[e.other_vert(v).index] for e in v.link_edges)
                                    / max(1, len(v.link_edges))) / 2) for v in sh.verts]
    for v, (co, nm), w in zip(sh.verts, base, ws):
        v.co = co + nm * w
    bmesh.ops.reverse_faces(sh, faces=sh.faces)
    sh.normal_update()
    mark = sh.faces.layers.int.get(OUTLINE) or sh.faces.layers.int.new(OUTLINE)
    for f in sh.faces:
        f[mark] = 1
    return sh


def ink(shell, on="Flat"):
    """An outline shell (outline_shell) as a part (shell, material), its UVs pinned to the ink: in `on`, its part's
    material, when that one's picture has a patch of ink (mats.INK_PATCH), else in Flat (the swatch's ink cell). So
    the outline costs no draw of its own."""
    import mats
    import paint
    on = on if on in mats.INK_PATCH else "Flat"
    uv_point(shell, *(mats.INK_PATCH[on] if on in mats.INK_PATCH else paint.swatch_uv("ink")))
    return shell, on


# The face attribute marking an ink outline's faces (outline_shell): the cleanup tells the hull from the solid parts by it
OUTLINE = "outline"


class Model:
    """Parts (bmesh, material) of one object; outline: ink width for the parts asked to have one."""

    def __init__(self, name):
        self.name = name
        self.parts = []

    def add(self, bm, mat, outline=0.0):
        """mat: a material name (mats.DEFS) or a swatch colour (paint.SWATCHES). outline: ink width in metres."""
        import mats
        import paint
        if mats.is_swatch(mat):
            uv_point(bm, *paint.swatch_uv(mat))
            mat = "Glow" if mat.startswith("glow_") else "Flat"
        elif mat in mats.ATLAS:
            mat, cell = mats.ATLAS[mat]
            uv_into(bm, *cell)
        self.parts.append((bm, mat))
        if outline > 0:
            self.parts.append(ink(outline_shell(bm, outline), mat))
        return bm

    def build(self, collection, smooth=True, parent=None):
        import mats
        names = []
        for _, m in self.parts:
            if m not in names:
                names.append(m)
        out = new()
        outline = out.faces.layers.int.new(OUTLINE)
        me = bpy.data.meshes.new("_tmp")
        for bm, m in self.parts:
            hull = bm.faces.layers.int.get(OUTLINE) is not None
            # merge by distance, part by part (two parts never merge: a two-sided card's back layer, its own part,
            # keeps its own vertices)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=MERGE_DIST)
            for f in bm.faces:
                f.material_index = names.index(m)
            bm.to_mesh(me)
            start = len(out.faces)
            out.from_mesh(me)
            out.faces.ensure_lookup_table()
            for f in out.faces[start:]:
                f[outline] = int(hull)
            bm.free()
        bpy.data.meshes.remove(me)
        obj = to_object(out, self.name, [mats.get(n) for n in names], collection, smooth)
        if parent is not None:
            obj.parent = parent
        self.parts = []
        return obj


def to_object(bm, name, materials, collection, smooth=True):
    bmesh.ops.transform(bm, matrix=TO_B, verts=bm.verts)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in materials:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, me)
    collection.objects.link(obj)
    if smooth:
        # edges a generator marked sharp (bmesh edge.smooth = False) stay sharp whatever their angle
        marked = [e.use_edge_sharp for e in me.edges]
        try:
            obj.data.set_sharp_from_angle(angle=math.radians(SHARP_ANGLE))
        except Exception:
            pass
        for e, sharp in zip(me.edges, marked):
            if sharp:
                e.use_edge_sharp = True
        # and edges a generator marked soft (an edge int layer SOFT) stay smooth: a balloon's steep rim near a tip
        # bends more than the angle, and splitting it there shows facets
        soft = me.attributes.get(SOFT)
        if soft is not None:
            for e, v in zip(me.edges, soft.data):
                if v.value:
                    e.use_edge_sharp = False
    if SOFT in me.attributes:
        me.attributes.remove(me.attributes[SOFT])
    return obj


def glow_strip(pairs, facing, closed=True):
    """A see-through strip of light (for the walls-of-light pictures, mats.ATLAS WallDanger / WallAim: strongest at
    v 0, fading out to v 1) along a path (closed: a loop): pairs, a (v 0) and b (v 1) at each point of it; u runs 0..1
    along a's path. Two layers, the first facing `facing(face centre)`, the second the other way, so it shows from both
    sides."""
    ends = len(pairs) + 1 if closed else len(pairs)
    run = [0.0]
    for i in range(1, ends):
        run.append(run[-1] + (Vector(pairs[i % len(pairs)][0]) - Vector(pairs[i - 1][0])).length)
    out = []
    for way in (1, -1):
        bm = new()
        uv = bm.loops.layers.uv.active
        rows = []
        for i in range(ends):                   # (closed: the first point again at the end: u runs 0..1 round it)
            a, b = pairs[i % len(pairs)]
            u = run[i] / run[-1]
            rows.append(((bm.verts.new(a), u, 0.03), (bm.verts.new(b), u, 0.97)))
        for i in range(ends - 1):
            quad = (rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1])
            f = bm.faces.new([q[0] for q in quad])
            f.normal_update()
            if f.normal.dot(Vector(facing(f.calc_center_median()))) * way < 0:
                f.normal_flip()
            for lp in f.loops:
                q = next(q for q in quad if q[0] is lp.vert)
                lp[uv].uv = (q[1], q[2])
        bm.normal_update()
        out.append(bm)
    return out


def glow_band(outline, inset, reach):
    """A flat glow round an outline (x, z) in the xz plane: from `inset` inside its edge out `reach`, pushed straight
    out from the origin (along the edge's normals it folds over itself in a notch, a heart's)."""
    pairs = []
    for x, z in outline:
        p = Vector((x, z))
        d = p.normalized()
        a, b = p - d * inset, p + d * reach
        pairs.append(((a.x, 0, a.y), (b.x, 0, b.y)))
    return glow_strip(pairs, lambda c: (0, 1, 0))


def soft_all(bm):
    """Mark every edge soft: smooth shading all over, however sharp the angle (a thin wire or string of few sides)."""
    layer = bm.edges.layers.int.get(SOFT) or bm.edges.layers.int.new(SOFT)
    for e in bm.edges:
        e[layer] = 1
    return bm


# a metaball's surface (threshold 0.6, stiffness 2) round a lone ball, and round a row of them a quarter of their
# radius apart, as shares of the balls' radius (measured): blob_* take the radius the surface should have
BLOB_BALL = 0.575
BLOB_ROW = 0.715


def blob_row(points, radius):
    """Balls along a polyline for blobs(), a quarter of their radius apart (closer: no beads along it), for a round
    tube radius (a number, or one per point) thick round them; the ends rounded like the ball they end in."""
    pts = [Vector(p) for p in points]
    rs = list(radius) if isinstance(radius, (list, tuple)) else [radius] * len(pts)
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + (b - a).length)
    out, at, i = [], 0.0, 0
    while True:
        while i < len(pts) - 2 and run[i + 1] < at:
            i += 1
        f = min(1.0, (at - run[i]) / ((run[i + 1] - run[i]) or 1))
        r = (rs[i] + (rs[i + 1] - rs[i]) * f) / BLOB_ROW
        out.append(("ball", pts[i].lerp(pts[i + 1], f), r))
        if at >= run[-1]:
            return out
        at = min(run[-1], at + r / 4)


def blob_ellipsoid(centre, radii, turn=0.0):
    """An ellipsoid for blobs(): radii (x, y, z) round the centre, turned `turn` degrees round z."""
    r = max(radii)
    return ("ellipsoid", Vector(centre), r / BLOB_BALL, tuple(v / r for v in radii), turn)


def blobs(parts, res, tris):
    """One smooth surface round metaballs (blob_row, blob_ellipsoid): where they meet they swell into each other
    with rounded joins, one skin with no seams. Blender's metaball surface (`res` its grid's step), cut down to about
    `tris` triangles (the decimate modifier), every edge soft (a balloon)."""
    from mathutils import Quaternion
    mb = bpy.data.metaballs.new("_blobs")
    mb.resolution = res
    mb.threshold = 0.6
    for kind, co, r, *more in parts:
        e = mb.elements.new(type="BALL" if kind == "ball" else "ELLIPSOID")
        e.co, e.radius, e.stiffness = co, r, 2.0
        if kind == "ellipsoid":
            e.size_x, e.size_y, e.size_z = more[0]
            e.rotation = Quaternion((0, 0, 1), math.radians(more[1]))
    scene = bpy.context.scene
    ob = bpy.data.objects.new("_blobs", mb)        # (a name of its own: same-named metaballs melt into one)
    scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    bpy.data.metaballs.remove(mb)
    full = sum(len(p.vertices) - 2 for p in me.polygons)
    tmp = bpy.data.objects.new("_blobs_mesh", me)
    scene.collection.objects.link(tmp)
    dec = tmp.modifiers.new("decimate", "DECIMATE")
    dec.ratio = min(1.0, tris / full)
    cut = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.meshes.remove(me)
    bm = new()
    bm.from_mesh(cut)
    bpy.data.meshes.remove(cut)
    if not bm.loops.layers.uv.active:
        bm.loops.layers.uv.new("UVMap")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    fix(bm)
    return soft_all(bm)


def arc_wall(r0, r1, y0, y1, a0=0.0, a1=TAU, n=32):
    """A closed solid ring wall from radius r0 to r1 and y0 to y1, round the y axis from angle a0 to a1 (radians,
    x = cos, z = sin), n sides: a low-poly collider for a round rim or rail."""
    bm = new()
    closed = abs(a1 - a0) >= TAU - 1e-6
    rings = []
    for i in range(n if closed else n + 1):
        a = a0 + (a1 - a0) * i / n
        c, sn = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((c * r, y, sn * r)) for r, y in ((r0, y0), (r1, y0), (r1, y1), (r0, y1))])
    for i in range(n):
        a, b = rings[i], rings[(i + 1) % len(rings)]
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    if not closed:
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    fix(bm)
    return bm


def collider(name, bm, parent, collection):
    """name's collider, a child of its model (drawn as a wireframe in Blender, never rendered)."""
    obj = to_object(bm, name + "_collider", [], collection, smooth=False)
    obj.parent = parent
    obj.display_type = "WIRE"
    obj.hide_render = True
    return obj


def inside(poly, q):
    """Whether 2D point q is inside the closed outline poly (even-odd)."""
    hit = False
    for i in range(len(poly)):
        a, b = poly[i], poly[i - 1]
        if (a[1] > q[1]) != (b[1] > q[1]) and q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]:
            hit = not hit
    return hit


def balloon(outline, half, centre=(0.0, 0.0), rings=3, detail=36):
    """A smooth balloon from a 2D outline (x, z), lying in the xz plane, `half` thick each side of it.

    Heights follow a smoothed distance to the outline (soft below: no crease along an arm or between arms): a rolled
    rim rising to half, then a gentle dome. The rim is `rings` contour rings, each at one height (so the rim is an
    even band): every outline point walks inwards along the field's gradient (flow lines never cross) and drops a
    point at each ring's level; points that bunch on a ring (round a tip) merge. The middle, a gentle dome, is a
    sparse grid of points inside the last ring, triangulated to it. The outline is evened to about `detail` points
    round: crowded points (a rounded tip or notch) thinned, long edges split. centre: unused (kept for callers)."""
    src = [Vector(p) for p in ccw(list(outline))]
    per = sum((src[(i + 1) % len(src)] - src[i]).length for i in range(len(src)))
    step = per / detail
    thin = [src[0]]
    for p in src[1:]:
        if (p - thin[-1]).length > step * 0.3:
            thin.append(p)
    if (thin[0] - thin[-1]).length < step * 0.3 and len(thin) > 3:
        thin.pop()
    pts = []
    for i, a in enumerate(thin):
        b = thin[(i + 1) % len(thin)]
        k = max(1, round((b - a).length / step))
        pts += [a.lerp(b, j / k) for j in range(k)]
    n = len(pts)
    segs = [(pts[i], pts[(i + 1) % n]) for i in range(n)]

    def soft(q):
        """A smoothed distance to the outline (as inflate()'s): equal to the distance beside a straight edge, smooth
        everywhere inside."""
        total = 0.0
        for a, b in segs:
            e = b - a
            ln = e.length
            if ln < 1e-12:
                continue
            u = e / ln
            t0 = (a - q).dot(u)
            t1 = t0 + ln
            h2 = ((a - q) - u * t0).length_squared
            if h2 < 1e-14:
                return 0.0
            total += t1 / (h2 * math.sqrt(h2 + t1 * t1)) - t0 / (h2 * math.sqrt(h2 + t0 * t0))
        return math.sqrt(2.0 / total) if total > 0 else 0.0

    def grad(q, e):
        return Vector(((soft(q + Vector((e, 0))) - soft(q - Vector((e, 0)))),
                       (soft(q + Vector((0, e))) - soft(q - Vector((0, e))))))

    # the field's peak, from a coarse grid inside the outline
    xs, zs = [p.x for p in pts], [p.y for p in pts]
    smax = 0.0
    for i in range(1, 12):
        for j in range(1, 12):
            q = Vector((min(xs) + (max(xs) - min(xs)) * i / 12, min(zs) + (max(zs) - min(zs)) * j / 12))
            if inside(pts, q):
                smax = max(smax, soft(q))
    top = min(half * 1.2, smax * 0.45)                 # the rim's last ring: short of a heart's lobe peaks
    levels = [top * (1 - math.cos(math.pi / 2 * k / rings)) for k in range(1, rings + 1)]
    sbev = top

    def h_of(d):
        t = min(d / sbev, 1.0)
        return half * (math.sqrt(max(0.0, 1 - (1 - t) ** 2)) * 0.85 + 0.15 * min(d / smax, 1.0))

    # walk each outline point in along the gradient, dropping a point at each level
    eps = step * 0.05
    walk = top / (rings * 8)
    ring_pts = [[] for _ in levels]
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        q = p + Vector((-t.y, t.x)) * eps                # just inside (the outline runs counter-clockwise)
        d = soft(q)
        for k, lv in enumerate(levels):
            for _ in range(400):
                if d >= lv:
                    break
                g = grad(q, eps)
                if g.length < 1e-9:
                    break
                q2 = q + g.normalized() * min(walk, (lv - d) * 1.05)
                d2 = soft(q2)
                if d2 <= d:                               # at the peak: stay
                    break
                q, d = q2, d2
            ring_pts[k].append(q.copy())

    bm = new()
    # each ring's points, merged where they bunch (a ring's index -> its vertex slot)
    gap = step * 0.5
    slots = []
    for ring in ring_pts:
        idx, kept = [], []
        for q in ring:
            if kept and (q - kept[-1]).length < gap:
                idx.append(len(kept) - 1)
            else:
                kept.append(q)
                idx.append(len(kept) - 1)
        if len(kept) > 3 and (kept[0] - kept[-1]).length < gap:
            last = len(kept) - 1
            kept.pop()
            idx = [0 if j == last else j for j in idx]
        slots.append((idx, kept))

    # the middle: a sparse grid inside the last ring, triangulated to it
    idx_last, last = slots[-1]
    m = len(last)
    lperim = sum((last[(i + 1) % m] - last[i]).length for i in range(m))
    g = max(lperim / m * 2.2, step * 1.2)
    inner = []
    zz = min(q.y for q in last) + g / 2
    row = 0
    while zz < max(q.y for q in last):
        xx = min(q.x for q in last) + (g / 2 if row % 2 else 0.0)
        while xx < max(q.x for q in last):
            q = Vector((xx, zz))
            if inside(last, q) and all((q - o).length > g * 0.6 for o in last):
                inner.append(q)
            xx += g
        zz += g * 0.866
        row += 1
    out_v, _, out_f, out_orig, _, _ = geometry.delaunay_2d_cdt(
        [q.to_tuple() for q in last + inner], [(i, (i + 1) % m) for i in range(m)], [], 2, 1e-7)
    # each output point: which input it came from (the ring's first m, then the grid)
    src_of = [o[0] if o else None for o in out_orig]

    for side in (1, -1):
        eq = [bm.verts.new((p.x, 0.0, p.y)) for p in pts] if side == 1 else eqv
        if side == 1:
            eqv = eq
        rows = [(list(range(n)), eq)]
        for (idx, kept), lv in zip(slots, levels):
            vs = [bm.verts.new((q.x, side * h_of(lv), q.y)) for q in kept]
            rows.append((idx, vs))
        for (ia, va), (ib, vb) in zip(rows, rows[1:]):
            for i in range(n):
                j = (i + 1) % n
                face = []
                for v in (va[ia[i]], va[ia[j]], vb[ib[j]], vb[ib[i]]):
                    if v not in face:
                        face.append(v)
                if len(face) >= 3:
                    try:
                        bm.faces.new(face)
                    except ValueError:
                        pass
        ring_v = rows[-1][1]
        mid = []
        for k, (x, z) in enumerate(out_v):
            s = src_of[k]
            if s is not None and s < m:
                mid.append(ring_v[s])
            else:
                mid.append(bm.verts.new((x, side * h_of(soft(Vector((x, z)))), z)))
        for f in out_f:
            try:
                bm.faces.new([mid[i] for i in f])
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    fix(bm)
    soft_layer = bm.edges.layers.int.new(SOFT)
    for e in bm.edges:
        e[soft_layer] = 1
    return bm


def inflate(outline, half, centre=(0.0, 0.0), edge_rings=5, detail=48):
    """A balloon from a 2D outline (x, z), lying in the xz plane, `half` thick each side of it: a rolled rim and a
    gently domed middle, like puffy() but costing a few times the outline's points.

    Rim points lie on a few contours - at set distances from the outline - found along the rays from `centre`
    through the outline's points (the outline must be star-shaped about it - every point of it seen from the centre
    - as hearts and stars are); the middle is an even triangular grid. Heights follow a smoothed distance (see
    below), so the surface swells evenly from every edge with no crease along a star's arms. Round sharp corners
    first (star_outline round_k / round_in, heart_outline soft): they are too thin for the ink outline. detail: about
    how many points round the outline (long edges are split to it; the outline's own points all stay)."""
    c = Vector(centre)
    src = [Vector(p) for p in ccw(list(outline))]
    step = sum((src[(i + 1) % len(src)] - src[i]).length for i in range(len(src))) / detail
    pts = []
    for i, a in enumerate(src):
        b = src[(i + 1) % len(src)]
        k = max(1, round((b - a).length / step))
        pts += [a.lerp(b, j / k) for j in range(k)]
    n = len(pts)
    segs = [(pts[i], pts[(i + 1) % n]) for i in range(n)]

    def dist(q):
        d = 1e9
        for a, b in segs:
            e = b - a
            t = max(0.0, min(1.0, (q - a).dot(e) / (e.dot(e) or 1)))
            d = min(d, (q - (a + e * t)).length)
        return d

    # along each ray (t: 0 at the outline, 1 at the centre) the distance rises to a peak: sample it once
    steps = 60
    rays = []
    for p in pts:
        qs = [p.lerp(c, k / steps) for k in range(steps + 1)]
        rays.append((qs, [dist(q) for q in qs]))
    dmax = max(max(ds) for _, ds in rays)
    bev = min(half * 1.2, dmax)
    levels = [bev * (1 - math.cos(math.pi / 2 * k / edge_rings)) for k in range(1, edge_rings + 1)]

    def on_ray(qs, ds, level, k0):
        """The first point at or past sample k0 where the ray reaches `level` (or its peak, if it never does)."""
        best = k0
        for k in range(k0, steps):
            if ds[k] > ds[best]:
                best = k
            if ds[k] <= level <= ds[k + 1]:
                f = (level - ds[k]) / ((ds[k + 1] - ds[k]) or 1)
                return k, qs[k].lerp(qs[k + 1], f), level
            if ds[k + 1] < ds[k] and ds[k] < level:      # past the peak, short of the level: stop at the peak
                break
        return best, qs[best], ds[best]

    # the contour points, thinned where they bunch (rays converge near inward corners), then triangulated freely:
    # a ring-by-ring grid would join far-apart points there with slivers
    gap = sum((b - a).length for a, b in segs) / n * 0.6
    verts = list(pts)
    inner = []
    at = [0] * n
    for level in levels:
        ring = []
        for i, (qs, ds) in enumerate(rays):
            at[i], q, d = on_ray(qs, ds, level, at[i])
            # rings near the rim lie close together, so only points of the same ring are thinned to the full gap
            if all((q - o).length > gap for o in ring) and all((q - o).length > gap * 0.25 for o in inner):
                ring.append(q)
        inner += ring
    # the middle: an even triangular grid of points (beyond the rim rings), so the ridge along a star's arm or
    # a heart's lobes is sampled wherever it runs (contour points alone left triangles cutting under it, dents)
    xs = [p.x for p in pts]
    zs = [p.y for p in pts]
    g = gap * 2.2
    rim = levels[edge_rings - 2]
    row = 0
    z = min(zs) + g / 2
    while z < max(zs):
        x = min(xs) + (g / 2 if row % 2 else 0.0)
        while x < max(xs):
            q = Vector((x, z))
            if inside(pts, q) and dist(q) > rim and all((q - o).length > g * 0.6 for o in inner):
                inner.append(q)
            x += g
        z += g * 0.866
        row += 1
    verts += inner
    edges = [(i, (i + 1) % n) for i in range(n)]

    # heights from a smoothed distance, not the distance itself: the distance has a crease along every arm's
    # centre line and between arms (where the nearest edge switches sides), which showed as dents at a star's
    # points. sqrt(2 / sum over the segments of the integral of 1/r^3) equals the distance beside a straight edge,
    # and is smooth everywhere inside (lower where edges close in, as in a narrow arm, like a balloon)
    def soft(q):
        total = 0.0
        for a, b in segs:
            e = b - a
            ln = e.length
            if ln < 1e-12:
                continue
            u = e / ln
            t0 = (a - q).dot(u)
            t1 = t0 + ln
            h2 = ((a - q) - u * t0).length_squared
            if h2 < 1e-14:
                return 0.0
            total += t1 / (h2 * math.sqrt(h2 + t1 * t1)) - t0 / (h2 * math.sqrt(h2 + t0 * t0))
        return math.sqrt(2.0 / total) if total > 0 else 0.0

    out_v, _, out_f, _, _, _ = geometry.delaunay_2d_cdt([v.to_tuple() for v in verts], edges, [], 1, 1e-7)
    ds = [soft(Vector(v)) if dist(Vector(v)) > 1e-6 else 0.0 for v in out_v]
    smax = max(ds)
    sbev = min(half * 1.2, smax)

    def h_of(d):
        t = min(d / sbev, 1.0)
        return half * (math.sqrt(max(0.0, 1 - (1 - t) ** 2)) * 0.85 + 0.15 * d / smax) if d > 0 else 0.0

    bm = new()
    top, bot = [], []
    for v, d in zip(out_v, ds):
        hh = h_of(d)
        t = bm.verts.new((v[0], hh, v[1]))
        top.append(t)
        bot.append(t if hh == 0.0 else bm.verts.new((v[0], -hh, v[1])))
    for f in out_f:
        for layer, order in ((top, f), (bot, list(reversed(f)))):
            try:
                bm.faces.new([layer[i] for i in order])
            except ValueError:
                pass
    fix(bm)
    soft = bm.edges.layers.int.new(SOFT)
    for e in bm.edges:
        e[soft] = 1
    return bm


def puffy(outline, half, res=None):
    """An inflated shape (a balloon / sticker cushion): the 2D outline (x, z) filled with a Delaunay mesh whose
    vertices rise (+y and -y) with their distance from the edge: a round rim and a gently domed middle, `half` thick
    on each side. No bevel insets, so sharp tips and notches (hearts, stars) stay clean."""
    pts = [Vector((x, z)) for x, z in ccw(list(outline))]
    per = sum((pts[i] - pts[i - 1]).length for i in range(len(pts)))
    h = res or per / 56
    # resample the boundary evenly
    bnd = []
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n = max(1, int((b - a).length / h))
        for k in range(n):
            bnd.append(a.lerp(b, k / n))
    nb = len(bnd)
    xs = [p.x for p in bnd]
    zs = [p.y for p in bnd]

    def dist(p):
        d = 1e9
        for i in range(nb):
            a, b = bnd[i], bnd[(i + 1) % nb]
            e = b - a
            t = max(0.0, min(1.0, (p - a).dot(e) / (e.dot(e) or 1)))
            d = min(d, (p - (a + e * t)).length)
        return d

    def inside(p):
        c = False
        for i in range(nb):
            a, b = bnd[i], bnd[(i + 1) % nb]
            if (a.y > p.y) != (b.y > p.y):
                xi = a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x)
                if p.x < xi:
                    c = not c
        return c

    inner = []
    x = min(xs) + h / 2
    while x < max(xs):
        z = min(zs) + h / 2
        row = 0
        while z < max(zs):
            p = Vector((x + (h / 2 if int((z - min(zs)) / h) % 2 else 0), z))
            if inside(p) and dist(p) > h * 0.45:
                inner.append(p)
            z += h * 0.87
        x += h
    verts = bnd + inner
    edges = [(i, (i + 1) % nb) for i in range(nb)]
    out_v, _, out_f, orig_v, _, _ = geometry.delaunay_2d_cdt(verts, edges, [], 1, 1e-7)
    ds = [dist(Vector(v)) for v in out_v]
    dmax = max(ds) or 1
    bev = min(half * 1.2, dmax)

    def height(d):
        t = min(d / bev, 1.0)
        return half * (math.sqrt(max(0.0, 1 - (1 - t) ** 2)) * 0.85 + 0.15 * d / dmax)

    bm = new()
    top, bot = [], []
    for v, d in zip(out_v, ds):
        hgt = height(d) if d > 1e-6 else 0.0
        t = bm.verts.new((v[0], hgt, v[1]))
        top.append(t)
        bot.append(t if hgt == 0.0 else bm.verts.new((v[0], -hgt, v[1])))
    for f in out_f:
        try:
            bm.faces.new([top[i] for i in f])
        except ValueError:
            pass
        try:
            bm.faces.new([bot[i] for i in reversed(f)])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    fix(bm)
    return bm


def smoother(vs, hs, tris, passes=10, gain=1.0):
    """A triangulation of 2D points vs (each raised hs over its plane) re-paired where the raised surface folds less:
    each pair of triangles sharing an edge swaps it for the quad's other diagonal when that bends their faces less (by
    more than `gain` degrees) and both new triangles stay the same way round (the quad convex). The points stay, the
    edges round the outside too (a single triangle each), and the count of triangles; for puffy shapes, where the
    flat Delaunay pairing (blind to the heights) leaves a long sliver from the edge up the slope, a sharp crease."""
    def lift(i):
        return Vector((vs[i][0], vs[i][1], hs[i]))

    def normal(t):
        a, b, c = (lift(i) for i in t)
        return (b - a).cross(c - a).normalized()

    def turn(t):
        a, b, c = (vs[i] for i in t)
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    for _ in range(passes):
        by_edge = {}
        for k, t in enumerate(tris):
            for j in range(3):
                by_edge.setdefault(frozenset((t[j], t[j - 1])), []).append(k)
        swapped = set()
        for e, (k0, *rest) in by_edge.items():
            if len(rest) != 1 or k0 in swapped or rest[0] in swapped:
                continue
            k1 = rest[0]
            t, s = tris[k0], tris[k1]
            c = next(i for i in t if i not in e)
            d = next(i for i in s if i not in e)
            j = t.index(c)
            u, w = t[(j + 1) % 3], t[(j + 2) % 3]               # t is (u, w, c) in its own turn
            a, b = [u, d, c], [d, w, c]
            if turn(a) * turn(t) <= 1e-12 or turn(b) * turn(t) <= 1e-12:
                continue
            if math.degrees(normal(a).angle(normal(b))) < math.degrees(normal(t).angle(normal(s))) - gain:
                tris[k0], tris[k1] = a, b
                swapped.update((k0, k1))
        if not swapped:
            break
    return tris


def puffy_mirrored(outline, half, n=58, bend=0.25, rings=(22.5, 45.0, 67.5), fill=1.5):
    """puffy() for an outline that mirrors about x 0 (a heart, its tip down): built as its right half and mirrored,
    so the two halves match exactly. n points round the edge (spread(), a `bend` share of them by how it bends: a
    little more where it bends, without crowding a tight notch); inside, rings that follow the edge across its round
    rim (at these angles round the rim's quarter circle, so each takes an even share of its bend, spaced along like
    the edge's points, sparser further in); and the gently domed middle filled `fill` times sparser than the edge,
    where the fewer points show least. Its triangles paired where the surface folds least (smoother(): no crease
    under the notch)."""
    pts = [Vector(p) for p in spread(outline, n, bend)]
    m = len(pts)
    tip = min(range(m), key=lambda i: pts[i].y)
    right = []
    i = (tip + 1) % m
    while pts[i].x > 1e-6:
        right.append(pts[i])
        i = (i + 1) % m
    notch = pts[i]
    R = [Vector((0.0, pts[tip].y))] + right + [Vector((0.0, notch.y))]     # the right edge, tip up to notch
    bnd = R + [Vector((-p.x, p.y)) for p in reversed(R[1:-1])]             # all round, counter-clockwise
    nb = len(bnd)
    per = sum((bnd[i] - bnd[i - 1]).length for i in range(nb))
    h = per / nb

    def dist(p):
        d = 1e9
        for i in range(nb):
            a, b = bnd[i], bnd[(i + 1) % nb]
            e = b - a
            t = max(0.0, min(1.0, (p - a).dot(e) / (e.dot(e) or 1)))
            d = min(d, (p - (a + e * t)).length)
        return d

    bev = half * 1.2

    def on_mirror(z0, z1, r):
        """The point on the mirror line between z0 (on the edge) and z1 (inside) r from the edge."""
        lo, hi = z0, z1
        for _ in range(40):
            mid = (lo + hi) / 2
            if dist(Vector((0.0, mid))) < r:
                lo = mid
            else:
                hi = mid
        return Vector((0.0, (lo + hi) / 2))

    zmid = (R[0].y + R[-1].y) / 2
    inner = []
    for a in rings:
        r = bev * (1 - math.cos(math.radians(a)))
        step = h * (1 + (fill - 1) * r / bev)
        # the edge pushed in r (each point along its inward normal), the stretches pushed too far (round the tip,
        # where the pushes cross) left out
        chain = [on_mirror(R[0].y, zmid, r)]
        for i in range(1, len(R) - 1):
            t = R[i + 1] - R[i - 1]
            c = R[i] + Vector((-t.y, t.x)).normalized() * r
            if c.x > step * 0.5 and dist(c) > r * 0.9:
                chain.append(c)
        chain.append(on_mirror(R[-1].y, zmid, r))
        run = [0.0]
        for i in range(1, len(chain)):
            run.append(run[-1] + (chain[i] - chain[i - 1]).length)
        k = max(2, round(run[-1] / step))
        j = 0
        for q in range(k + 1):
            s = run[-1] * q / k
            while j < len(chain) - 2 and run[j + 1] < s:
                j += 1
            f = (s - run[j]) / ((run[j + 1] - run[j]) or 1)
            p = chain[j].lerp(chain[j + 1], f)
            if q in (0, k):
                p.x = 0.0
            inner.append(p)
    # the middle: a triangle grid, a column of it on the mirror line
    g = h * fill
    r_in = bev * (1 - math.cos(math.radians(rings[-1]))) if rings else 0.0
    zs = [p.y for p in bnd]
    col = 0
    while col * g * 0.866 < max(p.x for p in bnd):
        x = col * g * 0.866
        z = min(zs) + (g / 2 if col % 2 else 0.0)
        while z < max(zs):
            p = Vector((x, z))
            if inside(bnd, p) and dist(p) > r_in + g * 0.6:
                inner.append(p)
            z += g
        col += 1
    # the right half: its edge, then down the mirror line
    mirror = sorted((p for p in inner if p.x == 0.0), key=lambda p: -p.y)
    verts = R + mirror + [p for p in inner if p.x > 0.0]
    loop = list(range(len(R) + len(mirror)))
    edges = [(loop[i], loop[(i + 1) % len(loop)]) for i in range(len(loop))]
    out_v, _, out_f, _, _, _ = geometry.delaunay_2d_cdt(verts, edges, [], 1, 1e-7)
    ds = [dist(Vector(v)) for v in out_v]
    dmax = max(ds) or 1
    bev = min(bev, dmax)

    def height(d):
        t = min(d / bev, 1.0)
        return half * (math.sqrt(max(0.0, 1 - (1 - t) ** 2)) * 0.85 + 0.15 * d / dmax)

    hs = [height(d) if d > 1e-6 else 0.0 for d in ds]
    out_f = smoother(out_v, hs, [list(f) for f in out_f])
    bm = new()
    sides = []
    for sx in (1, -1):
        top, bot = [], []
        for v, hgt in zip(out_v, hs):
            t = bm.verts.new((v[0] * sx, hgt, v[1]))
            top.append(t)
            bot.append(t if hgt == 0.0 else bm.verts.new((v[0] * sx, -hgt, v[1])))
        sides.append((top, bot, sx))
    for top, bot, sx in sides:
        for f in out_f:
            f = list(f) if sx > 0 else list(reversed(f))
            for vs in ([top[i] for i in f], [bot[i] for i in reversed(f)]):
                try:
                    bm.faces.new(vs)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    fix(bm)
    return bm
