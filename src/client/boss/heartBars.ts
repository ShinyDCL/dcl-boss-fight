import { Billboard, BillboardMode, engine, Entity, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'

import { isCombat } from '../../shared/schemas'
import { arenaLoaded } from '../world/arenaLoader'
import { currentPlace } from '../world/places'
import { bossHearts, partyPhase } from '../sync'
import { AWAY } from '../util'

/**
 * Over each heart of the boss's shield still up, its health: a little bar always turned to the camera (navy, filled
 * red with what is left). The hearts' stands stand where src/client/boss/boss.ts puts them (arena:Boss Heart i).
 */

/** a heart's health bar: how wide (about the heart's own width) and tall, its edge, how far over its stand's foot
 * (clear of its claws' tips: asset_pipeline/models/boss.py CLAW_ARC) */
const BAR = { w: 3.0, h: 0.42, edge: 0.06, over: 7.1 }
const INK = Color4.create(0.14, 0.08, 0.32, 1)
/** the hearts' health: the boss's danger red, like the hearts (src/client/boss/attackFx.ts DANGER) */
const RED = Color3.create(1, 0.23, 0.42)

/** each bar: its root and fill, where it was put and how full (written again only when they change) */
const bars: { root: Entity; fill: Entity[]; at: Vector3 | null; left: number }[] = []
/** the composite's hearts (looked up once) */
const heartEnts: (Entity | null)[] = [null, null, null]

/** A flat plane in an unlit colour (lit, it showed grey: the sun often behind it). */
function plane(parent: Entity, color: Color4) {
  const e = engine.addEntity()
  Transform.create(e, { parent })
  MeshRenderer.setPlane(e)
  Material.setBasicMaterial(e, { diffuseColor: color, castShadows: false })
  return e
}

/** A health bar (made once per heart): a navy back, and the pink fill in front of it on both faces. */
function makeBar() {
  const root = engine.addEntity()
  Transform.create(root, { position: AWAY })
  Billboard.create(root, { billboardMode: BillboardMode.BM_Y })
  const back = plane(root, INK)
  Transform.getMutable(back).scale = Vector3.create(BAR.w, BAR.h, 1)
  const fill = [-1, 1].map((side) => {
    const f = plane(root, Color4.create(RED.r, RED.g, RED.b, 1))
    Transform.getMutable(f).position = Vector3.create(0, 0, side * 0.02)
    return f
  })
  return { root, fill, at: null, left: -1 }
}

function drawBar(i: number, at: Vector3 | null, left: number) {
  while (bars.length <= i) bars.push(makeBar())
  const b = bars[i]
  if (!at) {
    if (b.at) Transform.getMutable(b.root).position = AWAY
    b.at = null
    return
  }
  if (!b.at || !Vector3.equals(b.at, at)) Transform.getMutable(b.root).position = at
  b.at = at
  const k = Math.max(0, Math.min(1, left))
  if (k === b.left) return
  b.left = k
  const w = (BAR.w - 2 * BAR.edge) * k
  for (const f of b.fill) {
    const t = Transform.getMutable(f)
    // (filled from the left: shrinking towards it)
    t.position = Vector3.create(-(BAR.w - 2 * BAR.edge) / 2 + w / 2, 0, t.position.z)
    t.scale = Vector3.create(Math.max(0.001, w), BAR.h - 2 * BAR.edge, 1)
  }
}

export function setupHeartBars() {
  engine.addSystem(function heartBarsSystem() {
    const on = arenaLoaded() && currentPlace() === 'arena' && isCombat(partyPhase())
    const a = on ? bossHearts() : null
    for (let i = 0; i < 3; i++) {
      const up = !!a && a.active && (a.hp[i] ?? 0) > 0
      if (up && !heartEnts[i]) heartEnts[i] = engine.getEntityOrNullByName('arena:Boss Heart ' + i)
      const e = up ? heartEnts[i] : null
      const p = e ? Transform.getOrNull(e)?.position : null
      drawBar(i, p ? Vector3.create(p.x, p.y + BAR.over, p.z) : null, a ? (a.hp[i] ?? 0) / Math.max(1, a.maxHp) : 0)
    }
  })
}
