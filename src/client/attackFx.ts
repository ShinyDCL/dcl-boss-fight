import {
  Animator, Billboard, BillboardMode, engine, Entity, GltfContainer, Material, MaterialTransparencyMode, MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import {
  ATK, Atk, Attack, FLOOR, SLAM_CLIPS, attackLength, bar, barCount, barOn, barPos, bomb, bombCount, discoBalls,
  discoLandings,
  glitchCopies, glitchRound, glitchRounds, glitterStrikes, glitterWarnAt, PUSH, slamPaws
} from '../shared/attacks'
import { BOSS } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { BossAttack, isCombat } from '../shared/schemas'
import { arenaLoaded, onArenaLoad } from './arena'
import { currentPlace } from './places'
import { FX, UV, popIn } from './skillFx'
import { boss, bossPose, ofShownRaid, partyPhase, serverNow } from './state'

/**
 * How the boss's attacks look (shared/attacks.ts), drawn by every client from the synced attack (BossAttack) and the
 * time since it began, frame by frame: nothing is spawned or sent, so a player arriving mid-attack sees it as it is.
 * Every warning is the same red circle on the floor (the danger red, a pinkish red) inside a see-through red wall of
 * light (Arena_WallDanger), shown until the hit is over (so standing outside it is safe); every ring an impact
 * throws out over the floor is the same red. The players' own aiming circles are warm white (src/client/skills.ts).
 * The collapse and the floor shaking at every impact are the floor's (src/client/floor.ts: impacts()); the panda's own
 * moves during an attack (its shuffle, its spin, each slam, hiding while it glitches) are given to src/client/boss.ts by
 * attackLook().
 * - glitter: at each strike a red circle, then a big glint (a four-point star in a thin ring) bursting there and a
 *   red ring racing out over the floor
 * - disco: the spiral of light (arena:Spiral: a line of light in a ribbon of glitter, rings round its foot) turning
 *   round the panda, warm white twinkles running up it; disco balls flying out over the floor and hopping, a red
 *   circle where each will land, a red ring when it does
 * - glitch: the panda flickering out, three copies (arena:Copy 0..2) standing still, flickering out of step, then a
 *   glint and a red ring at each; round after round
 * - bars: walls of red lightning sweeping straight over the floor: the Lightning skill's bolt (src/client/skillFx.ts,
 *   its pink one tinted red) laid on its side, bolt after bolt along the wall, overlapping so their thin ends meet,
 *   every other one flipped; as tall as where they hurt (shared/attacks.ts ATK.bars)
 * - slam: red circles where the paws will land, then red rings bursting out from each
 * - bomb: disco balls lobbed high from the panda onto big red circles, bursting the moment they land: a big glint, red
 *   rings and a cloud of red smoke settling over the circle (like the Lightning skill's grey smoke)
 * The pictures are on planes made up front (pools), so they never show as blank squares while their picture loads.
 */

const TEX = 'assets/scene/models/textures/'
const MODELS = 'assets/scene/models/'
/** the danger red (a pinkish red: asset_pipeline/lib/paint.py DANGER), and how much it glows */
export const DANGER = Color3.create(1, 0.23, 0.42)
const DANGER_GLOW = 0.6
const WHITE = Color3.create(1, 0.96, 1)
const WARM = Color3.create(1, 0.94, 0.82)
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
const FLOOR_Y = ARENA.y + 0.06
/** the red walls' height round a warning */
const WALL_H = 1.1
/** the spiral of light (asset_pipeline/models/arena.py SPIRAL): its radius at the foot and at the top, its height,
 * turns and foot; how fast it turns (degrees a ms); the twinkles running up it: how many, how long one takes */
const SPIRAL = { r0: 4.4, r1: 2.2, h: 9, turns: 3, y0: 0.25, turn: 0.12, n: 30, riseMs: 1800 }
/** the walls of lightning: each bolt as long as three times the wall's height (the picture is half as wide as long:
 * stretched 1.5x along the wall), laid `step` of its length after the one before (overlapping: a bolt thins out to
 * its ends, which left gaps end to end), the red tint (the pink bolt times it: its glow turns red, its white core a
 * red-white) */
const BOLT = { len: 3 * ATK.bars.h, step: 0.65, tint: Color3.create(1, 0.2, 0.3) }
/** how far a wall reaches past the floor's sides, each end; the longest wall (one sweeping north or south,
 * across the floor's width) */
const WALL_OVER = 0.5
const WALL_LEN = 2 * (FLOOR.hx + WALL_OVER)

// --- pools of pictures on planes -----------------------------------------------------------------------------------

type Slot = { e: Entity; alpha: number; color: Color3; shown: boolean }
type Pool = { tex: string; slots: Slot[]; used: number; face: boolean }

function makePool(n: number, tex: string, uvs: number[] | undefined, face: boolean): Pool {
  const p: Pool = { tex, slots: [], used: 0, face }
  for (let i = 0; i < n; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
    MeshRenderer.setPlane(e, uvs)
    if (face) Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
    const s: Slot = { e, alpha: -1, color: WHITE, shown: true }
    paint(p, s, WHITE, 0, 0)
    p.slots.push(s)
  }
  return p
}

function paint(p: Pool, s: Slot, color: Color3, alpha: number, glow: number) {
  const tex = Material.Texture.Common({ src: TEX + p.tex })
  Material.setPbrMaterial(s.e, {
    texture: tex, emissiveTexture: tex, emissiveColor: color, emissiveIntensity: glow * alpha,
    albedoColor: Color4.create(color.r, color.g, color.b, alpha),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
  })
  s.alpha = alpha
  s.color = color
}

/** Show the next picture of pool p this frame: at `at`, `size` across, lying on the floor unless the pool faces the
 * camera, in `color`, `alpha` see-through. (A twinkle is a size change: no new material.) */
function put(p: Pool, at: Vector3, size: number, color: Color3, alpha: number, glow = 1.1) {
  const s = p.slots[p.used]
  if (!s) return
  p.used++
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 12) / 12
  if (Math.abs(a - s.alpha) > 0.01 || s.color !== color) paint(p, s, color, a, glow)
  const t = Transform.getMutable(s.e)
  t.position = at
  t.scale = Vector3.create(size, size, 1)
  if (!p.face) t.rotation = FLAT
  s.shown = true
}

