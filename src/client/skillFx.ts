import {
  Billboard, BillboardMode, engine, Entity, GltfContainer, LightSource, Material, MaterialTransparencyMode,
  MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { SKILLS } from '../shared/fight'
import { ARENA } from '../shared/layout'

/**
 * How the players' attacks look, played by every client from the moment they start (its own player's at once, the
 * others' when the server tells them) - the impact exactly when it lands, not waiting for the server's word, which
 * only brings the damage. Sized for the panda (it stands over a skill's circle, hiding what lies on the floor under it,
 * so most of it rises or spreads out past it). Each piece is a glowing picture on a plane, moved, turned, grown and
 * faded frame by frame, then gone (but the Spikes' spikes, which are models): the bolts and the burst in their own
 * colours (AI-generated pictures),
 * the rings and the aiming circle white, tinted here (asset_pipeline/lib/paint.py).
 * - the Shockwave (pink): a big pink burst at the panda's waist and another lying on the floor, pink lightning close
 *   round the circle's middle, two shockwaves racing out just past its edge, a pink light flashing over the floor
 * - the Lightning (blue): a big blue bolt striking down from high above, full size from its first moment, striking
 *   again mirrored a moment later, two smaller ones beside it; a few big blue-shaded smoke clouds settling over the
 *   floor round it and thinning away there, a blue ring on the floor, a blue light flashing
 * - the Spikes (green): rings of green crystal spikes (a model: Arena_Spike) shooting up out of the floor one ring
 *   after another, very quickly, from the middle out to the circle's edge, small in the middle and bigger going out,
 *   leaning outwards from their feet (the middle one upright), each spike drawing back down; a few green-shaded smoke
 *   clouds settling over the circle (fewer and smaller than the Lightning's), a green ring racing out over the floor,
 *   a green light flashing
 * At most one flash a skill (photosensitivity: well under 3 a second).
 */

const TEX = 'assets/scene/models/textures/'
const FLOOR = ARENA.y + 0.07
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
const PINK = Color3.create(1, 0.35, 0.75)
const LILAC = Color3.create(0.7, 0.45, 1)
const BLUE = Color3.create(0.3, 0.65, 1)
const GREEN = Color3.create(0.35, 1, 0.35)
const PLAIN = Color3.create(1, 1, 1)
/** the circle's colour, aiming and cast, for every skill: warm white (red is the boss's danger colour) */
export const AIM = Color3.create(1, 0.93, 0.8)

/**
 * Where each picture is in its file, as a plane's corners (u, v: 0..1, v up), both its faces: two files hold two
 * pictures each, side by side - fx_rings.png the aiming circle (left) and the shockwave ring (right, both from
 * asset_pipeline/lib/paint.py), fx_bolts.png the blue bolt (left) and the pink one (right). A pixel in from the
 * middle, so neither picks up its neighbour's edge. The corners go in the Explorer's order (its PlaneFactory): the
 * front bottom-left, top-left, top-right, bottom-right, then the back bottom-right, top-right, top-left, bottom-left.
 */
function half(right: boolean, px: number) {
  const u0 = right ? 0.5 + 1 / px : 0
  const u1 = right ? 1 : 0.5 - 1 / px
  return [u0, 0, u0, 1, u1, 1, u1, 0, u1, 0, u1, 1, u0, 1, u0, 0]
}
export const UV = {
  target: half(false, 512), shock: half(true, 512), bolt: half(false, 1024), boltPink: half(true, 1024)
}

/** a picture: its file, the part of it (UV), its colour and glow */
type Look = { tex: string; uvs?: number[]; color: Color3; glow: number }
const CIRCLE: Look = { tex: 'fx_rings.png', uvs: UV.target, color: AIM, glow: 1.1 }
const SHOCK = (color: Color3, glow: number): Look => ({ tex: 'fx_rings.png', uvs: UV.shock, color, glow })
type Pose = { position: Vector3; rotation: Quaternion; scale: Vector3; alpha: number }
type Piece = { e: Entity; look: Look; t0: number; dur: number; alpha: number; step: (k: number) => Partial<Pose>;
  kept: boolean }

const live: Piece[] = []
/** the smoke's emitters: the Lightning's blue, the Spikes' green */
const smokes: Record<'blue' | 'green', Entity | null> = { blue: null, green: null }
let light: Entity | null = null
/** the circles marking where skills land, taken in turn: made up front, hidden, so their picture has loaded by the
 * time one shows (a fresh one would show as a blank white square for its first moments) */
const circles: Entity[] = []
let nextCircle = 0
let lightUntil = 0
let lightFrom = 0
let lightPeak = 0

function paint(e: Entity, look: Look, alpha: number) {
  const tex = Material.Texture.Common({ src: TEX + look.tex })
  Material.setPbrMaterial(e, {
    texture: tex, emissiveTexture: tex, emissiveColor: look.color, emissiveIntensity: look.glow * alpha,
    albedoColor: Color4.create(look.color.r, look.color.g, look.color.b, alpha),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
  })
}

const AWAY = Vector3.create(ARENA.x, ARENA.y - 30, ARENA.z)

/** A picture on a plane, played from t0 (ms, Date.now) for dur ms: `step` gives its pose at k (0..1) of the way
 * (`kept`: on a plane made up front, put away again after, else a new one, gone after). */
function piece(look: Look, t0: number, dur: number, step: (k: number) => Partial<Pose>, face?: BillboardMode,
  kept?: Entity) {
  const e = kept ?? engine.addEntity()
  if (kept) {
    // (taken again while still showing an earlier one: that one stops, or it would hide this one when it ends)
    for (let i = live.length - 1; i >= 0; i--) if (live[i].e === kept) live.splice(i, 1)
  } else {
    Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
    MeshRenderer.setPlane(e, look.uvs)
    if (face !== undefined) Billboard.create(e, { billboardMode: face })
    paint(e, look, 0)
  }
  live.push({ e, look, t0, dur, alpha: 0, step, kept: !!kept })
}

const smooth = (k: number) => k * k * (3 - 2 * k)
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
  piece({ tex: 'fx_bolts.png', uvs, color: PLAIN, glow }, t0, dur, (k) => ({
    position: Vector3.create(x, FLOOR + h / 2, z), scale: Vector3.create((way * h) / 2, h, 1),
    alpha: (Math.floor(k * 7) % 2 === 0 ? 1 : dim) * (k < 0.6 ? 1 : 1 - smooth((k - 0.6) / 0.4))
  }), BillboardMode.BM_Y)

/** A skill (its SKILLS index; an aimed one) at (x, z), cast now: its circle while it falls, then its impact as it
 * lands. */
export function skillFx(kind: number, x: number, z: number) {
  const skill = SKILLS[kind]
  const now = Date.now()
  const land = now + skill.delayMs
  const r = skill.radius
  const circle = circles[nextCircle++ % circles.length]
  piece(CIRCLE, now, skill.delayMs, () => ({ ...flat(x, z, 0, r * 2), alpha: 1 }), undefined, circle)
  if (kind === 0) shockwave(x, z, r, land)
  else if (kind === 1) lightning(x, z, r, land)
  else spikes(x, z, r, land)
}

function shockwave(x: number, z: number, r: number, land: number) {
  piece({ tex: 'fx_burst.png', color: PLAIN, glow: 1.1 }, land, 450, (k) => ({
    position: Vector3.create(x, FLOOR + 2.5, z), scale: Vector3.scale(Vector3.One(), 10 * Math.min(1, k / 0.18)),
    alpha: k < 0.18 ? 1 : 1 - smooth((k - 0.18) / 0.82)
  }), BillboardMode.BM_ALL)
  piece(SHOCK(PINK, 1.1), land, 650, (k) => ({
    ...flat(x, z, 0.1, r * 2 * (0.4 + 0.85 * out(k))), alpha: (1 - k) ** 1.5
  }))
  piece(SHOCK(LILAC, 1.0), land + 90, 650, (k) => ({
    ...flat(x, z, 0.12, r * 2 * (0.3 + 0.7 * out(k))), alpha: (1 - k) ** 1.5 * 0.8
  }))
  piece({ tex: 'fx_burst.png', color: PLAIN, glow: 0.9 }, land, 500, (k) => ({
    ...flat(x, z, 0.08, r * 2 * (0.9 + 0.5 * out(k)), 40 * k), alpha: 1 - smooth(k)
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

/** the Spikes: rings this far apart in time (ms), each spike's whole life (up fast, held, back down), how tall at full
 * size (m), how wide for its height (of the model's own shape), how far the outer ring leans out from upright (degrees;
 * the inner ones less), the rings' spikes (from the middle out) and how far out each ring stands (of the circle's
 * radius); the spikes (Arena_Spike) made up front, hidden, so they have loaded by the time they show, taken in turn
 * (two casts' worth) */
const SPIKES = {
  gap: 70, life: 520, h: 3.5, wide: 0.4, lean: 24, rings: [1, 5, 8, 11], at: [0, 0.35, 0.68, 0.95], pool: 50
}
const SPIKE_MODEL = 'assets/scene/models/Arena_Spike.glb'
const spikePool: Entity[] = []
let nextSpike = 0
/** the spikes showing: which, from when (ms, Date.now), how tall at full size */
type Sprout = { e: Entity; t0: number; h: number }
let sprouts: Sprout[] = []

function spikes(x: number, z: number, r: number, land: number) {
  SPIKES.rings.forEach((n, i) => {
    const d = r * SPIKES.at[i]
    const turn = Math.random() * Math.PI * 2
    const lean = (SPIKES.lean * SPIKES.at[i] * Math.PI) / 180
    for (let j = 0; j < n; j++) {
      const a = turn + (j / n) * Math.PI * 2
      const outward = Vector3.create(Math.cos(a), 0, Math.sin(a))
      // its foot on its ring, leaning out from it (its top further out)
      const up = Vector3.create(outward.x * Math.sin(lean), Math.cos(lean), outward.z * Math.sin(lean))
      const e = spikePool[nextSpike++ % spikePool.length]
      sprouts = sprouts.filter((s) => s.e !== e)
      Transform.createOrReplace(e, {
        position: Vector3.create(x + outward.x * d, FLOOR, z + outward.z * d),
        rotation: Quaternion.fromToRotation(Vector3.Up(), up),
        scale: Vector3.Zero()
      })
      // (small in the middle, bigger going out, each spike a little different)
      const h = SPIKES.h * (0.6 + 0.6 * SPIKES.at[i]) * (0.8 + Math.random() * 0.4)
      sprouts.push({ e, t0: land + i * SPIKES.gap, h })
    }
  })
  piece(SHOCK(GREEN, 1.1), land, 600, (k) => ({
    ...flat(x, z, 0.1, r * 2 * (0.2 + 0.9 * out(k))), alpha: (1 - k) ** 1.5
  }))
  later(land, () => {
    smokeOut('green', x, z, r)
    flashLight(x, z, GREEN, 140000)
  })
}

// --- smoke settling over the floor (one emitter each look, the latest strike's) ---------------------------------
// A few big clouds (an AI-generated picture of real smoke) over a flat patch of floor round the strike, barely
// drifting (no gravity: they neither rise nor sink), half sunk into the floor so they lie on it, swelling a little as
// they thin away, shaded in their skill's colour: the Lightning's blue; the Spikes' fewer, smaller and green. Both
// spread over their circle.
const SMOKE = {
  blue: { count: 10, size: [3.5, 5.5], spread: 1.6, from: Color4.create(0.7, 0.84, 1, 0.9),
    to: Color4.create(0.58, 0.74, 0.98, 0.85) },
  green: { count: 7, size: [2.6, 4], spread: 1.5, from: Color4.create(0.55, 0.85, 0.55, 0.85),
    to: Color4.create(0.4, 0.7, 0.45, 0.8) }
}

function smokeOut(look: 'blue' | 'green', x: number, z: number, r: number) {
  const s = SMOKE[look]
  let e = smokes[look]
  if (!e) {
    e = smokes[look] = engine.addEntity()
    Transform.create(e)
  }
  Transform.getMutable(e).position = Vector3.create(x, FLOOR + 1, z)
  ParticleSystem.createOrReplace(e, {
    active: true, rate: 0, lifetime: 1, maxParticles: s.count, gravity: 0, loop: false,
    initialSize: { start: s.size[0], end: s.size[1] }, sizeOverTime: { start: 0.85, end: 1.3 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    initialColor: { start: s.from, end: s.to },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEX + 'p_smoke_cloud.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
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

// --- timing ------------------------------------------------------------------------------------------------------
const queue: { at: number; fn: () => void }[] = []

function later(at: number, fn: () => void) {
  queue.push({ at, fn })
}

export function setupSkillFx() {
  for (let i = 0; i < 3; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY, rotation: FLAT, scale: Vector3.One() })
    MeshRenderer.setPlane(e, CIRCLE.uvs)
    paint(e, CIRCLE, 0)
    circles.push(e)
  }
  for (let i = 0; i < SPIKES.pool; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
    GltfContainer.create(e, { src: SPIKE_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    spikePool.push(e)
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
        if (p.kept) {
          paint(p.e, p.look, 0)
          Transform.getMutable(p.e).position = AWAY
        } else engine.removeEntity(p.e)
        live.splice(i, 1)
      }
    }
    // the spikes: shooting up, held, drawing back down into the floor, then put away
    for (let i = sprouts.length - 1; i >= 0; i--) {
      const s = sprouts[i]
      if (now < s.t0) continue
      const k = Math.min(1, (now - s.t0) / SPIKES.life)
      const g = k < 0.25 ? out(k / 0.25) : k < 0.6 ? 1 : 1 - smooth((k - 0.6) / 0.4)
      const w = s.h * SPIKES.wide * Math.min(1, 0.3 + g)
      const t = Transform.getMutable(s.e)
      t.scale = Vector3.create(w, Math.max(0.01, s.h * g), w)
      if (k >= 1) {
        t.position = AWAY
        t.scale = Vector3.Zero()
        sprouts.splice(i, 1)
      }
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      if (now < queue[i].at) continue
      const fn = queue[i].fn
      queue.splice(i, 1)
      fn()
    }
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
