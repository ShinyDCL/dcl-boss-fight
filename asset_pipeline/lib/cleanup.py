"""Passes over a finished model before it is exported: strip the faces nobody can ever see, and check that every
face points the way it should.

Hidden faces. Each face is tested by casting rays from a few points on it, out into the hemisphere it shows: if every
ray hits the model again, the face is enclosed (buried in another part, or pressed against one) and can go. Only the
model's own geometry blocks rays, so the result holds wherever the model stands, with two exceptions it is told about:

- the ink outline (the inverted hull, its faces marked geo.OUTLINE) never blocks: from outside it is all back faces, culled. A hull
  face is itself hidden when, seen from the outside it is pushed towards, it lies buried in the model's solid parts.
- see-through materials (alpha mask or blend: stickers, the launch pad's light) neither block nor go.
- grounded models stand on the plaza's floor (y = 0): a face lying on the floor, facing down, is hidden by it.

Normals. Every closed piece of a solid part must enclose a positive volume (faces pointing out), every closed piece
of an ink hull a negative one (turned inside out on purpose). Open pieces (decals, rings of light) can't be judged
that way and are only counted.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from geo import OUTLINE

FLOOR = 0.02          # a face whose highest point is this close to the floor, in a grounded model, lies on it


def _directions(count):
    """`count` directions spread evenly over the sphere (a Fibonacci spiral)."""
    golden = math.pi * (3.0 - math.sqrt(5.0))
    out = []
    for i in range(count):
        z = 1.0 - 2.0 * (i + 0.5) / count
        r = math.sqrt(max(0.0, 1.0 - z * z))
        a = golden * i
        out.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    return out


def _see_through(mat):
    """An alpha material: its shader's alpha is fed from a texture."""
    if mat is None or not mat.use_nodes:
        return False
    return any(n.type == "BSDF_PRINCIPLED" and n.inputs["Alpha"].is_linked for n in mat.node_tree.nodes)


def _ink(bm):
    """The indices of bm's ink hull faces (marked OUTLINE)."""
    layer = bm.faces.layers.int.get(OUTLINE)
    return {f.index for f in bm.faces if layer is not None and f[layer]}


def _escapes(tree, origin, direction, reach, own, eps):
    """True if a ray from `origin` leaves the model. Hits on the face it started from are stepped over."""
    p = origin
    left = reach
    for _ in range(4):
        hit, _n, index, dist = tree.ray_cast(p, direction, left)
        if hit is None:
            return True
        if index != own:
            return False
        p = hit + direction * eps
        left -= dist + eps
        if left <= 0:
            return True
    return False


SHRINKS = (0.35, 0.72, 0.95)   # how far from a face's centre its sample points sit, towards each corner and edge


def strip_hidden(obj, grounded=False, rays=96, eps=1e-3, min_dot=0.05):
    """Delete the faces of obj (Blender axes: z up) that can never be seen. Returns (triangles before, after)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    tris_before = sum(len(f.verts) - 2 for f in bm.faces)
    ink = _ink(bm)
    clear = {i for i, m in enumerate(me.materials) if _see_through(m)}
    solid = [f for f in bm.faces if f.index not in ink and f.material_index not in clear]
    if not solid:
        bm.free()
        return tris_before, tris_before
    tree = BVHTree.FromPolygons([v.co for v in bm.verts], [[v.index for v in f.verts] for f in solid])
    tree_index = {f.index: i for i, f in enumerate(solid)}
    reach = max((v.co.length for v in bm.verts), default=1.0) * 4.0 + 1.0
    dirs = _directions(rays)
    doomed = []
    for face in bm.faces:
        if face.material_index in clear or face.calc_area() < 1e-12:
            continue
        is_ink = face.index in ink
        out = -face.normal if is_ink else face.normal          # the side the face is seen from (a hull: outwards)
        if grounded and not is_ink and out.z < -0.5 and max(v.co.z for v in face.verts) <= FLOOR:
            doomed.append(face)                                # face down on the floor
            continue
        centre = face.calc_center_median()
        starts = [centre + out * eps]
        for s in SHRINKS:
            for i, v in enumerate(face.verts):
                nxt = face.verts[(i + 1) % len(face.verts)]
                starts.append(centre.lerp(v.co, s) + out * eps)
                starts.append(centre.lerp((v.co + nxt.co) / 2, s) + out * eps)
        own = -1 if is_ink else tree_index[face.index]
        escaped = False
        for d in [out] + [d for d in dirs if d.dot(out) > min_dot]:
            for p in starts:
                if grounded and d.z < 0 and p.z <= FLOOR:
                    continue                                   # (into the floor)
                if _escapes(tree, p, d, reach, own, eps):
                    escaped = True
                    break
            if escaped:
                break
        if not escaped:
            doomed.append(face)
    if doomed:
        bmesh.ops.delete(bm, geom=doomed, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.to_mesh(me)
        me.update()
    bm.free()
    return tris_before, sum(len(p.vertices) - 2 for p in me.polygons)


def check_normals(obj):
    """Every closed piece of obj: a solid part's must enclose a positive volume, an ink hull's a negative one.
    Returns (pieces checked, [(material, faces) of each wrong piece], open pieces)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    names = [m.name if m else "" for m in me.materials]
    ink = _ink(bm)
    seen = set()
    checked, wrong, opened = 0, [], 0
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        # one piece: faces of one material joined by edges (a hull's apart from a solid part's)
        def same(g):
            return g.material_index == f0.material_index and (g.index in ink) == (f0.index in ink)
        piece, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            piece.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen and same(g):
                        seen.add(g.index)
                        stack.append(g)
        edges = {e for f in piece for e in f.edges}
        closed = all(sum(1 for g in e.link_faces if same(g)) == 2 for e in edges)
        if not closed:
            opened += 1
            continue
        vol = 0.0
        for f in piece:
            vs = [v.co for v in f.verts]
            for i in range(1, len(vs) - 1):
                vol += vs[0].dot(vs[i].cross(vs[i + 1])) / 6.0
        checked += 1
        hull = f0.index in ink
        if (vol < 0) != hull and abs(vol) > 1e-9:
            wrong.append(("ink" if hull else names[f0.material_index] if f0.material_index < len(names) else "?",
                          len(piece)))
    bm.free()
    return checked, wrong, opened
