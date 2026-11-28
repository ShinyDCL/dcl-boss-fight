import { engine, InputModifier, Physics, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { Atk, HEARTS, hitAt } from '../shared/attacks'
import { ARENA, RESPAWN } from '../shared/layout'
import { room } from '../shared/messages'
import { Member, isCombat } from '../shared/schemas'
import { state as hud } from '../ui/Hearts'
import { state as screen } from '../ui/Screen'
import { attackNow } from './attackFx'
import { dropping } from './drop'
import { safeSpot } from './floor'
import { floatText } from './fx'
import { currentPlace } from './places'
import { bossPose, inParty, local, partyPhase, serverNow } from './state'

/**
 * The local player's hearts (shared/attacks.ts HEARTS; the server keeps the count: Member.hearts). This client tests
 * its own player against the boss's attack every frame (shared/attacks.ts hitAt; the horde's touches: horde.ts, falls:
 * places.ts): hit, the player is pushed away from it (and up, by a slam; not by a glitter star, which only stings), a red frame flashes round the screen and the
 * server is told, which takes a heart; none for a moment after. Out of hearts, they wait on the respawn cloud off the
 * floor's south edge (arena:Respawn), unable to move (they can still look round), the screen veiled grey and a panel
 * counting down (src/ui/Hearts.tsx); then they are back on the floor with all three.
 */

/** where a player waits out: on the respawn cloud (put back there if they are ever off it) */
const CLOUD = Vector3.create(RESPAWN.at.x, RESPAWN.at.y + 0.3, RESPAWN.at.z)
/** where they come back: on the floor just in from its south edge (the safe tile nearest) */
const BACK = Vector3.create(ARENA.x, ARENA.y, ARENA.z - 22)
/** the red frame's strength as they are hit, and how long it takes to fade (ms); the grey veil's and its frame's
 * strength while they are out, and how fast they come and go (per second) */
const HURT = { a: 0.85, ms: 650 }
const GREY = { a: 0.38, frame: 0.7, rate: 4 }

let lastHitAt = 0
let wasOut = false
/** whether this froze the player (and so lets them go) */
let frozen = false
let sentAt = 0
let grey = 0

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
 * how hard it throws them up (0..1; null: no push): pushed, the red frame, and the server told. Not again for a
 * moment.
 */
export function takeHit(src: number, id: number, from: { x: number; z: number; up: number } | null) {
  const now = Date.now()
  if (!inFight() || amOut() || now - lastHitAt < HEARTS.safeMs) return
  lastHitAt = now
  void room.send('hurt', { src, id })
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!p) return
  floatText(Vector3.create(p.x, p.y + 2.6, p.z), '-1', Color4.create(1, 0.3, 0.45, 1), 5)
  if (!from) return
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

/** The red frame fading after a hit, the grey veil while out. */
function washes(dt: number, out: boolean) {
  const k = Math.max(0, 1 - (Date.now() - lastHitAt) / HURT.ms)
  const a = Math.round(HURT.a * k * k * 40) / 40
  if (screen.hurt.a !== a) screen.hurt = { ...screen.hurt, a }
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
    // out: onto the respawn cloud (again if they are ever off it); back in: onto the floor, facing the panda
    if (out && (!wasOut || (p && Vector3.distance(p, CLOUD) > RESPAWN.r + 1.5 && Date.now() - sentAt > 1500))) {
      sentAt = Date.now()
      void movePlayerTo({ newRelativePosition: CLOUD, cameraTarget: face(), avatarTarget: face() })
    }
    // (also when the fight ends while they wait: the victory is watched from the floor)
    if (!out && wasOut && currentPlace() === 'arena') {
      const to = safeSpot(BACK.x, BACK.z)
      void movePlayerTo({ newRelativePosition: to, cameraTarget: face(), avatarTarget: face() })
    }
    wasOut = out
    if (!fight || out) return
    const n = attackNow()
    if (!n || !p) return
    const hit = hitAt(n.attack, n.t, p)
    if (hit) takeHit(0, n.attack.id, n.attack.kind === Atk.GLITTER ? null : hit)
  })
}
