import {
  EasingFunction, engine, Entity, Material, MeshRenderer, Name, Transform, Tween, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'

import { LIT_GLOW, hueNow } from '../floor/keyLook'
import { LOBBY } from '../../shared/layout'
import { currentPlace } from '../world/places'
import { avatars } from '../util'

/**
 * The lobby's piano path answers the feet: the keys under anyone walking it sink, down to the path's one flat
 * collider (so running on it is running on flat ground: no key tops to step up and down), and light up in a colour
 * of the rainbow, as the arena's keys do (the white keys; the black ones only sink); stepped off, a key springs back and its glow fades out. Every client draws
 * it for every avatar it sees, from their positions, so nothing is sent.
 *
 * Each key is its own entity (lobby:Piano White i / lobby:Piano Black i, asset_pipeline/scene.py). A white key's glow
 * is a glowing box a hair bigger than the key all round, its top and sides covered (seen at a slant, a key's white
 * sides would show round a glow on its top alone), made here and shown while it is lit. Keep the sizes in step with
 * asset_pipeline/models/lobby_layout.py.
 *
 * Only while the player is in the lobby: hiding the lobby (src/client/world/places.ts) leaves the glow boxes alone
 * (made here, each with its own visibility), so away from it every key is put back up and its glow hidden.
 */

/** the keys' sizes (width across the path, height, depth along it) and how far each sinks when stood on */
const WHITE = { w: 5.3, h: 0.08, d: 18.3 / 18 - 0.08, sink: 0.05 }
const BLACK = { w: 3.0, h: 0.14, d: 0.56, sink: 0.16 }
/** a key is stood on when a runner's position is within its top grown by this much (about a foot) */
const FOOT = 0.25
/** runners this far above or below the plaza's floor are not on the path */
const LOW = -0.4
const HIGH = 1.2
/** a key stays down this long after its runner leaves, then springs back */
const LINGER_MS = 80
const DOWN_MS = 60
const UP_MS = 140
/** the glow (as bright as the arena's lit keys: LIT_GLOW) fades out over FADE_MS once the key is let go */
const FADE_MS = 300
/** the glow box: this much bigger than the key every way (inside its ink outline, 2.5 cm out) */
const GROW = 0.006
const TICK = 1 / 30

type Key = {
  e: Entity; glow: Entity | null; rest: Vector3; size: typeof WHITE
  down: boolean; seen: number; upAt: number; col: Color3
}

const keys: Key[] = []
let acc = 0
/** whether the keys were put away (the player out of the lobby) */
let away = false

function paint(k: Key, v: number) {
  if (!k.glow) return
  const f = v / LIT_GLOW
  Material.setPbrMaterial(k.glow, {
    // its own colour goes back to the white key's as the glow fades, so a fading key pales into the key under it
    // rather than darkening (a dim glow over the coloured slab read as a dark key)
    albedoColor: Color4.create(1 + (k.col.r - 1) * f, 1 + (k.col.g - 1) * f, 1 + (k.col.b - 1) * f, 1),
    emissiveColor: k.col,
    emissiveIntensity: v,
    roughness: 0.4,
    specularIntensity: 0.2,
    metallic: 0,
    castShadows: false
  })
}

function move(k: Key, down: boolean) {
  const low = Vector3.create(k.rest.x, k.rest.y - k.size.sink, k.rest.z)
  Tween.createOrReplace(k.e, {
    mode: Tween.Mode.Move({ start: down ? k.rest : low, end: down ? low : k.rest }),
    duration: down ? DOWN_MS : UP_MS,
    easingFunction: down ? EasingFunction.EF_EASEOUTQUAD : EasingFunction.EF_EASEOUTBACK
  })
}

/** Whether a runner at (x, z) stands on key k (its top, grown by FOOT). */
function on(k: Key, x: number, z: number) {
  return Math.abs(x - k.rest.x) <= k.size.w / 2 + FOOT && Math.abs(z - k.rest.z) <= k.size.d / 2 + FOOT
}

function step(now: number) {
  const runners = avatars()
  for (const k of keys) {
    for (const r of runners) {
      const dy = r.p.y - LOBBY.y
      if (dy < LOW || dy > HIGH || !on(k, r.p.x, r.p.z)) continue
      k.seen = now
      if (!k.down) {
        k.down = true
        k.col = hueNow(r.id)
        move(k, true)
        if (k.glow) {
          paint(k, LIT_GLOW)
          VisibilityComponent.getMutable(k.glow).visible = true
        }
      }
    }
    if (k.down && now - k.seen > LINGER_MS) {
      k.down = false
      if (k.glow) k.upAt = now
      move(k, false)
    }
    if (!k.down && k.upAt) {
      // fading out: the glow dims evenly to the eye (each tick the same fraction off), then hides
      const t = (now - k.upAt) / FADE_MS
      if (t >= 1) {
        k.upAt = 0
        if (k.glow) VisibilityComponent.getMutable(k.glow).visible = false
      } else {
        paint(k, LIT_GLOW * Math.pow(0.03, t))
      }
    }
  }
}

/** Every key up and dark at once (the player has left the lobby). */
function putAway() {
  for (const k of keys) {
    k.down = false
    k.upAt = 0
    Tween.deleteFrom(k.e)
    Transform.getMutable(k.e).position = Vector3.clone(k.rest)
    if (k.glow) VisibilityComponent.getMutable(k.glow).visible = false
  }
}

export function setupPiano() {
  for (const [e, name] of engine.getEntitiesWith(Name)) {
    const m = /^lobby:Piano (White|Black) \d+$/.exec(name.value)
    if (!m) continue
    const white = m[1] === 'White'
    const size = white ? WHITE : BLACK
    let glow: Entity | null = null
    if (white) {
      glow = engine.addEntity()
      Transform.create(glow, {
        parent: e,
        position: Vector3.create(0, size.h / 2 + GROW / 2, 0),
        scale: Vector3.create(size.w + 2 * GROW, size.h + GROW, size.d + 2 * GROW)
      })
      MeshRenderer.setBox(glow)
      VisibilityComponent.create(glow, { visible: false })
    }
    keys.push({
      e, glow, rest: Vector3.clone(Transform.get(e).position), size,
      down: false, seen: 0, upAt: 0, col: Color3.White()
    })
  }
  engine.addSystem((dt: number) => {
    if (currentPlace() !== 'lobby') {
      if (!away) putAway()
      away = true
      return
    }
    away = false
    acc += dt
    if (acc < TICK) return
    acc = 0
    step(Date.now())
  })
}
