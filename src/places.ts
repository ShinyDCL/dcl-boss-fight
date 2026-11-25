import {
  ColliderLayer,
  engine,
  Entity,
  Name,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

/**
 * The two places and the ways between them. The lobby (a floating plaza) and the arena (a keyboard dance floor, 16 m
 * right under it) share the scene but are never shown together: the composite starts the arena's entities hidden, and this
 * shows the place the player is in, by entity name prefix (lobby: / arena:, asset_pipeline/scene.py).
 *
 * - stepping onto the altar's top step takes the player to the arena's south rim, facing the floor
 * - walking through the backstage's exit arch (south of the arena) brings them back to the lobby's spawn
 * - falling off either place (4 m below its floor) also brings them back to the lobby
 *
 * Keep the numbers in step with asset_pipeline/scene.py and models/lobby.py / arena.py.
 */
type Place = 'lobby' | 'arena'

const LOBBY = Vector3.create(96, 24, 96)
const ARENA = Vector3.create(96, 8, 96)

// the lobby: the altar's top step (ALTAR_Z 20 north of the centre, DAIS_TOP 0.75 up, radius 5.6), the spawn
const ALTAR_TOP = Vector3.create(LOBBY.x, LOBBY.y + 0.75, LOBBY.z + 20)
const LOBBY_SPAWN = Vector3.create(LOBBY.x, LOBBY.y + 0.4, LOBBY.z - 14.5)

// the arena: arrival on the keys just inside the south rim; the exit arch in the backstage, south of the floor
// (the floor's half depth 28.8, the backstage 12 m past its edge, its arch 4.25 m from its centre towards the floor)
const ARENA_ARRIVAL = Vector3.create(ARENA.x, ARENA.y + 0.2, ARENA.z - 24)
const EXIT_ARCH = Vector3.create(ARENA.x, ARENA.y, ARENA.z - 28.8 - 12 + 4.25)
// fallen off: below the floor of the place the player is in. Each place's colliders stay when it is hidden, so a
// player falling off the lobby would land on the hidden arena's keys under it: from the lobby, 4 m down is enough.
const FALL_Y: Record<Place, number> = { lobby: LOBBY.y - 4, arena: ARENA.y - 4 }

let current: Place = 'lobby'
let settle = 0 // seconds left before the fall check looks again (a teleport is landing)

/** Show one place's entities, hide the other's. */
function show(place: Place) {
  current = place
  for (const [entity, name] of engine.getEntitiesWith(Name)) {
    const prefix = name.value.split(':')[0]
    if (prefix !== 'lobby' && prefix !== 'arena') continue
    VisibilityComponent.createOrReplace(entity, { visible: prefix === place })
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
    if (current === 'lobby') goToArena()
  })
  // the exit arch: a slab across it, between its pillars
  zone(Vector3.create(EXIT_ARCH.x, EXIT_ARCH.y + 1.5, EXIT_ARCH.z), Vector3.create(4.6, 3, 1.2), () => {
    if (current === 'arena') goToLobby()
  })
  // fallen off: back to the lobby
  engine.addSystem((dt: number) => {
    if (settle > 0) {
      settle -= dt
      return
    }
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    if (pos !== undefined && pos.y < FALL_Y[current]) goToLobby()
  })
}