/** Put away every picture of the pool not used this frame. */
function settle(p: Pool) {
  for (let i = p.used; i < p.slots.length; i++) {
    const s = p.slots[i]
    if (!s.shown) continue
    s.shown = false
    Transform.getMutable(s.e).position = AWAY
    if (s.alpha !== 0) paint(p, s, s.color, 0, 0)
  }
  p.used = 0
}

let pools: Pool[] = []
let rings: Pool
let shocks: Pool
let glints: Pool
let sparkles: Pool

/** models (or planes) moved about each frame, hidden when not used: the red walls round the warnings, the disco
 * balls, the bolts of the walls of lightning */
type Model = { e: Entity; shown: boolean }
type Models = { list: Model[]; used: number }
const marks: Models = { list: [], used: 0 }
const balls: Models = { list: [], used: 0 }
const bolts: Models = { list: [], used: 0 }
const copies: { root: Entity; model: Entity }[] = []
/** the bombs' clouds of smoke, each its own emitter, gone once it has faded (an emitter used again with the same
 * settings did not fire again: some bombs blew with no smoke), and the bombs that have blown (attack id and ball) */
const smokes: { e: Entity; until: number }[] = []
const SMOKE_MS = 2500
const blown = new Set<number>()
let spiral: Entity | null = null

function makeModels(m: Models, n: number, file: string) {
  m.list = []
  for (let i = 0; i < n; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY })
    GltfContainer.create(e, { src: MODELS + file, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    VisibilityComponent.create(e, { visible: false })
    m.list.push({ e, shown: false })
  }
}

/** As many walls of lightning as can be on their way at once: the longest sweep, one every ATK.bars.gap. */
function wallsAtOnce() {
  const B = ATK.bars
  return Math.min(Math.max(...B.count), Math.ceil((2 * (FLOOR.hx + B.past) * 1000) / B.speed / B.gap))
}

/** How many bolts make a wall `len` long (overlapping, BOLT.step apart; its ends reaching its ends). */
const boltsAlong = (len: number) => Math.ceil((len - BOLT.len) / (BOLT.len * BOLT.step)) + 1

