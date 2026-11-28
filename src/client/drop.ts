import {
  engine, Entity, InputModifier, MainCamera, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, TextureWrapMode, Transform, Tween, VirtualCamera,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'

import { BOSS, TEXT } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Phase } from '../shared/schemas'
import { state as flash } from '../ui/Flash'
import { state as letterbox } from '../ui/Letterbox'
import { showAnnounce } from './fightHud'
import { landingRipple } from './floor'
import { confettiBurst } from './fx'
import { LOBBY_SKY, setSky, settleSky } from './sky'
import { local, party } from './state'

/**
 * The way into the arena, a little cinematic. When the party goes (the countdown ran out, or a late joiner steps on
 * the launch pad):
 * 1. the screen flashes pink, and under the flash the player is moved to the top of the drop tube high over the
 *    arena (black and white candy-cane stripes, turning, sealed by a swirl lid at each end;
 *    asset_pipeline/models/arena.py), facing the boss, onto a hidden floor; the flash holds until they are there,
 *    then the floor goes, and once they are falling the flash clears, so neither the move nor a standing start shows
 * 2. they fall down it, unable to move, glitter left behind them and speed lines racing up the walls, while a camera
 *    in front of them, at their face's height, sways from side to side watching them (fixed to the player, so it
 *    keeps up with them exactly: placed from their position each frame, it lagged a frame and they seemed to shake)
 * 3. through its bottom (the tube has no collider) the tube is gone, and the camera cuts to high above them,
 *    watching them land (a puff of pink dust, and the keys lighting up in a rainbow ring racing out from them)
 * 4. the boss's entrance (only for the party's way in, not for a late joiner: the fight is on): quick cuts round
 *    Megapaw, a glow turning round it and confetti, while the sky flashes through candy colours and its clouds whirl,
 *    settling back to day; the last shot closes in on its head from the front, the whole head in view
 * 5. the camera behind them shows the boss, then the player's own camera (turned to look up at it) and controls come
 *    back, and the call to fight goes up across the screen
 * Black cinema bars slide in at the top and bottom of the screen from the moment they start falling to the end
 * (src/ui/Letterbox.tsx).
 * Everything is released by a deadline too, so nobody is ever left stuck in a cinematic.
 * Keep the tube's numbers in step with asset_pipeline/models/arena_layout.py (TUBE_*).
 */


const TEX = 'assets/scene/models/textures/'
const TUBE = { x: ARENA.x + 0, z: ARENA.z - 20, bottom: ARENA.y + 14, height: 100, radius: 6 }
/** the players start spread on a little ring round the tube's middle */
const DROP_RING = 1.4
/** how fast the tube's stripes turn (degrees a second) */
const TUBE_SPIN = 60
/** the speed lines: panels this many round, this far from the middle; one texture tile is this many metres tall,
 * and they race up this many tiles a second */
const LINES = { panels: 12, radius: 5.4, tile: 16, speed: 3 }
/** the panels' colours, round the tube (the scene's candy colours: pink, cyan, lemon, lilac, mint, bubblegum) */
const LINE_COLORS = [
  Color3.fromHexString('#ff3ea5'), Color3.fromHexString('#35e3ff'), Color3.fromHexString('#ffe94a'),
  Color3.fromHexString('#b28cff'), Color3.fromHexString('#7dffc9'), Color3.fromHexString('#ff8fd0')
]
const FLASH_IN_MS = 350
/** after the move the flash plays on for this long (white-hot cooling to pink, the burst growing and fading), then
 * clears this fast (through lilac) - but not before they are falling: it waits in plain pink till then */
const FLASH_HOLD_MS = 450
const FLASH_OUT_MS = 650
/** they count as at the top of the tube this close to where they were sent; if the move never shows, the fall
 * starts anyway this long after it */
