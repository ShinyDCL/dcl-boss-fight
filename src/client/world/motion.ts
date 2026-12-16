import { EasingFunction, engine, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

/**
 * Things that move on their own: the records floating over the lobby spin (each on its tilted pivot), the arena's
 * disco balls turn, and the floaties (puffy hearts, stars, notes, and the lobby's heart balloons on strings) bob up and down in three groups out of step.
 *
 * All with plain tweens, which every client draws smoothly on its own: the spins are continuous, the bobbing is one
 * up-or-down tween at a time, the next started on a timer when it should have ended (on phones a TweenSequence loop
 * is stepped from the scene too, by the SDK, a leg at a time on the renderer's word that the last one ended, and
 * tweenSystem.tweenCompleted() can miss an end: the renderer's state from the last leg still reads
 * completed when the next one starts, so it never reports that one).
 * Entities by name: asset_pipeline/scene.py.
 */

/** how far the floaties bob, and how long one way takes per group (seconds) */
const BOB = 1.5
const BOB_S = [3.0, 3.6, 4.2]

type Bob = { e: Entity; low: Vector3; high: Vector3; up: boolean; ms: number; left: number }
const bobs: Bob[] = []

function find(name: string) {
  return engine.getEntityOrNullByName(name)
}

function spin(e: Entity | null, degPerSec: number) {
  if (e) Tween.setRotateContinuous(e, Quaternion.fromEulerDegrees(0, 90, 0), degPerSec)
}

function bobLeg(b: Bob) {
  Tween.createOrReplace(b.e, {
    mode: Tween.Mode.Move({ start: b.up ? b.low : b.high, end: b.up ? b.high : b.low }),
    duration: b.ms,
    easingFunction: EasingFunction.EF_EASESINE
  })
}

export function setupMotion() {
  // the floating records (lobby:Vinyl Spin i, on their tilted pivots), every other one the other way
  for (let i = 0; i < 8; i++) spin(find('lobby:Vinyl Spin ' + i), (i % 2 ? -1 : 1) * (18 + (i % 3) * 6))
  // the disco balls, slowly, every other one the other way
  for (let i = 0; i < 16; i++) spin(find('arena:Disco ' + i), (i % 2 ? -1 : 1) * (24 + (i % 3) * 8))
  // the floaties' groups
  for (const place of ['lobby', 'arena']) {
    for (let g = 0; g < BOB_S.length; g++) {
      const e = find(place + ':Floaties ' + g)
      if (!e) continue
      const low = Vector3.clone(Transform.get(e).position)
      const b: Bob = {
        e,
        low,
        high: Vector3.create(low.x, low.y + BOB, low.z),
        up: g % 2 === 0,
        ms: BOB_S[g] * 1000,
        left: BOB_S[g]
      }
      bobs.push(b)
      bobLeg(b)
    }
  }
  engine.addSystem(function bobSystem(dt: number) {
    for (const b of bobs) {
      b.left -= dt
      if (b.left > 0) continue
      b.left += b.ms / 1000
      b.up = !b.up
      bobLeg(b)
    }
  })
}
