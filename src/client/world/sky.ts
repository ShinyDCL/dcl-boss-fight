import { ColorGradient, engine, EnvironmentFog, Skybox, SkyboxTime, Sun, TransitionMode } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'

import { rng } from '../../shared/attacks'
import { FIGHT_TIMING } from '../../shared/fight'
import { Phase } from '../../shared/schemas'
import { dropping } from '../player/drop'
import { currentPlace } from './places'
import { inParty, party, partyPhase, serverNow } from '../sync'

/**
 * The sky: Decentraland's own sky (its clouds and sun) at a fixed afternoon, recoloured hyperpop: a cobalt-violet zenith
 * over a candy-pink horizon. The sky colours are also the ambient light, so they set the mood of every surface. The
 * fight's three phases each have a sky of their own, each darker than the one before: bright candy in phase 1,
 * deeper in phase 2, dark in phase 3 (the sun weaker, a little more haze). Each party draws its three hues (pink,
 * purple, red, green, sky blue, teal, indigo) from its run number, so everyone in it sees the same skies, and no hue
 * comes twice in one fight. Victory is a golden candy sky; back to the afternoon in the lobby. Changes blend over a
 * few seconds. In the calm opening phases 2 and 3 (shared/fight.ts FIGHT_TIMING.switchMs) the sky turns: its clock
 * runs once round the day (the sun sets, night, it rises again) while the clouds whirl. Desktop only (mobile keeps
 * the default sky).
 */

type Palette = {
  zenith: Color4
  horizon: Color4
  rim: Color4
  nadir: Color4
  clouds: Color4
  fog: Color4
  sun: Color4
  fogDensity: number
  sunIntensity: number
}

const c = (r: number, g: number, b: number) => Color4.create(r, g, b, 1)

/** 14:00, in seconds (scene.json skyboxConfig.fixedTime holds the same, for before the code runs) */
const TIME = 14 * 3600
const DAY = 24 * 3600
const SUN_DIR = Vector3.create(-0.4, -0.8, 0.45)

export const LOBBY_SKY: Palette = {
  zenith: c(0.32, 0.4, 1.0),
  horizon: c(1.0, 0.52, 0.84),
  rim: c(1.25, 0.65, 1.0),
  nadir: c(0.55, 0.38, 0.95),
  clouds: c(1.0, 0.86, 0.98),
  fog: c(0.9, 0.55, 0.95),
  fogDensity: 0.0005,
  sun: c(1.0, 0.93, 0.9),
  sunIntensity: 1.15
}

const g = (col: Color4): ColorGradient => ({ keys: [{ time: 0, color: col }] })

const mixC = (a: Color4, b: Color4, k: number) =>
  Color4.create(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k, 1)

/** A candy colour round the colour wheel (h: 0..1). */
function candy(h: number, v: number) {
  const f = (n: number) => {
    const k = (n + h * 6) % 6
    return v * (1 - 0.7 * Math.max(0, Math.min(k, 4 - k, 1)))
  }
  return Color4.create(f(5), f(3), f(1), 1)
}

/** how fast the clouds turn normally, and while the boss makes its entrance (radians a second) */
const CLOUDS_SPEED = 0.008
const CLOUDS_WHIRL = 0.5

/**
 * The boss's entrance (src/client/player/drop.ts): the sky washed with candy colours turning round the wheel (`ms`: how long
 * it has been going), fading out as `k` goes 0..1 (back to the day), the clouds whirling round until it has settled.
 */
export function settleSky(k: number, ms: number) {
  const w = 0.65 * (1 - k) * (1 - k)
  const tint = (col: Color4, shift: number) => mixC(col, candy(ms / 900 + shift, 1), w)
  const p = LOBBY_SKY
  setSky({
    ...p,
    zenith: tint(p.zenith, 0),
    horizon: tint(p.horizon, 0.33),
    rim: tint(p.rim, 0.4),
    nadir: tint(p.nadir, 0.15),
    clouds: tint(p.clouds, 0.6),
    fog: tint(p.fog, 0.33)
  }, k < 1 ? CLOUDS_WHIRL : CLOUDS_SPEED)
}