const ARRIVED_M = 2
const ARRIVE_MAX_MS = 3000
/** with the floor gone, they count as falling this far under where they stood; or the flash clears anyway this long
 * after the floor went */
const FALLING_M = 0.4
const FALLING_MAX_MS = 800
/** the player's position is this far over their feet */
const FEET = 0.8
/** the fall's camera: this far in front of the player, this far over their position; it sways this many degrees
 * either side of straight in front, once every periodMs */
const ORBIT = { radius: 3.4, up: 0.3, sway: 65, periodMs: 6000 }
/** the flash's colours: white-hot at its peak, then pink, fading out through lilac; the burst's widest (UI px) */
const FLASH = {
  hot: { r: 1, g: 0.93, b: 0.97 }, pink: { r: 1, g: 0.56, b: 0.82 }, lilac: { r: 0.72, g: 0.6, b: 1 }, burst: 2600
}
/** the top camera: this high over the arena */
const TOP_HIGH = 13
/** after landing: the top shot holds this long, then the boss reveal this long */
const TOP_HOLD_MS = 1200
const REVEAL_MS = 1400
/** the reveal's camera: this far behind the player, this high over them; it and the player's own camera after it look
 * at this point on the boss (its head) */
const REVEAL = { back: 6, up: 2.4, lookUp: 3.5 * BOSS.scale }
/** the cinema bars: this tall (UI px, of the 1080 px tall screen), sliding in and out this fast (per second) */
const BARS = { px: 120, rate: 7 }
/** the boss's entrance: the sky takes skyMs to settle; the glow round it turns this fast (degrees a second) */
const ENTRANCE = { skyMs: 2600, auraSpin: 70 }
/** the quick cuts round the panda, each held CUT_MS: round from the player's side (degrees), how far off it (metres),
 * how high over the floor, both for the panda at full size (in order: low front-left, higher front-right, at the floor
 * looking up, high from behind it) */
const CUT_MS = 600
const CUTS = [
  { angle: -45, dist: 13, high: 1.2 },
  { angle: 50, dist: 16, high: 6 },
  { angle: 0, dist: 10, high: 0.6 },
  { angle: 140, dist: 20, high: 14 }
]
/** the last shot, on its head from in front (the player's side): held `ms`, the camera this far from its head's middle
 * easing in to `near` (full size: far enough that the whole head is in view), a little over it; the panda's head's
 * middle over its own (full size: asset_pipeline/models/boss.py HEAD) */
const HEAD_SHOT = { ms: 1700, far: 15.5, near: 13.5, up: 0.4 }
const HEAD_UP = 3.25
/** the landing counts when they are this close over the floor, or this long after leaving the tube */
const LANDED_Y = 0.8
const LAND_MAX_MS = 2500
/** the whole thing is released after this long, whatever happened */
const DEADLINE_MS = 28000

type Stage = 'idle' | 'flash' | 'fall' | 'land' | 'entrance' | 'reveal'
let stage: Stage = 'idle'
let startedAt = 0
let stageAt = 0
let movedAt = 0
let seenInTube = false
/** the hidden floor at the top of the tube, where they were sent, when they got there (and the floor went), and when
 * they were seen falling (0: not yet) */
let topFloor: Entity | null = null
let topAt = Vector3.Zero()
let arrivedAt = 0
let fallingAt = 0
let landedAt = 0
/** this drop shows the boss's entrance (the party's way in); when the sky's colours began (0: not yet) */
let entrance = false
let skyAt = 0
let tube: Entity | null = null
let aura: Entity | null = null
const lines: Entity[] = []
/** the glitter left behind the falling player; the pink puff of dust where they land */
let dust: Entity | null = null
let puff: Entity | null = null
const cams = {
  orbit: null as Entity | null, top: null as Entity | null, cut: null as Entity | null, reveal: null as Entity | null
}
/** which cut is on (CUTS.length: the head shot), and where each one stands (round the boss, from the player's side
 * first) */
