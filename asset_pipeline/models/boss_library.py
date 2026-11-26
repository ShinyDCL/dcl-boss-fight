"""The boss's library: its pieces once each, for asset_pipeline/library.blend: the panda rigged, as the scene gets
it (boss_rig.py: pose it, play its clips, add clips), and the pieces flying round it."""
import boss as B


def build_all(col):
    import bpy
    import boss_rig
    sub = bpy.data.collections.new("Boss")
    col.children.link(sub)
    return [boss_rig.build_megapaw(sub)] + [b(sub) for b in (B.build_amp, B.build_bolt, B.build_aura)]
