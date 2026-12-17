"""Write assets/scene/main.composite: where the models stand in the scene (the static scene, loaded before any code).

    python asset_pipeline/scene.py

Plain Python (no Blender). The composite is generated: change this script and rerun, never edit the composite by
hand or in the Creator Hub (the next run overwrites it).

Layout (12 x 12 parcels, 192 m; scene.json), nothing on the ground (the places float in the sky):
- the lobby, a round plaza (radius 38) at LOBBY: players spawn right at the foot of the piano path, south of its
  centre (scene.json spawnPoints), and walk north up it to the panda's launch pad (z +20); stepping onto its top step
  takes them to the arena
- the arena, a keyboard floor (76.8 x 57.6 m) at ARENA, 16 m right under the lobby (the two are never
  shown together), its respawn cloud off its south rim, up over it (the way back to the lobby is a button: the
  party panel's LEAVE, src/ui/panels/PartyPanel.tsx)
Entity names are prefixed lobby: / arena: so code can find a place's entities by name (src/client/world/places.ts). Keep the
numbers below in step with models/lobby.py, models/lobby_props.py, models/arena.py and src/client/world/places.ts.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "models"))
import arena_layout as AL  # noqa: E402  (plain Python: where things stand in the arena)
import lobby_layout as LL  # noqa: E402  (and some in the lobby)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "assets", "scene", "main.composite")
CONTENT_TS = os.path.join(ROOT, "src", "client", "world", "arenaContent.ts")
PADS_TS = os.path.join(ROOT, "src", "shared", "pads.ts")
# the arena's models are not in the composite: they go to src/client/world/arenaContent.ts and src/client/world/arenaLoader.ts adds
# them while the player is on the way there or in it, so a visitor first downloads the lobby alone
DEFERRED = ("core::GltfContainer",)
M = "assets/scene/models/"

LOBBY = (96.0, 56.0, 96.0)
# giant records (models/lobby_props.py VINYL_R, VINYLS, VINYL_STANDS)
VINYL_R = 3.2
# floating: (x, y, z, tilt degrees, yaw degrees)
VINYLS = [(-14, 13.0, 2, 25, 40), (14, 14.5, 2, 25, -40), (0, 15.0, -26, 22, 0), (-24, 17.0, -10, 28, 70),
          (26, 16.0, -14, 28, -60)]
# standing in their cradles: (x, z, yaw)
VINYL_STANDS = [(-17.5, 30.5, 150), (17.5, 30.5, -150)]

NAME_SCHEMA = {"type": "object", "properties": {"value": {"type": "string", "serializationType": "utf8-string"}},
               "serializationType": "map"}

ENTITIES = []
_next = [512]


def v(x, y, z):
    return {"x": x, "y": y, "z": z}


def qy(deg):
    a = math.radians(deg) / 2
    return {"x": 0, "y": math.sin(a), "z": 0, "w": math.cos(a)}


def qx(deg):
    a = math.radians(deg) / 2
    return {"x": math.sin(a), "y": 0, "z": 0, "w": math.cos(a)}


def qmul(a, b):
    return {"w": a["w"] * b["w"] - a["x"] * b["x"] - a["y"] * b["y"] - a["z"] * b["z"],
            "x": a["w"] * b["x"] + a["x"] * b["w"] + a["y"] * b["z"] - a["z"] * b["y"],
            "y": a["w"] * b["y"] - a["x"] * b["z"] + a["y"] * b["w"] + a["z"] * b["x"],
            "z": a["w"] * b["z"] + a["x"] * b["y"] - a["y"] * b["x"] + a["z"] * b["w"]}


def ent(name, pos, parent=0, rot=None, scale=(1, 1, 1), **comps):
    eid = _next[0]
    _next[0] += 1
    ENTITIES.append((eid, name, {"position": v(*pos), "rotation": rot or {"x": 0, "y": 0, "z": 0, "w": 1},
                                 "scale": v(*scale), "parent": parent}, comps))
    return eid


def glb(name, vis=0, inv=3):
    """A model; by default its visible meshes don't collide and its *_collider meshes block the player and pointer."""
    return {"core::GltfContainer": {"src": M + name + ".glb", "visibleMeshesCollisionMask": vis,
                                    "invisibleMeshesCollisionMask": inv}}


def scenery(name):
    """A model nothing collides with (out of reach)."""
    return glb(name, 0, 0)


def looping(clip):
    """A model's clip, playing from the start, over and over."""
    return {"core::Animator": {"states": [{"clip": clip, "playing": True, "loop": True, "speed": 1, "weight": 1}]}}


# the floaties' bob, their models' one clip (models/shapes.py BOB)
BOB = looping("Bob")


def light(color, intensity, rng):
    return {"core::LightSource": {"active": True, "color": {"r": color[0], "g": color[1], "b": color[2]},
                                  "intensity": intensity, "range": rng, "shadow": False,
                                  "type": {"$case": "point", "point": {}}}}