/** The walls of lightning's bolts: planes showing the skill's pink bolt, tinted red. */
function makeBolts(m: Models, n: number) {
  m.list = []
  const tex = Material.Texture.Common({ src: TEX + 'fx_bolts.png' })
  for (let i = 0; i < n; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY })
    MeshRenderer.setPlane(e, UV.boltPink)
    Material.setPbrMaterial(e, {
      texture: tex, emissiveTexture: tex, emissiveColor: BOLT.tint, emissiveIntensity: 1.1,
      albedoColor: Color4.create(BOLT.tint.r, BOLT.tint.g, BOLT.tint.b, 1),
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
    })
    VisibilityComponent.create(e, { visible: false })
    m.list.push({ e, shown: false })
  }
}

function model(m: Models, at: Vector3, rot: Quaternion, scale: Vector3) {
  const o = m.list[m.used++]
  if (!o) return
  if (!o.shown) VisibilityComponent.createOrReplace(o.e, { visible: true })
  o.shown = true
  Transform.createOrReplace(o.e, { position: at, rotation: rot, scale })
}

function settleModels(m: Models) {
  for (let i = m.used; i < m.list.length; i++) {
    if (!m.list[i].shown) continue
    m.list[i].shown = false
    VisibilityComponent.createOrReplace(m.list[i].e, { visible: false })
    Transform.getMutable(m.list[i].e).position = AWAY
  }
  m.used = 0
}

function setup() {
  // (the glitter's warnings: up to two waves at once, each every player and ATK.glitter.extra more)
  rings = makePool(64, FX.file, UV.target, false)
  shocks = makePool(40, FX.file, UV.shock, false)
  glints = makePool(30, 'fx_glint.png', undefined, true)
  sparkles = makePool(SPIRAL.n, 'fx_glint.png', undefined, true)
  pools = [rings, shocks, glints, sparkles]
  makeBolts(bolts, wallsAtOnce() * boltsAlong(WALL_LEN))
}

function setupArenaParts() {
  makeModels(balls, Math.max(...ATK.disco.balls, ...ATK.bomb.balls), 'Arena_DiscoBall.glb')
  makeModels(marks, rings.slots.length, 'Arena_WallDanger.glb')
  spiral = engine.getEntityOrNullByName('arena:Spiral')
  copies.length = 0
  for (let i = 0; i < 3; i++) {
    const root = engine.getEntityOrNullByName('arena:Copy ' + i)
    const model = engine.getEntityOrNullByName('arena:Copy Model ' + i)
    if (!root || !model) continue
    // standing still: no clip playing
    Animator.createOrReplace(model, { states: [{ clip: 'Dance', playing: false, loop: true, speed: 1, weight: 1 }] })
    copies.push({ root, model })
  }
}

function show(e: Entity, on: boolean) {
  const v = VisibilityComponent.getOrNull(e)
  if (!v || v.visible !== on) VisibilityComponent.createOrReplace(e, { visible: on })
}

// --- the attack now --------------------------------------------------------------------------------------------

/** The boss's attack now (as synced), how far in (ms) and how long it lasts, or null. */
export function attackNow(): { attack: Attack; t: number; length: number } | null {
  if (!isCombat(partyPhase())) return null
  const a = ofShownRaid(engine.getEntitiesWith(BossAttack))
  if (!a || !a.kind) return null
  const attack: Attack = { id: a.id, kind: a.kind, at: a.at, seed: a.seed, n: a.n, pts: [...a.pts] }
  const length = attackLength(attack)
  const t = serverNow() - a.at
  if (t < 0 || t > length + 500) return null
  return { attack, t, length }
}

/** Where the panda is during a glitch, t in: at the real copy of the round whose copies last burst (null before the
 * first burst: where it stood). */
function glitchAt(a: Attack, t: number) {
  const r = glitchRound(a, t)
  const k = r.t >= ATK.glitch.burst ? r.k : r.k - 1
  if (k < 0) return null
  const g = glitchCopies(a, k)
  return g.copies[g.real]
}

/** What the panda does now: which clip plays (null: its own), which slam wave (each starts it again), how far it has
 * spun (degrees), whether it is hidden (glitched away), and where it is (null: where the server has it). */
