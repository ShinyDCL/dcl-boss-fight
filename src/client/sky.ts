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

export function setSky(p: Palette) {
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: { zenith: g(p.zenith), horizon: g(p.horizon), nadir: g(p.nadir), rim: g(p.rim) },
    clouds: { opacity: 0.9, speed: 0.008, color: g(p.clouds) }
  })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: g(p.fog), density: p.fogDensity })
  Sun.createOrReplace(engine.RootEntity, { color: g(p.sun), intensity: p.sunIntensity, visible: true, direction: SUN_DIR })
}

export function setupSky() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: TIME })
  setSky(LOBBY_SKY)
}
