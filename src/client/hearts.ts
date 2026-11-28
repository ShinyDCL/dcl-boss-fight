import { engine, InputModifier, Physics, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { Atk, HEARTS, hitAt } from '../shared/attacks'
import { ARENA, RESPAWN } from '../shared/layout'
import { room } from '../shared/messages'
import { Horde, Member, isCombat } from '../shared/schemas'
import { state as hud } from '../ui/Hearts'
import { state as screen } from '../ui/Screen'
import { attackNow } from './attackFx'
import { dropping } from './drop'
import { safeSpotAway } from './floor'
import { currentPlace } from './places'
import { bossPose, inParty, local, partyPhase, serverNow } from './state'

/**
 * The local player's hearts (shared/attacks.ts HEARTS; the server keeps the count: Member.hearts). This client tests
 * its own player against the boss's attack every frame (shared/attacks.ts hitAt; the horde's touches: horde.ts, falls:
 * places.ts): hit, the player is pushed away from it (and up, by a slam; not by a glitter star or a wall, which only
 * sting; not by the hit that knocks them out either, so they arrive on the respawn cloud standing still) and the server
 * is told. As the server takes the heart a red frame flashes round the screen and a "-1" pops up over the hearts. None
 * again for a moment after. Out of hearts, they wait on the respawn cloud off the floor's south edge (arena:Respawn),
 * unable to move (they can still look round), the screen veiled grey and a panel counting down (src/ui/Hearts.tsx);
 * then they are back on the floor with all three, on a spot clear of the horde and the panda, and safe for a moment.
 */

/** where a player waits out: on the respawn cloud (put back there if they are ever off it) */
const CLOUD = Vector3.create(RESPAWN.at.x, RESPAWN.at.y + 0.3, RESPAWN.at.z)
/** where they come back: near the floor's south edge, on the nearest safe tile at least `clear` metres from every
 * keycap of the horde and from the panda */
const BACK = { x: ARENA.x, z: ARENA.z - 22, clear: 9 }
/** the red frame's strength as they are hit, and how long it takes to fade (ms); the grey veil's and its frame's
 * strength while they are out, and how fast they come and go (per second) */
const HURT = { a: 0.55, ms: 700 }
const GREY = { a: 0.38, frame: 0.7, rate: 4 }
/** the "-1": how long it shows (ms), how far it rises (UI px) from just over the hearts */
const LOST = { ms: 900, rise: 50, over: 56 }

let lastHitAt = 0
let wasOut = false
/** whether this froze the player (and so lets them go) */
let frozen = false
let sentAt = 0
let grey = 0
/** the hearts the server last gave, and when it last took one */
let shownHearts = -1
let lostAt = 0

function me() {
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.address === local.address) return m
  return null
}

/** Whether the local player is sitting out (no hearts left). */
export function amOut() {
  const m = me()
  return !!m && m.outUntil > serverNow()
}

function inFight() {
  return currentPlace() === 'arena' && inParty() && isCombat(partyPhase()) && !dropping()
}

/**
 * The boss hurt the local player (src: 0 its attack `id`, 1 a fall, 2 keycap `id` of its horde), from (x, z), `up`
 * how hard it throws them up (0..1; null: no push): pushed and the server told. Not again for a moment.
 */
export function takeHit(src: number, id: number, from: { x: number; z: number; up: number } | null) {
  const now = Date.now()
  if (!inFight() || amOut() || now - lastHitAt < HEARTS.safeMs) return
  lastHitAt = now
  void room.send('hurt', { src, id })
  const m = me()
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  // (the hit that knocks them out pushes nobody: they are sent to the cloud next)
  if (!from || !p || (m && m.hearts <= 1)) return
  const dx = p.x - from.x
  const dz = p.z - from.z
  const l = Math.hypot(dx, dz) || 1
  const dir = Vector3.normalize(Vector3.create(dx / l, 0.45 + from.up, dz / l))
  Physics.applyImpulseToPlayer(dir, 12 + 14 * from.up)
}

function face() {
  const b = bossPose()
  return Vector3.create(b.x, ARENA.y + 3, b.z)
}