export function attackLook(): {
  clip: string | null; wave: number; spin: number; hidden: boolean; at: { x: number; z: number; face: number } | null
} {
  const n = attackNow()
  const none = { clip: null, wave: 0, spin: 0, hidden: false, at: null }
  if (!n) return none
  const { attack: a, t } = n
  switch (a.kind) {
    case Atk.GLITTER:
    case Atk.BOMB:
      return { ...none, clip: 'Shuffle' }
    case Atk.DISCO: {
      // spinning from a moment before the first ball
      const from = ATK.disco.first - ATK.disco.spin
      return t < from ? none : { ...none, clip: 'Spin', spin: (t - from) * 0.54 }
    }
    case Atk.GLITCH: {
      const r = glitchRound(a, t)
      const G = ATK.glitch
      const hidden = r.t < G.flicker ? Math.floor(r.t / 70) % 2 === 0 : r.t < G.burst
      return { ...none, hidden, at: glitchAt(a, t) }
    }
    case Atk.SLAM: {
      const k = Math.floor(t / ATK.slam.wave)
      const s = slamPaws(a, k)
      return { ...none, clip: SLAM_CLIPS[s?.way ?? 0] ?? 'Slam', wave: k }
    }
  }
  return none
}

/** The impacts of attack `a` that hit the floor in the last half second, t ms in: where, how long ago (ms), how far
 * round they shake the floor and how hard, whether as hard all the way out (`even`; else less the further off) and
 * whether they heave it up (`pop`: a blast) (src/client/floor.ts). A few big shakes, not many small ones: the disco's
 * balls shake it only as they first land. */
export function impacts(a: Attack, t: number) {
  const out: { x: number; z: number; age: number; r: number; strength: number; even: boolean; pop: boolean }[] = []
  const add = (x: number, z: number, at: number, r: number, strength: number, even = false, pop = false) => {
    if (t >= at && t - at < 500) out.push({ x, z, age: t - at, r, strength, even, pop })
  }
  if (a.kind === Atk.SLAM) {
    const S = ATK.slam
    for (let k = 0; k * S.wave <= t; k++) {
      for (const p of slamPaws(a, k)?.paws ?? []) add(p.x, p.z, k * S.wave + S.rise + S.down, 30, 0.6, true)
    }
  } else if (a.kind === Atk.DISCO) {
    for (let k = 0; k < discoBalls(a); k++) {
      const l = discoLandings(a, k)[0]
      add(l.x, l.z, l.t, 12, 0.35)
    }
  } else if (a.kind === Atk.GLITCH) {
    for (let k = 0; k < glitchRounds(a); k++) {
      for (const c of glitchCopies(a, k).copies) add(c.x, c.z, k * ATK.glitch.total + ATK.glitch.burst, 12, 0.4)
    }
  } else if (a.kind === Atk.GLITTER) {
    for (const s of glitterStrikes(a)) add(s.x, s.z, glitterWarnAt(s.wave) + ATK.glitter.warn, 5, 0.14)
  } else if (a.kind === Atk.BOMB) {
    for (let k = 0; k < bombCount(a); k++) {
      const b = bomb(a, k)
      add(b.x, b.z, b.blows, 18, 0.8, false, true)
    }
  }
  return out
}

/** The boss's push (shared/attacks.ts PUSH) shown: where and when (Date.now()) it burst; the last one the server told. */
let ring = { x: 0, z: 0, at: 0 }
let toldAt = 0

/** The boss's push bursting at (x, z) now, shown (the local player thrown by it: shown at once). */
export function pushFx(x: number, z: number) {
  ring = { x, z, at: Date.now() }
}

/** The boss's push, t ms after it burst (null: none on). Someone else thrown (the server tells): shown too, unless it
 * is the local player's own, already showing. */
function pushNow() {
  const b = boss()
  if (b && b.pushAt !== toldAt) {
    toldAt = b.pushAt
    if (b.pushAt && serverNow() - b.pushAt < 1000 && Date.now() - ring.at > 1000) pushFx(b.pushX, b.pushZ)
  }
  const t = Date.now() - ring.at
  return t < 500 ? { x: ring.x, z: ring.z, t } : null
}

