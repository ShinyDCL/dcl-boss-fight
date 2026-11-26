"""GLB export: each model to assets/scene/models/<Name>.glb, with its images moved out into models/textures/ (one
file per texture, shared by every model that uses it, so a texture downloads once) and each material's alpha mode
set (mats.ALPHA)."""
import hashlib
import json
import os
import struct

import bpy

import mats


def export_glb(obj, path, animations=False):
    """animations: obj is a skeleton (its mesh a child): export its skin and every action as a clip, each with only
    the channels it keys (so a clip keying one bone can play over another)."""
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.select_set(True)
    for c in obj.children_recursive:
        c.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_texcoords=True, export_normals=True, export_materials="EXPORT", export_image_format="AUTO",
        export_animations=animations, export_cameras=False, export_lights=False,
        export_draco_mesh_compression_enable=False,
        **(dict(export_skins=True, export_animation_mode="ACTIONS", export_force_sampling=False,
                export_optimize_animation_size=False, export_def_bones=False) if animations else {}),
    )


def clip_count(path):
    """How many animation clips a GLB carries."""
    data = open(path, "rb").read()
    ln = struct.unpack_from("<I", data, 12)[0]
    return len(json.loads(data[20:20 + ln]).get("animations", []))


def _pad(b, fill=b"\x00"):
    return b + fill * ((4 - len(b) % 4) % 4)


def externalize(path, tex_dir, written):
    """Move a GLB's images into tex_dir (named by the Blender image, de-duplicated by content) and set alpha modes."""
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    off = 12
    js = binc = None
    while off < len(data):
        ln, typ = struct.unpack_from("<II", data, off)
        chunk = data[off + 8:off + 8 + ln]
        if typ == 0x4E4F534A:
            js = json.loads(chunk)
        elif typ == 0x004E4942:
            binc = chunk
        off += 8 + ln
    views = js.get("bufferViews", [])
    img_views = set()
    for im in js.get("images", []):
        if "bufferView" not in im:
            continue
        bv = views[im["bufferView"]]
        raw = binc[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
        ext = ".png" if im.get("mimeType", "image/png") == "image/png" else ".jpg"
        name = (im.get("name") or hashlib.md5(raw).hexdigest()[:10]) + ext
        if name not in written:
            with open(os.path.join(tex_dir, name), "wb") as f:
                f.write(raw)
            written[name] = hashlib.md5(raw).hexdigest()
        img_views.add(im["bufferView"])
        im["uri"] = "textures/" + name
        del im["bufferView"]
        im.pop("mimeType", None)
    # rebuild the binary without the image views
    remap, new_views, out = {}, [], b""
    for i, bv in enumerate(views):
        if i in img_views:
            continue
        raw = binc[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
        nb = dict(bv)
        nb["byteOffset"] = len(out)
        out = _pad(out + raw)
        remap[i] = len(new_views)
        new_views.append(nb)
    js["bufferViews"] = new_views
    for acc in js.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
    if js.get("buffers"):
        js["buffers"][0]["byteLength"] = len(out)
    for m in js.get("materials", []):
        mode = mats.ALPHA.get(m.get("name"))
        if mode:
            m["alphaMode"] = mode
            if mode == "MASK":
                m["alphaCutoff"] = 0.5
        m["doubleSided"] = False
    jb = _pad(json.dumps(js, separators=(",", ":")).encode(), b" ")
    body = struct.pack("<II", len(jb), 0x4E4F534A) + jb
    if out:
        body += struct.pack("<II", len(out), 0x004E4942) + out
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body)


def save_png(arr, path):
    """Write a painted image (rows top to bottom, sRGB, RGBA floats) as a PNG through Blender."""
    import numpy as np
    h, w = arr.shape[:2]
    img = bpy.data.images.new("_out", w, h, alpha=True)
    img.pixels.foreach_set(np.flipud(np.asarray(arr, np.float32)).reshape(-1))
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
