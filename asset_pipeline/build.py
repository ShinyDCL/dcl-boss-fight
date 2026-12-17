"""Build every model and texture and write them into the scene.

    blender --background --factory-startup --python asset_pipeline/build.py [-- --only lobby]

Writes
    assets/scene/models/<Name>.glb        the models (their textures moved out into models/textures/)
    asset_pipeline/library.blend          every distinct piece of the models once, side by side, to look at in
                                          Blender (models/<group>_library.py; not versioned)
Nothing is made by hand: change a script and rerun.
"""
import os
import sys
import time

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "lib"))
sys.path.insert(0, os.path.join(ROOT, "models"))

import cleanup as C    # noqa: E402
import export as X     # noqa: E402

SCENE = os.path.dirname(ROOT)
MODELS = os.path.join(SCENE, "assets", "scene", "models")
TEXTURES = os.path.join(MODELS, "textures")
LIBRARY = os.path.join(ROOT, "library.blend")

# the model groups: each is a module in models/ with build_all(collection) -> [objects], and its library
# <group>_library.py with build_all(collection) -> [each distinct piece once, about the origin]
GROUPS = ("lobby", "arena", "boss")


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = None
    if "--only" in a:
        only = set(a[a.index("--only") + 1].split(","))
    return {"only": only}


def groups():
    import importlib
    return {g: (lambda col, g=g: importlib.import_module(g).build_all(col)) for g in GROUPS}


def triangles(obj):
    n = 0
    for o in [obj] + list(obj.children_recursive):
        if o.type == "MESH":
            n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n


def bounds(obj):
    """The world-space box (lo, hi) round obj's meshes, its children's included (a rigged model's are its children)."""
    pts = [o.matrix_world @ Vector(c) for o in [obj] + list(obj.children_recursive) if o.type == "MESH"
           for c in o.bound_box]
    return (Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)]))


def lay_out(objs, gap=2.0, row_gap=3.0, group_gap=8.0, width=90.0):
    """Stand the pieces side by side along x (Blender axes), each on the ground (z 0) and centred on its row's line,
    each collection's on rows of its own (a new row once one is `width` long), the rows one behind another (+y) in
    the order the collections come, each group's (lobby, arena, boss) group_gap behind the last's."""
    bpy.context.view_layer.update()      # (children placed since: their world matrices, which bounds reads, brought up to date)
    rows = []
    for obj in objs:
        sub = obj.users_collection[0]
        group = next(c.name for c in bpy.data.collections if sub.name in c.children or c == sub)
        if not rows or rows[-1][0] != sub.name:
            rows.append((sub.name, group, []))
        rows[-1][2].append((obj, bounds(obj)))
    y, last_group = 0.0, None
    for _name, group, row in rows:
        if last_group is not None:
            y += group_gap if group != last_group else 0.0
        last_group = group
        lines, x = [[]], 0.0                      # (the row wrapped into lines no wider than width)
        for obj, (lo, hi) in row:
            if lines[-1] and x + hi.x - lo.x > width:
                lines.append([])
                x = 0.0
            lines[-1].append((obj, lo, hi, x))
            x += hi.x - lo.x + gap
        for line in lines:
            depth = max(hi.y - lo.y for _o, lo, hi, _x in line)
            mid = y + depth / 2
            for obj, lo, hi, x in line:
                obj.location += Vector((x - lo.x, mid - (lo.y + hi.y) / 2, -lo.z))
            y += depth + row_gap


def save_library(names):
    """Clear the built models away, build each group's library and save it as library.blend."""
    import importlib
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    for act in list(bpy.data.actions):           # (the models' clips: built again with the library, same names)
        bpy.data.actions.remove(act)
    pieces = []
    for g in names:
        col = bpy.data.collections.new(g)
        bpy.context.scene.collection.children.link(col)
        pieces += importlib.import_module(g + "_library").build_all(col)
    lay_out(pieces)
    bpy.ops.wm.save_as_mainfile(filepath=LIBRARY)
    print("LIBRARY %d pieces -> %s" % (len(pieces), os.path.relpath(LIBRARY, SCENE)))


