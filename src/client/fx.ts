import {
  Billboard, BillboardMode, EasingFunction, engine, Entity, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace, TextShape, Transform, Tween
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { ARENA } from '../shared/layout'

/**
 * The fight's effects, pooled (made once, reused): damage numbers popping up and floating away, and a couple of
 * particle bursts (confetti when an amp pops, the victory shower). Particles stay within the desktop budget: 2
 * emitters, 380 particles at most.
 */

const TEX = 'assets/scene/models/textures/'
const HIDDEN = Vector3.create(ARENA.x, ARENA.y - 30, ARENA.z)

class Pool {
  private free: Entity[] = []
  constructor(private make: () => Entity) {}
  get(): Entity {
    return this.free.pop() ?? this.make()
  }
  put(e: Entity) {
    Tween.deleteFrom(e)
    const t = Transform.getMutable(e)
    t.position = HIDDEN
    t.scale = Vector3.Zero()
    this.free.push(e)
  }
}

// --- damage numbers ----------------------------------------------------------------------------------------------
const texts = new Pool(() => {
  const e = engine.addEntity()
  Transform.create(e, { position: HIDDEN, scale: Vector3.Zero() })
  TextShape.create(e, { text: '', fontSize: 4, outlineWidth: 0.25, outlineColor: { r: 0.14, g: 0.1, b: 0.21 } })
  Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
  return e
})
const floating: { e: Entity; born: number; color: Color4 }[] = []

/** A number (or word) that pops up with a little bounce and floats away. */
export function floatText(p: Vector3, text: string, color: Color4, size = 4) {
  const e = texts.get()
  const ts = TextShape.getMutable(e)
  ts.text = text
  ts.fontSize = size
  ts.textColor = color
  const start = Vector3.add(p, Vector3.create((Math.random() - 0.5) * 1.4, 0, (Math.random() - 0.5) * 1.4))
  Transform.createOrReplace(e, { position: start, scale: Vector3.create(0.4, 0.4, 0.4) })
  Tween.createOrReplace(e, {
    mode: Tween.Mode.Scale({ start: Vector3.create(0.4, 0.4, 0.4), end: Vector3.One() }),
    duration: 180,
    easingFunction: EasingFunction.EF_EASEOUTBACK
  })
  floating.push({ e, born: Date.now(), color })
}

// --- particles --------------------------------------------------------------------------------------------------
const emitters = {} as Record<'pop' | 'victory', Entity>
const WHITE = Color4.create(1, 1, 1, 1)
const FADE = { start: WHITE, end: Color4.create(1, 1, 1, 0) }

function burst(count: number, color: Color4, speed: number, size: number, tex: string, max: number, gravity: number) {
  return {
    rate: 0, loop: false, lifetime: 1.0, maxParticles: max, gravity,
    initialSize: { start: size * 0.5, end: size }, sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: speed * 0.4, end: speed },
    initialColor: { start: color, end: WHITE },
    colorOverTime: FADE,
    texture: { src: TEX + tex }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.3 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 180),
    bursts: { values: [{ time: 0, count, cycles: 1, interval: 0.01, probability: 1 }] }
  }
}

/** A big burst of confetti: a shield's heart popping, the boss bursting. */
export function confettiBurst(p: Vector3, color: Color4, count = 50, speed = 9) {
  Transform.getMutable(emitters.pop).position = p
  ParticleSystem.createOrReplace(emitters.pop, burst(count, color, speed, 0.6, 'p_confetti.png', 120, 1.6))
}

/** The victory: confetti raining from where the boss was. */
export function victoryShower(p: Vector3) {
  Transform.getMutable(emitters.victory).position = p
  ParticleSystem.createOrReplace(emitters.victory, {
    rate: 70, lifetime: 3.6, maxParticles: 260, gravity: 0.5, loop: true,
    initialSize: { start: 0.5, end: 1.0 }, sizeOverTime: { start: 1, end: 0.4 },
    initialVelocitySpeed: { start: 6, end: 14 },
    initialColor: { start: Color4.create(1, 0.45, 0.78, 1), end: Color4.create(1, 0.92, 0.45, 1) },
    colorOverTime: FADE,
    texture: { src: TEX + 'p_confetti.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    shape: ParticleSystem.Shape.Sphere({ radius: 3 }), simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rotationOverTime: Quaternion.fromEulerDegrees(200, 90, 40), billboard: true,
    bursts: { values: [{ time: 0, count: 160, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

export function stopVictoryShower() {
  const ps = ParticleSystem.getMutableOrNull(emitters.victory)
  if (ps) ps.active = false
}

// --- deferred effects --------------------------------------------------------------------------------------------
const later: { at: number; fn: () => void }[] = []

/** Run `fn` in `ms` (an effect's next beat). */
export function after(ms: number, fn: () => void) {
  later.push({ at: Date.now() + ms, fn })
}

export function setupFx() {
  for (const k of ['pop', 'victory'] as const) {
    emitters[k] = engine.addEntity()
    Transform.create(emitters[k], { position: HIDDEN })
  }
  engine.addSystem(function fxSystem() {
    const now = Date.now()
    for (let i = floating.length - 1; i >= 0; i--) {
      const f = floating[i]
      const age = (now - f.born) / 1000
      if (age >= 1) {
        texts.put(f.e)
        floating.splice(i, 1)
        continue
      }
      const t = Transform.getMutable(f.e)
      t.position = Vector3.add(t.position, Vector3.create(0, 0.035, 0))
      if (age > 0.6) {
        TextShape.getMutable(f.e).textColor = Color4.create(f.color.r, f.color.g, f.color.b, f.color.a * (1 - (age - 0.6) / 0.4))
      }
    }
    for (let i = later.length - 1; i >= 0; i--) {
      if (now < later[i].at) continue
      const fn = later[i].fn
      later.splice(i, 1)
      try {
        fn()
      } catch (e) {
        console.error('[fx] deferred effect failed', e)
      }
    }
  })
}
