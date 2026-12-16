import { engine, Entity, MainCamera, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

import { dropping } from './drop'
import { onPhone } from '../device'
import { currentPlace } from '../world/places'
import { inParty } from '../sync'

/**
 * On a phone, the fight is seen from a camera of its own: high behind the player and tilted down, always facing the
 * same way across the arena (north, towards the boss's side: the party lands south of it, src/client/player/drop.ts),
 * following them smoothly. It takes over once their way in has ended (the drop's cinematic has its own cameras) and
 * hands the view back as they leave the arena.
 */

/** how high over the player and how far behind them it is, and how far ahead of them it looks (m); how fast it
 * catches up with them (per second); how long it takes to blend from the player's own camera (s) */
const VIEW = { up: 11.7, back: 9, ahead: 3, follow: 6, blend: 0.6 }
/** always the same way: down at a point `ahead` of the player */
const ROTATION = Quaternion.fromLookAt(Vector3.create(0, VIEW.up, -VIEW.back), Vector3.create(0, 0, VIEW.ahead))

let cam: Entity | null = null
let on = false

const spot = (p: Vector3) => Vector3.create(p.x, p.y + VIEW.up, p.z - VIEW.back)

function makeCamera(p: Vector3) {
  const e = engine.addEntity()
  Transform.create(e, { position: spot(p), rotation: ROTATION })
  // (fov set: a camera without one takes on the last one's lens; phone apps from before December 2026 keep their own)
  VirtualCamera.create(e, { fov: 60, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(VIEW.blend) } })
  return e
}

export function setupPhoneCamera() {
  engine.addSystem(function phoneCameraSystem(dt: number) {
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (p && onPhone() && currentPlace() === 'arena' && inParty() && !dropping()) {
      if (!cam) cam = makeCamera(p)
      const t = Transform.getMutable(cam)
      if (!on) {
        t.position = spot(p)
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: cam })
        on = true
      } else t.position = Vector3.lerp(t.position, spot(p), 1 - Math.exp(-dt * VIEW.follow))
      return
    }
    if (!on) return
    on = false
    // (only our own: the drop's cinematic may have the view now)
    const mc = MainCamera.getMutableOrNull(engine.CameraEntity)
    if (mc && mc.virtualCameraEntity === cam) mc.virtualCameraEntity = undefined
  })
}