/** (`sunFree`: the sun goes where the sky's clock puts it, not fixed at SUN_DIR) */
export function setSky(p: Palette, cloudsSpeed = CLOUDS_SPEED, sunFree = false) {
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: { zenith: g(p.zenith), horizon: g(p.horizon), nadir: g(p.nadir), rim: g(p.rim) },
    clouds: { opacity: 0.9, speed: cloudsSpeed, color: g(p.clouds) }
  })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: g(p.fog), density: p.fogDensity })
  Sun.createOrReplace(engine.RootEntity, {
    color: g(p.sun), intensity: p.sunIntensity, visible: true, direction: sunFree ? undefined : SUN_DIR
  })
}

const VICTORY_SKY: Palette = {
  zenith: c(0.5, 0.58, 1.0), horizon: c(1.0, 0.86, 0.5), rim: c(1.4, 1.1, 0.6), nadir: c(0.9, 0.6, 0.8),
  clouds: c(1.0, 0.97, 0.88), fog: c(1.0, 0.85, 0.7), fogDensity: 0.0004, sun: c(1.0, 0.95, 0.8), sunIntensity: 1.4
}

/** time's up: a dim twilight, darker than any of the fight's phases */
const TIMEUP_SKY: Palette = {
  zenith: c(0.06, 0.05, 0.2), horizon: c(0.3, 0.12, 0.32), rim: c(0.45, 0.2, 0.45), nadir: c(0.04, 0.03, 0.12),
  clouds: c(0.3, 0.26, 0.42), fog: c(0.18, 0.1, 0.26), fogDensity: 0.0018, sun: c(0.7, 0.55, 0.85), sunIntensity: 0.45
}

/** the hues a fight's phases draw from (no orange or yellow: darkened for the later phases they turn brown / olive) */
const HUES: Color4[] = [
  c(1.0, 0.32, 0.68), // pink
  c(0.62, 0.28, 1.0), // purple
  c(1.0, 0.16, 0.14), // red
  c(0.28, 0.92, 0.42), // green
  c(0.3, 0.64, 1.0), // sky blue
  c(0.06, 0.88, 0.8), // teal
  c(0.26, 0.24, 1.0) // indigo
]

/**
 * How each phase tones its hue: v = brightness, zw / hw = how much white is mixed into the zenith / horizon (less is
 * more saturated), zm = the zenith's brightness against the horizon's.
 */
const STAGES = [
  { v: 1.0, zw: 0.18, hw: 0.38, zm: 1.0, fogDensity: 0.0004, sunIntensity: 1.4 },
  { v: 0.72, zw: 0.05, hw: 0.14, zm: 0.75, fogDensity: 0.0007, sunIntensity: 0.98 },
  { v: 0.38, zw: 0.02, hw: 0.08, zm: 0.5, fogDensity: 0.0014, sunIntensity: 0.72 }
]

/** A hue mixed with white (w) and scaled to a brightness (v), its weaker channels pushed down (fed straight in, a pink
 * comes out pale and greyish on screen): only the colour gets stronger. */
const SATURATE = 1.25
const lin = (x: number) => Math.pow(x, SATURATE)
const white = (col: Color4, w: number, v: number) =>
  c(lin(col.r + (1 - col.r) * w) * v, lin(col.g + (1 - col.g) * w) * v, lin(col.b + (1 - col.b) * w) * v)

function stagePal(hue: Color4, stage: number): Palette {
  const s = STAGES[stage]
  const horizon = white(hue, s.hw, s.v)
  const zenith = white(hue, s.zw, s.v * s.zm)
  return {
    zenith,
    horizon,
    rim: c(horizon.r * 1.3, horizon.g * 1.3, horizon.b * 1.3),
    nadir: c(zenith.r * 0.8, zenith.g * 0.8, zenith.b * 0.8),
    clouds: white(hue, 0.7, Math.min(1, s.v * 1.1)),
    fog: white(hue, s.hw * 0.6, s.v * 0.9),
    sun: white(hue, 0.9, 1),
    fogDensity: s.fogDensity,
    sunIntensity: s.sunIntensity
  }
}

/** A fight's three phase hues (indexes into HUES): a shuffle of them seeded by its run number. */
function fightHues(seed: number): number[] {
  const rand = rng((seed * 2654435761) >>> 0)
  const order = HUES.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order.slice(0, STAGES.length)
}