# --- the lobby --------------------------------------------------------------------------------------------------------
hx, hy, hz = LOBBY
for part in ("Plaza", "Static"):
    ent("lobby:" + part, LOBBY, **glb("Lobby_" + part))
ent("lobby:Sky", LOBBY, **scenery("Clouds"))          # (the arena's clouds: one model for both)
# the floaties: one model, its groups bobbing out of step in its clip
ent("lobby:Floaties", LOBBY, **scenery("Lobby_Floaties"), **BOB)
# floating records: a tilted pivot, the record spinning on it (src/client/world/motion.ts)
for i, (x, y, z, tilt, yaw) in enumerate(VINYLS):
    pivot = ent("lobby:Vinyl Float %d" % i, (hx + x, hy + y, hz + z), rot=qmul(qy(yaw), qx(tilt)))
    ent("lobby:Vinyl Spin %d" % i, (0, 0, 0), parent=pivot, **scenery("Lobby_Vinyl"))
for i, (x, z, yaw) in enumerate(VINYL_STANDS):
    ent("lobby:Vinyl Stand %d" % i, (hx + x, hy + VINYL_R + 0.35, hz + z), rot=qmul(qy(yaw), qx(90)),
        **glb("Lobby_Vinyl"))
# the piano path's keys, one entity each (src/client/lobby/piano.ts sinks and lights the ones under the feet; the path's collider
# is Lobby_Static's), south to north
counts = {}
for kind, x, y, z, _ in LL.piano_keys():
    i = counts[kind] = counts.get(kind, -1) + 1
    ent("lobby:Piano %s %d" % (kind.title(), i), (hx + x, hy + y, hz + z),
        **scenery("Lobby_Piano" + kind.title()))
ent("lobby:Light", (hx, hy + 9, hz + 2), **light((1.0, 0.8, 0.95), 26000, 36))
# the name on the lemon marquee over the launch pad (models/lobby.py: the marquee's front at z LAUNCH_Z + BACK - 1.1,
# 1.6 m tall from PILLAR_TOP + 0.2, 6.8 m wide, bulbs along its top and bottom edges): navy letters (lib/tex.py
# INK2, the lighter ink), small enough to fit between the bulbs; bold (src/client/lobby/sign.ts)
SIGN = {"z": 20.0 + 2.0 - 1.1, "y": 0.75 + 7.4 + 0.2 + 0.8, "size": 10}
ent("lobby:Sign", (hx, hy + SIGN["y"], hz + SIGN["z"] - 0.03), **{"core::TextShape": {
    "text": "ARENA", "fontSize": SIGN["size"], "textWrapping": False, "textAlign": 4, "textColor": {"r": 0.227, "g": 0.122, "b": 0.478, "a": 1.0}}})


# --- the arena ---------------------------------------------------------------------------------------------------------
# A keyboard dance floor floating 16 m right under the lobby, in the middle of the scene (room all round it
# for its clouds) (models/arena.py). The lobby and the arena
# are never shown together: the arena's entities start hidden, and src/client/world/places.ts shows the place the player is in
# (stepping onto the launch pad's top step takes them to the arena; the LEAVE button brings them back). Keep ARENA in
# step with src/shared/layout.ts.
ARENA = (96.0, 40.0, 96.0)
HIDDEN = {"core::VisibilityComponent": {"visible": False}}

