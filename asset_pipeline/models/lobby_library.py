"""The lobby's library: every distinct piece of the lobby once, built about the origin, for asset_pipeline/library.blend.

The scene's models (lobby.py, lobby_props.py) join many copies of the same pieces into one object each, to save draw
calls; here each piece stands alone, once, whatever its colour, size or how often the lobby repeats it. Built with the
same functions the models use, so the library always matches them. Not exported. Each piece that has a collider in
the game has that collider with it (a wireframe, its child: <piece>_collider), made by the same functions.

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


def _with(fn, *colliders):
    """A piece: fn's parts, and the game's collider for it (each of colliders makes a part of it, or a list of
    parts)."""
    def build(m, coll):
        fn(m)
        for c in colliders:
            made = c()
            coll.extend(made if isinstance(made, list) else [made])
    return build


def _shift(fn, offset):
    """A piece the lobby builds in place: fn's parts into m and its colliders into coll, all moved by offset."""
    def build(m, coll):
        t = G.Model("_lib")
        mine = []
        fn(t, mine)
        P.stamp(m, t, offset)
        coll.extend(G.move(c, offset) for c in mine)
    return build


def _sticker(i):
    def fn(m):
        st = sticker_quad(i, 4.0, 4.0)
        G.move(st, (0, 0.03, 0), rot=(90, 0, 0))
        m.add(st, "Stickers")
    return _with(fn)


def _inflatable(kind, mat):
    def fn(m):
        bm = floaty(kind, 5.0)
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        m.add(bm, mat, 5.0 * 0.04)
    return _with(fn)


z0, z1 = P.PIANO_Z


def _cloud(c):
    _x, _y, _z, size, seed, balls = c
    return _with(lambda m: cloud_puff(m, 0, 0, 0, size, random.Random(seed), balls))


# (collection, [(name, builder(m, coll), smooth)]): a collection per area of the lobby, in this order
SECTIONS = [
    ("Lobby Ground", [
        ("Plaza", _with(L.plaza_disc, L.plaza_collider), True),
        ("LaunchPad", _shift(lambda t, c: L.launch_pad(t, c, pillars=False), (0, 0, -L.LAUNCH_Z)), True),
        ("Piano_Path", _shift(P.piano, (0, 0, -(z0 + z1) / 2)), True),
    ]),
    ("Lobby Landmarks", [
        ("Speaker_Tower", _with(L.speaker_tower, L.speaker_tower_collider), True),
        ("Trophy_Board", _with(L.trophy_board, L.trophy_colliders), True),
        ("Speaker_Stack", _with(P.bw_stack, P.stack_collider), True),
        ("Headphones", lambda m, c: P.headphones(m, 0, 0, c), True),
        ("Vinyl_Cradle", lambda m, c: P.vinyl_cradle(m, 0, 0, 0, c), True),
        ("Vinyl", _with(P.vinyl_disc, P.vinyl_collider), True),
    ]),
    ("Lobby Pandas", [
        ("Plushie_" + name, _with(lambda m, prop=prop: P.plushie(m, 0, 0, 0, prop), lambda: P.plushie_collider(1.0)), True)
        for name, prop in (("Lollipop", "lolli"), ("Headphones", "phones"), ("Bamboo", "bamboo"))
    ]),
    ("Lobby Props", [
        ("Lollipop", _with(lambda m: L.lollipop(m, 0, 0, 5.0, 1.8, 0), lambda: L.lollipop_collider(5.0)), True),
        ("Candy_Cane", _with(lambda m: L.candy_cane(m, 0, 0)), True),
        ("Spring_Star", _with(lambda m: L.spring_star(m, 0, 0, "lemon", 0, 0)), True),
        ("Heart_Balloon", _with(lambda m: L.heart_balloon(m, 0, 10, 0, "pink", 0, 0)), True),
        ("Bamboo_Stalk", _with(lambda m: P.bamboo_stalk(m, 0, 0, 7.0, (0, 0), 0.24, random.Random(1)),
                               lambda: P.stalk_collider(7.0, 0.24)), True),
    ] + [
        # every colour the gumdrops come in
        ("Gumdrop_" + mat[5:], _with(lambda m, mat=mat: L.gumdrop(m, 0, 0, 1.6, mat), lambda: L.gumdrop_collider(1.6)), True)
        for mat in L.GUMDROP_MATS
    ] + [
        # every pattern the gift boxes come in
        ("Gift_" + (mat[:-2] if mat.endswith("BW") else "Black"),
         _with(lambda m, mat=mat: P.gift(m, 1.6, 1.2, 1.5, 0.0, mat, 0.0), lambda: P.gift_stack_collider(1.6, 1.2)), True)
        for mat in P.GIFT_MATS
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
            coll = []
            fn(m, coll)
            obj = m.build(sub, smooth=smooth)
            if coll:
                G.collider(name, G.join(coll), obj, sub)
            objs.append(obj)
    return objs