/** The push's impact for the floor's shake (as impacts()): a blast heaving the floor round it. */
export function pushImpact() {
  const p = pushNow()
  return p ? [{ x: p.x, z: p.z, age: p.t, r: PUSH.radius + 4, strength: 0.7, even: false, pop: true }] : []
}

/** The push: its red ring racing out from the boss to its reach. */
function push() {
  const p = pushNow()
  if (p) shock(p.x, p.z, PUSH.radius / 1.6, p.t / 500)
}

// --- each attack ---------------------------------------------------------------------------------------------------

const at = (x: number, y: number, z: number) => Vector3.create(x, y, z)
const pop = (k: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, k)))

/** A warning at (x, z), `r` round: the red circle on the floor in its see-through red wall, popping up as it shows
 * (`ms`: how long it has shown). */
function warn(x: number, z: number, r0: number, ms: number) {
  const r = r0 * popIn(ms)
  put(rings, at(x, FLOOR_Y, z), r * 2, DANGER, 1, DANGER_GLOW)
  model(marks, at(x, ARENA.y + 0.02, z), Quaternion.Identity(), Vector3.create(r, WALL_H, r))
}

/** An impact's red ring racing out over the floor from (x, z), `k` (0..1) of the way through, `r` round at its start. */
function shock(x: number, z: number, r: number, k: number) {
  put(shocks, at(x, FLOOR_Y + 0.01, z), r * 2 * (0.7 + 0.9 * k), DANGER, 1 - k, DANGER_GLOW * 2)
}

function glitter(a: Attack, t: number) {
  const G = ATK.glitter
  for (const s of glitterStrikes(a)) {
    const burst = glitterWarnAt(s.wave) + G.warn
    // the circle until the strike is over; the star and the ring as it bursts
    if (t >= burst - G.warn && t < burst + G.hit + 120) warn(s.x, s.z, G.radius, t - (burst - G.warn))
    if (t >= burst && t < burst + 320) {
      const k = (t - burst) / 320
      put(glints, at(s.x, ARENA.y + 1.6, s.z), 7 * pop(k * 1.3), WHITE, 1, 1.4)
      shock(s.x, s.z, G.radius, k)
    }
  }
}

/** The spiral of light round the panda during the disco spin, turning, growing in as the spin starts and shrinking
 * away at the end, warm white twinkles running up it. */
function drawSpiral(t: number, len: number) {
  if (!spiral) return
  const from = ATK.disco.first - ATK.disco.spin
  const grow = Math.min(1, Math.max(0, (t - from) / 300), Math.max(0, (len - t) / 300))
  show(spiral, grow > 0)
  if (grow <= 0) return
  const b = bossPose()
  const turn = (t - from) * SPIRAL.turn
  Transform.createOrReplace(spiral, {
    position: at(b.x, ARENA.y, b.z),
    rotation: Quaternion.fromEulerDegrees(0, turn, 0),
    scale: Vector3.create(grow, grow, grow)
  })
  const yaw = (turn * Math.PI) / 180
  for (let i = 0; i < SPIRAL.n; i++) {
    const u = (i / SPIRAL.n + (t - from) / SPIRAL.riseMs) % 1
    const ang = u * SPIRAL.turns * Math.PI * 2 + yaw
    const r = (SPIRAL.r0 + (SPIRAL.r1 - SPIRAL.r0) * u) * grow
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t / 95 + i * 1.7))
    put(sparkles, at(b.x + Math.sin(ang) * r, ARENA.y + (SPIRAL.y0 + u * SPIRAL.h) * grow, b.z + Math.cos(ang) * r),
      1.3 * twinkle * pop(u * 1.1) * grow, WARM, 1, 1.4)
  }
}

