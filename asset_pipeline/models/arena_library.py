"""The arena's library: every distinct piece of the arena once, built about the origin, for asset_pipeline/library.blend.
Built with the same functions the models use (arena.py), so the library always matches them. Not exported, no
colliders. The floor is one key (the floor is 1,744 of them); the shared pieces (clouds, cabinets, inflatables) are
in the lobby's library.
"""
import random

import arena as A
import geo as G


def _keycap(m):
    m.add(A.keycap(A.KEY_HALF, A.KEY_HALF, 0, 0, "B"), "Keycaps")


def _tower(m):
    A.speaker_tower(m, random.Random(31))


SECTIONS = [
    ("Arena", [
        ("Arena_Keycap", _keycap, True),
        ("Arena_Respawn", A.respawn, True),
        ("Arena_Speaker_Tower", _tower, True),
        ("Arena_Light_Truss", lambda m: A.light_truss(m, 0, 0, 0), True),
        ("Arena_Disco_Ball", A.disco_ball, True),
        ("Arena_Pad", A.pad, True),
        # (in-world the scene shows one letter's cell on it, in a glowing colour: here the letter A's cell)
        ("Arena_Key_Lit", lambda m: A.key_lit(m, A.legend_uv("A")), True),
        ("Arena_Stage", A.stage, True),
        ("Arena_Spiral", A.spiral, True),
        ("Arena_Wall_Danger", lambda m: A.mark_wall(m, *A.MARKS["Arena_WallDanger"]), True),
        ("Arena_Wall_Aim", lambda m: A.mark_wall(m, *A.MARKS["Arena_WallAim"]), True),
        ("Arena_Spikes_Ring", A.spike_ring, True),
        # (the long ones: the short ones are the same, shorter)
        ("Arena_Roller", lambda m: A.roller(m, A.ROLLERS["Long"]), True),
        ("Arena_Roller_Walls", lambda m: A.roller_walls(m, A.ROLLERS["Long"]), True),
        # (its sheet of wind and its strokes, as the one model: Arena_Tornado)
        ("Arena_Tornado", lambda m: (A.tornado_core(m), A.tornado(m)), True),
    ]),
]


def build_all(col):
    import bpy
    objs = []
    for section, pieces in SECTIONS:
        sub = bpy.data.collections.new(section)
        col.children.link(sub)
        for name, fn, smooth in pieces:
            m = G.Model(name)
            fn(m)
            objs.append(m.build(sub, smooth=smooth))
    return objs
