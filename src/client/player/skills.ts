import {
  engine, Entity, GltfContainer, InputAction, inputSystem, PointerEventType, PointerLock, PrimaryPointerInfo,
  Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

import { SKILLS } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { room } from '../../shared/messages'
import { SLOT, state as bar } from '../../ui/SkillBar'
import { SLOT_AIM, SLOT_FRAME, SLOT_IDLE } from '../../ui/palette'
import { amOut, inFight } from './health'
import { floatText } from './floatText'
import { quickTarget } from './quickTarget'
import { currentPlace } from '../world/places'
import { popIn, skillFx } from './skillFx'
import { bossPose, local } from '../sync'
import { MODELS } from '../util'
import { onPhone } from '../device'

/**
 * The players' skills (shared/fight.ts SKILLS), each on its number key: press it and a warm white circle lies on
 * the floor where you look (up to its range from you), in a see-through warm white wall of light (both one
 * model: Arena_WallAim);
 * click to cast it there (the circle and its wall stay there till it lands). Its key again or a right-click put it
 * away (scenes get no right-click: it frees a locked cursor, as Esc does, and that is what puts it away; with the
 * cursor already free a right-click does nothing, the aim following the cursor); another skill's key aims that one
 * instead. It lands with its effects (src/client/player/skillFx.ts) - the server decides what it hit, shown to
 * whoever cast it; other players' skills show the same way. The Shield is not aimed: its key puts it up at once (src/client/player/shields.ts).
 * Their slots at the bottom of the screen (src/ui/SkillBar.tsx: their icons) show them cooling down; clicking one does
 * what its key does (that click casts nothing).
 * On a phone (no keys, no cursor to aim with) a tap on a slot casts it at once, on what needs hitting now
 * (src/client/player/quickTarget.ts: on the screen and near), with no circle (it would show only a moment before it
 * lands); with nothing to hit it is not cast, and why floats up over the player (TOO FAR, or NOT IN VIEW when what is
 * near is off the screen).
 */

const WALL = MODELS + 'Arena_WallAim.glb'
/** the wall of light's height round the aiming circle */
const WALL_H = 0.9
const FLOOR = ARENA.y + 0.07
const KEYS = [InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6]
/** what a skill did, floating up: the damage in its skill's colour (by kind: pink, blue, green) and IMMUNE when the
 * boss took none (shielded, or its horde out: bright cyan, apart from the arena's pinks) */
const DAMAGE_COLORS = [Color4.create(1, 0.22, 0.6, 1), Color4.create(0.15, 0.65, 1, 1), Color4.create(0.2, 1, 0.3, 1)]
const IMMUNE = Color4.create(0.3, 0.78, 1, 1)
/** why a tap on a phone cast nothing (white) */
const WHY = Color4.create(1, 1, 1, 1)
/** a hit on the panda shows this far out in front of it (m, on the side the player looks from) and this high over the
 * keys: at its chest, in view, not hidden behind it */
const ON_BOSS = { out: 4, y: 6 }

/** Where a hit on the panda shows for this player: out in front of it, towards their camera. */
function onBoss() {
  const b = bossPose()
  const cam = Transform.getOrNull(engine.CameraEntity)?.position
  const dx = cam ? cam.x - b.x : 0
  const dz = cam ? cam.z - b.z : -1
  const d = Math.hypot(dx, dz)
  // (no nearer than halfway to the camera)
  const out = d > 0 ? Math.min(ON_BOSS.out, d / 2) / d : 0
  return Vector3.create(b.x + dx * out, ARENA.y + ON_BOSS.y, b.z + dz * out)
}

/** the skill being aimed (SKILLS index), -1 none, and since when (its circle pops up) */
let aiming = -1
/** whether the cursor was locked last frame (freed while aiming, by a right-click or Esc: the aim put away) */
let wasLocked = false
let aimedAt = 0
const cooldown = SKILLS.map(() => 0)
let aimMark: Entity | null = null
/** whether the marker (the circle and its wall) shows, and till when it stays where a skill was cast (it lands
 * then) */
let markerShown = false
let castUntil = 0
/** the skill cast last and where (its circle there till it lands) */
const landing = { kind: 0, x: 0, z: 0 }
/** when a slot was last clicked: the same click, maybe also seen as a click on the world, must not cast what it
 * aimed */
let slotAt = 0
const SLOT_CLICK_MS = 250
const target = Vector3.create(ARENA.x, FLOOR, ARENA.z)

/** The aiming circle in its wall of light (one model: radius 1, 1 m tall, scaled to the circle), made up front, hidden,
 * so it has loaded by the time it shows. Hidden, not moved out of the scene's bounds (moved there, the wall sometimes
 * stayed gone). */
function makeMark() {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(ARENA.x, ARENA.y + 0.02, ARENA.z) })
  GltfContainer.create(e, { src: WALL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  VisibilityComponent.create(e, { visible: false })
  return e
}

function showMarker(on: boolean) {
  if (!aimMark || markerShown === on) return
  markerShown = on
  VisibilityComponent.createOrReplace(aimMark, { visible: on })
}

/** The marker for skill `kind` at (x, z), popping up from `from` (ms; 0: at its full size). */
function showCircle(kind: number, x: number, z: number, from = aimedAt) {
  if (!aimMark) return
  const r = SKILLS[kind].radius * popIn(Date.now() - from)
  const w = Transform.getMutable(aimMark)
  w.position = Vector3.create(x, ARENA.y + 0.02, z)
  w.scale = Vector3.create(r, WALL_H, r)
  showMarker(true)
}

/** Where the circle goes: where the pointer's ray meets the floor (the view's middle while the cursor is locked, else
 * where the cursor points), no further from the player than the range. */
function aimPoint(range: number) {
  const cam = Transform.getOrNull(engine.CameraEntity)
  const me = Transform.getOrNull(engine.PlayerEntity)
  if (!cam || !me) return null
  let d = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
  if (!d || Vector3.length(d) < 0.1) d = Vector3.rotate(Vector3.Forward(), cam.rotation)
  d = Vector3.normalize(d)
  let x: number
  let z: number
  if (d.y < -0.02) {
    const t = (ARENA.y - cam.position.y) / d.y
    x = cam.position.x + d.x * t
    z = cam.position.z + d.z * t
  } else {
    // looking level or up: as far as it reaches, straight ahead
    const l = Math.hypot(d.x, d.z) || 1
    x = me.position.x + (d.x / l) * range
    z = me.position.z + (d.z / l) * range
  }
  const dx = x - me.position.x
  const dz = z - me.position.z
  const dist = Math.hypot(dx, dz)
  if (dist > range) {
    x = me.position.x + (dx / dist) * range
    z = me.position.z + (dz / dist) * range
  }
  return { x, z }
}

/** (the cursor need not be locked: a free cursor aims where it points) */
function canCast() {
  return inFight() && !amOut()
}

function stopAiming() {
  aiming = -1
  if (Date.now() >= castUntil) showMarker(false)
  // (still landing: its circle where it was cast, at its full size; also when another skill was aimed meanwhile and
  // put away)
  else showCircle(landing.kind, landing.x, landing.z, 0)
}

/** how many aimed skills the local player has cast (the Shield, not aimed, aside): src/ui/drivers/guideHud.ts */
let casts = 0
export const castCount = () => casts
/** the skill being aimed (SKILLS index; -1 none): src/ui/drivers/guideHud.ts */
export const aimingSkill = () => aiming

/** Cast skill `kind` at the target (`circle`: its circle stays there till it lands; a phone's quick cast shows none). */
function cast(kind: number, circle = true) {
  casts++
  if (circle) {
    castUntil = Date.now() + SKILLS[kind].delayMs
    Object.assign(landing, { kind, x: target.x, z: target.z })
  }
  stopAiming()
  cooldown[kind] = SKILLS[kind].cooldownMs / 1000
  skillFx(kind, target.x, target.z)
  void room.send('skill', { kind, x: target.x, z: target.z })
}

/** On a phone: cast at once on what needs hitting now, or not at all with nothing to hit (and why). */
function quickCast(kind: number) {
  const me = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!me) return
  const t = quickTarget(SKILLS[kind], me)
  if (typeof t === 'string') {
    floatText(Vector3.create(me.x, me.y + 1.6, me.z), t === 'unseen' ? 'NOT IN VIEW' : 'TOO FAR', WHY)
    return
  }
  target.x = t.x
  target.z = t.z
  cast(kind, false)
}

