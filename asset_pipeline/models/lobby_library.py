"""The lobby's library: every distinct piece of the lobby once, built about the origin, for asset_pipeline/library.blend.

The scene's models (lobby.py, lobby_props.py) join many copies of the same pieces into one object each, to save draw
calls; here each piece stands alone, once, whatever its colour, size or how often the lobby repeats it. Built with the
same functions the models use, so the library always matches them. Not exported, no colliders.

Sorted into collections by what the pieces are for (SECTIONS), each laid out on rows of its own: the ground players
walk on, the landmarks, the pandas, the small props, the floor stickers, the sky (shared with the arena). The clouds
are random, no two alike: one of them stands for them all.
"""
import random

import geo as G
import lobby as L
import lobby_props as P
from paint import STICKERS
from arena import arena_clouds
from shapes import cloud_puff, floaty, sticker_quad


def _shift(m, fn, offset):
    """Build fn's parts into m, moved by offset (for pieces the lobby builds in place)."""
    t = G.Model("_lib")
    fn(t)
    P.stamp(m, t, offset)


def _sticker(i):
    def fn(m):
        st = sticker_quad(i, 4.0, 4.0)
        G.move(st, (0, 0.03, 0), rot=(90, 0, 0))
        m.add(st, "Stickers")
    return fn


def _inflatable(kind, mat):
    def fn(m):
        bm = floaty(kind, 5.0)
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        m.add(bm, mat, 5.0 * 0.04)
    return fn


z0, z1 = P.PIANO_Z


def _cloud(c):
    _x, _y, _z, size, seed, balls = c
    return lambda m: cloud_puff(m, 0, 0, 0, size, random.Random(seed), balls)


# (collection, [(name, builder(m), smooth)]): a collection per area of the lobby, in this order
SECTIONS = [
    ("Lobby Ground", [
        ("Plaza", L.plaza_disc, True),
        ("LaunchPad", lambda m: _shift(m, lambda t: L.launch_pad(t, [], pillars=False), (0, 0, -L.LAUNCH_Z)), True),
        ("Piano_Path", lambda m: _shift(m, lambda t: P.piano(t, []), (0, 0, -(z0 + z1) / 2)), True),
    ]),
    ("Lobby Landmarks", [
        ("Speaker_Tower", L.speaker_tower, True),
        ("Trophy_Board", L.trophy_board, True),
        ("Speaker_Stack", P.bw_stack, True),
        ("Headphones", lambda m: P.headphones(m, 0, 0, []), True),
        ("Vinyl_Cradle", lambda m: P.vinyl_cradle(m, 0, 0, 0, []), True),
        ("Vinyl", P.vinyl_disc, True),
    ]),
    ("Lobby Pandas", [
        ("Plushie_Lollipop", lambda m: P.plushie(m, 0, 0, 0, "lolli"), True),
        ("Plushie_Headphones", lambda m: P.plushie(m, 0, 0, 0, "phones"), True),
        ("Plushie_Bamboo", lambda m: P.plushie(m, 0, 0, 0, "bamboo"), True),
    ]),
    ("Lobby Props", [
        ("Lollipop", lambda m: L.lollipop(m, 0, 0, 5.0, 1.8, 0), True),
        ("Candy_Cane", lambda m: L.candy_cane(m, 0, 0), True),
        ("Spring_Star", lambda m: L.spring_star(m, 0, 0, "lemon", 0, 0), True),
        ("Heart_Balloon", lambda m: L.heart_balloon(m, 0, 10, 0, "pink", 0, 0), True),
        ("Bamboo_Stalk", lambda m: P.bamboo_stalk(m, 0, 0, 7.0, (0, 0), 0.24, random.Random(1)), True),
    ] + [
        # every colour the gumdrops come in
        ("Gumdrop_" + mat[5:], lambda m, mat=mat: L.gumdrop(m, 0, 0, 1.6, mat), True) for mat in L.GUMDROP_MATS
    ] + [
        # every pattern the gift boxes come in
        ("Gift_" + (mat[:-2] if mat.endswith("BW") else "Black"),
         lambda m, mat=mat: P.gift(m, 1.6, 1.2, 1.5, 0.0, mat, 0.0), True) for mat in P.GIFT_MATS
    ]),
    ("Lobby Floor Stickers", [
        # every sticker in the atlas, named by its shape (the lobby's floor stickers are these)
        ("Sticker_%02d_%s" % (i, kind.capitalize()), _sticker(i), True) for i, (kind, _c) in enumerate(STICKERS)
    ]),
    ("Sky (Lobby & Arena)", [
        ("Inflatable_Heart", _inflatable(0, "pink"), True),
        ("Inflatable_Star", _inflatable(1, "lemon"), True),
        ("Inflatable_Note", _inflatable(2, "lav"), True),
        ("Cloud", _cloud(arena_clouds()[0]), True),          # one example: the first of the clouds all round
    ]),
]


def build_all(col):
    """Each section into its own collection under col; returns the pieces (build.py lays each collection out on a
    row of its own)."""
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
