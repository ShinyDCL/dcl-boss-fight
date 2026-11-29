import { engine, Entity, GltfContainer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { HORDE } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Horde } from '../shared/schemas'
import { arenaLoaded, onArenaLoad, onArenaUnload } from './arena'
import { confettiBurst } from './fx'
import { takeHit } from './health'
import { LIT_GLOW, RED, keyLook } from './keyLook'
import { currentPlace } from './places'

/**
 * The boss's horde as every client draws it (shared/fight.ts HORDE; the server moves them: server/horde.ts): trios of
 * keycaps as big as the floor's, an X on each top, lit up red just as the floor's tiles about to fall
 * are (src/client/keyLook.ts; Boss_MinionKeys on its feet, Boss_Minion), hopping after the players, glided
 * between the synced spots, turned the way they go; one taken out bursts into confetti. One touching the local player
 * takes some health (src/client/health.ts, shared/attacks.ts HP.touch). Their count is on the HUD
 * (src/client/fightHud.ts).
 */

const MODEL = 'assets/scene/models/Boss_Minion.glb'
const KEYS_MODEL = 'assets/scene/models/Boss_MinionKeys.glb'
const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
/** how fast a drawn keycap catches up with its synced spot (per second), how high and how often it hops */
const FOLLOW = 8
const HOP = 0.45
const HOP_HZ = 3.2

type Minion = { e: Entity; x: number; z: number; face: number; up: boolean; seen: boolean }
let minions: Minion[] = []

function make() {
  const e = engine.addEntity()
  Transform.create(e, { position: AWAY })
  GltfContainer.create(e, { src: MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  VisibilityComponent.create(e, { visible: false, propagateToChildren: true })
  // its keys, on its feet: lit up red, as a floor tile about to fall
  const keys = engine.addEntity()
  Transform.create(keys, { parent: e })
  GltfContainer.create(keys, { src: KEYS_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  keyLook(keys, RED, LIT_GLOW)
  return { e, x: 0, z: 0, face: 0, up: false, seen: false }
}

function show(m: Minion, on: boolean) {
  if (m.up === on) return
  m.up = on
  VisibilityComponent.createOrReplace(m.e, { visible: on, propagateToChildren: true })
  if (!on) Transform.getMutable(m.e).position = AWAY
}

export function setupHorde() {
  // a few made with the arena, so the model is loaded before the first horde; more when a bigger one comes
  onArenaLoad(() => {
    minions = []
    for (let i = 0; i < HORDE.base; i++) minions.push(make())
  })
  onArenaUnload(() => {
    for (const m of minions) engine.removeEntityWithChildren(m.e)
    minions = []
  })
  engine.addSystem(function hordeSystem(dt: number) {
    if (!arenaLoaded() || currentPlace() !== 'arena') return
    let h: { active: boolean; xs: readonly number[]; zs: readonly number[]; alive: readonly boolean[] } | null = null
    for (const [, v] of engine.getEntitiesWith(Horde)) h = v
    const n = h && h.active ? h.xs.length : 0
    while (minions.length < n) minions.push(make())
    const me = Transform.getOrNull(engine.PlayerEntity)?.position
    const now = Date.now()
    const k = 1 - Math.exp(-dt * FOLLOW)
    for (let i = 0; i < minions.length; i++) {
      const m = minions[i]
      const alive = !!h && h.active && i < n && !!h.alive[i]
      if (!alive) {
        // taken out: a burst where it stood
        if (m.up && m.seen && h && i < h.alive.length) {
          confettiBurst(Vector3.create(m.x, ARENA.y + 0.6, m.z), Color4.create(1, 0.3, 0.45, 1), 30, 7)
        }
        show(m, false)
        m.seen = false
        continue
      }
      const tx = h!.xs[i]
      const tz = h!.zs[i]
      if (!m.seen) {
        m.x = tx
        m.z = tz
        m.seen = true
      }
      const dx = tx - m.x
      const dz = tz - m.z
      if (Math.hypot(dx, dz) > 0.05) m.face = (Math.atan2(dx, dz) * 180) / Math.PI
      m.x += dx * k
      m.z += dz * k
      show(m, true)
      const hop = Math.abs(Math.sin((now / 1000) * Math.PI * HOP_HZ + i * 1.7)) * HOP
      Transform.createOrReplace(m.e, {
        position: Vector3.create(m.x, ARENA.y + hop, m.z),
        // (its front is its -z: turned so that is the way it goes)
        rotation: Quaternion.fromEulerDegrees(0, m.face + 180, 0)
      })
      if (me && Math.abs(me.y - ARENA.y) < 2 && Math.hypot(me.x - m.x, me.z - m.z) < HORDE.touch) {
        takeHit(2, i, { x: m.x, z: m.z, up: 0.2 })
      }
    }
  })
}
