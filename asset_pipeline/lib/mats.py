"""The materials. Surfaces are lit by the sun and the sky only (no emission), so they keep their full candy colour and
shading; only the things that really shine glow: the glow_* bulbs and LEDs, and the plushies' eyes. Ink is flat navy.

A material name used in a model is either one of DEFS, or a swatch colour (paint.SWATCHES): those parts get their UVs
pinned to the colour's cell and use the shared Flat (or, for glow_*, Glow) material.
"""
import bpy
import numpy as np

import paint

ALPHA = {}        # material name -> "MASK" / "BLEND" (written into the GLB by export.py)
METALLIC = {"Mirror": 1.0}   # material name -> metallic (0 for the rest)

DEFS = {
    # name: (texture, emission strength, roughness, alpha mode). Emission strength: how brightly a material
    # glows by itself, its texture colour times this (glTF emissiveStrength); at most 0.6 (the in-world bloom)
    "Flat": ("swatch", 0.0, 0.55, None),
    "Glow": ("swatch", 0.6, 0.4, None),
    "PolkaPink": ("polka_pink", 0.0, 0.5, None),
    "PolkaCyan": ("polka_cyan", 0.0, 0.5, None),
    "PolkaLav": ("polka_lav", 0.0, 0.5, None),
    "PolkaLemon": ("polka_lemon", 0.0, 0.5, None),
    "PolkaBubble": ("polka_bubble", 0.0, 0.5, None),
    "CheckerFloor": ("checker_floor", 0.0, 0.6, None),
    "Candy": ("stripes_candy", 0.0, 0.35, None),
    "Grille": ("grille", 0.0, 0.7, None),
    "Eye": ("eye", 0.6, 0.25, None),
    "Cloud": ("cloud", 0.0, 0.9, None),
    "Stickers": ("stickers", 0.0, 0.5, "MASK"),
    "Swirl": ("swirl", 0.0, 0.3, None),
    "CheckerBW": ("checker_bw", 0.0, 0.5, None),
    "CandyBW": ("stripes_bw", 0.0, 0.35, None),
    "HeartsBW": ("hearts_bw", 0.0, 0.45, None),
    "PolkaBW": ("polka_bw", 0.0, 0.5, None),
    "PolkaBlack": ("polka_black", 0.0, 0.5, None),
    "Vinyl": ("vinyl", 0.0, 0.18, None),
    "Beam": ("beam", 0.6, 0.5, "BLEND"),
    "SpotBeam": ("spot_beam", 0.6, 0.5, "BLEND"),   # the arena spotlights' beams (fainter than the launch pad's)
    "Keycaps": ("keycaps", 0.1, 0.62, None),
    "Mirror": ("swatch", 0.0, 0.08, None),        # the disco balls' mirror tiles: metallic (METALLIC), reflecting the sky      # the light legends glow faintly; the dark bodies next to nothing
}

INK_RGB = tuple(paint.INK)


def srgb_to_lin(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


_images = {}
_tex = None


def textures():
    global _tex
    if _tex is None:
        _tex = paint.model_textures()
    return _tex


def image(key):
    """A Blender image from a painted texture (packed, so the exporter embeds it)."""
    if key in _images:
        return _images[key]
    arr = textures()[key]
    h, w = arr.shape[:2]
    img = bpy.data.images.new(key, w, h, alpha=True)
    img.pixels.foreach_set(np.flipud(arr).reshape(-1).astype(np.float32))
    img.update()
    img.pack()
    _images[key] = img
    return img


def is_swatch(name):
    return name in paint.SWATCHES


def get(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    if name == "Ink":
        lin = tuple(srgb_to_lin(INK_RGB)) + (1.0,)
        bsdf.inputs["Base Color"].default_value = lin
        bsdf.inputs["Emission Color"].default_value = lin
        bsdf.inputs["Emission Strength"].default_value = 0.3
        bsdf.inputs["Roughness"].default_value = 1.0
        mat.use_backface_culling = True
        return mat
    key, emit, rough, alpha = DEFS[name]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image(key)
    tex.interpolation = "Closest" if key == "swatch" else "Linear"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emit > 0:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = emit
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = METALLIC.get(name, 0.0)
    mat.use_backface_culling = True
    if alpha:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        ALPHA[name] = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED" if alpha == "MASK" else "BLENDED"
    return mat
