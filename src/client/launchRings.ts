import {
  EasingFunction, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, Tween, TweenLoop,
  TweenSequence, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { LAUNCH_PAD } from '../shared/layout'
import { currentPlace } from './places'
import { FX, UV } from './skillFx'

/**
 * Warm white circles pulsing out over the launch pad's top step, one after the other, so it reads as the spot to
 * stand on: each a ring of light with a soft glow trailing inside it (the shockwave ring of fx_atlas.png) lying on
 * the step, growing from nothing in its middle out to the step's edge, where it goes and starts again. The growing is
 * the renderer's own (a looping Tween: smooth), each ring started half a pulse after the other; the rings don't fade
 * (a new see-through level is a new material, and the renderer shows one a few frames late: it stutters). Only shown
 * while the player is in the lobby.
 */

const TEX = 'assets/scene/models/textures/' + FX.file
/** a soft warm white */
const WARM = Color3.create(1, 0.9, 0.74)
/** how many rings, how long each takes to grow out (ms), the radius its ring grows to (m: its outside just inside the
 * step's edge), how bright */
const RINGS = { n: 2, ms: 2700, r: LAUNCH_PAD.topR - 0.3, glow: 1.3 }
/** where the ring is in its picture (of its half width: asset_pipeline/lib/paint.py shock_ring) */
const RING_AT = 0.9
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)

const rings: Entity[] = []
/** when the rings were last shown (ms), and which have started since */
let shownAt = 0
let started: boolean[] = []

/** Ring e growing out, again and again, from the start. */
function grow(e: Entity) {
  const full = (2 * RINGS.r) / RING_AT
  Tween.createOrReplace(e, {
    mode: Tween.Mode.Scale({ start: Vector3.create(0.01, 0.01, 1), end: Vector3.create(full, full, 1) }),
    duration: RINGS.ms,
    easingFunction: EasingFunction.EF_LINEAR,
    currentTime: 0
  })
  TweenSequence.createOrReplace(e, { sequence: [], loop: TweenLoop.TL_RESTART })
}

export function setupLaunchRings() {
  const tex = Material.Texture.Common({ src: TEX })
  for (let i = 0; i < RINGS.n; i++) {
    const e = engine.addEntity()
    Transform.create(e, {
      position: Vector3.create(LAUNCH_PAD.x, LAUNCH_PAD.top + 0.03 + i * 0.002, LAUNCH_PAD.z),
      rotation: FLAT,
      scale: Vector3.Zero()
    })
    MeshRenderer.setPlane(e, UV.shock)
    Material.setPbrMaterial(e, {
      texture: tex, emissiveTexture: tex, emissiveColor: WARM, emissiveIntensity: RINGS.glow,
      albedoColor: Color4.create(WARM.r, WARM.g, WARM.b, 1),
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
    })
    VisibilityComponent.create(e, { visible: false })
    rings.push(e)
  }
  engine.addSystem(function launchRingsSystem() {
    const on = currentPlace() === 'lobby'
    const now = Date.now()
    if (!on) {
      // put away: stopped, and started again (one after the other) when the lobby shows again
      if (shownAt) {
        shownAt = 0
        for (const e of rings) {
          Tween.deleteFrom(e)
          TweenSequence.deleteFrom(e)
          Transform.getMutable(e).scale = Vector3.Zero()
          VisibilityComponent.createOrReplace(e, { visible: false })
        }
      }
      return
    }
    if (!shownAt) {
      shownAt = now
      started = rings.map(() => false)
    }
    // each ring starts a share of a pulse after the one before (so they stay apart: they loop on their own after)
    for (let i = 0; i < rings.length; i++) {
      if (started[i] || now - shownAt < (i * RINGS.ms) / RINGS.n) continue
      started[i] = true
      VisibilityComponent.createOrReplace(rings[i], { visible: true })
      grow(rings[i])
    }
  })
}
