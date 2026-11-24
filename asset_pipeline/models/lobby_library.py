"""The lobby's library: every distinct piece of the lobby once, built about the origin, for asset_pipeline/library.blend.

The scene's models (lobby.py, lobby_props.py) join many copies of the same pieces into one object each, to save draw
calls; here each piece stands alone, once, whatever its colour, size or how often the lobby repeats it. Built with the
same functions the models use, so the library always matches them. Not exported, no colliders.
"""
import random

import geo as G
import lobby as L
import lobby_props as P
from shapes import cloud_puff, floaty, sticker_quad


def _shift(m, fn, offset):
    """Build fn's parts into m, moved by offset (for pieces the lobby builds in place)."""
    t = G.Model("_lib")
    fn(t)
    P.stamp(m, t, offset)


def _sticker(m):
    st = sticker_quad(1, 4.0, 4.0)
    G.move(st, (0, 0.03, 0), rot=(90, 0, 0))
    m.add(st, "Stickers")


def _inflatable(kind, mat):
    def fn(m):
        bm = floaty(kind, 5.0)
        G.move(bm, (0, 0, 0), rot=(-90, 0, 0))
        m.add(bm, mat, 5.0 * 0.04)
    return fn


def _sofa(m):
    t = G.Model("_lib")
    P.sofa(t)
    P.stamp(m, t, scale=P.SOFA_K)


z0, z1 = P.PIANO_Z

# (name, builder(m), smooth)
PIECES = [
    ("Plaza", L.plaza_disc, True),
    ("Floor_Sticker", _sticker, True),
    ("Cloud", lambda m: cloud_puff(m, 0, 0, 0, 8.0, random.Random(1), 5), True),
    ("Altar", lambda m: _shift(m, lambda t: L.altar(t, [], pillars=False), (0, 0, -L.ALTAR_Z)), True),
    ("Altar_Pillar", L.altar_pillar, True),
    ("Lollipop", lambda m: L.lollipop(m, 0, 0, 5.0, 1.8, 0), True),
    ("Gumdrop", lambda m: L.gumdrop(m, 0, 0, 1.6, "PolkaLemon"), True),
    ("Spring_Star", lambda m: L.spring_star(m, 0, 0, "lemon", 0, 0), True),
    ("Cane_Lamp", lambda m: L.cane_lamp(m, 0, 0), True),
    ("Heart_Balloon", lambda m: L.heart_balloon(m, 0, 10, 0, "pink", 0, 0), True),
    ("Phone_Board", lambda m: L.phone_board(m, 0, 0, "PolkaLav"), True),
    ("Inflatable_Heart", _inflatable(0, "pink"), True),
    ("Inflatable_Star", _inflatable(1, "lemon"), True),
    ("Inflatable_Note", _inflatable(2, "lav"), True),
    ("Plushie_Lollipop", lambda m: P.plushie(m, 0, 0, 0, "lolli"), True),
    ("Plushie_Headphones", lambda m: P.plushie(m, 0, 0, 0, "phones"), True),
    ("Plushie_Bamboo", lambda m: P.plushie(m, 0, 0, 0, "bamboo"), True),
    ("Sofa", _sofa, True),
    ("Piano_Path", lambda m: _shift(m, lambda t: P.piano(t, []), (0, 0, -(z0 + z1) / 2)), True),
    ("Speaker_Stack", P.bw_stack, True),
    ("Headphones", lambda m: P.headphones(m, 0, 0, []), True),
    ("Vinyl", P.vinyl_disc, False),
    ("Vinyl_Cradle", lambda m: P.vinyl_cradle(m, 0, 0, 0, []), True),
    ("Gift", lambda m: P.gift(m, 1.6, 1.2, 1.5, 0.0, "CheckerBW", 0.0), True),
    ("Bamboo_Stalk", lambda m: P.bamboo_stalk(m, 0, 0, 7.0, (0, 0), 0.24, random.Random(1)), True),
]


def build_all(col):
    objs = []
    for name, fn, smooth in PIECES:
        m = G.Model(name)
        fn(m)
        objs.append(m.build(col, smooth=smooth))
    return objs
