import {
  engine, Entity, GltfContainer, InputAction, inputSystem, MeshRenderer, PointerEventType, PointerLock,
  PrimaryPointerInfo, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { SKILLS } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { room } from '../../shared/messages'
import { state as bar } from '../../ui/SkillBar'
import { amOut, inFight } from './health'
import { floatText } from './floatText'
import { currentPlace } from '../world/places'
import { AIM, FX, UV, popIn, skillFx } from './skillFx'
import { boss, bossPose, local } from '../sync'
import { MODELS, glowMaterial } from '../util'

/**
 * The players' skills (shared/fight.ts SKILLS), each on its number key: press it and a warm white circle lies on
 * the floor where you look (up to its range from you), in a see-through warm white wall of light (Arena_WallAim);
 * click to cast it there (the circle and its wall stay there till it lands). Its key again, F or a right-click (which
 * frees the cursor) put it away; another skill's key aims that one instead. It lands with its effects (src/client/player/skillFx.ts) - the server decides what it hit, shown to whoever cast it; other
 * players' skills show the same way. The Shield is not aimed: its key puts it up at once (src/client/player/shields.ts).
 * Their slots at the bottom of the screen (src/ui/SkillBar.tsx: their icons) show them cooling down.
 */

const WALL = MODELS + 'Arena_WallAim.glb'
/** the wall of light's height round the aiming circle */
const WALL_H = 0.9
const FLOOR = ARENA.y + 0.07
/** the slots' outline when not aimed: the navy ink of the game's stickers */
const INK = { r: 0.14, g: 0.08, b: 0.32, a: 1 }
const KEYS = [InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6]
/** the icon's height inside its slot's frame (the cooldown mask covers this much at most) */
const SLOT_PX = 90
/** the damage a skill did, floating up, in its colour (by kind: pink, blue, green) */
const DAMAGE_COLORS = [Color4.create(1, 0.15, 0.45, 1), Color4.create(0.15, 0.65, 1, 1), Color4.create(0.2, 1, 0.3, 1)]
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
let aimedAt = 0
const cooldown = SKILLS.map(() => 0)
let aimCircle: Entity | null = null
let aimWall: Entity | null = null
/** whether the marker (the circle and its wall) shows, and till when it stays where a skill was cast (it lands
 * then) */
let markerShown = false
let castUntil = 0
const target = Vector3.create(ARENA.x, FLOOR, ARENA.z)

/** The aiming circle: made up front, hidden, so its picture has loaded by the time it shows (a fresh one would show as
 * a blank white square for its first moments). Hidden, not moved out of the scene's bounds (its wall, moved there,
 * sometimes stayed gone). */
function makeCircle() {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(ARENA.x, FLOOR, ARENA.z), rotation: Quaternion.fromEulerDegrees(90, 0, 0) })
  VisibilityComponent.create(e, { visible: false })
  MeshRenderer.setPlane(e, UV.target)
  glowMaterial(e, FX.file, AIM, 0.6)
  return e
}

/** The aiming circle's wall of light (radius 1, 1 m tall: scaled to the circle), made up front and hidden like the
 * circle. */
