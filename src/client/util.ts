import {
  engine, Entity, Material, MaterialTransparencyMode, PlayerIdentityData, TextureWrapMode, Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector2, Vector3 } from '@dcl/sdk/math'

import { ARENA } from '../shared/layout'

/**
 * Small helpers the client's parts share: where the models and their pictures are, a spot out of sight, showing and
 * hiding, the glowing see-through picture most effects are made of, calls a moment later, a number from a name, and
 * the avatars about.
 */

export const MODELS = 'assets/scene/models/'
export const TEXTURES = MODELS + 'textures/'

/** the one warm white (asset_pipeline/lib/paint.py WARM, painted into the glints, the spiral, the speed lines, the
 * aiming circles and walls, and the shields): what the scene tints a shared white picture with to match them (the
 * lobby's launch rings) */
export const WARM_WHITE = Color3.fromHexString('#fff2e2')

/** where pooled things wait out of sight (far under the arena's floor) */
export const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)

/** Show or hide e (only written when it changes). */
export function setVisible(e: Entity, on: boolean) {
  const v = VisibilityComponent.getOrNull(e)
  if (!v || v.visible !== on) VisibilityComponent.createOrReplace(e, { visible: on })
}

/**
 * A glowing see-through picture (TEXTURES + `file`) on e: lit from inside in `color`, `glow` bright, `alpha`
 * see-through; `tiling`: repeated that many times each way.
 */
export function glowMaterial(e: Entity, file: string, color: Color3, glow: number, alpha = 1, tiling?: Vector2) {
  const tex = Material.Texture.Common({
    src: TEXTURES + file, wrapMode: tiling ? TextureWrapMode.TWM_REPEAT : undefined, tiling
  })
  Material.setPbrMaterial(e, {
    texture: tex, emissiveTexture: tex, emissiveColor: color, emissiveIntensity: glow,
    albedoColor: Color4.create(color.r, color.g, color.b, alpha),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
  })
}

/** A whole number from a string (a player's address: the same on every client). */
export function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

/** Every avatar this client sees (`keep`: only those whose address passes), where they stand: by address, the local
 * player as 'me' while their own is not known yet. */
export function avatars(keep?: (address: string) => boolean) {
  const out: { id: string; p: Vector3 }[] = []
  let me = false
  for (const [e, id] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (e !== engine.PlayerEntity && keep && !keep(id.address.toLowerCase())) continue
    const tr = Transform.getOrNull(e)
    if (!tr) continue
    if (e === engine.PlayerEntity) me = true
    out.push({ id: id.address, p: tr.position })
  }
  if (!me) {
    const tr = Transform.getOrNull(engine.PlayerEntity)
    if (tr) out.push({ id: 'me', p: tr.position })
  }
  return out
}

// --- calls a moment later ------------------------------------------------------------------------------------------
const later: { at: number; fn: () => void }[] = []

/** Run `fn` in `ms` (an effect's next beat). */
export function after(ms: number, fn: () => void) {
  later.push({ at: Date.now() + ms, fn })
}

export function setupAfter() {
  engine.addSystem(function afterSystem() {
    const now = Date.now()
    for (let i = later.length - 1; i >= 0; i--) {
      if (now < later[i].at) continue
      const fn = later[i].fn
      later.splice(i, 1)
      try {
        fn()
      } catch (e) {
        console.error('[scene] a call made later failed', e)
      }
    }
  })
}
