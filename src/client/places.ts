import { engine, Entity, GltfContainer, Name, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { LAUNCH_PAD, ARENA, LOBBY, onLaunchPad, onLaunchPadTop } from '../shared/layout'
import { room } from '../shared/messages'
import { inArenaPhase } from '../shared/schemas'
import { arenaLoaded, arenaReady, loadArena, unloadArena } from './arena'
import { dropping, startDrop } from './drop'
import { safeSpot } from './floor'
import { amOut, takeHit } from './health'
import { inParty, isServerAlive, local, partyPhase, shownRaid } from './state'

/**
 * The two places and the ways between them. The lobby (a floating plaza) and the arena (a keyboard dance floor, 16 m
 * right under it) share the scene but are never shown together: the composite starts the arena's entities hidden, and
 * this shows the place the player is in, by entity name prefix (lobby: / arena:, asset_pipeline/scene.py).
 *
 * The server runs the party (server/server.ts); this follows it:
 * - stepping onto the launch pad's top step asks to join. The first to join starts a countdown; a queued player waits on
 *   the launch pad (stepping off it for a moment leaves the queue) while the arena loads (arena.ts)
 * - when the countdown runs out, everyone in the party drops into the arena: a flash, then a fall through the sky
 *   onto the floor (drop.ts); players joining during the fight drop straight in
 * - the LEAVE button on the party panel (src/client/partyPanel.tsx: leaveArena) leaves the party and returns to the
 *   lobby's spawn; when the fight ends the party is emptied, and everyone still in the arena returns too. Back in the
 *   lobby, the arena is unloaded again
 * - falling off a place (4 m below the lobby's floor, 7 m below the arena's): back onto the arena (in the party; in the
 *   fight, a fall through the collapsing keyboard or off its edge knocks them out instead, onto the respawn cloud:
 *   health.ts) or the lobby
 *
 * Keep the numbers in step with asset_pipeline/scene.py and models/lobby.py / arena_layout.py (shared/layout.ts).
 */
export type Place = 'lobby' | 'arena'

// the lobby: back at the foot of the piano path (as the spawn: scene.json spawnPoints), a party spread across it
const LOBBY_SPAWN = Vector3.create(LOBBY.x, LOBBY.y + 0.4, LOBBY.z - 7)
const SPAWN_SLOTS = 5
const SPAWN_GAP = 0.6

// the arena: arrival on the keys just inside the south rim (a party spread along it)
const ARENA_ARRIVAL = Vector3.create(ARENA.x, ARENA.y + 0.2, ARENA.z - 24)
const ARRIVAL_SLOTS = 7
const ARRIVAL_GAP = 1.6
// fallen off: below the floor of the place the player is in (from the lobby, 4 m down is enough: the arena under it
// may be loaded; from the arena, through the collapsing keyboard or off its edge, they fall a good while first: 7 m,
// just over the ground)
const FALL_Y: Record<Place, number> = { lobby: LOBBY.y - 4, arena: ARENA.y - 7 }

/** how often the way through the world is looked at (seconds) */
const CHECK = 0.25
/** a join or leave is asked again at most this often (ms) */
const RESEND_MS = 1500
/** after asking to leave, still listed in the party this long is taken as the server not having caught up (ms) */
const LEAVE_WAIT_MS = 4000
/** a queued player off the launch pad this long leaves the queue (seconds: just long enough not to count a stumble
 * at its edge) */
const OFF_PAD_S = 0.5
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

function goToArena(near?: Vector3) {
  show('arena')
  settle = 2
  const facing = Vector3.create(ARENA.x, ARENA.y + 1.5, ARENA.z)
  const to = near ? safeSpot(near.x, near.z) : arrival()
  void movePlayerTo({ newRelativePosition: to, cameraTarget: facing, avatarTarget: facing })
}

/** A spot at the foot of the piano path for this player, so a party comes back spread out rather than stacked. */
function lobbySpot() {
  let h = 0
  for (let i = 0; i < local.address.length; i++) h = (h * 31 + local.address.charCodeAt(i)) >>> 0
  const slot = (h % SPAWN_SLOTS) - (SPAWN_SLOTS - 1) / 2
  return Vector3.create(LOBBY_SPAWN.x + slot * SPAWN_GAP, LOBBY_SPAWN.y, LOBBY_SPAWN.z)
}

function goToLobby(to = lobbySpot()) {
  show('lobby')
  settle = 2
  const facing = Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top + 1.5, LAUNCH_PAD.z)
  void movePlayerTo({ newRelativePosition: to, cameraTarget: facing, avatarTarget: facing })
}

function send(msg: 'join' | 'leave') {
  if (msg === 'join') {
    joinSentAt = Date.now()
    void room.send('join', {})
  } else {
    leftAt = Date.now()
    void room.send('leave', {})
  }
}

/** Whether the local player has just asked to leave the party (the server has yet to drop them): its UI goes at once. */
export function leaving() {
  return leftAt > joinSentAt && Date.now() - leftAt < LEAVE_WAIT_MS
}

/** Out of the party and back to the lobby (the party panel's LEAVE button). */
export function leaveArena() {
  if (current !== 'arena') return
  if (inParty()) send('leave')
  goToLobby()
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
    // (not while every raid is busy: shared/schemas.ts RAIDS)
    const free = shownRaid() >= 0
    if (onLaunchPadTop(pos) && local.address && free && isServerAlive() && now - joinSentAt > RESEND_MS &&
      now - leftAt > RESEND_MS) {
      send('join')
    }
    // back in the lobby and out of the party: let the arena go
    if (arenaLoaded()) unloadArena()
    return
  }
  // just asked to leave: the server has not dropped us yet
  if (now - leftAt < LEAVE_WAIT_MS) return
  // in the party: the arena loads while the countdown runs
  preloadArena()
  if (inArenaPhase(phase)) {
    offPadFor = 0
    // the way in: a flash, then the fall into the arena (drop.ts)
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
      if (current === 'arena' && inParty()) {
        // in the fight a fall knocks them out (src/client/health.ts sends them to the respawn cloud, and puts them back
        // there if they fall off it); otherwise back onto the rim
        if (amOut() || takeHit(1, 0, null)) return
        goToArena(pos)
      }
      else if (current === 'lobby' && inParty()) goToLobby(Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top + 0.3, LAUNCH_PAD.z - 3))
      else goToLobby()
      return
    }
    if (current === 'lobby') inLobby(pos, Date.now())
    else inArena()
  })
}