function makeWall() {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(ARENA.x, ARENA.y + 0.02, ARENA.z) })
  GltfContainer.create(e, { src: WALL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  VisibilityComponent.create(e, { visible: false })
  return e
}

function showMarker(on: boolean) {
  if (!aimCircle || !aimWall || markerShown === on) return
  markerShown = on
  VisibilityComponent.createOrReplace(aimCircle, { visible: on })
  VisibilityComponent.createOrReplace(aimWall, { visible: on })
}

function showCircle(kind: number, x: number, z: number) {
  if (!aimCircle || !aimWall) return
  const t = Transform.getMutable(aimCircle)
  t.position = Vector3.create(x, FLOOR, z)
  const r = SKILLS[kind].radius * popIn(Date.now() - aimedAt)
  t.scale = Vector3.create(r * 2, r * 2, 1)
  const w = Transform.getMutable(aimWall)
  w.position = Vector3.create(x, ARENA.y + 0.02, z)
  w.scale = Vector3.create(r, WALL_H, r)
  showMarker(true)
}

/** Where the circle goes: where the view's middle meets the floor, no further from the player than the range. */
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

function canCast() {
  if (!inFight() || amOut()) return false
  const pl = PointerLock.getOrNull(engine.CameraEntity)
  return !pl || pl.isPointerLocked
}

function stopAiming() {
  aiming = -1
  if (Date.now() >= castUntil) showMarker(false)
}

function cast(kind: number) {
  castUntil = Date.now() + SKILLS[kind].delayMs
  stopAiming()
  cooldown[kind] = SKILLS[kind].cooldownMs / 1000
  skillFx(kind, target.x, target.z)
  void room.send('skill', { kind, x: target.x, z: target.z })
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
    if (d.kills > 0) floatText(Vector3.create(d.x, ARENA.y + 2.5, d.z), d.kills + ' DOWN', Color4.create(1, 0.88, 0.3, 1), 5)
    if (d.hit === 2) floatText(up, boss()?.immune ? 'IMMUNE' : 'SHIELDED', Color4.create(0.75, 0.6, 1, 1), 4)
    else if (d.dmg > 0) floatText(up, String(d.dmg), DAMAGE_COLORS[d.kind] ?? DAMAGE_COLORS[0], 12)
  })
}

/** The slots: a mask over the icon sliding down while it cools (the seconds left on it), the frame warm white while
 * aimed. */
function drawBar() {
  bar.hidden = !inFight() || amOut()
  const frame = (k: number) => {
    if (aiming !== k) return INK
    return { r: AIM.r, g: AIM.g, b: AIM.b, a: 1 }
  }
  const shade = (k: number) => Math.round(SLOT_PX * cooldown[k] / (SKILLS[k].cooldownMs / 1000))
  const secs = (k: number) => (cooldown[k] > 0 ? String(Math.ceil(cooldown[k])) : '')
  bar.shade1 = shade(0)
  bar.cooldown1 = secs(0)
  bar.shade2 = shade(1)
  bar.cooldown2 = secs(1)
  bar.shade3 = shade(2)
  bar.cooldown3 = secs(2)
  bar.shade4 = shade(3)
  bar.cooldown4 = secs(3)
  const f1 = frame(0)
  const f2 = frame(1)
  const f3 = frame(2)
  if (bar.frame1.r !== f1.r || bar.frame1.b !== f1.b) bar.frame1 = f1
  if (bar.frame2.r !== f2.r || bar.frame2.b !== f2.b) bar.frame2 = f2
  if (bar.frame3.r !== f3.r || bar.frame3.b !== f3.b) bar.frame3 = f3
}

export function setupSkills() {
  aimCircle = makeCircle()
  aimWall = makeWall()
  listen()
  engine.addSystem(function skillsSystem(dt: number) {
    for (let k = 0; k < cooldown.length; k++) cooldown[k] = Math.max(0, cooldown[k] - dt)
    drawBar()
    // the marker of a cast skill goes as it lands
    if (aiming < 0 && markerShown && Date.now() >= castUntil) showMarker(false)
    if (!canCast()) {
      if (aiming >= 0) stopAiming()
      return
    }
    for (let k = 0; k < SKILLS.length; k++) {
      if (!inputSystem.isTriggered(KEYS[k], PointerEventType.PET_DOWN)) continue
      if (aiming === k) stopAiming()
      else if (cooldown[k] > 0) continue
      else if (SKILLS[k].shieldMs) raiseShield(k)
      else {
        aiming = k
        aimedAt = Date.now()
      }
    }
    if (aiming >= 0 && inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) stopAiming()
    if (aiming < 0) return
    const p = aimPoint(SKILLS[aiming].range)
    if (!p) return
    target.x = p.x
    target.z = p.z
    showCircle(aiming, p.x, p.z)
    if (inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) cast(aiming)
  })
}
