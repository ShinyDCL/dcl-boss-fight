import { engine, InputAction, inputSystem, PointerLock, PrimaryPointerInfo, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { getPlatform, isMobile } from '@dcl/sdk/platform'

import { SHOTS, traceShot } from '../shared/fight'
import { room } from '../shared/messages'
import { isCombat } from '../shared/schemas'
import { flashHeart } from './boss'
import { fireBolt, floatText, hitSparks } from './fx'
import { showAnnounce } from './fightHud'
import { currentPlace } from './places'
import { amps, boss, bossPose, inParty, local, partyPhase, serverNow } from './state'

/**
 * Shooting the boss: hold the pointer (click, or tap on mobile) to fire star shots along the camera's aim, every
 * SHOTS.cooldown seconds. The client draws its own shot at once (to where it guesses it lands) and sends the ray; the
 * server decides what it hit and answers with the damage, drawn as a number popping up. Other players' shots arrive
 * from the server to be drawn too. On desktop, shots fire only while the cursor is locked to the view (so a click
 * meant for the cursor does not shoot).
 */

let cooldown = 0
let mobile = false

function aimRay() {
  const cam = Transform.getOrNull(engine.CameraEntity)
  if (!cam) return null
  let d = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
  if (!d || Vector3.length(d) < 0.1) d = Vector3.rotate(Vector3.Forward(), cam.rotation)
  return { o: cam.position, d: Vector3.normalize(d) }
}

/** Where the shot leaves: the avatar's right hand, about. */
function handPoint() {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return Vector3.Zero()
  const right = Vector3.rotate(Vector3.Right(), pt.rotation)
  return Vector3.add(pt.position, Vector3.add(Vector3.create(0, 1.45, 0), Vector3.scale(right, 0.35)))
}

function canShoot() {
  if (currentPlace() !== 'arena' || !inParty() || !isCombat(partyPhase())) return false
  if (!mobile) {
    const pl = PointerLock.getOrNull(engine.CameraEntity)
    if (pl && !pl.isPointerLocked) return false
  }
  return true
}

function shoot() {
  const ray = aimRay()
  if (!ray) return
  cooldown = SHOTS.cooldown
  const b = boss()
  const a = amps()
  const hit = traceShot(ray.o, ray.d, !!b && b.dizzyUntil > serverNow(),
    a ? { active: a.active, hp: [...a.hp], pts: [...a.pts] } : null, bossPose())
  fireBolt(handPoint(), Vector3.add(ray.o, Vector3.scale(ray.d, hit ? hit.t : 60)))
  void room.send('shoot', { ox: ray.o.x, oy: ray.o.y, oz: ray.o.z, dx: ray.d.x, dy: ray.d.y, dz: ray.d.z })
}

function listen() {
  room.onMessage('bossHit', (d) => {
    const p = Vector3.create(d.x, d.y, d.z)
    if (d.kind === 3) {
      floatText(p, 'SHIELDED', Color4.create(0.75, 0.6, 1, 1), 3)
      hitSparks(p, Color4.create(0.7, 0.45, 1, 1), 6)
      return
    }
    const heart = d.kind === 1
    const color = d.kind === 2 ? Color4.create(0.8, 0.55, 1, 1) : heart ? Color4.create(1, 0.84, 0.3, 1) : Color4.White()
    if (d.dmg > 0) floatText(p, String(d.dmg), color, heart ? 6 : 4)
    hitSparks(p, heart ? Color4.create(1, 0.85, 0.35, 1) : Color4.create(0.5, 0.95, 1, 1), heart ? 18 : 10)
    if (heart) flashHeart()
  })
  room.onMessage('bolt', (d) => {
    if (d.from.toLowerCase() === local.address || currentPlace() !== 'arena') return
    fireBolt(Vector3.create(d.x0, d.y0, d.z0), Vector3.create(d.x1, d.y1, d.z1))
  })
  room.onMessage('announce', (d) => {
    if (inParty()) showAnnounce(d.text, d.sub, d.tone)
  })
}

export function setupShooting() {
  listen()
  engine.addSystem(function platformSystem() {
    if (getPlatform() === null) return
    engine.removeSystem(platformSystem)
    mobile = isMobile()
  })
  engine.addSystem(function shootingSystem(dt: number) {
    cooldown = Math.max(0, cooldown - dt)
    if (cooldown > 0 || !canShoot()) return
    if (inputSystem.isPressed(InputAction.IA_POINTER)) shoot()
  })
}