function disco(a: Attack, t: number, len: number) {
  const b = bossPose()
  drawSpiral(t, len)
  const D = ATK.disco
  for (let k = 0; k < discoBalls(a); k++) {
    const L = discoLandings(a, k)
    const thrown = D.first + k * D.gap
    // where the ball is
    if (t >= thrown && t < L[L.length - 1].t + 300) {
      let p: Vector3
      if (t < L[0].t) {
        const u = (t - thrown) / D.flight
        p = at(b.x + (L[0].x - b.x) * u, ARENA.y + 6 + (D.ballR - 6) * u + 7 * pop(u), b.z + (L[0].z - b.z) * u)
      } else {
        let i = 0
        while (i < L.length - 1 && t >= L[i + 1].t) i++
        if (i < L.length - 1) {
          const u = (t - L[i].t) / (L[i + 1].t - L[i].t)
          p = at(L[i].x + (L[i + 1].x - L[i].x) * u, ARENA.y + D.ballR + (3.2 - i * 0.5) * pop(u),
            L[i].z + (L[i + 1].z - L[i].z) * u)
        } else p = at(L[i].x, ARENA.y + D.ballR, L[i].z)
      }
      const gone = Math.max(0, t - L[L.length - 1].t) / 300
      const s = D.ballR * (1 - gone)
      model(balls, p, Quaternion.fromEulerDegrees(0, t * 0.4 + k * 40, 0), Vector3.create(s, s, s))
    }
    for (const l of L) {
      if (t >= l.t - D.warn && t < l.t + D.hit + 80) warn(l.x, l.z, D.radius, t - (l.t - D.warn))
      if (t >= l.t && t < l.t + 380) shock(l.x, l.z, D.radius, (t - l.t) / 380)
    }
  }
}

/** A cloud of red smoke settling over the floor where a bomb blew: a few big clouds over a flat patch the size of its
 * circle, barely drifting, fading (the Lightning skill's smoke, src/client/skillFx.ts, in red). */