/** Where to come back: clear of the horde's keycaps still up and of the panda. */
function backSpot() {
  const avoid: { x: number; z: number }[] = [bossPose()]
  for (const [, h] of engine.getEntitiesWith(Horde)) {
    if (!h.active) continue
    for (let i = 0; i < h.xs.length; i++) if (h.alive[i]) avoid.push({ x: h.xs[i], z: h.zs[i] })
  }
  return safeSpotAway(BACK.x, BACK.z, avoid, BACK.clear)
}

/** Unable to move (walking, running, jumping), or free again; only undoing its own freeze. */
function freeze(on: boolean) {
  if (on === frozen) return
  frozen = on
  if (on) {
    InputModifier.createOrReplace(engine.PlayerEntity, {
      mode: InputModifier.Mode.Standard({ disableWalk: true, disableJog: true, disableRun: true, disableJump: true })
    })
  } else if (InputModifier.has(engine.PlayerEntity)) InputModifier.deleteFrom(engine.PlayerEntity)
}

/** The red frame and the "-1" fading after a heart is lost, the grey veil while out. */
function washes(dt: number, out: boolean) {
  const now = Date.now()
  const k = Math.max(0, 1 - (now - lostAt) / HURT.ms)
  const a = Math.round(HURT.a * Math.sqrt(k) * 40) / 40
  if (screen.hurt.a !== a) screen.hurt = { ...screen.hurt, a }
  const u = Math.min(1, (now - lostAt) / LOST.ms)
  const la = Math.round((u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4) * 20) / 20
  if (hud.lostColor.a !== la) hud.lostColor = { ...hud.lostColor, a: la }
  hud.lostBottom = Math.round(hud.bottom + LOST.over + LOST.rise * (1 - (1 - u) * (1 - u)))
  const g = grey + ((out ? 1 : 0) - grey) * (1 - Math.exp(-dt * GREY.rate))
  grey = Math.abs(g - (out ? 1 : 0)) < 0.01 ? (out ? 1 : 0) : g
  const ga = Math.round(GREY.a * grey * 40) / 40
  if (screen.grey.a !== ga) {
    screen.grey = { ...screen.grey, a: ga }
    screen.greyFrame = { ...screen.greyFrame, a: Math.round(GREY.frame * grey * 40) / 40 }
  }
}

export function setupHearts() {
  engine.addSystem(function heartsSystem(dt: number) {
    const m = me()
    const fight = inFight()
    const now = serverNow()
    const out = fight && !!m && m.outUntil > now
    // a heart taken (the server's count went down): the red frame and the "-1"
    if (m && fight && shownHearts >= 0 && m.hearts < shownHearts) lostAt = Date.now()
    shownHearts = m && fight ? m.hearts : -1
    washes(dt, out)
    freeze(out)
    hud.hidden = !fight || !m
    hud.outHidden = !out
    if (!m) {
      wasOut = false
      return
    }
    hud.full1 = m.hearts >= 1
    hud.full2 = m.hearts >= 2
    hud.full3 = m.hearts >= 3
    if (out) hud.outText = 'Back in ' + Math.max(1, Math.ceil((m.outUntil - now) / 1000))
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    // out: onto the respawn cloud (again if they are ever off it, a fall too); back in: onto the floor, facing the
    // panda, safe for a moment (as on the server)
    if (out && (!wasOut || (p && Vector3.distance(p, CLOUD) > RESPAWN.r + 1.5 && Date.now() - sentAt > 1500))) {
      sentAt = Date.now()
      void movePlayerTo({ newRelativePosition: CLOUD, cameraTarget: face(), avatarTarget: face() })
    }
    // (also when the fight ends while they wait: the victory is watched from the floor)
    if (!out && wasOut && currentPlace() === 'arena') {
      lastHitAt = Date.now() + HEARTS.backSafeMs
      void movePlayerTo({ newRelativePosition: backSpot(), cameraTarget: face(), avatarTarget: face() })
    }
    wasOut = out
    if (!fight || out) return
    const n = attackNow()
    if (!n || !p) return
    const hit = hitAt(n.attack, n.t, p)
    // (glitter stars and walls sting without a push; the disco balls and the slams throw)
    if (hit) takeHit(0, n.attack.id, n.attack.kind === Atk.GLITTER || n.attack.kind === Atk.BARS ? null : hit)
  })
}
