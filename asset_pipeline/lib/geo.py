"""Mesh building for the hyperpop look, in Decentraland scene axes (x east, y up, z north).

Every shape is a bmesh built in DCL axes; `to_object` moves it into Blender axes (DCL (x, y, z) -> Blender (-x, -z, y),
a reflection, so faces are flipped back) and makes an object. Parts carry a material name per face; `Model` gathers
parts and joins them, and can add the comic outline: an inverted hull (the mesh pushed out along its normals and turned
inside out), drawn in flat navy, so every silhouette gets a thick ink line like the reference illustrations.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

TO_B = Matrix(((-1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
TAU = math.tau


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
    """Revolve (radius, y) pairs (bottom to top) about the y axis."""
    bm = new()
    rows = []
    for r, y in profile:
        rows.append([bm.verts.new((math.cos(phase + k / seg * TAU) * r, y, math.sin(phase + k / seg * TAU) * r))
                     for k in range(seg)])
    grid_surface(bm, rows, cap_start=(0, profile[0][1], 0) if cap_bottom and profile[0][0] > 1e-4 else None,
                 cap_end=(0, profile[-1][1], 0) if cap_top and profile[-1][0] > 1e-4 else None)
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


def tube(points, radius, seg=12, caps=True):
    """A tube along a polyline (radius: number or list per point)."""
    bm = new()
    rows = []
    pts = [Vector(p) for p in points]
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        rows.append([bm.verts.new(p + (a * math.cos(k / seg * TAU) + b * math.sin(k / seg * TAU)) * r) for k in range(seg)])
    grid_surface(bm, rows, cap_start=tuple(pts[0]) if caps else None, cap_end=tuple(pts[-1]) if caps else None)
    fix(bm)
    return bm


def prism(outline, y0, y1, bevel=0.0, bevel_steps=3):
    """Extrude a 2D outline (x, z pairs, counter-clockwise seen from above) from y0 to y1, with a rounded (puffy)
    top and bottom edge of size `bevel`: rings shrink inwards towards the caps."""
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
        levels = levels[:-1] + mid + top[1:]
    else:
        levels = [(y0, 0.0), (y1, 0.0)]
    rows = []
    for y, inset in levels:
        rows.append([bm.verts.new((p.x + nm.x * inset, y, p.y + nm.y * inset)) for p, nm in zip(pts, norms)])
    grid_surface(bm, rows)
    # caps: n-gons
    bm.faces.new(list(reversed(rows[0])))
    bm.faces.new(rows[-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    fix(bm)
    return bm


def box(sx, sy, sz, center=(0, 0, 0)):
    bm = new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx + center[0], v.co.y * sy + center[1], v.co.z * sz + center[2]))
    fix(bm)
    return bm


def annulus_sector(r0, r1, a0, a1, y0, y1, seg=10, rings=1):
    """A flat ring sector (angles clockwise from north, degrees) between radii, from y0 to y1."""
    bm = new()
    def ring(y):
        out = []
        for i in range(seg + 1):
            a = math.radians(a0 + (a1 - a0) * i / seg)
            out.append((math.sin(a), math.cos(a)))
        return out
    dirs = ring(0)
    radii = [r0 + (r1 - r0) * j / rings for j in range(rings + 1)]
    top = [[bm.verts.new((d[0] * r, y1, d[1] * r)) for d in dirs] for r in radii]
    bot = [[bm.verts.new((d[0] * r, y0, d[1] * r)) for d in dirs] for r in radii]
    for j in range(rings):
        for i in range(seg):
            bm.faces.new((top[j][i], top[j + 1][i], top[j + 1][i + 1], top[j][i + 1]))
            bm.faces.new((bot[j][i], bot[j][i + 1], bot[j + 1][i + 1], bot[j + 1][i]))
    for i in range(seg):
        bm.faces.new((top[0][i], top[0][i + 1], bot[0][i + 1], bot[0][i]))
        bm.faces.new((top[-1][i], bot[-1][i], bot[-1][i + 1], top[-1][i + 1]))
    for j in range(rings):
        bm.faces.new((top[j][0], bot[j][0], bot[j + 1][0], top[j + 1][0]))
        bm.faces.new((top[j][-1], top[j + 1][-1], bot[j + 1][-1], bot[j][-1]))
    fix(bm)
    return bm


# ---------------------------------------------------------------------------------------------------------------------
# 2D outlines
# ---------------------------------------------------------------------------------------------------------------------
def heart_outline(w, h, n=64):
    """A heart (x, z) about the origin, width w, height h, its tip at -z."""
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
    return ccw(out)


def star_outline(r_out, r_in, points=5, rot=0.0, round_k=0):
    pts = []
    for i in range(points * 2):
        a = rot + math.pi * i / points
        r = r_out if i % 2 == 0 else r_in
        pts.append((math.sin(a) * r, math.cos(a) * r))
    return ccw(pts)


def circle_outline(r, n=32):
    return ccw([(math.sin(TAU * i / n) * r, math.cos(TAU * i / n) * r) for i in range(n)])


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


def move(bm, t=(0, 0, 0), rot=None, scale=None):
    """rot: (rx, ry, rz) degrees, applied as Y * X * Z (yaw last)."""
    m = Matrix.Identity(4)
    if scale is not None:
        s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
        m = Matrix.Diagonal((s[0], s[1], s[2], 1)) @ m
    if rot is not None:
        rx, ry, rz = rot
        m = (Matrix.Rotation(math.radians(ry), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X") @
             Matrix.Rotation(math.radians(rz), 4, "Z")) @ m
    m = Matrix.Translation(Vector(t)) @ m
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


def uv_sphere(bm, scale_u=1.0, scale_v=1.0, center=(0, 0, 0)):
    uv = bm.loops.layers.uv.active
    c = Vector(center)
    for f in bm.faces:
        us, vs = [], []
        for l in f.loops:
            d = (l.vert.co - c).normalized() if (l.vert.co - c).length > 1e-6 else Vector((0, 1, 0))
            us.append(math.atan2(d.x, d.z) / TAU + 0.5)
            vs.append(math.asin(max(-1, min(1, d.y))) / math.pi + 0.5)
        if max(us) - min(us) > 0.5:
            us = [u + 1 if u < 0.5 else u for u in us]
        for l, u, v in zip(f.loops, us, vs):
            l[uv].uv = (u * scale_u, v * scale_v)
    return bm


def uv_point(bm, u, v):
    """Every loop at one texel (a flat swatch)."""
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (u, v)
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
    """The inverted hull: a copy pushed out along the (smoothed) vertex normals and turned inside out."""
    me = bpy.data.meshes.new("_tmp")
    bm.to_mesh(me)
    sh = bmesh.new()
    sh.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(sh, verts=sh.verts, dist=1e-4)
    sh.normal_update()
    for v in sh.verts:
        v.co += v.normal * width
    bmesh.ops.reverse_faces(sh, faces=sh.faces)
    sh.normal_update()
    return sh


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
        self.parts.append((bm, mat))
        if outline > 0:
            self.parts.append((outline_shell(bm, outline), "Ink"))
        return bm

    def build(self, collection, smooth=True, parent=None):
        import mats
        names = []
        for _, m in self.parts:
            if m not in names:
                names.append(m)
        out = new()
        me = bpy.data.meshes.new("_tmp")
        for bm, m in self.parts:
            for f in bm.faces:
                f.material_index = names.index(m)
            bm.to_mesh(me)
            out.from_mesh(me)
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
            obj.data.set_sharp_from_angle(angle=math.radians(50))
        except Exception:
            pass
        for e, sharp in zip(me.edges, marked):
            if sharp:
                e.use_edge_sharp = True
    return obj


def collider(name, bm, parent, collection):
    obj = to_object(bm, name + "_collider", [], collection, smooth=False)
    obj.parent = parent
    return obj


def empty(name, collection, parent=None, loc=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    obj.parent = parent
    obj.location = (-loc[0], -loc[2], loc[1])
    return obj


def puffy(outline, half, res=None):
    """An inflated shape (a balloon / sticker cushion): the 2D outline (x, z) filled with a Delaunay mesh whose
    vertices rise (+y and -y) with their distance from the edge: a round rim and a gently domed middle, `half` thick
    on each side. No bevel insets, so sharp tips and notches (hearts, stars) stay clean."""
    from mathutils import geometry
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
