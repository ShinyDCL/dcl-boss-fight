"""The arena's library: every distinct piece of the arena once, built about the origin, for asset_pipeline/library.blend.
Built with the same functions the models use (arena.py), so the library always matches them. Not exported, no
colliders. The floor is one key (the floor is 1,744 of them); the shared pieces (clouds, cabinets, inflatables) are
in the lobby's library.
"""
import random

import arena as A
import geo as G


def _keycap(m):
    m.add(A.keycap(A.KEY_HALF, A.KEY_HALF, 0, 0, "Q"), "Keycaps")


def _tower(m):
    A.speaker_tower(m, random.Random(31))


SECTIONS = [
    ("Arena", [
        ("Arena_Keycap", _keycap, True),
        ("Arena_Backstage", A.backstage, True),
        ("Arena_Speaker_Tower", _tower, True),
        ("Arena_Light_Truss", lambda m: A.light_truss(m, 0, 0, 0), True),
        ("Arena_Disco_Ball", A.disco_ball, True),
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
