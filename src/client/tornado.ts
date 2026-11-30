import {
  AvatarLocomotionSettings, Billboard, BillboardMode, engine, Entity, GltfContainer, Material,
  MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace,
  Transform, Tween, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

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
 * jog and walk, and their jumps: AvatarLocomotionSettings) until they are out of it, and shows it: a few blue
 * clouds of smoke standing round them, staying with them as they wade on.
 */

const MODEL = 'assets/scene/models/Arena_Tornado.glb'
const GLITTER = 'assets/scene/models/textures/p_glitter.png'
const SMOKE = 'assets/scene/models/textures/p_smoke_cloud.png'
const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
/** how fast it turns (degrees a second; the way the strokes seem to climb) */
const TURN = -150
/** the smoke round a slowed player: its middle this high over their position (their feet), about their hips; how
 * big it is all told (its clouds and their spread: PUFFS times this); how long it takes to fade in and out (ms), and
 * how big it is (of its full size) when faded right out */
const SMOKE_Y = 0.9
const SMOKE_SIZE = 0.8
const SMOKE_FADE = { ms: 350, small: 0.6 }
/** the client's own speeds (AvatarLocomotionSettings' defaults), slowed by TORNADO.slow; jumps by TORNADO.jump */
const SPEEDS = { walkSpeed: 1.5, jogSpeed: 8, runSpeed: 10, glidingSpeed: 6 }
const JUMPS = { jumpHeight: 1, runJumpHeight: 1.5, doubleJumpHeight: 2 }
/** still slowed this long after stepping out (no flicker at its edge) */
const LINGER_MS = 250

type Rig = { root: Entity; model: Entity; up: boolean }
let rigs: Rig[] = []
let smoke: Entity | null = null
let puffs: Entity[] = []
/** how far the smoke has faded in (0..1), and its opacity as last painted */
let smokeK = 0
let smokeAlpha = -1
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

/** The smoke round a slowed player: a few soft clouds standing round them from their feet to about their neck (sheets
 * of the bombs' smoke cloud, src/client/attackFx.ts, always facing the camera), tinted the tornadoes' blue and glowing
 * a little with it (over the smoke's own grey), moving with them; not particles, so it stays put round them. It fades
 * in as they are slowed (growing a little) and out again after. Each: where it stands from the smoke's middle (x, y
 * up, z) and how big. */
const PUFFS = [
  { x: 0, y: -0.1, z: 0, s: 1.8 }, { x: -0.45, y: 0.05, z: 0.2, s: 1.5 }, { x: 0.45, y: -0.05, z: -0.15, s: 1.6 },
  { x: 0.1, y: -0.45, z: 0.35, s: 1.4 }, { x: -0.2, y: 0.15, z: -0.3, s: 1.3 }
]
const SMOKE_BLUE = Color3.create(0.45, 0.75, 1)
/** its opacity faded right in */
const SMOKE_A = 0.6

function paintPuff(e: Entity, alpha: number) {
  const tex = Material.Texture.Common({ src: SMOKE })
  Material.setPbrMaterial(e, {
    texture: tex, emissiveTexture: tex, emissiveColor: SMOKE_BLUE, emissiveIntensity: 0.5 * alpha / SMOKE_A,
    albedoColor: Color4.create(SMOKE_BLUE.r, SMOKE_BLUE.g, SMOKE_BLUE.b, alpha),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
  })
}

function makeSmoke() {
  smoke = engine.addEntity()
  Transform.create(smoke, { position: AWAY })
  VisibilityComponent.create(smoke, { visible: false, propagateToChildren: true })
  smokeK = 0
  smokeAlpha = -1
  puffs = []
  for (const p of PUFFS) {
    const e = engine.addEntity()
    Transform.create(e, { parent: smoke, position: Vector3.create(p.x, p.y, p.z), scale: Vector3.create(p.s, p.s, 1) })
    MeshRenderer.setPlane(e)
    Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
    paintPuff(e, 0)
    puffs.push(e)
  }
}

/** The smoke fading towards shown (or gone), `dt` seconds on, round the player at `me`. */
function fadeSmoke(dt: number, me: Vector3 | undefined) {
  if (!smoke) return
  const k = Math.max(0, Math.min(1, smokeK + ((slowed ? 1 : -1) * dt * 1000) / SMOKE_FADE.ms))
  if (k === 0 && smokeK === 0) return
  if ((k > 0) !== (smokeK > 0)) {
    VisibilityComponent.createOrReplace(smoke, { visible: k > 0, propagateToChildren: true })
  }
  smokeK = k
  const t = Transform.getMutable(smoke)
  if (k === 0) {
    t.position = AWAY
    return
  }
  const e = k * k * (3 - 2 * k)
  if (me) t.position = Vector3.create(me.x, me.y + SMOKE_Y, me.z)
  const s = SMOKE_SIZE * (SMOKE_FADE.small + (1 - SMOKE_FADE.small) * e)
  t.scale = Vector3.create(s, s, s)
  // (repainted only when its opacity has moved on enough)
  const alpha = Math.round(SMOKE_A * e * 20) / 20
  if (alpha !== smokeAlpha) {
    smokeAlpha = alpha
    for (const p of puffs) paintPuff(p, alpha)
  }
}

/** Slow the local player down, or give them their own speeds back (the smoke round them fades in and out with it:
 * fadeSmoke). */
function slow(on: boolean) {
  if (slowed === on) return
  slowed = on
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
    if (smoke) engine.removeEntityWithChildren(smoke)
    smoke = null
    puffs = []
  })
  engine.addSystem(function tornadoSystem(dt: number) {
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
    fadeSmoke(dt, me)
  })
}