def main():
    import importlib
    a = args()
    t0 = time.time()
    bpy.context.scene.view_settings.view_transform = "Standard"
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(TEXTURES, exist_ok=True)
    col = bpy.data.collections.new("Models")
    bpy.context.scene.collection.children.link(col)
    written = {}
    total = 0
    built = []      # the groups built
    for name, fn in groups().items():
        if a["only"] and name not in a["only"]:
            continue
        built.append(name)
        grounded = set(getattr(importlib.import_module(name), "GROUNDED", ()))
        inside = set(getattr(importlib.import_module(name), "SEEN_FROM_INSIDE", ()))
        rigged = set(getattr(importlib.import_module(name), "RIGGED", ()))
        animated = dict(getattr(importlib.import_module(name), "ANIMATED", {}))
        for obj in fn(col):
            if obj.parent is not None:
                continue
            if obj.name in rigged:
                # a skeleton with its mesh, cleaned piece by piece as it was built: exported with its clips
                path = os.path.join(MODELS, obj.name + ".glb")
                X.export_glb(obj, path, animations=True)
                X.externalize(path, TEXTURES, written)
                tri = triangles(obj)
                total += tri
                print("MODEL %-22s %7d tris %6.0f KB (rigged, %d clips)"
                      % (obj.name, tri, os.path.getsize(path) / 1024, X.clip_count(path)))
                continue
            if obj.name in animated:
                # parts moving in a clip: each part checked (and cleaned) on its own, exported with the clip
                for part in [obj] + list(obj.children_recursive):
                    if part.type != "MESH":                 # (a still root: an empty)
                        continue
                    checked, wrong, opened = C.check_normals(part)
                    # (one seen from inside keeps every face: the cleanup looks from outside)
                    before, after = (C.strip_hidden(part) if obj.name not in inside
                                     else (triangles(part), triangles(part)))
                    print("CLEAN %-22s %7d -> %7d tris (hidden faces gone); normals: %d closed pieces, %d wrong, %d open"
                          % (part.name, before, after, checked, len(wrong), opened))
                    for mat, faces in wrong:
                        print("  WRONG NORMALS %s: a %s piece of %d faces points inwards" % (part.name, mat, faces))
                path = os.path.join(MODELS, obj.name + ".glb")
                X.export_glb(obj, path, merged=animated[obj.name])
                X.externalize(path, TEXTURES, written)
                tri = triangles(obj)
                total += tri
                print("MODEL %-22s %7d tris %6.0f KB (%d clips)"
                      % (obj.name, tri, os.path.getsize(path) / 1024, X.clip_count(path)))
                continue
            checked, wrong, opened = C.check_normals(obj)
            # (a model seen from inside keeps every face: the cleanup looks from outside)
            before, after = (C.strip_hidden(obj, grounded=obj.name in grounded) if obj.name not in inside
                             else (triangles(obj), triangles(obj)))
            print("CLEAN %-22s %7d -> %7d tris (hidden faces gone); normals: %d closed pieces, %d wrong, %d open"
                  % (obj.name, before, after, checked, len(wrong), opened))
            for mat, faces in wrong:
                print("  WRONG NORMALS %s: a %s piece of %d faces points inwards" % (obj.name, mat, faces))
            path = os.path.join(MODELS, obj.name + ".glb")
            X.export_glb(obj, path)
            X.externalize(path, TEXTURES, written)
            tri = triangles(obj)
            total += tri
            print("MODEL %-22s %7d tris %6.0f KB" % (obj.name, tri, os.path.getsize(path) / 1024))
    print("MODELS %d triangles, %d textures" % (total, len(written)))
    # textures no model uses, which the scene's code puts on models (the lit keys' glow)
    import paint
    for name, img in paint.scene_textures().items():
        X.save_image(img, os.path.join(TEXTURES, name))
        print("TEXTURE %s (for the scene's code)" % name)
    save_library(GROUPS)       # every group's pieces, even when only some models were rebuilt
    print("BUILD DONE in %.0f s" % (time.time() - t0))


main()