function smokeAt(x: number, z: number) {
  const e = engine.addEntity()
  smokes.push({ e, until: Date.now() + SMOKE_MS })
  const r = ATK.bomb.radius
  Transform.createOrReplace(e, { position: at(x, ARENA.y + 1, z) })
  ParticleSystem.createOrReplace(e, {
    active: true, rate: 0, lifetime: 1, maxParticles: 10, gravity: 0, loop: false,
    initialSize: { start: 3.5, end: 5.5 }, sizeOverTime: { start: 0.85, end: 1.3 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    initialColor: { start: Color4.create(1, 0.27, 0.45, 0.9), end: Color4.create(0.9, 0.2, 0.38, 0.85) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEX + 'p_smoke_cloud.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(r * 1.6, 0.1, r * 1.6) }),
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    bursts: { values: [{ time: 0, count: 10, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

function bombs(a: Attack, t: number) {
  const B = ATK.bomb
  const boss = bossPose()
  for (let k = 0; k < bombCount(a); k++) {
    const b = bomb(a, k)
    // the ball: lobbed high from the panda, gone as it lands (and blows)
    if (t >= b.thrown && t < b.blows) {
      const u = (t - b.thrown) / B.flight
      const p = at(boss.x + (b.x - boss.x) * u, ARENA.y + 6 + (ATK.disco.ballR - 6) * u + 11 * pop(u), boss.z + (b.z - boss.z) * u)
      const s = ATK.disco.ballR
      model(balls, p, Quaternion.fromEulerDegrees(0, t * 0.4 + k * 40, 0), Vector3.create(s, s, s))
    }
    if (t >= b.thrown && t < b.blows + B.hit + 80) warn(b.x, b.z, B.radius, t - b.thrown)
    // the burst
    if (t >= b.blows && t < b.blows + 450) {
      const u = (t - b.blows) / 450
      put(glints, at(b.x, ARENA.y + 2, b.z), 12 * pop(u * 1.2), WHITE, 1, 1.4)
      shock(b.x, b.z, B.radius, u)
      put(shocks, at(b.x, FLOOR_Y + 0.02, b.z), B.radius * 2 * (0.3 + 0.8 * u), DANGER, (1 - u) * 0.8, DANGER_GLOW * 2)
      const key = a.id * 64 + k
      if (!blown.has(key)) {
        blown.add(key)
        smokeAt(b.x, b.z)
      }
    }
  }
}

function glitch(a: Attack, t: number) {
  const G = ATK.glitch
  const r = glitchRound(a, t)
  const g = glitchCopies(a, r.k)
  for (let i = 0; i < copies.length; i++) {
    const c = g.copies[i]
    const cp = copies[i]
    const on = r.t >= G.flicker && r.t < G.burst && Math.sin(r.t / 45 + i * 2.1) < 0.7
    show(cp.root, on)
    show(cp.model, on)
    if (r.t >= G.flicker && r.t < G.burst) {
      Transform.createOrReplace(cp.root, {
        position: at(c.x, BOSS.y, c.z),
        rotation: Quaternion.fromEulerDegrees(0, c.face + 180, 0),
        scale: Vector3.create(BOSS.scale, BOSS.scale, BOSS.scale)
      })
    } else if (r.t >= G.burst && r.t < G.burst + 350) {
      const k = (r.t - G.burst) / 350
      put(glints, at(c.x, ARENA.y + 3, c.z), 11 * pop(k * 1.2), WHITE, 1, 1.4)
      shock(c.x, c.z, G.radius, k)
    }
  }
}

function bars(a: Attack, t: number) {
  for (let k = 0; k < barCount(a); k++) {
    const b = bar(a, k)
    if (t < b.moveAt || !barOn(a, k, t)) continue
    const r = (b.angle * Math.PI) / 180
    const pos = barPos(a, k, t)
    // bolts along the wall (across the way it sweeps), overlapping, each turned on its side (its plane rolled a
    // quarter turn: the bolt's length along the wall, its width the wall's height), every other one flipped
    const len = b.angle % 180 === 0 ? WALL_LEN : 2 * (FLOOR.hz + WALL_OVER)
    const n = boltsAlong(len)
    const step = BOLT.len * BOLT.step
    const h = ATK.bars.h
    const rot = Quaternion.multiply(Quaternion.fromEulerDegrees(0, b.angle, 0), Quaternion.fromEulerDegrees(0, 0, 90))
    const cx = ARENA.x + Math.sin(r) * pos
    const cz = ARENA.z + Math.cos(r) * pos
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * step
      model(bolts, at(cx + Math.cos(r) * u, ARENA.y + h / 2, cz - Math.sin(r) * u), rot,
        Vector3.create(i % 2 ? -h : h, BOLT.len, 1))
    }
  }
}

function slam(a: Attack, t: number) {
  const S = ATK.slam
  const now = Math.floor(t / S.wave)
  // this wave and the next (its paws come a moment early: their circles show from its start); the circles until the
  // hit is over, the rings as the paws land
  for (let k = now; k <= now + 1; k++) {
    const s = slamPaws(a, k)
    if (!s) continue
    const w = t - k * S.wave
    const land = S.rise + S.down
    for (const p of s.paws) {
      if (w >= -S.lead && w < land + S.hit) warn(p.x, p.z, S.radius, w + S.lead)
      if (w >= land && w < land + 450) {
        const u = (w - land) / 450
        shock(p.x, p.z, S.radius * 1.3, u)
        put(shocks, at(p.x, FLOOR_Y + 0.02, p.z), S.radius * 2 * (0.4 + 0.7 * u), DANGER, (1 - u) * 0.8, DANGER_GLOW * 2)
      }
    }
  }
}

export function setupAttackFx() {
  setup()
  onArenaLoad(setupArenaParts)
  engine.addSystem(function attackFxSystem() {
    const n = arenaLoaded() && currentPlace() === 'arena' ? attackNow() : null
    if (n) {
      const { attack: a, t, length } = n
      if (a.kind === Atk.GLITTER) glitter(a, t)
      else if (a.kind === Atk.DISCO) disco(a, t, length)
      else if (a.kind === Atk.GLITCH) glitch(a, t)
      else if (a.kind === Atk.BARS) bars(a, t)
      else if (a.kind === Atk.SLAM) slam(a, t)
      else if (a.kind === Atk.BOMB) bombs(a, t)
    }
    if (arenaLoaded() && currentPlace() === 'arena') push()
    if (!n) blown.clear()
    for (let i = smokes.length - 1; i >= 0; i--) {
      if (Date.now() < smokes[i].until) continue
      engine.removeEntity(smokes[i].e)
      smokes.splice(i, 1)
    }
    if (!n || n.attack.kind !== Atk.GLITCH) {
      for (const c of copies) {
        show(c.root, false)
        show(c.model, false)
      }
    }
    if (spiral && (!n || n.attack.kind !== Atk.DISCO)) show(spiral, false)
    for (const p of pools) settle(p)
    settleModels(balls)
    settleModels(marks)
    settleModels(bolts)
  })
}