let cut = 0
let cutSpots: Vector3[] = []
/** what the cut camera looks at (moved per cut) */
let cutTarget: Entity | null = null
let enter: (() => void) | null = null

/** Whether the drop is under way (the place's other checks wait). */
export function dropping() {
  return stage !== 'idle'
}

/** The flash's strength (a new colour each change: the UI redraws only when it gets a new one). */
type Rgb = { r: number; g: number; b: number }
function mix(a: Rgb, b: Rgb, k: number): Rgb {
  return { r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k }
}

/** The flash's screen colour and strength. */
function setFlash(c: Rgb, a: number) {
  const o = flash.color
  if (o.a !== a || o.r !== c.r || o.g !== c.g || o.b !== c.b) flash.color = { ...c, a }
}

/** The starburst: its size (UI px) and strength. */
function setBurst(size: number, a: number) {
  flash.burstSize = size
  if (flash.burstColor.a !== a) flash.burstColor = { r: 1, g: 1, b: 1, a }
}

/** The flash, `k` (0..1) of the way in: the starburst bursts out of the middle, the screen whitens behind it. */
function flashIn(k: number) {
  setBurst((1 - (1 - k) ** 3) * FLASH.burst, 1)
  setFlash(FLASH.hot, Math.min(1, Math.max(0, (k - 0.4) / 0.6)))
}

/** The flash after the move: it plays on (white-hot cooling to pink, the burst still growing, fading), waits in pink
 * until they are falling, then clears through lilac, easing out to nothing. */
function flashAfter(now: number) {
  const ms = now - movedAt
  if (ms < FLASH_HOLD_MS) {
    const k = ms / FLASH_HOLD_MS
    setBurst(FLASH.burst * (1 + 0.25 * k), 1 - k)
    setFlash(mix(FLASH.hot, FLASH.pink, k), 1)
    return
  }
  setBurst(0, 0)
  if (!fallingAt) {
    setFlash(FLASH.pink, 1)
    return
  }
  const k = Math.min(1, (now - Math.max(movedAt + FLASH_HOLD_MS, fallingAt)) / FLASH_OUT_MS)
  const e = k * k * (3 - 2 * k)
  setFlash(mix(FLASH.pink, FLASH.lilac, e), 1 - e)
}

function camera(fov: number, seconds: number, lookAt?: Entity) {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(TUBE.x, TUBE.bottom, TUBE.z) })
  VirtualCamera.create(e, {
    fov,
    lookAtEntity: lookAt,
    defaultTransition: { transitionMode: VirtualCamera.Transition.Time(seconds) }
  })
  return e
}

function useCamera(e: Entity | null) {
  if (!e) return
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: e })
}

function playerPos() {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? Vector3.create(TUBE.x, TUBE.bottom, TUBE.z)
}

/** The flat direction from the player towards the boss. */
function towardsBoss(p: Vector3) {
  const dx = BOSS.x - p.x
  const dz = BOSS.z - p.z
  const l = Math.hypot(dx, dz) || 1
  return Vector3.create(dx / l, 0, dz / l)
}

function setVisible(e: Entity, on: boolean) {
  const v = VisibilityComponent.getOrNull(e)
  if (!v || v.visible !== on) VisibilityComponent.createOrReplace(e, { visible: on })
}

/** The tube, its speed lines with it. */
function showTube(on: boolean) {
  if (!tube) tube = engine.getEntityOrNullByName('arena:Tube')
  for (const l of lines) setVisible(l, on)
  if (!tube) return
  setVisible(tube, on)
  if (on && !Tween.has(tube)) Tween.setRotateContinuous(tube, Quaternion.fromEulerDegrees(0, 90, 0), TUBE_SPIN)
  if (!on && Tween.has(tube)) Tween.deleteFrom(tube)
}

