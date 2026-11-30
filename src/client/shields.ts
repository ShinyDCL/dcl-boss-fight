import {
  AvatarAnchorPointType, AvatarAttach, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer,
  TextureWrapMode, Transform, Tween
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'

import { Member } from '../shared/schemas'
import { currentPlace } from './places'
import { local, serverNow, shownRaid } from './state'

/**
 * The players' shields (shared/fight.ts SKILLS: the Shield): while a member's is up (Member.shieldUntil, set by the
 * server), a blue bubble round them that everyone in the arena sees - the boss's own shield's picture (fx_shield.png:
 * an iridescent film with a honeycomb of light) tinted blue, turning slowly, riding on their hips (AvatarAttach),
 * popping out as it goes up and gone when it ends. What it keeps off: src/client/health.ts.
 */

const TEX = 'assets/scene/models/textures/fx_shield.png'
const BLUE = Color3.create(0.35, 0.65, 1)
/** the bubble: how wide, how far over the hips its middle is, how long it takes to pop out (ms) */
const BUBBLE = { size: 2.6, lift: 0.1, popMs: 160 }

type Bubble = { root: Entity; ball: Entity; at: number }
const bubbles = new Map<string, Bubble>()

function make(address: string): Bubble {
  const root = engine.addEntity()
  Transform.create(root)
  // (the local player's own: no avatarId)
  AvatarAttach.create(root, {
    avatarId: address === local.address ? undefined : address, anchorPointId: AvatarAnchorPointType.AAPT_HIP
  })
  const ball = engine.addEntity()
  Transform.create(ball, { parent: root, position: Vector3.create(0, BUBBLE.lift, 0), scale: Vector3.Zero() })
  MeshRenderer.setSphere(ball)
  const tex = Material.Texture.Common({ src: TEX, wrapMode: TextureWrapMode.TWM_REPEAT, tiling: Vector2.create(2, 1) })
  Material.setPbrMaterial(ball, {
    texture: tex, emissiveTexture: tex, emissiveColor: BLUE, emissiveIntensity: 0.6,
    albedoColor: Color4.create(BLUE.r, BLUE.g, BLUE.b, 0.45),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1, metallic: 0
  })
  Tween.setRotateContinuous(ball, Quaternion.fromEulerDegrees(0, 90, 0), 40)
  return { root, ball, at: Date.now() }
}

function drop(address: string) {
  const b = bubbles.get(address)
  if (!b) return
  engine.removeEntity(b.ball)
  engine.removeEntity(b.root)
  bubbles.delete(address)
}

export function setupShields() {
  engine.addSystem(function shieldsSystem() {
    const up = new Set<string>()
    if (currentPlace() === 'arena') {
      const now = serverNow()
      const r = shownRaid()
      for (const [, m] of engine.getEntitiesWith(Member)) {
        if (m.raid === r && m.shieldUntil > now && m.outUntil <= now) up.add(m.address)
      }
    }
    for (const address of [...bubbles.keys()]) if (!up.has(address)) drop(address)
    for (const address of up) {
      let b = bubbles.get(address)
      if (!b) {
        b = make(address)
        bubbles.set(address, b)
      }
      const k = Math.min(1, (Date.now() - b.at) / BUBBLE.popMs)
      if (k < 1 || Transform.get(b.ball).scale.x !== BUBBLE.size) {
        const s = BUBBLE.size * (k < 1 ? 1 - (1 - k) * (1 - k) : 1)
        Transform.getMutable(b.ball).scale = Vector3.create(s, s, s)
      }
    }
  })
}
