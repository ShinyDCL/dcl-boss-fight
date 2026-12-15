"""The boss's library: its pieces once each, for asset_pipeline/library.blend: the panda rigged, as the scene gets
it (boss_rig.py: pose it, play its clips, add clips), its shield's pieces and its horde's keycap; then its attacks
(built in arena.py: they run over the arena's floor)."""
import arena as A
import boss as B
import geo as G

# (its attacks: name, builder(m))
ATTACKS = [
    ("Arena_Wall_Danger", lambda m: A.mark_wall(m, *A.MARKS["Arena_WallDanger"])),
    ("Arena_Spiral", A.spiral),
    # (the long ones: the short ones are the same, shorter)
    ("Arena_Roller", lambda m: A.roller(m, A.ROLLERS["Long"])),
    ("Arena_Roller_Walls", lambda m: A.roller_walls(m, A.ROLLERS["Long"])),
    # (its sheet of wind and its strokes, as the one model: Arena_Tornado)
    ("Arena_Tornado", lambda m: (A.tornado_core(m), A.tornado(m))),
]


def build_all(col):
    import bpy
    import boss_rig
    sub = bpy.data.collections.new("Boss & Shield")
    col.children.link(sub)
    objs = [boss_rig.build_megapaw(sub)] + [b(sub) for b in (B.build_heart_tower, B.build_heart_line, B.build_aura,
                                                              B.build_minion)]
    # (the timeline as long as the heart's clip: press play to see it turn, looping)
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = B.CLIP_FPS * B.TOWER_SECONDS
    sub = bpy.data.collections.new("Boss Attacks")
    col.children.link(sub)
    for name, fn in ATTACKS:
        m = G.Model(name)
        fn(m)
        objs.append(m.build(sub))
    return objs