ax, ay, az = ARENA
# the floor's tiles of 3 x 3 keys, 16 across and 12 deep (src/client/floor/floor.ts lights them, turns them red and drops
# them by name: arena:Tile <column> <row>)
for c in range(AL.NX // AL.TILE):
    for r in range(AL.NZ // AL.TILE):
        tx, tz = AL.tile_centre(c, r)
        ent("arena:Tile %d %d" % (c, r), (ax + tx, ay, az + tz), **glb("Arena_Tile_%02d" % AL.tile_model(c, r)),
            **HIDDEN)
# the jump pads (src/client/world/arenaLoader.ts throws a player standing on one up)
for i, (px, pz) in enumerate(AL.PADS):
    ent("arena:Pad %d" % i, (ax + px, ay, az + pz), **glb("Arena_Pad"), **HIDDEN)
# the floaties (one model, its groups bobbing out of step in its clip) and the disco balls (one model each, scaled,
# turning: src/client/world/motion.ts)
ent("arena:Floaties", ARENA, **scenery("Arena_Floaties"), **HIDDEN, **BOB)
discos = [sp for sp in AL.floaty_spots() if sp[5] == AL.DISCO]
for i, (x, y, z, size, _, _) in enumerate(discos):
    r = AL.disco_radius(size)
    ent("arena:Disco %d" % i, (ax + x, ay + y, az + z), scale=(r, r, r), **scenery("Arena_DiscoBall"), **HIDDEN)
# the boss, a tile north of the floor's middle (BOSS_Z: src/shared/fight.ts BOSS.z): a root at the centre of its body (BOSS_Y above the keys at full size;
# src/client/boss/boss.ts sizes it down by src/shared/fight.ts BOSS.scale, turns it and moves it), the panda on it (one rigged model, models/boss_rig.py: the code plays
# its clips), the three hearts of its shield on their own, each on its stand (the code puts them; each heart turning:
# its clip, models/boss.py TOWER_CLIP, looping; its collider blocking players only, not the camera, and sized to
# nothing while put away: a hidden model still collides)
BOSS_Y = 9.0
BOSS_Z = 4.8
boss = ent("arena:Boss", (ax, ay + BOSS_Y, az + BOSS_Z), **HIDDEN)
ent("arena:Boss Model", (0, 0, 0), parent=boss, **scenery("Boss"), **HIDDEN)
for i in range(3):
    ent("arena:Boss Heart %d" % i, (ax, ay - 20, az), scale=(0, 0, 0), **glb("Boss_HeartTower", 0, 1), **HIDDEN,
        **looping("Spin"))
# its entrance: a glow standing round it on the floor (src/client/player/drop.ts shows it and turns it)
ent("arena:Boss Aura", (ax, ay + 0.05, az + BOSS_Z), **scenery("Boss_Aura"), **HIDDEN)
# its stage while the keyboard collapses, its spiral of light while it spins (turning: its clip, models/arena.py
# SPIRAL_CLIP), its glitched copies (the code moves and shows them)
ent("arena:Stage", (ax, ay - 20, az), **scenery("Arena_Stage"), **HIDDEN)
ent("arena:Spiral", (ax, ay - 20, az), **scenery("Arena_Spiral"), **HIDDEN, **looping("Spin"))
for i in range(3):
    copy = ent("arena:Copy %d" % i, (ax, ay - 20, az), **HIDDEN)
    ent("arena:Copy Model %d" % i, (0, 0, 0), parent=copy, **scenery("Boss"), **HIDDEN)
ent("arena:Decor", ARENA, **scenery("Arena_Decor"), **HIDDEN)
ent("arena:Clouds", ARENA, **scenery("Clouds"), **HIDDEN)
# the respawn cloud, off the floor's south edge and up over it (src/client/player/health.ts sends a knocked out player there)
R = AL.RESPAWN
ent("arena:Respawn", (ax, ay + R["up"], az - AL.HZ - R["off"]), **glb("Arena_Respawn"), **HIDDEN)


# every picture (all of models/textures/: the models' and the code's; without it they do not show up), then the music
# (src/client/world/music.ts), asked for ahead of the models: written first in the composite (and so in main.crdt),
# before the scene's code even runs; at most PRELOAD_MAX paths an entity (past 40 the loading reports stop coming)
PRELOAD_MAX = 40
TEXTURES_DIR = os.path.join(ROOT, "assets", "scene", "models", "textures")
SOUNDS = ["lobby_loop", "arena_intro", "arena_loop"]
PRELOAD = [M + "textures/" + t for t in sorted(os.listdir(TEXTURES_DIR)) if t.endswith((".png", ".jpg"))] + [
    "assets/scene/sounds/" + s + ".ogg" for s in SOUNDS]
for i in range(0, len(PRELOAD), PRELOAD_MAX):
    ent("Preload %d" % (i // PRELOAD_MAX), (0, 0, 0), **{"core::AssetLoad": {"assets": PRELOAD[i:i + PRELOAD_MAX]}})


def main():
    by = {"core::AssetLoad": {}}
    content = {}
    for eid, name, tr, comps in ENTITIES:
        if name.startswith("arena:"):
            moved = {c: comps.pop(c) for c in DEFERRED if c in comps}
            if moved:
                content[name] = moved
        by.setdefault("core::Transform", {})[str(eid)] = {"json": tr}
        by.setdefault("core-schema::Name", {})[str(eid)] = {"json": {"value": name}}
        for c, j in comps.items():
            by.setdefault(c, {})[str(eid)] = {"json": j}
    out = []
    for cname, data in by.items():
        c = {"name": cname, "data": data}
        if cname == "core-schema::Name":
            c["jsonSchema"] = NAME_SCHEMA
        out.append(c)
    with open(PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"version": 1, "components": out}, f, indent=1)
        f.write("\n")
    with open(CONTENT_TS, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by asset_pipeline/scene.py - do not edit. The arena's models by entity name and component\n")
        f.write("// name, as the composite would hold them: src/client/world/arenaLoader.ts adds them on demand.\n")
        f.write("export const ARENA_CONTENT: Record<string, Record<string, Record<string, unknown>>> = ")
        f.write(json.dumps(content, indent=2) + "\n")
    with open(PADS_TS, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by asset_pipeline/scene.py - do not edit.\n")
        f.write("// The jump pads' centres (arena-local x, z): asset_pipeline/models/arena_layout.py pad_spots()\n")
        f.write("export const PAD_SPOTS: [number, number][] = " + json.dumps([list(p) for p in AL.PADS]) + "\n")
    print("wrote %d entities to %s; %d arena models on demand" % (len(ENTITIES), os.path.relpath(PATH, ROOT),
                                                                  len(content)))


main()
