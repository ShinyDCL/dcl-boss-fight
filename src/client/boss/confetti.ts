import {
  engine, Entity, ParticleSystem, PBParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { TEXTURES, after } from '../util'

/**
 * The boss's confetti as it is beaten (src/client/boss/boss.ts): a pour and a shower, each its own emitters (one played
 * again with the same settings did not fire again; p_confetti.png: a cluster of pieces, white, tinted by the
 * particles' colours). In two of the game's candy colours, the lobby sky's pink and violet, each from deep to light,
 * one emitter each (a particle's colour is picked between two, so two far apart give greys in between). The pieces stay
 * solid and shrink away at the end (fading out, they were see-through, and greyed, most of their life).
 */

const c = (r: number, g: number, b: number) => Color4.create(r, g, b, 1)
/** each emitter's colours, deep to light (a piece gets one between the two) */
const COLORS: [Color4, Color4][] = [
  [c(0.85, 0.12, 0.55), c(1, 0.65, 0.88)],
  [c(0.42, 0.16, 0.85), c(0.8, 0.62, 1)]
]
/** a piece's size (m) */
const SIZE = { min: 1.3, max: 2.6 }
const SOLID = { start: Color4.White(), end: Color4.White() }
let shower: Entity[] = []

/** Confetti from p: an emitter in each colour, `each` its settings. */
function confetti(p: Vector3, each: Partial<PBParticleSystem>): Entity[] {
  return COLORS.map(([a, b]) => {
    const e = engine.addEntity()
    Transform.create(e, { position: p })
    ParticleSystem.create(e, {
      initialColor: { start: a, end: b }, colorOverTime: SOLID,
      initialSize: { start: SIZE.min, end: SIZE.max }, sizeOverTime: { start: 1, end: 0 },
      texture: { src: TEXTURES + 'p_confetti.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 180),
      ...each
    })
    return e
  })
}

/** Confetti pouring out of p (over `radius` m round it) till the returned stop is called: then no more, the last
 * pieces falling. */
export function confettiPour(p: Vector3, radius: number) {
  const es = confetti(p, {
    rate: 24, loop: true, lifetime: 1.6, maxParticles: 60, gravity: 1.2,
    initialVelocitySpeed: { start: 3, end: 8 }, shape: ParticleSystem.Shape.Sphere({ radius }),
    bursts: { values: [{ time: 0, count: 24, cycles: 1, interval: 0.01, probability: 1 }] }
  })
  return () => {
    for (const e of es) ParticleSystem.getMutable(e).active = false
    after(2000, () => es.forEach((e) => engine.removeEntity(e)))
  }
}

/** The victory: confetti raining from where the boss was, till stopVictoryShower. */
export function victoryShower(p: Vector3) {
  stopVictoryShower()
  shower = confetti(p, {
    rate: 20, lifetime: 3.6, maxParticles: 80, gravity: 0.5, loop: true,
    initialSize: { start: 2, end: 3.5 },        // (bigger than the rest: rain from high up)
    initialVelocitySpeed: { start: 6, end: 14 }, shape: ParticleSystem.Shape.Sphere({ radius: 3 }),
    rotationOverTime: Quaternion.fromEulerDegrees(200, 90, 40),
    bursts: { values: [{ time: 0, count: 50, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

export function stopVictoryShower() {
  for (const e of shower) engine.removeEntity(e)
  shower = []
}