/** The glow round the boss on its entrance (the composite's arena:Boss Aura), turning while shown. */
function showAura(on: boolean) {
  if (!aura) aura = engine.getEntityOrNullByName('arena:Boss Aura')
  if (!aura) return
  setVisible(aura, on)
  Transform.getMutable(aura).scale = Vector3.create(BOSS.scale, BOSS.scale, BOSS.scale)   // (as big as the panda)
  if (on && !Tween.has(aura)) Tween.setRotateContinuous(aura, Quaternion.fromEulerDegrees(0, 90, 0), ENTRANCE.auraSpin)
  if (!on && Tween.has(aura)) Tween.deleteFrom(aura)
}

/**
 * The speed lines: tall panels round the inside of the tube (planes show both sides), glowing streaks racing up them
 * (fx_speedlines.png, scrolled). Each is shifted up a little more than the last, so neighbours never match.
 */
function makeLines() {
  const w = 2 * LINES.radius * Math.tan(Math.PI / LINES.panels) + 0.05
  const h = TUBE.height - LINES.tile - 2
  for (let i = 0; i < LINES.panels; i++) {
    const a = (i / LINES.panels) * Math.PI * 2
    const e = engine.addEntity()
    Transform.create(e, {
      position: Vector3.create(
        TUBE.x + Math.sin(a) * LINES.radius,
        TUBE.bottom + 1 + h / 2 + ((i * 0.37) % 1) * LINES.tile,
        TUBE.z + Math.cos(a) * LINES.radius
      ),
      rotation: Quaternion.fromEulerDegrees(0, (a * 180) / Math.PI, 0),
      scale: Vector3.create(w, h, 1)
    })
    MeshRenderer.setPlane(e)
    // see-through, glowing in the panel's candy colour (the streaks are white in the texture)
    const c = LINE_COLORS[i % LINE_COLORS.length]
    Material.setPbrMaterial(e, {
      texture: Material.Texture.Common({
        src: TEX + 'fx_speedlines.png', wrapMode: TextureWrapMode.TWM_REPEAT, tiling: Vector2.create(1, h / LINES.tile)
      }),
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      albedoColor: Color4.create(c.r, c.g, c.b, 1), emissiveColor: c, emissiveIntensity: 1.1,
      roughness: 1, metallic: 0, specularIntensity: 0, castShadows: false
    })
    // the offset grows down the texture, so the streaks move up
    Tween.setTextureMoveContinuous(e, Vector2.create(0, -1), LINES.speed)
    VisibilityComponent.create(e, { visible: false })
    lines.push(e)
  }
}

