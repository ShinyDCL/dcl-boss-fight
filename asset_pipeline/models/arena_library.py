"""The arena's library: every distinct piece of the arena once, built about the origin, for asset_pipeline/library.blend.
Built with the same functions the models use (arena.py), so the library always matches them. Not exported. Each
piece that has a collider in the game has that collider with it (a wireframe, its child: <piece>_collider; the key:
its share of its tile's). Sorted by what the pieces are for: the floor, the scenery round it, the players' skills (the boss's
attacks are in the boss's library). The floor is one key (the floor is 1,744 of them); the shared pieces (clouds,
cabinets, inflatables) are in the lobby's library.
"""
import random

import arena as A
import geo as G


def _keycap(m):
    m.add(A.keycap(A.KEY_HALF, A.KEY_HALF, 0, 0, "B"), "Keycaps")


def _tower(m):
    A.speaker_tower(m, random.Random(31))


# (collection, [(name, builder(m), smooth, its collider (None: none in the game))])
SECTIONS = [
    ("Arena Floor", [
        ("Arena_Keycap", _keycap, True, lambda: A.tile_collider(A.PITCH)),
        # (in-world the scene shows one letter's cell on it, in a glowing colour: here the letter A's cell)
        ("Arena_Key_Lit", lambda m: A.key_lit(m, A.legend_uv("A")), True, None),
        ("Arena_Pad", A.pad, True, A.pad_collider),
        ("Arena_Stage", A.stage, True, None),
    ]),
    ("Arena Scenery", [
        ("Arena_Speaker_Tower", _tower, True, None),
        ("Arena_Light_Truss", lambda m: A.light_truss(m, 0, 0, 0), True, None),
        ("Arena_Disco_Ball", A.disco_ball, True, None),
        ("Arena_Respawn", A.respawn, True, A.respawn_collider),
    ]),
    ("Player Skills", [
        ("Arena_Wall_Aim", lambda m: A.mark_wall(m, *A.MARKS["Arena_WallAim"]), True, None),
        ("Arena_Spikes_Ring", A.spike_ring, True, None),
    ]),
]


def build_all(col):
    import bpy
    objs = []
    for section, pieces in SECTIONS:
        sub = bpy.data.collections.new(section)
        col.children.link(sub)
        for name, fn, smooth, collider in pieces:
            m = G.Model(name)
            fn(m)
            obj = m.build(sub, smooth=smooth)
            if collider:
                G.collider(name, collider(), obj, sub)
            objs.append(obj)
    return objs
