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

import export as X     # noqa: E402

SCENE = os.path.dirname(ROOT)
MODELS = os.path.join(SCENE, "assets", "scene", "models")
TEXTURES = os.path.join(MODELS, "textures")
LIBRARY = os.path.join(ROOT, "library.blend")

# the model groups: each is a module in models/ with build_all(collection) -> [objects], and its library
# <group>_library.py with build_all(collection) -> [each distinct piece once, about the origin]
GROUPS = ("lobby",)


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


def lay_out(objs, gap=3.0):
    """Stand the pieces side by side along x (Blender axes)."""
    x = 0.0
    for obj in objs:
        pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        lo, hi = min(p.x for p in pts), max(p.x for p in pts)
        obj.location.x += x - lo
        x += hi - lo + gap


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
        for obj in fn(col):
            if obj.parent is not None:
                continue
            path = os.path.join(MODELS, obj.name + ".glb")
            X.export_glb(obj, path)
            X.externalize(path, TEXTURES, written)
            tri = triangles(obj)
            total += tri
            print("MODEL %-22s %7d tris %6.0f KB" % (obj.name, tri, os.path.getsize(path) / 1024))
    print("MODELS %d triangles, %d textures" % (total, len(written)))
    save_library(built)
    print("BUILD DONE in %.0f s" % (time.time() - t0))


main()
