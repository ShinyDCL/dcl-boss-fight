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

import { LAUNCH_PAD, ARENA, LOBBY, onLaunchPad, onLaunchPadTop } from '../shared/layout'
import { room } from '../shared/messages'
import { inArenaPhase } from '../shared/schemas'
import { arenaLoaded, arenaReady, loadArena, unloadArena } from './arena'
import { dropping, startDrop } from './drop'
import { inParty, isServerAlive, local, partyPhase } from './state'

/**
 * The two places and the ways between them. The lobby (a floating plaza) and the arena (a keyboard dance floor, 16 m
 * right under it) share the scene but are never shown together: the composite starts the arena's entities hidden, and
 * this shows the place the player is in, by entity name prefix (lobby: / arena:, asset_pipeline/scene.py).
 *
 * The server runs the party (server/server.ts); this follows it:
 * - stepping onto the launch pad's top step asks to join. The first to join starts a countdown; a queued player waits on
 *   the launch pad (stepping off it for a moment leaves the queue) while the arena loads (arena.ts)
 * - when the countdown runs out, everyone in the party drops into the arena: a flash, then a fall down the drop
 *   tube onto the floor (drop.ts); players joining during the fight drop straight in
 * - walking through the backstage's exit arch (south of the arena) leaves the party and returns to the lobby's spawn;
 *   when the fight ends the party is emptied, and everyone still in the arena returns too. Back in the lobby, the
 *   arena is unloaded again
 * - falling off a place (4 m below its floor): back onto the arena (in the party) or the lobby
 *
 * Keep the numbers in step with asset_pipeline/scene.py and models/lobby.py / arena_layout.py (shared/layout.ts).
 */
export type Place = 'lobby' | 'arena'

const LOBBY_SPAWN = Vector3.create(LOBBY.x, LOBBY.y + 0.4, LOBBY.z - 14.5)

// the arena: arrival on the keys just inside the south rim (a party spread along it); the exit arch in the backstage,
// south of the floor (the floor's half depth 28.8, the backstage 12 m past its edge, its arch 4.25 m from its centre
// towards the floor)
const ARENA_ARRIVAL = Vector3.create(ARENA.x, ARENA.y + 0.2, ARENA.z - 24)
const ARRIVAL_SLOTS = 7
const ARRIVAL_GAP = 1.6
const EXIT_ARCH = Vector3.create(ARENA.x, ARENA.y, ARENA.z - 28.8 - 12 + 4.25)
// fallen off: below the floor of the place the player is in (from the lobby, 4 m down is enough: the arena under it
// may be loaded)
const FALL_Y: Record<Place, number> = { lobby: LOBBY.y - 4, arena: ARENA.y - 4 }

/** how often the way through the world is looked at (seconds) */
const CHECK = 0.25
/** a join or leave is asked again at most this often (ms) */
const RESEND_MS = 1500
/** after asking to leave, still listed in the party this long is taken as the server not having caught up (ms) */
const LEAVE_WAIT_MS = 4000
/** a queued player off the launch pad this long leaves the queue (seconds) */
const OFF_PAD_S = 2
/** a player in the arena but no longer in the party is sent back after this long (seconds; the party may be ending) */
const STRAY_S = 1.5

let current: Place = 'lobby'
let settle = 0 // seconds left before the place checks look again (a teleport is landing)
let acc = 0
let joinSentAt = 0
let leftAt = 0
let offPadFor = 0
let strayFor = 0

/** The place the local player is in. */
export function currentPlace(): Place {
  return current
}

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

/** Load the arena's models, out of sight and not solid while the player is still in the lobby. */
function preloadArena() {
  if (arenaLoaded()) return
  loadArena()
  show(current)
}

/** A spot on the arena's rim for this player, so a party arrives spread out rather than stacked. */
function arrival() {
  let h = 0
  for (let i = 0; i < local.address.length; i++) h = (h * 31 + local.address.charCodeAt(i)) >>> 0
  const slot = (h % ARRIVAL_SLOTS) - (ARRIVAL_SLOTS - 1) / 2
  return Vector3.create(ARENA_ARRIVAL.x + slot * ARRIVAL_GAP, ARENA_ARRIVAL.y, ARENA_ARRIVAL.z)
}

function goToArena() {
  show('arena')
  settle = 2
  const facing = Vector3.create(ARENA.x, ARENA.y + 1.5, ARENA.z)
  void movePlayerTo({ newRelativePosition: arrival(), cameraTarget: facing, avatarTarget: facing })
}

function goToLobby(to = LOBBY_SPAWN) {
  show('lobby')
  settle = 2
  const facing = Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top + 1.5, LAUNCH_PAD.z)
  void movePlayerTo({ newRelativePosition: to, cameraTarget: facing, avatarTarget: facing })
}

function send(msg: 'join' | 'leave') {
  if (msg === 'join') {
    joinSentAt = Date.now()
    void room.send('join', { name: local.name })
  } else {
    leftAt = Date.now()
    void room.send('leave', {})
  }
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

/**
 * The lobby: join from the launch pad's top step; queued, wait on the launch pad; once the party is in the arena, go
 * there.
 */
function inLobby(pos: Vector3, now: number) {
  const mine = inParty()
  const phase = partyPhase()
  if (!mine) {
    offPadFor = 0
    if (onLaunchPadTop(pos) && local.address && isServerAlive() && now - joinSentAt > RESEND_MS && now - leftAt > RESEND_MS) {
      send('join')
    }
    // back in the lobby and out of the party: let the arena go
    if (arenaLoaded()) unloadArena()
    return
  }
  // just asked to leave: the server has not dropped us yet
  if (now - leftAt < LEAVE_WAIT_MS) return
  // in the party: the arena loads while the countdown runs (a late joiner waits for it here)
  preloadArena()
  if (inArenaPhase(phase)) {
    offPadFor = 0
    // the way in: a flash, then the fall down the drop tube (drop.ts)
    if (arenaReady() && !dropping()) {
      startDrop(() => {
        show('arena')
        settle = 2
      })
    }
    return
  }
  // the countdown: step off the launch pad and you leave the queue
  offPadFor = onLaunchPad(pos) ? 0 : offPadFor + CHECK
  if (offPadFor > OFF_PAD_S) {
    offPadFor = 0
    send('leave')
  }
}

/** The arena: whoever is no longer in the party (it ended, or they left) goes back to the lobby. */
function inArena() {
  strayFor = inParty() ? 0 : strayFor + CHECK
  if (strayFor > STRAY_S) {
    strayFor = 0
    goToLobby()
  }
}

export function setupPlaces() {
  show('lobby')
  // the exit arch: a slab across it, between its pillars
  zone(Vector3.create(EXIT_ARCH.x, EXIT_ARCH.y + 1.5, EXIT_ARCH.z), Vector3.create(4.6, 3, 1.2), () => {
    if (current !== 'arena') return
    if (inParty()) send('leave')
    goToLobby()
  })
  engine.addSystem((dt: number) => {
    if (settle > 0) {
      settle -= dt
      return
    }
    acc += dt
    if (acc < CHECK) return
    acc = 0
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    if (pos === undefined) return
    // fallen off: back onto the arena's rim (in the party), back onto the launch pad (queued) or to the lobby's spawn
    if (pos.y < FALL_Y[current]) {
      if (current === 'arena' && inParty()) goToArena()
      else if (current === 'lobby' && inParty()) goToLobby(Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top + 0.3, LAUNCH_PAD.z - 3))
      else goToLobby()
      return
    }
    if (current === 'lobby') inLobby(pos, Date.now())
    else inArena()
  })
}
