import {
  engine, Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { TEXTURES, after } from '../util'

/**
 * The boss's confetti as it bursts (src/client/boss/boss.ts): a burst and a shower, each its own emitter (one played
 * again with the same settings did not fire again; p_confetti.png: a cluster of pieces, white, tinted by the
 * particles' colours).
 */

const WHITE = Color4.create(1, 1, 1, 1)
const FADE = { start: WHITE, end: Color4.create(1, 1, 1, 0) }
let shower: Entity | null = null

/** A big burst of confetti (the boss bursting). */
export function confettiBurst(p: Vector3, color: Color4, count = 50, speed = 9) {
  const e = engine.addEntity()
  Transform.create(e, { position: p })
  ParticleSystem.create(e, {
    rate: 0, loop: false, lifetime: 1.0, maxParticles: 120, gravity: 1.6,
    initialSize: { start: 0.6, end: 1.2 }, sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: speed * 0.4, end: speed },
    initialColor: { start: color, end: WHITE },
    colorOverTime: FADE,
    texture: { src: TEXTURES + 'p_confetti.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.3 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 180),
    bursts: { values: [{ time: 0, count, cycles: 1, interval: 0.01, probability: 1 }] }
  })
  after(2500, () => engine.removeEntity(e))
}

/** The victory: confetti raining from where the boss was, till stopVictoryShower. */
export function victoryShower(p: Vector3) {
  stopVictoryShower()
  shower = engine.addEntity()
  Transform.create(shower, { position: p })
  ParticleSystem.create(shower, {
    rate: 40, lifetime: 3.6, maxParticles: 160, gravity: 0.5, loop: true,
    initialSize: { start: 0.9, end: 1.6 }, sizeOverTime: { start: 1, end: 0.4 },
    initialVelocitySpeed: { start: 6, end: 14 },
    initialColor: { start: Color4.create(1, 0.45, 0.78, 1), end: Color4.create(1, 0.92, 0.45, 1) },
    colorOverTime: FADE,
    texture: { src: TEXTURES + 'p_confetti.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    shape: ParticleSystem.Shape.Sphere({ radius: 3 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(200, 90, 40), billboard: true,
    bursts: { values: [{ time: 0, count: 100, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

export function stopVictoryShower() {
  if (shower !== null) engine.removeEntity(shower)
  shower = null
}