/** The Shield: up at once round the player (the server puts it up; every client draws it: src/client/player/shields.ts). */
function raiseShield(kind: number) {
  stopAiming()
  cooldown[kind] = SKILLS[kind].cooldownMs / 1000
  const p = Transform.getOrNull(engine.PlayerEntity)?.position ?? target
  void room.send('skill', { kind, x: p.x, z: p.z })
}

function listen() {
  room.onMessage('skillCast', (d) => {
    if (d.from.toLowerCase() === local.address || currentPlace() !== 'arena' || !SKILLS[d.kind]) return
    skillFx(d.kind, d.x, d.z)
  })
  room.onMessage('skillLand', (d) => {
    // (its look plays on its own: skillFx; this is only what it did - nothing when it missed)
    if (currentPlace() !== 'arena') return
    // (in front of the panda when it was hit: not hidden behind it)
    const up = d.hit ? onBoss() : Vector3.create(d.x, ARENA.y + 4, d.z)
    if (d.kills > 0) floatText(Vector3.create(d.x, ARENA.y + 2.5, d.z), d.kills + ' DOWN', Color4.create(1, 0.88, 0.3, 1))
    if (d.hit === 2) floatText(up, 'IMMUNE', IMMUNE)
    // (a heart caught with the shielded panda: its damage where the skill landed, IMMUNE on the panda)
    const at = d.hit === 1 ? up : Vector3.create(d.x, ARENA.y + 4, d.z)
    if (d.dmg > 0) floatText(at, String(d.dmg), DAMAGE_COLORS[d.kind] ?? DAMAGE_COLORS[0])
  })
}