/** The landing: a pink puff of dust billowing out round their feet (the Lightning's smoke cloud, tinted pink). */
function landingPuff(p: Vector3) {
  if (!puff) puff = engine.addEntity()
  Transform.createOrReplace(puff, { position: Vector3.create(p.x, ARENA.y + 0.3, p.z) })
  ParticleSystem.createOrReplace(puff, {
    loop: false, lifetime: 1.8, maxParticles: 40, gravity: -0.15, rate: 0,
    initialSize: { start: 0.9, end: 1.5 }, sizeOverTime: { start: 1, end: 2.6 },
    initialVelocitySpeed: { start: 1.5, end: 4 },
    initialColor: { start: Color4.create(1, 0.6, 0.86, 1), end: Color4.create(1, 0.76, 0.93, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.85), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEX + 'p_smoke_cloud.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.6 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 40),
    bursts: { values: [{ time: 0, count: 36, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

function makeDust() {
  dust = engine.addEntity()
  Transform.create(dust, { position: Vector3.create(TUBE.x, TUBE.bottom, TUBE.z) })
  ParticleSystem.create(dust, {
    active: false, loop: true, rate: 50, lifetime: 1.6, maxParticles: 100, gravity: -0.2,
    initialSize: { start: 0.5, end: 0.9 }, sizeOverTime: { start: 1, end: 0.3 },
    initialVelocitySpeed: { start: 0.3, end: 1.0 },
    // white, a few just blushing pink, fading as they go
    initialColor: { start: Color4.White(), end: Color4.fromHexString('#ffd6eeff') },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEX + 'p_glitter.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.7 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 120)
  })
}

/** The glitter: on or off, and kept at the player's feet (the bits it lets go stay where they were let go, so as
 * the player falls they stream up away from them). */
/** The hidden floor at the top of the tube, under where they are sent (or gone: they fall). */
function setTopFloor(at: Vector3 | null) {
  if (!at) {
    if (topFloor) engine.removeEntity(topFloor)
    topFloor = null
    return
  }
  if (!topFloor) topFloor = engine.addEntity()
  Transform.createOrReplace(topFloor, { position: Vector3.create(at.x, at.y - 0.15, at.z), scale: Vector3.create(4, 0.3, 4) })
  MeshCollider.setBox(topFloor)
}

function glitter(on: boolean, p?: Vector3) {
  if (!dust) return
  const ps = ParticleSystem.getMutableOrNull(dust)
  if (ps && ps.active !== on) ps.active = on
  if (on && p) Transform.getMutable(dust).position = Vector3.create(p.x, p.y - FEET, p.z)
}

/** Give the player their camera and controls back. */
function release() {
  stage = 'idle'
  const mc = MainCamera.getMutableOrNull(engine.CameraEntity)
  if (mc) mc.virtualCameraEntity = undefined
  if (InputModifier.has(engine.PlayerEntity)) InputModifier.deleteFrom(engine.PlayerEntity)
  setFlash(FLASH.pink, 0)
  setBurst(0, 0)
  glitter(false)
  setTopFloor(null)
  showTube(false)
  showAura(false)
  if (entrance) {
    setSky(LOBBY_SKY)
    entrance = false
  }
  skyAt = 0
}

/** The end of the reveal: their own camera back, turned to look up at the boss (from where they stand). */
function handBack() {
  const p = playerPos()
  release()
  void movePlayerTo({ newRelativePosition: p, cameraTarget: bossHead() })
  showAnnounce(TEXT.wake[0], TEXT.wake[1], 1)
}

function bossHead() {
  return Vector3.create(BOSS.x, BOSS.y + REVEAL.lookUp, BOSS.z)
}

/** Under the flash: into the arena, to the top of the tube, locked, the fall's camera on. */
function jump() {
  enter?.()
  enter = null
  showTube(true)
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  let h = 0
  for (let i = 0; i < local.address.length; i++) h = (h * 31 + local.address.charCodeAt(i)) >>> 0
  const a = ((h % 360) * Math.PI) / 180
  const top = Vector3.create(TUBE.x + Math.sin(a) * DROP_RING, TUBE.bottom + TUBE.height - 3, TUBE.z + Math.cos(a) * DROP_RING)
  const boss = Vector3.create(BOSS.x, top.y, BOSS.z)
  setTopFloor(top)
  topAt = top
  arrivedAt = 0
  fallingAt = 0
  void movePlayerTo({ newRelativePosition: top, cameraTarget: boss, avatarTarget: boss })
  movedAt = Date.now()
  seenInTube = false
  // the party's way in (not a late joiner's): the boss's entrance after the landing
  entrance = party()?.phase === Phase.INTRO
  skyAt = 0
  placeOrbit(0)
  useCamera(cams.orbit)
}

/** The fall's camera, `ms` into the fall: in front of the player (they face the boss) at their face's height, swaying
 * side to side; fixed to the player (its place is in the player's own frame). */
function placeOrbit(ms: number) {
  if (!cams.orbit) return
  const a = Math.sin((ms / ORBIT.periodMs) * Math.PI * 2) * ORBIT.sway * (Math.PI / 180)
  Transform.getMutable(cams.orbit).position = Vector3.create(Math.sin(a) * ORBIT.radius, ORBIT.up, Math.cos(a) * ORBIT.radius)
}

/**
 * Start the drop. `onEnter` switches the shown place to the arena (called under the flash, just before the move).
 */
export function startDrop(onEnter: () => void) {
  if (stage !== 'idle') return
  enter = onEnter
  stage = 'flash'
  startedAt = stageAt = Date.now()
}

function step(now: number) {
  const p = playerPos()
  const since = now - stageAt
  // the flash: in, held over the move, out
  if (stage === 'flash') {
    flashIn(Math.min(1, since / FLASH_IN_MS))
    if (since >= FLASH_IN_MS) {
      jump()
      stage = 'fall'
      stageAt = now
    }
    return
  }
  const sinceMove = now - movedAt

  if (stage === 'fall' && !fallingAt) {
    // under the full flash until they are at the top of the tube; then the floor goes at once, and the flash clears
    // once they are falling (never on them standing there)
    flashAfter(now)
    placeOrbit(sinceMove)
    if (!arrivedAt && (Vector3.distance(p, topAt) < ARRIVED_M || sinceMove > ARRIVE_MAX_MS)) {
      arrivedAt = now
      setTopFloor(null)
    }
    if (arrivedAt && (p.y < topAt.y - FALLING_M || now - arrivedAt > FALLING_MAX_MS)) fallingAt = now
    return
  }
  flashAfter(now)

  if (stage === 'fall') {
    if (p.y > TUBE.bottom + 5) seenInTube = true
    placeOrbit(sinceMove)
    glitter(seenInTube, p)
    // out of the tube's bottom: the tube goes, the camera cuts to high above them
    if (seenInTube && p.y < TUBE.bottom - 1) {
      showTube(false)
      if (cams.top) Transform.getMutable(cams.top).position = Vector3.create(p.x, ARENA.y + TOP_HIGH, p.z - 0.5)
      useCamera(cams.top)
      stage = 'land'
      stageAt = now
      landedAt = 0
    }
    return
  }

  if (stage === 'land') {
    if (!landedAt && (p.y < ARENA.y + LANDED_Y || since > LAND_MAX_MS)) {
      landedAt = now
      landingPuff(p)
      landingRipple(p.x, p.z)
    }
    glitter(!landedAt, p)
    if (landedAt && now - landedAt > TOP_HOLD_MS) {
      if (entrance) startEntrance(p, now)
      else startReveal(p, now)
    }
    return
  }

  if (skyAt) settleSky(Math.min(1, (now - skyAt) / ENTRANCE.skyMs), now - skyAt)

  if (stage === 'entrance') {
    const c = Math.floor(since / CUT_MS)
    if (c < CUTS.length) {
      if (c !== cut) {
        cut = c
        placeCut(c)
        if (c === 2) confettiBurst(Vector3.create(BOSS.x, BOSS.y, BOSS.z), Color4.create(1, 0.45, 0.78, 1), 120, 16)
      }
      return
    }
    const ms = since - CUTS.length * CUT_MS
    if (ms >= HEAD_SHOT.ms) {
      startReveal(p, now)
      return
    }
    if (cut !== CUTS.length) {
      cut = CUTS.length
      showAura(false)   // the head shot: no glow in the way
    }
    headShot(ms, p)
    return
  }

  if (stage === 'reveal' && since > REVEAL_MS) handBack()
}

/** The boss's entrance: quick cuts round it (from the player's side first), the glow turning round it. */
function startEntrance(p: Vector3, now: number) {
  const f = towardsBoss(p)
  const from = Math.atan2(-f.x, -f.z)
  cutSpots = CUTS.map((c) => {
    const a = from + (c.angle * Math.PI) / 180
    const d = c.dist * BOSS.scale
    return Vector3.create(BOSS.x + Math.sin(a) * d, ARENA.y + c.high * BOSS.scale, BOSS.z + Math.cos(a) * d)
  })
  cut = 0
  placeCut(0)
  useCamera(cams.cut)
  showAura(true)
  confettiBurst(Vector3.create(BOSS.x, ARENA.y + 0.6, BOSS.z), Color4.create(0.4, 0.9, 1, 1), 80, 12)
  skyAt = now
  stage = 'entrance'
  stageAt = now
}

/** A cut: the one cut camera jumps to its next spot (switching between cameras shows a stray frame on each switch;
 * moving the one active camera does not), looking at the panda's middle. */
function placeCut(i: number) {
  if (cams.cut && cutSpots[i]) Transform.getMutable(cams.cut).position = cutSpots[i]
  if (cutTarget) Transform.getMutable(cutTarget).position = Vector3.create(BOSS.x, BOSS.y, BOSS.z)
}

/** The head shot, `ms` in: the camera in front of its face (towards the player), a little over its head's middle,
 * easing in, the whole head in view. */
function headShot(ms: number, p: Vector3) {
  const f = towardsBoss(p)
  const head = Vector3.create(BOSS.x, BOSS.y + HEAD_UP * BOSS.scale, BOSS.z)
  const k = Math.min(1, ms / HEAD_SHOT.ms)
  const d = (HEAD_SHOT.far + (HEAD_SHOT.near - HEAD_SHOT.far) * (1 - (1 - k) * (1 - k))) * BOSS.scale
  if (cams.cut) {
    Transform.getMutable(cams.cut).position = Vector3.create(head.x - f.x * d, head.y + HEAD_SHOT.up, head.z - f.z * d)
  }
  if (cutTarget) Transform.getMutable(cutTarget).position = head
}

/** Behind the player, up a little, looking at the boss; then their own camera comes back. */
function startReveal(p: Vector3, now: number) {
  const f = towardsBoss(p)
  if (cams.reveal) {
    const pos = Vector3.create(p.x - f.x * REVEAL.back, p.y + REVEAL.up, p.z - f.z * REVEAL.back)
    const t = Transform.getMutable(cams.reveal)
    t.position = pos
    t.rotation = Quaternion.fromLookAt(pos, bossHead())
  }
  useCamera(cams.reveal)
  stage = 'reveal'
  stageAt = now
}

export function setupDrop() {
  cams.orbit = camera(72, 0.2, engine.PlayerEntity)
  Transform.getMutable(cams.orbit).parent = engine.PlayerEntity
  cams.top = camera(60, 0.6, engine.PlayerEntity)
  cutTarget = engine.addEntity()
  Transform.create(cutTarget, { position: Vector3.create(BOSS.x, BOSS.y, BOSS.z) })
  cams.cut = camera(50, 0, cutTarget)
  cams.reveal = camera(60, 0.8)
  makeLines()
  makeDust()
  engine.addSystem(function dropSystem(dt: number) {
    const now = Date.now()
    // the cinema bars: in from the moment they start falling (not over the flash) till the end, out after
    const bars = stage === 'idle' || stage === 'flash' || (stage === 'fall' && !fallingAt) ? 0 : BARS.px
    const h = letterbox.barHeight + (bars - letterbox.barHeight) * (1 - Math.exp(-dt * BARS.rate))
    letterbox.barHeight = Math.abs(h - bars) < 0.5 ? bars : h
    if (stage === 'idle') {
      // the tube shows only during a drop (showing the arena shows every arena entity)
      if (!tube) tube = engine.getEntityOrNullByName('arena:Tube')
      if (tube && VisibilityComponent.getOrNull(tube)?.visible) showTube(false)
      if (!aura) aura = engine.getEntityOrNullByName('arena:Boss Aura')
      if (aura && VisibilityComponent.getOrNull(aura)?.visible) showAura(false)
      return
    }
    if (now - startedAt > DEADLINE_MS) {
      console.error('[scene] the drop took too long: released')
      release()
      return
    }
    step(now)
  })
}
