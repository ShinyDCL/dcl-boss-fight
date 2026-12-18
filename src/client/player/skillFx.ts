import {
  Billboard, BillboardMode, engine, Entity, GltfContainer, LightSource, MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { SKILLS } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { smoothstep } from '../../shared/util'
import { AWAY, MODELS, TEXTURES, after, glowMaterial } from '../util'
import { skillLanded } from '../boss/boss'

/**
 * How the players' attacks look, played by every client from the moment they start (its own player's at once, the
 * others' when the server tells them) - the impact exactly when it lands, not waiting for the server's word, which
 * only brings the damage. Sized for the panda (it stands over a skill's circle, hiding what lies on the floor under it,
 * so most of it rises or spreads out past it). Each piece is a glowing picture on a plane, moved, turned, grown and
 * faded frame by frame, then gone (but the Spikes' spikes, which are models): the bolts and the burst in their own
 * colours (AI-generated pictures),
 * the rings white, tinted here (asset_pipeline/lib/paint.py).
 * - the Shockwave (pink): a big pink burst at the panda's waist and another lying on the floor, pink lightning close
 *   round the circle's middle, two shockwaves racing out just past its edge, a pink light flashing over the floor
 * - the Lightning (blue): a big blue bolt striking down from high above, full size from its first moment, striking
 *   again mirrored a moment later, two smaller ones beside it; a few big blue-shaded smoke clouds settling over the
 *   floor round it and thinning away there, a blue ring on the floor, a blue light flashing
 * - the Spikes (green): three rings of green crystal spikes (one ring model, Arena_SpikesRing, stretched to each)
 *   pushed up out of the floor one ring after another, very quickly, from near the middle out to the circle's edge,
 *   smaller going in, leaning outwards from their feet, each ring drawing back down; a few green-shaded smoke
 *   clouds settling over the circle (fewer and smaller than the Lightning's), a green ring racing out over the floor,
 *   a green light flashing
 * At most one flash a skill (photosensitivity: well under 3 a second).
 */

const FLOOR = ARENA.y + 0.07
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
const PINK = Color3.create(1, 0.35, 0.75)
/** the Shockwave's second ring: a paler pink */
const LIGHT_PINK = Color3.create(1, 0.6, 0.85)
const BLUE = Color3.create(0.3, 0.65, 1)
const GREEN = Color3.create(0.35, 1, 0.35)
const PLAIN = Color3.create(1, 1, 1)

/** how long a marker ring takes to pop up (ms) */
const POP_MS = 180

/** A marker ring popping up (the aiming circle, the boss's red warnings): its size (0 to 1, a little past 1 on the
 * way) `ms` after it showed. */
export function popIn(ms: number) {
  const k = Math.min(1, Math.max(0, ms / POP_MS)) - 1
  return 1 + 2.7 * k * k * k + 1.7 * k * k
}

/**
 * Where each picture is in its file, as a plane's corners (u, v: 0..1, v up), both its faces: fx_atlas.png holds the
 * painted effects' pictures (asset_pipeline/lib/paint.py FX_CELLS: the shockwave ring, the boss's glint, ...),
 * fx_skills.png the skills' pictures made outside (asset_pipeline/README.md: the blue bolt, the pink one, each 256 x 512,
 * then the Shockwave's burst, 512 square, side by side). A pixel in from each picture's edges, so none picks up its
 * neighbour's. The corners go in the Explorer's order (its PlaneFactory): the front bottom-left,
 * top-left, top-right, bottom-right, then the back bottom-right, top-right, top-left, bottom-left.
 */
function corners(u0: number, v0: number, u1: number, v1: number) {
  return [u0, v0, u0, v1, u1, v1, u1, v0, u1, v0, u1, v1, u0, v1, u0, v0]
}
/** the effects' atlas, the skills' sheet: each its file, its size (px) */
export const FX = { file: 'fx_atlas.png', w: 1024, h: 1024 }
const SKILL_FX = { file: 'fx_skills.png', w: 1024, h: 512 }
/** A cell of a sheet (x, y, w, h px, its top row first). */
function cell(sheet: { w: number; h: number }, x: number, y: number, w: number, h: number) {
  return corners((x + 1) / sheet.w, 1 - (y + h - 1) / sheet.h, (x + w - 1) / sheet.w, 1 - (y + 1) / sheet.h)
}
export const UV = {
  shock: cell(FX, 256, 512, 256, 256), glint: cell(FX, 512, 0, 512, 512),
  bolt: cell(SKILL_FX, 0, 0, 256, 512), boltPink: cell(SKILL_FX, 256, 0, 256, 512), burst: cell(SKILL_FX, 512, 0, 512, 512)
}

/** a picture: its file, the part of it (UV), its colour and glow */
type Look = { tex: string; uvs?: number[]; color: Color3; glow: number }
const SHOCK = (color: Color3, glow: number): Look => ({ tex: FX.file, uvs: UV.shock, color, glow })
type Pose = { position: Vector3; rotation: Quaternion; scale: Vector3; alpha: number }
type Piece = { e: Entity; look: Look; t0: number; dur: number; alpha: number; step: (k: number) => Partial<Pose> }

const live: Piece[] = []
let light: Entity | null = null
let lightUntil = 0
let lightFrom = 0
let lightPeak = 0

function paint(e: Entity, look: Look, alpha: number) {
  glowMaterial(e, look.tex, look.color, look.glow * alpha, alpha)
}

/** A picture on a new plane, played from t0 (ms, Date.now) for dur ms: `step` gives its pose at k (0..1) of the way;
 * gone after. */
function piece(look: Look, t0: number, dur: number, step: (k: number) => Partial<Pose>, face?: BillboardMode) {
  const e = engine.addEntity()
  Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
  MeshRenderer.setPlane(e, look.uvs)
  if (face !== undefined) Billboard.create(e, { billboardMode: face })
  paint(e, look, 0)
  live.push({ e, look, t0, dur, alpha: 0, step })
}

const out = (k: number) => 1 - (1 - k) * (1 - k)
const flat = (x: number, z: number, lift: number, size: number, turn = 0) => ({
  position: Vector3.create(x, FLOOR + lift, z),
  rotation: Quaternion.multiply(Quaternion.fromEulerDegrees(0, turn, 0), FLAT),
  scale: Vector3.create(size, size, 1)
})
/** A bolt (`uvs`: the blue or the pink; a billboard turning only round the upright) standing at (x, z), h tall (as wide
 * as half that; negative `way`: mirrored), flickering (`dim`: how faint between flickers), fading out over its last
 * part. */
const bolt = (uvs: number[], t0: number, dur: number, x: number, z: number, h: number, way = 1, dim = 0.2, glow = 1.1) =>
  piece({ tex: SKILL_FX.file, uvs, color: PLAIN, glow }, t0, dur, (k) => ({
    position: Vector3.create(x, FLOOR + h / 2, z), scale: Vector3.create((way * h) / 2, h, 1),
    alpha: (Math.floor(k * 7) % 2 === 0 ? 1 : dim) * (k < 0.6 ? 1 : 1 - smoothstep((k - 0.6) / 0.4))
  }), BillboardMode.BM_Y)

/** A skill (its SKILLS index; an aimed one) at (x, z), cast now: its impact as it lands. */
export function skillFx(kind: number, x: number, z: number) {
  const skill = SKILLS[kind]
  const now = Date.now()
  const land = now + skill.delayMs
  const r = skill.radius
  if (kind === 0) shockwave(x, z, r, land)
  else if (kind === 1) lightning(x, z, r, land)
  else spikes(x, z, r, land)
  // (the panda and the hearts it catches shaking as it strikes)
  later(land, () => skillLanded(kind, x, z))
}

function shockwave(x: number, z: number, r: number, land: number) {
  piece({ tex: SKILL_FX.file, uvs: UV.burst, color: PLAIN, glow: 1.1 }, land, 450, (k) => ({
    position: Vector3.create(x, FLOOR + 2.5, z), scale: Vector3.scale(Vector3.One(), 10 * Math.min(1, k / 0.18)),
    alpha: k < 0.18 ? 1 : 1 - smoothstep((k - 0.18) / 0.82)
  }), BillboardMode.BM_ALL)
  piece(SHOCK(PINK, 1.1), land, 650, (k) => ({
    ...flat(x, z, 0.1, r * 2 * (0.4 + 0.85 * out(k))), alpha: (1 - k) ** 1.5
  }))
  piece(SHOCK(LIGHT_PINK, 1.0), land + 90, 650, (k) => ({
    ...flat(x, z, 0.12, r * 2 * (0.3 + 0.7 * out(k))), alpha: (1 - k) ** 1.5 * 0.8
  }))
  piece({ tex: SKILL_FX.file, uvs: UV.burst, color: PLAIN, glow: 0.9 }, land, 500, (k) => ({
    ...flat(x, z, 0.08, r * 2 * (0.9 + 0.5 * out(k)), 40 * k), alpha: 1 - smoothstep(k)
  }))
  for (let i = 0; i < 5; i++) {
    const a = (i / 5 + Math.random() * 0.12) * Math.PI * 2
    const d = r * (0.45 + Math.random() * 0.2)                // close round the middle, together
    const h = 6 + Math.random() * 2.5
    bolt(UV.boltPink, land + i * 40, 300, x + Math.cos(a) * d, z + Math.sin(a) * d, h, i % 2 ? -1 : 1)
  }
  later(land, () => flashLight(x, z, PINK, 150000))
}

function lightning(x: number, z: number, r: number, land: number) {
  // the strike: one big bolt from high above (full size at once, holding), the same bolt mirrored striking again a
  // moment later, two smaller ones beside it
  bolt(UV.bolt, land, 650, x, z, 18, 1, 0.7)
  bolt(UV.bolt, land + 200, 350, x, z, 16, -1, 0.4)
  for (const [i, side] of [[0, 1], [1, -1]]) {
    const a = Math.random() * Math.PI * 2
    bolt(UV.bolt, land + 60 + i * 70, 300, x + Math.cos(a) * r * 0.9 * side, z + Math.sin(a) * r * 0.9 * side,
      10, side)
  }
  piece(SHOCK(BLUE, 1.0), land, 600, (k) => ({
    ...flat(x, z, 0.1, r * 2 * (0.5 + 1.3 * out(k))), alpha: (1 - k) ** 1.5 * 0.8
  }))
  later(land, () => {
    smokeOut('blue', x, z, r)
    flashLight(x, z, BLUE, 170000)
  })
}

/** the Spikes: rings this far apart in time (ms), each ring's whole life (pushed up out of the floor fast, held, drawn
 * back down into it), and its rings: one ring of spikes (Arena_SpikesRing: 11 round a circle 1 m round, 1 m tall:
 * asset_pipeline/models/arena.py SPIKE_RING) shown as rings `at` of the circle's radius out, each stretched across to it
 * and up to its spikes' height (`h`: smaller going in), each turned a third of a spike's step from the one before, the
 * whole cast turned at random, each sunk at first by its tallest spike (1.2 times `h`); `casts`: how many casts' worth
 * are made up front (hidden, so they have loaded by the time they show; taken in turn) */
const SPIKES = { gap: 70, life: 520, at: [0.35, 0.68, 0.95], h: [2.8, 3.39, 3.78], step: 360 / 11, casts: 2 }
/** each cast's worth: its rings */
const spikePool: Entity[][] = []
let nextCast = 0
/** the rings showing: which, from when (ms, Date.now), where, how big, how tall (its tallest spike) */
type Sprout = { e: Entity; t0: number; x: number; z: number; scale: Vector3; top: number }
let sprouts: Sprout[] = []

function spikes(x: number, z: number, r: number, land: number) {
  const turn = Math.random() * 360
  const rings = spikePool[nextCast++ % spikePool.length]
  rings.forEach((e, i) => {
    sprouts = sprouts.filter((s) => s.e !== e)
    const d = r * SPIKES.at[i]
    const top = SPIKES.h[i] * 1.2
    Transform.createOrReplace(e, {
      position: Vector3.create(x, FLOOR - top, z),
      rotation: Quaternion.fromEulerDegrees(0, turn + (i * SPIKES.step) / 3, 0),
      scale: Vector3.Zero()
    })
    sprouts.push({ e, t0: land + (i + 1) * SPIKES.gap, x, z, scale: Vector3.create(d, SPIKES.h[i], d), top })
  })
  piece(SHOCK(GREEN, 1.1), land, 600, (k) => ({
    ...flat(x, z, 0.1, r * 2 * (0.2 + 0.9 * out(k))), alpha: (1 - k) ** 1.5
  }))
  later(land, () => {
    smokeOut('green', x, z, r)
    flashLight(x, z, GREEN, 140000)
  })
}

// --- smoke settling over the floor (a new emitter each strike, gone once it has faded: one set again with the same
// settings did not fire again; at most SMOKE_MAX at once, the oldest going first) ---------------------------------
// A few big clouds (an AI-generated picture of real smoke) over a flat patch of floor round the strike, barely
// drifting (no gravity: they neither rise nor sink), half sunk into the floor so they lie on it, swelling a little as
// they thin away, shaded in their skill's colour: the Lightning's blue; the Spikes' fewer, smaller and green. Both
// spread over their circle.
const SMOKE = {
  blue: { count: 10, size: [3.5, 5.5], spread: 1.6, from: Color4.create(0.53, 0.63, 0.75, 0.9),
    to: Color4.create(0.44, 0.56, 0.74, 0.85) },
  green: { count: 7, size: [2.6, 4], spread: 1.5, from: Color4.create(0.55, 0.85, 0.55, 0.85),
    to: Color4.create(0.4, 0.7, 0.45, 0.8) }
}

/** how long a strike's smoke emitter is kept (ms: its clouds' lifetime and more), and how many at most at once, every
 * player's strikes together (one player has at most 2 going: a Lightning's and a Spikes'; a big party's would pile up,
 * so past this the oldest goes, its clouds with it) */
const SMOKE_MS = 2500
const SMOKE_MAX = 6
/** the strikes' emitters, oldest first, and when each goes */
const smokes: { e: Entity; until: number }[] = []

function smokeOut(look: 'blue' | 'green', x: number, z: number, r: number) {
  const s = SMOKE[look]
  if (smokes.length >= SMOKE_MAX) engine.removeEntity(smokes.shift()!.e)
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(x, FLOOR + 1, z) })
  smokes.push({ e, until: Date.now() + SMOKE_MS })
  ParticleSystem.create(e, {
    active: true, rate: 0, lifetime: 1, maxParticles: s.count, gravity: 0, loop: false,
    initialSize: { start: s.size[0], end: s.size[1] }, sizeOverTime: { start: 0.85, end: 1.3 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    initialColor: { start: s.from, end: s.to },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEXTURES + 'p_smoke_cloud.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(r * s.spread, 0.1, r * s.spread) }),
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    bursts: { values: [{ time: 0, count: s.count, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

// --- the light flashing over the floor --------------------------------------------------------------------------
const LIGHT_MS = 320

function flashLight(x: number, z: number, color: Color3, intensity: number) {
  if (!light) {
    light = engine.addEntity()
    Transform.create(light)
  }
  Transform.getMutable(light).position = Vector3.create(x, FLOOR + 4, z)
  lightFrom = Date.now()
  lightUntil = lightFrom + LIGHT_MS
  lightPeak = intensity
  LightSource.createOrReplace(light, { type: LightSource.Type.Point({}), color, intensity, range: 40 })
}

/** Run `fn` at `at` (ms, Date.now). */
function later(at: number, fn: () => void) {
  after(at - Date.now(), fn)
}

export function setupSkillFx() {
  for (let c = 0; c < SPIKES.casts; c++) {
    spikePool.push(SPIKES.at.map(() => {
      const e = engine.addEntity()
      Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
      GltfContainer.create(e, {
        src: MODELS + 'Arena_SpikesRing.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
      })
      return e
    }))
  }
  engine.addSystem(function skillFxSystem() {
    const now = Date.now()
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i]
      if (now < p.t0) continue
      const k = Math.min(1, (now - p.t0) / p.dur)
      const pose = p.step(k)
      const t = Transform.getMutable(p.e)
      if (pose.position) t.position = pose.position
      if (pose.rotation) t.rotation = pose.rotation
      if (pose.scale) t.scale = pose.scale
      const alpha = Math.max(0, Math.min(1, pose.alpha ?? 1))
      if (Math.abs(alpha - p.alpha) > 0.04 || (alpha === 0) !== (p.alpha === 0)) {
        p.alpha = alpha
        paint(p.e, p.look, alpha)
      }
      if (k >= 1) {
        engine.removeEntity(p.e)
        live.splice(i, 1)
      }
    }
    // the rings of spikes: pushed up out of the floor whole, held, drawn back down into it, then put away
    for (let i = sprouts.length - 1; i >= 0; i--) {
      const s = sprouts[i]
      if (now < s.t0) continue
      const k = Math.min(1, (now - s.t0) / SPIKES.life)
      const g = k < 0.25 ? out(k / 0.25) : k < 0.6 ? 1 : 1 - smoothstep((k - 0.6) / 0.4)
      const t = Transform.getMutable(s.e)
      t.scale = s.scale
      t.position = Vector3.create(s.x, FLOOR - s.top * (1 - g), s.z)
      if (k >= 1) {
        t.position = AWAY
        t.scale = Vector3.Zero()
        sprouts.splice(i, 1)
      }
    }
    // the smoke's emitters gone once their clouds have faded (all kept as long: the oldest first)
    while (smokes.length && now >= smokes[0].until) engine.removeEntity(smokes.shift()!.e)
    if (light && lightUntil) {
      const k = Math.min(1, (now - lightFrom) / LIGHT_MS)
      const ls = LightSource.getMutable(light)
      ls.intensity = lightPeak * (1 - k) * (1 - k)
      if (k >= 1) {
        ls.active = false
        lightUntil = 0
      }
    }
  })
}