/** Phase `stage`'s hue (0..2) in this fight, the one its sky is toned from: the keyboard's light show uses it
 * (src/client/floor/floor.ts). */
export function stageHue(stage: number): Color3 {
  const h = HUES[fightHues(party()?.runId ?? 0)[stage] ?? 0]
  return Color3.create(h.r, h.g, h.b)
}

let palSeed = -1
let stagePals: Palette[] = []

/** The sky for a phase of the fight (the lobby's outside it). */
function phaseSky(ph: Phase): Palette {
  if (ph === Phase.VICTORY) return VICTORY_SKY
  if (ph === Phase.TIMEUP) return TIMEUP_SKY
  if (ph < Phase.P1 || ph > Phase.P3) return LOBBY_SKY
  const seed = party()?.runId ?? 0
  if (seed !== palSeed) {
    palSeed = seed
    stagePals = fightHues(seed).map((h, i) => stagePal(HUES[h], i))
  }
  return stagePals[ph - Phase.P1]
}
/** how long the sky takes to change (ms), and how often it is redrawn while it does (seconds) */
const BLEND_MS = 3000
const STEP = 0.1

function mixPalette(a: Palette, b: Palette, k: number): Palette {
  return {
    zenith: mixC(a.zenith, b.zenith, k), horizon: mixC(a.horizon, b.horizon, k), rim: mixC(a.rim, b.rim, k),
    nadir: mixC(a.nadir, b.nadir, k), clouds: mixC(a.clouds, b.clouds, k), fog: mixC(a.fog, b.fog, k),
    sun: mixC(a.sun, b.sun, k), fogDensity: a.fogDensity + (b.fogDensity - a.fogDensity) * k,
    sunIntensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * k
  }
}

/**
 * The sky turning once round the day: its clock moved on half a day at the calm's start and again `stepMs` later,
 * forwards (the client sweeps the sky through the times in between in one go, about a quarter of a day a second, so
 * each half takes about 2 s)
 */
const TURN = { steps: 2, stepMs: 2500 }
/** the time the sky's clock was last set to */
let clock = TIME

/** How long the calm opening this phase has been going (ms), or -1 outside one (or not in the arena's fight). */
function calmMs() {
  const ph = partyPhase()
  if ((ph !== Phase.P2 && ph !== Phase.P3) || currentPlace() !== 'arena' || !inParty()) return -1
  const ms = serverNow() - (party()?.phaseStartedAt ?? 0)
  return ms >= 0 && ms < FIGHT_TIMING.switchMs ? ms : -1
}

/** The sky's clock `ms` into a calm (-1: none, back to the afternoon by the shorter way round). */
function turnClock(ms: number) {
  const step = ms < 0 ? TURN.steps : Math.min(TURN.steps, Math.floor(ms / TURN.stepMs) + 1)
  const want = (TIME + (step * DAY) / TURN.steps) % DAY
  if (want === clock) return
  const forward = (want - clock + DAY) % DAY
  const transitionMode = forward <= DAY / 2 ? TransitionMode.TM_FORWARD : TransitionMode.TM_BACKWARD
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: want, transitionMode })
  clock = want
}

export function setupSky() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: TIME })
  setSky(LOBBY_SKY)
  let shown = LOBBY_SKY
  let from = LOBBY_SKY
  let to = LOBBY_SKY
  let since = 0
  let acc = 0
  let turning = false
  engine.addSystem(function skySystem(dt: number) {
    acc += dt
    if (acc < STEP) return
    acc = 0
    // (the drop's entrance has the sky meanwhile: settleSky, ending on the afternoon's)
    if (dropping()) {
      shown = from = to = LOBBY_SKY
      turning = false
      turnClock(-1)
      return
    }
    const ms = calmMs()
    turnClock(ms)
    const target = currentPlace() === 'arena' && inParty() ? phaseSky(partyPhase()) : LOBBY_SKY
    const now = Date.now()
    if (target !== to) {
      from = shown
      to = target
      since = now
    }
    if (shown === to && turning === ms >= 0) return
    turning = ms >= 0
    const k = Math.min(1, (now - since) / BLEND_MS)
    shown = k >= 1 ? to : mixPalette(from, to, k)
    setSky(shown, turning ? CLOUDS_WHIRL : CLOUDS_SPEED, turning)
  })
}
