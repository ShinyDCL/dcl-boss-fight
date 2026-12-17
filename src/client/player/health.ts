import { engine, InputModifier, Physics, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { Atk, HP, damageOf, hitAt, pushHit } from '../../shared/attacks'
import { ARENA, RESPAWN } from '../../shared/layout'
import { room } from '../../shared/messages'
import { Horde, isCombat } from '../../shared/schemas'
import { state as hud } from '../../ui/Health'
import { state as screen } from '../../ui/Screen'
import { MOTION, Shown, alpha, lerpPx } from '../../ui/motion'
import { fillOf } from '../../ui/palette'
import { attackNow, pushFx } from '../boss/attackFx'
import { bossShownAt } from '../boss/boss'
import { dropping } from './drop'
import { safeSpotAway } from '../floor/floor'
import { currentPlace } from '../world/places'
import { bossPose, inParty, myMember, ofShownRaid, partyPhase, serverNow } from '../sync'

/**
 * The local player's health (shared/attacks.ts HP; the server keeps it: Member.hp). This client tests its own player
 * against the boss's attack every frame (shared/attacks.ts hitAt; the horde's touches: horde.ts, falls: places.ts):
 * hit (unless behind their shield: src/client/player/shields.ts; a fall gets through it), the player is pushed away from it
 * (and up, by a slam; not by a glitter star or a wall, which only sting; not by the hit that knocks them out either,
 * so they arrive on the respawn cloud standing still) and the server is told,
 * which takes what that hit takes (shared/attacks.ts damageOf). As it does a red frame flashes round the screen and
 * what was taken ("-25") pops up over the health bar. Not hurt again for a moment after. With no health left, or
 * fallen through the floor (sent there at once, not waiting for the server), they wait on the respawn cloud off the
 * floor's south edge (arena:Respawn), unable to move (they can still look round), the screen veiled grey and a panel
 * counting down (src/ui/Health.tsx); then they are back on the floor with all their health, on a spot clear of the
 * horde and the panda, and safe for a moment.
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
/** what was taken: how long it shows (ms), how far it rises (UI px) from just over the health bar */
const LOST = { ms: 900, rise: 50, over: 40 }
/** after telling the server of a fall they count as out this long, until its answer comes (ms) */
const FELL_MS = 2000

let lastHitAt = 0
let wasOut = false
/** whether this froze the player (and so lets them go) */
let frozen = false
let sentAt = 0
let grey = 0
/** the health the server last gave, and when it last took some */
let shownHp = -1
let lostAt = 0
/** when this client last told the server of a fall */
let fellAt = 0
/** KNOCKED OUT's coming and going (the HUD's one motion: src/ui/motion.ts) */
const outIn = new Shown()

/** Whether the local player is sitting out (knocked out, or just fallen through the floor). */
export function amOut() {
  const m = myMember()
  return !!m && (m.outUntil > serverNow() || Date.now() - fellAt < FELL_MS)
}

/** Whether the local player is in the fight (in the arena, in the party, the fight on, the way in over). */
export function inFight() {
  return currentPlace() === 'arena' && inParty() && isCombat(partyPhase()) && !dropping()
}

/**
 * The boss hurt the local player (src: 0 its attack `id` of `kind`, 1 a fall, 2 keycap `id` of its horde, 3 its push), from
 * (x, z), `up` how hard it throws them up (0..1; null: no push): pushed and the server told. Not again for a moment
 * (a fall counts anyway). Whether it was told.
 */
export function takeHit(src: number, id: number, from: { x: number; z: number; up: number } | null, kind = 0) {
  const now = Date.now()
  if (!inFight() || amOut()) return false
  if (src !== 1 && (now - lastHitAt < HP.safeMs || (myMember()?.shieldUntil ?? 0) > serverNow())) return false
  lastHitAt = now
  if (src === 1) fellAt = now
  void room.send('hurt', { src, id })
  const m = myMember()
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  // (the hit that knocks them out pushes nobody: they are sent to the cloud next)
  if (!from || !p || (m && m.hp <= damageOf(src, kind))) return true
  const dx = p.x - from.x
  const dz = p.z - from.z
  const l = Math.hypot(dx, dz) || 1
  const dir = Vector3.normalize(Vector3.create(dx / l, 0.45 + from.up, dz / l))
  Physics.applyImpulseToPlayer(dir, 12 + 14 * from.up)
  return true
}

function face() {
  const b = bossPose()
  return Vector3.create(b.x, ARENA.y + 3, b.z)
}

/** Where to come back: clear of the horde's keycaps still up and of the panda. */
function backSpot() {
  const avoid: { x: number; z: number }[] = [bossPose()]
  const h = ofShownRaid(engine.getEntitiesWith(Horde))
  if (h?.active) for (let i = 0; i < h.xs.length; i++) if (h.alive[i]) avoid.push({ x: h.xs[i], z: h.zs[i] })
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

/** The red frame and what was taken fading after a hit, the grey veil while out. */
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

export function setupHealth() {
  engine.addSystem(function healthSystem(dt: number) {
    const m = myMember()
    const fight = inFight()
    const now = serverNow()
    const out = fight && amOut()
    // health taken (the server's count went down): the red frame and what was taken
    if (m && fight && shownHp >= 0 && m.hp < shownHp) {
      lostAt = Date.now()
      hud.lostText = '-' + (shownHp - m.hp)
    }
    shownHp = m && fight ? m.hp : -1
    washes(dt, out)
    freeze(out)
    hud.hidden = !fight || !m
    outIn.step(out, dt)
    hud.outHidden = outIn.gone
    hud.outOpacity = alpha(outIn.k)
    hud.outShift = lerpPx(MOTION.drift, 0, outIn.k)
    if (!m) {
      wasOut = false
      return
    }
    hud.fill = fillOf(m.hp / HP.max)
    hud.hpText = m.hp + ' / ' + HP.max
    // (just fallen, before the server's answer: the whole time out)
    if (out) hud.outText = 'Back in ' + Math.max(1, Math.ceil((m.outUntil > now ? m.outUntil - now : HP.outMs) / 1000))
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    // out: onto the respawn cloud (again if they are ever off it, a fall too); back in: onto the floor, facing the
    // panda, safe for a moment (till the shield the server puts up round them shows)
    if (out && (!wasOut || (p && Vector3.distance(p, CLOUD) > RESPAWN.r + 1.5 && Date.now() - sentAt > 1500))) {
      sentAt = Date.now()
      void movePlayerTo({ newRelativePosition: CLOUD, cameraTarget: face(), avatarTarget: face() })
    }
    // (also when the fight ends while they wait: the victory is watched from the floor)
    if (!out && wasOut && currentPlace() === 'arena') {
      lastHitAt = Date.now() + HP.backSafeMs
      void movePlayerTo({ newRelativePosition: backSpot(), cameraTarget: face(), avatarTarget: face() })
    }
    wasOut = out
    if (!fight || out || !p) return
    // its push: too close to it (where it is shown), thrown away at once
    const n = attackNow()
    const push = n?.attack.kind === Atk.GLITCH ? null : pushHit(bossShownAt(), p)
    if (push && takeHit(3, 0, push)) pushFx(push.x, push.z)
    if (!n) return
    const hit = hitAt(n.attack, n.t, p)
    // (glitter stars and walls sting without a push; the disco balls and the slams throw)
    const kind = n.attack.kind
    if (hit) takeHit(0, n.attack.id, kind === Atk.GLITTER || kind === Atk.BARS ? null : hit, kind)
  })
}
