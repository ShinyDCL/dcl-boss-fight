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


def lay_out(objs, gap=3.0, row_gap=12.0):
    """Stand the pieces side by side along x (Blender axes), each collection's on a row of its own, the rows one
    behind another (+y) in the order the collections come."""
    rows = {}
    for obj in objs:
        rows.setdefault(obj.users_collection[0].name, []).append(obj)
    y = 0.0
    for row in rows.values():
        x = 0.0
        depth = 0.0
        for obj in row:
            pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
            lo, hi = min(p.x for p in pts), max(p.x for p in pts)
            ylo, yhi = min(p.y for p in pts), max(p.y for p in pts)
            obj.location.x += x - lo
            obj.location.y += y - ylo
            x += hi - lo + gap
            depth = max(depth, yhi - ylo)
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
