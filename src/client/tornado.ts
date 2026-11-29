import {
  AvatarLocomotionSettings, engine, Entity, GltfContainer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace, Transform, Tween, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { ARENA } from '../shared/layout'
import { Tornadoes as TornadoesC } from '../shared/schemas'
import { TORNADO, Tornadoes, tornadoAt, tornadoRadius, tornadoSize } from '../shared/tornado'
import { arenaLoaded, onArenaLoad, onArenaUnload } from './arena'
import { currentPlace } from './places'
import { serverNow } from './state'

/**
 * The boss's tornadoes as every client draws them (shared/tornado.ts; the server says when: server/attacks.ts): each
 * bright white and cyan brush strokes winding round a see-through deep blue column of wind (Arena_Tornado: one
 * model), turning (the strokes seem to climb), cyan and white glitter streaming up off it, rising out of the floor,
 * wandering over it standing straight, and sinking back. The local player in one is slowed right down (their run,
 * jog and walk, and their jumps: AvatarLocomotionSettings) until they are out of it, and shows it: a cloud of white,
 * very light blue smoke round them, staying with them as they wade on.
 */

const MODEL = 'assets/scene/models/Arena_Tornado.glb'
const GLITTER = 'assets/scene/models/textures/p_glitter.png'
const SMOKE = 'assets/scene/models/textures/p_smoke_cloud.png'
const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
/** how fast it turns (degrees a second; the way the strokes seem to climb) */
const TURN = -90
/** the smoke round a slowed player: its middle this high over their feet */
const SMOKE_Y = 0.7
/** the client's own speeds (AvatarLocomotionSettings' defaults), slowed by TORNADO.slow; jumps by TORNADO.jump */
const SPEEDS = { walkSpeed: 1.5, jogSpeed: 8, runSpeed: 10, glidingSpeed: 6 }
const JUMPS = { jumpHeight: 1, runJumpHeight: 1.5, doubleJumpHeight: 2 }
/** still slowed this long after stepping out (no flicker at its edge) */
const LINGER_MS = 250

type Rig = { root: Entity; model: Entity; up: boolean }
let rigs: Rig[] = []
let smoke: Entity | null = null
let slowed = false
let inAt = 0

function makeRig(): Rig {
  const root = engine.addEntity()
  Transform.create(root, { position: AWAY, scale: Vector3.Zero() })
  VisibilityComponent.create(root, { visible: false, propagateToChildren: true })
  const model = engine.addEntity()
  Transform.create(model, { parent: root })
  GltfContainer.create(model, { src: MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  // the glitter streaming up off it (left behind as it moves on)
  ParticleSystem.create(root, {
    active: false, loop: true, rate: 16, lifetime: 2.4, maxParticles: 45, gravity: -0.4,
    initialSize: { start: 0.3, end: 0.6 }, sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: 4, end: 7.5 },
    initialColor: { start: Color4.White(), end: Color4.create(0.45, 0.93, 1, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: GLITTER }, blendMode: PBParticleSystem_BlendMode.PSB_ADD, billboard: true,
    shape: ParticleSystem.Shape.Cone({ radius: 2.6, angle: 28 }),
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 160)
  })
  return { root, model, up: false }
}

/** Show or hide a tornado: turning only while it is shown. */
function show(r: Rig, on: boolean) {
  if (r.up === on) return
  r.up = on
  VisibilityComponent.createOrReplace(r.root, { visible: on, propagateToChildren: true })
  ParticleSystem.getMutable(r.root).active = on
  if (on) {
    Tween.setRotateContinuous(r.model, Quaternion.fromEulerDegrees(0, 90, 0), TURN)
  } else {
    Tween.deleteFrom(r.model)
    Transform.getMutable(r.root).position = AWAY
  }
}

/** The smoke round a slowed player: soft white, very light blue clouds puffing round them, moving with them (the
 * bombs' smoke cloud, src/client/attackFx.ts, in the tornadoes' palest blue). */
function makeSmoke() {
  smoke = engine.addEntity()
  Transform.create(smoke, { position: AWAY })
  ParticleSystem.create(smoke, {
    active: false, loop: true, rate: 4, lifetime: 1.4, maxParticles: 7, gravity: 0,
    initialSize: { start: 1.6, end: 2.4 }, sizeOverTime: { start: 0.7, end: 1.4 },
    initialVelocitySpeed: { start: 0.1, end: 0.4 },
    initialColor: { start: Color4.create(0.95, 0.99, 1, 0.6), end: Color4.create(0.82, 0.95, 1, 0.55) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: SMOKE }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.5 }),
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_LOCAL
  })
}

/** Slow the local player down, or give them their own speeds back; the smoke round them while they are slowed. */
function slow(on: boolean) {
  if (slowed === on) return
  slowed = on
  if (smoke) {
    ParticleSystem.getMutable(smoke).active = on
    if (!on) Transform.getMutable(smoke).position = AWAY
  }
  if (!on) {
    AvatarLocomotionSettings.deleteFrom(engine.PlayerEntity)
    return
  }
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, {
    walkSpeed: SPEEDS.walkSpeed * TORNADO.slow,
    jogSpeed: SPEEDS.jogSpeed * TORNADO.slow,
    runSpeed: SPEEDS.runSpeed * TORNADO.slow,
    glidingSpeed: SPEEDS.glidingSpeed * TORNADO.slow,
    jumpHeight: JUMPS.jumpHeight * TORNADO.jump,
    runJumpHeight: JUMPS.runJumpHeight * TORNADO.jump,
    doubleJumpHeight: JUMPS.doubleJumpHeight * TORNADO.jump
  })
}

function current(): Tornadoes | null {
  for (const [, w] of engine.getEntitiesWith(TornadoesC)) return w
  return null
}

export function setupTornado() {
  // (made with the arena: its models load on the way there, not in the lobby)
  onArenaLoad(() => {
    rigs = []
    for (let i = 0; i < Math.max(...TORNADO.count); i++) rigs.push(makeRig())
    makeSmoke()
  })
  onArenaUnload(() => {
    slow(false)
    for (const r of rigs) engine.removeEntityWithChildren(r.root)
    rigs = []
    if (smoke) engine.removeEntity(smoke)
    smoke = null
  })
  engine.addSystem(function tornadoSystem() {
    const on = arenaLoaded() && currentPlace() === 'arena'
    const w = on ? current() : null
    const now = serverNow()
    const size = w ? tornadoSize(w, now) : 0
    const me = Transform.getOrNull(engine.PlayerEntity)?.position
    let inside = false
    for (let k = 0; k < rigs.length; k++) {
      const r = rigs[k]
      if (!w || size <= 0 || k >= w.n) {
        show(r, false)
        continue
      }
      const p = tornadoAt(w, k, now - w.at)
      show(r, true)
      Transform.createOrReplace(r.root, {
        position: Vector3.create(p.x, ARENA.y, p.z),
        scale: Vector3.create(size, size, size)
      })
      if (me && size > 0.5) {
        const feet = me.y - ARENA.y
        // inside its inner sheet at the player's knees (as big as it has grown)
        const near = Math.hypot(me.x - p.x, me.z - p.z) < tornadoRadius((feet + TORNADO.knees) / size) * size
        if (near && feet > -0.5 && feet < TORNADO.h * size) inside = true
      }
    }
    if (inside) inAt = Date.now()
    slow(on && (inside || (slowed && Date.now() - inAt < LINGER_MS)))
    // the smoke round the slowed player
    if (slowed && me && smoke) Transform.getMutable(smoke).position = Vector3.create(me.x, me.y + SMOKE_Y, me.z)
  })
}
