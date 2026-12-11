import { Billboard, BillboardMode, EasingFunction, engine, Entity, TextShape, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

import { AWAY } from '../util'

/**
 * What a skill did, in the world: numbers (or words) popping up with a little bounce over where it landed and floating
 * away, fading (src/client/player/skills.ts). Pooled: made once, reused.
 */

/** every one's size and dark outline: all alike (the damage, IMMUNE, the keycaps taken out); the outline thick, so
 * a number shows against the panda's white fur and the pink lightning */
const SIZE = 12
const OUTLINE = 0.25

const free: Entity[] = []
const floating: { e: Entity; born: number; color: Color4 }[] = []

function take() {
  const e = free.pop()
  if (e) return e
  const n = engine.addEntity()
  Transform.create(n, { position: AWAY, scale: Vector3.Zero() })
  TextShape.create(n, { text: '', fontSize: SIZE, outlineWidth: OUTLINE, outlineColor: { r: 0.14, g: 0.1, b: 0.21 } })
  Billboard.create(n, { billboardMode: BillboardMode.BM_ALL })
  return n
}

function put(e: Entity) {
  Tween.deleteFrom(e)
  const t = Transform.getMutable(e)
  t.position = AWAY
  t.scale = Vector3.Zero()
  free.push(e)
}

/** A number (or word) that pops up with a little bounce and floats away. */
export function floatText(p: Vector3, text: string, color: Color4) {
  const e = take()
  const ts = TextShape.getMutable(e)
  ts.text = text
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

export function setupFloatText() {
  engine.addSystem(function floatTextSystem() {
    const now = Date.now()
    for (let i = floating.length - 1; i >= 0; i--) {
      const f = floating[i]
      const age = (now - f.born) / 1000
      if (age >= 1) {
        put(f.e)
        floating.splice(i, 1)
        continue
      }
      const t = Transform.getMutable(f.e)
      t.position = Vector3.add(t.position, Vector3.create(0, 0.035, 0))
      if (age > 0.6) {
        TextShape.getMutable(f.e).textColor = Color4.create(f.color.r, f.color.g, f.color.b, f.color.a * (1 - (age - 0.6) / 0.4))
      }
    }
  })
}
