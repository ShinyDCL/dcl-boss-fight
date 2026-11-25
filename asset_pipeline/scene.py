"""Write assets/scene/main.composite: where the models stand in the scene (the static scene, loaded before any code).

    python asset_pipeline/scene.py

Plain Python (no Blender). The composite is generated: change this script and rerun, never edit the composite by
hand or in the Creator Hub (the next run overwrites it).

Layout (12 x 12 parcels, 192 m; scene.json), nothing on the ground (the places float in the sky):
- the lobby, a round plaza (radius 38) at LOBBY: players spawn south of its centre (scene.json spawnPoints) and walk
  north up the piano path to the panda's altar (z +20); stepping onto its top step takes them to the arena
- the arena, a keyboard floor (76.8 x 57.6 m) at ARENA, 16 m right under the lobby (the two are never
  shown together), its backstage lounge off its south rim (its EXIT arch is the way back to the lobby)
Entity names are prefixed lobby: / arena: so code can find a place's entities by name (src/places.ts). Keep the
numbers below in step with models/lobby.py, models/lobby_props.py, models/arena.py and src/places.ts.
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "assets", "scene", "main.composite")
M = "assets/scene/models/"

LOBBY = (96.0, 24.0, 96.0)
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


def light(color, intensity, rng):
    return {"core::LightSource": {"active": True, "color": {"r": color[0], "g": color[1], "b": color[2]},
                                  "intensity": intensity, "range": rng, "shadow": False,
                                  "type": {"$case": "point", "point": {}}}}


# --- the lobby --------------------------------------------------------------------------------------------------------
hx, hy, hz = LOBBY
for part in ("Plaza", "Altar", "Decor", "Pandas", "Music", "Party"):
    ent("lobby:" + part, LOBBY, **glb("Lobby_" + part))
ent("lobby:Sky", LOBBY, **scenery("Lobby_Sky"))
for i, (x, y, z, tilt, yaw) in enumerate(VINYLS):
    ent("lobby:Vinyl Float %d" % i, (hx + x, hy + y, hz + z), rot=qmul(qy(yaw), qx(tilt)), **scenery("Lobby_Vinyl"))
for i, (x, z, yaw) in enumerate(VINYL_STANDS):
    ent("lobby:Vinyl Stand %d" % i, (hx + x, hy + VINYL_R + 0.35, hz + z), rot=qmul(qy(yaw), qx(90)),
        **glb("Lobby_Vinyl"))
ent("lobby:Light", (hx, hy + 9, hz + 2), **light((1.0, 0.8, 0.95), 26000, 36))


# --- the arena ---------------------------------------------------------------------------------------------------------
# A keyboard dance floor floating 16 m right under the lobby, in the middle of the scene (room all round it
# for its clouds) (models/arena.py). The lobby and the arena
# are never shown together: the arena's entities start hidden, and src/places.ts shows the place the player is in
# (stepping onto the altar's top step takes them to the arena; walking through the backstage's exit arch brings them
# back). Keep ARENA, ARENA_HZ, BACKSTAGE_OFF and ARCH_Z in step with src/places.ts and models/arena.py.
ARENA = (96.0, 8.0, 96.0)
ARENA_HZ = 28.8        # half the floor's depth (arena.HZ)
BACKSTAGE_OFF = 12.0   # the backstage's centre past the floor's south edge (arena.BACKSTAGE_OFF)
ARCH_Z = 4.25          # its exit arch, in its frame (arena.ARCH_Z)
HIDDEN = {"core::VisibilityComponent": {"visible": False}}

ax, ay, az = ARENA
ent("arena:Floor", ARENA, **glb("Arena_Floor"), **HIDDEN)
# the floor's twelve blocks: one model (19.2 m square: 12 keys of 1.6 m), 4 across and 3 deep round the centre
# (arena.block_centre)
BLOCK = 19.2
for k in range(12):
    bx, bz = (k % 4 - 1.5) * BLOCK, (k // 4 - 1.0) * BLOCK
    ent("arena:Wedge %02d" % k, (ax + bx, ay, az + bz), **glb("Arena_Wedge"), **HIDDEN)
ent("arena:Decor", ARENA, **scenery("Arena_Decor"), **HIDDEN)
ent("arena:Clouds", ARENA, **scenery("Arena_Clouds"), **HIDDEN)
# the backstage, south of the floor (its frame turned so its +z runs north, over its bridge onto the floor)
bz = az - ARENA_HZ - BACKSTAGE_OFF
ent("arena:Backstage", (ax, ay, bz), **glb("Arena_Backstage"), **HIDDEN)


def main():
    by = {}
    for eid, name, tr, comps in ENTITIES:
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
    print("wrote %d entities to %s" % (len(ENTITIES), os.path.relpath(PATH, ROOT)))


main()
