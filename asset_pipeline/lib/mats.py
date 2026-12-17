"""The materials. Surfaces are lit by the sun and the sky only (no emission), so they keep their full candy colour and
shading; only the things that really shine glow: the glow_* bulbs and LEDs, and the plushies' eyes. The ink outlines
are drawn in Flat (the swatch's navy ink cell) or in their part's own material when its picture has a patch of ink
(INK_PATCH; geo.ink), so a model draws its outlines with its body.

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
    "Flat": ("swatch", 0.0, 0.7, None),
    "Glow": ("swatch", 0.6, 0.4, None),
    "PolkaPink": ("polka_pink", 0.0, 0.5, None),
    "CandyCyan": ("stripes_cyan", 0.0, 0.35, None),
    "PolkaCyan": ("polka_cyan", 0.0, 0.5, None),
    "PolkaLav": ("polka_lav", 0.0, 0.5, None),
    "PolkaLemon": ("polka_lemon", 0.0, 0.5, None),
    "PolkaBubble": ("polka_bubble", 0.0, 0.5, None),
    "CheckerFloor": ("checker_floor", 0.0, 0.6, None),
    "Candy": ("stripes_candy", 0.0, 0.35, None),
    "Eye": ("eye", 0.6, 0.25, None),
    "BossFace": ("boss_face", 0.6, 0.25, None),   # the boss's evil eyes and its belly heart (ATLAS)
    "Cloud": ("cloud", 0.0, 0.9, None),
    "Stickers": ("stickers", 0.0, 0.5, "MASK"),
    "Swirl": ("swirl", 0.0, 0.3, None),
    "CheckerBW": ("checker_bw", 0.0, 0.5, None),
    "CandyBW": ("stripes_bw", 0.0, 0.35, None),
    "HeartsBW": ("hearts_bw", 0.0, 0.45, None),
    "PolkaBW": ("polka_bw", 0.0, 0.5, None),
    "PolkaBlack": ("polka_black", 0.0, 0.5, None),
    "Vinyl": ("vinyl", 0.0, 0.5, None),
    "Aura": ("aura", 0.35, 0.5, "BLEND"),            # the arena's glows of light: round the boss on its entrance,
                                                    # the spotlights' beams
    "AuraLobby": ("aura", 0.5, 0.5, "BLEND"),       # the same glow in the lobby (the launch pad's ring, round the
                                                    # trophies' cups), stronger: less see-through against the sky
    "Keycaps": ("keycaps", 0.1, 0.62, None),
    "Spiral": ("spiral", 0.6, 0.5, "BLEND"),       # the disco spin's spiral of glitter
    "FxAtlas": ("fx_atlas", 0.6, 0.5, "BLEND"),   # glows painted in the fx atlas (ATLAS): round the shield's hearts,
                                                  # along the heart towers' claws
    "FxMark": ("fx_atlas", 0.45, 0.5, "BLEND"),   # the warnings, a little dimmer (ATLAS): the marks on the floor,
                                                  # circle and wall (the boss's, the players' aiming circles), and
                                                  # the red walls along the boss's rollers
    "Mirror": ("swatch", 0.0, 0.08, None),        # the disco balls' mirror tiles: metallic (METALLIC), reflecting the sky
    "Tornado": ("tornado", 0.6, 0.5, "BLEND"),         # the boss's tornadoes' brush strokes and glitter
    "TornadoCore": ("tornado_core", 0.45, 0.5, "BLEND"),  # their see-through sheets of wind
    "Spike": ("spike", 0.6, 0.4, None),           # the players' Spikes skill's crystal spikes, glowing electric green
    "CandyRed": ("stripes_red", 0.0, 0.35, None),     # the boss's rollers: red and white candy stripes
    "BossHeartRed": ("swatch", 0.15, 0.85, None),       # the shield's hearts: the danger red, matte and faintly glowing (more
                                                  # glow and shine washed it out to a pale pink)
}

# Materials whose picture has a patch of ink for their parts' outlines (geo.ink): material name -> its middle (u, v)
INK_PATCH = {"Vinyl": paint.vinyl_ink_uv()}

# Parts painted for a picture that sits in an atlas: material name -> (the atlas's material, its cell as UVs u0, v0,
# u1, v1): the part's UVs (0..1) are squeezed into the cell (geo.Model.add).
ATLAS = {
    "EyeEvil": ("BossFace", paint.face_cell_uv(0)),
    "Heart": ("BossFace", paint.face_cell_uv(1)),
    "WallDanger": ("FxAtlas", paint.fx_cell_uv("wall_danger")),
    "WallAim": ("FxAtlas", paint.fx_cell_uv("wall_aim")),
    "TargetDanger": ("FxMark", paint.fx_cell_uv("target_danger")),
    "TargetAim": ("FxMark", paint.fx_cell_uv("target_aim")),
    "MarkWallDanger": ("FxMark", paint.fx_cell_uv("wall_danger")),
    "MarkWallAim": ("FxMark", paint.fx_cell_uv("wall_aim")),
}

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
    """A swatch colour, or one glowing ("glow_" and its name)."""
    return name.removeprefix("glow_") in paint.SWATCHES


def get(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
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