/** The slots: a mask over the icon sliding down while it cools (the seconds left on it), the frame deep pink while
 * aimed (src/ui/palette.ts SLOT_AIM). */
function drawBar() {
  bar.hidden = !inFight() || amOut()
  bar.slots.forEach((s, k) => {
    // (the cooldown mask covers what is inside the slot's frame at most)
    s.shade = Math.round(((SLOT - 2 * SLOT_FRAME) * cooldown[k]) / (SKILLS[k].cooldownMs / 1000))
    s.cooldown = cooldown[k] > 0 ? String(Math.ceil(cooldown[k])) : ''
    s.frame = aiming === k ? SLOT_AIM : SLOT_IDLE
  })
}

export function setupSkills() {
  aimMark = makeMark()
  listen()
  engine.addSystem(function skillsSystem(dt: number) {
    for (let k = 0; k < cooldown.length; k++) cooldown[k] = Math.max(0, cooldown[k] - dt)
    drawBar()
    // the marker of a cast skill goes as it lands
    if (aiming < 0 && markerShown && Date.now() >= castUntil) showMarker(false)
    // (a slot clicked: taken even when it can do nothing now, so it is not done later)
    const slot = bar.pressed
    bar.pressed = -1
    if (slot >= 0) slotAt = Date.now()
    const locked = PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked ?? false
    const freed = wasLocked && !locked
    wasLocked = locked
    if (!canCast()) {
      if (aiming >= 0) stopAiming()
      return
    }
    for (let k = 0; k < SKILLS.length; k++) {
      if (k !== slot && !inputSystem.isTriggered(KEYS[k], PointerEventType.PET_DOWN)) continue
      if (onPhone()) {
        if (cooldown[k] > 0) continue
        if (SKILLS[k].shieldMs) raiseShield(k)
        else quickCast(k)
        continue
      }
      if (aiming === k) stopAiming()
      else if (cooldown[k] > 0) continue
      else if (SKILLS[k].shieldMs) raiseShield(k)
      else {
        aiming = k
        aimedAt = Date.now()
      }
    }
    if (aiming >= 0 && freed) stopAiming()
    if (aiming < 0) return
    const p = aimPoint(SKILLS[aiming].range)
    if (!p) return
    target.x = p.x
    target.z = p.z
    showCircle(aiming, p.x, p.z)
    if (inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN) && Date.now() - slotAt > SLOT_CLICK_MS) {
      cast(aiming)
    }
  })
}
