import {
  ColliderLayer,
  engine,
  Entity,
  GltfContainer,
  Name,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { arenaLoaded, arenaReady, loadArena, unloadArena } from './arena'
import { ARENA, LOBBY } from './layout'

/**
 * The two places and the ways between them. The lobby (a floating plaza) and the arena (a keyboard dance floor, 16 m
 * right under it) share the scene but are never shown together: the composite starts the arena's entities hidden, and this
 * shows the place the player is in, by entity name prefix (lobby: / arena:, asset_pipeline/scene.py).
 *
 * - stepping onto the altar's top step loads the arena (arena.ts) and, once its models are in, takes the player to
 *   the arena's south rim, facing the floor; back in the lobby, the arena is unloaded again
 * - walking through the backstage's exit arch (south of the arena) brings them back to the lobby's spawn
 * - falling off either place (4 m below its floor) also brings them back to the lobby
 *
 * Keep the numbers in step with asset_pipeline/scene.py and models/lobby.py / arena_layout.py (layout.ts).
 */
type Place = 'lobby' | 'arena'

// the lobby: the altar's top step (ALTAR_Z 20 north of the centre, DAIS_TOP 0.75 up, radius 5.6), the spawn
const ALTAR_TOP = Vector3.create(LOBBY.x, LOBBY.y + 0.75, LOBBY.z + 20)
const LOBBY_SPAWN = Vector3.create(LOBBY.x, LOBBY.y + 0.4, LOBBY.z - 14.5)

// the arena: arrival on the keys just inside the south rim; the exit arch in the backstage, south of the floor
// (the floor's half depth 28.8, the backstage 12 m past its edge, its arch 4.25 m from its centre towards the floor)
const ARENA_ARRIVAL = Vector3.create(ARENA.x, ARENA.y + 0.2, ARENA.z - 24)
const EXIT_ARCH = Vector3.create(ARENA.x, ARENA.y, ARENA.z - 28.8 - 12 + 4.25)
// fallen off: below the floor of the place the player is in (from the lobby, 4 m down is enough: the arena under it
// may be loaded, its colliders solid even while hidden)
const FALL_Y: Record<Place, number> = { lobby: LOBBY.y - 4, arena: ARENA.y - 4 }

let current: Place = 'lobby'
let settle = 0 // seconds left before the fall check looks again (a teleport is landing)
let travelling = false // on the way to the arena: waiting for its models

/** each model's own collision masks (as the composite or arenaContent.ts gives them), to put back when it is shown */
const authoredMasks = new Map<Entity, { visible: number; invisible: number }>()

/**
 * Show one place's entities and hide the other's, and take the hidden place's colliders away: hiding alone leaves
 * them solid, and the lobby floats right over the arena (a jump pad threw players into its underside).
 */
function show(place: Place) {
  current = place
  for (const [entity, name] of engine.getEntitiesWith(Name)) {
    const prefix = name.value.split(':')[0]
    if (prefix !== 'lobby' && prefix !== 'arena') continue
    VisibilityComponent.createOrReplace(entity, { visible: prefix === place })
    const gltf = GltfContainer.getOrNull(entity)
    if (!gltf) continue
    let m = authoredMasks.get(entity)
    if (!m) {
      m = { visible: gltf.visibleMeshesCollisionMask ?? 0, invisible: gltf.invisibleMeshesCollisionMask ?? 3 }
      authoredMasks.set(entity, m)
    }
    const want = prefix === place ? m : { visible: 0, invisible: 0 }
    if (gltf.visibleMeshesCollisionMask === want.visible && gltf.invisibleMeshesCollisionMask === want.invisible) continue
    const g = GltfContainer.getMutable(entity)
    g.visibleMeshesCollisionMask = want.visible
    g.invisibleMeshesCollisionMask = want.invisible
  }
}

function goToArena() {
  show('arena')
  settle = 2
  const facing = Vector3.create(ARENA.x, ARENA.y + 1.5, ARENA.z)
  void movePlayerTo({ newRelativePosition: ARENA_ARRIVAL, cameraTarget: facing, avatarTarget: facing })
}

function goToLobby() {
  show('lobby')
  settle = 2
  const facing = Vector3.create(ALTAR_TOP.x, ALTAR_TOP.y + 1.5, ALTAR_TOP.z)
  void movePlayerTo({ newRelativePosition: LOBBY_SPAWN, cameraTarget: facing, avatarTarget: facing })
}

/** An invisible box trigger (tall enough for the avatar to overlap it) that runs `onEnter` for the local player. */
function zone(centre: Vector3, size: Vector3, onEnter: () => void): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: centre, scale: size })
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  triggerAreaEventsSystem.onTriggerEnter(e, (result) => {
    if (result.trigger?.entity !== engine.PlayerEntity) return // the local player only
    onEnter()
  })
  return e
}

export function setupPlaces() {
  show('lobby')
  // the altar's top step: a box over it, 2.5 m tall
  zone(Vector3.create(ALTAR_TOP.x, ALTAR_TOP.y + 1.25, ALTAR_TOP.z), Vector3.create(7.6, 2.5, 7.6), () => {
    if (current !== 'lobby' || travelling) return
    travelling = true
    loadArena()
  })
  // the exit arch: a slab across it, between its pillars
  zone(Vector3.create(EXIT_ARCH.x, EXIT_ARCH.y + 1.5, EXIT_ARCH.z), Vector3.create(4.6, 3, 1.2), () => {
    if (current === 'arena') goToLobby()
  })
  // fallen off: back to the lobby
  engine.addSystem((dt: number) => {
    // on the way: go once the arena's models are in
    if (travelling && arenaReady()) {
      travelling = false
      goToArena()
    }
    if (settle > 0) {
      settle -= dt
      return
    }
    // back in the lobby and landed: let the arena go
    if (current === 'lobby' && !travelling && arenaLoaded()) unloadArena()
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    if (pos !== undefined && pos.y < FALL_Y[current]) goToLobby()
  })
}
