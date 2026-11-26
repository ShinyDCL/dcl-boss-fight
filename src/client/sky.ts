import { ColorGradient, engine, EnvironmentFog, Skybox, SkyboxTime, Sun } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

/**
 * The sky: Decentraland's own sky (its clouds and sun) at a fixed afternoon, recoloured hyperpop: a cobalt-violet zenith
 * over a candy-pink horizon. The sky colours are also the ambient light, so they set the mood of every surface.
 * Desktop only (mobile keeps the default sky).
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
 * The boss's entrance (src/client/drop.ts): the sky washed with candy colours turning round the wheel (`ms`: how long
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

export function setSky(p: Palette, cloudsSpeed = CLOUDS_SPEED) {
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: { zenith: g(p.zenith), horizon: g(p.horizon), nadir: g(p.nadir), rim: g(p.rim) },
    clouds: { opacity: 0.9, speed: cloudsSpeed, color: g(p.clouds) }
  })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: g(p.fog), density: p.fogDensity })
  Sun.createOrReplace(engine.RootEntity, { color: g(p.sun), intensity: p.sunIntensity, visible: true, direction: SUN_DIR })
}

export function setupSky() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: TIME })
  setSky(LOBBY_SKY)
}
