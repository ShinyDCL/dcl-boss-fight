import {
  Billboard, BillboardMode, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { ARENA } from '../shared/layout'
import { isCombat } from '../shared/schemas'
import { arenaLoaded } from './arena'
import { currentPlace } from './places'
import { bossHearts, partyPhase } from './state'

/**
 * What ties the boss to its shield: a light, see-through beam from the panda to each heart of its shield still up;
 * and over each heart its health, a little bar always turned to the camera (navy, filled red with what is left). The
 * hearts float where src/client/boss.ts puts them (arena:Boss Heart i).
 */

const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
/** the beams: how thick, their colour and see-through strength, how high on the panda they start (over the floor) */
const BEAM = { w: 0.3, color: Color3.create(1, 0.72, 0.9), alpha: 0.35, from: 4.2 }
/** a heart's health bar: how wide and tall, how far over the heart's middle */
const BAR = { w: 2.4, h: 0.3, edge: 0.07, over: 2.35 }
const INK = Color4.create(0.14, 0.08, 0.32, 1)
/** the hearts' health: the boss's danger red, like the hearts (src/client/attackFx.ts DANGER) */
const RED = Color3.create(1, 0.23, 0.42)

const beams: Entity[] = []
let shown = 0
const bars: { root: Entity; fill: Entity[] }[] = []

function beam() {
  const e = engine.addEntity()
  Transform.create(e, { position: AWAY })
  MeshRenderer.setCylinder(e, 1, 1)
  Material.setPbrMaterial(e, {
    albedoColor: Color4.create(BEAM.color.r, BEAM.color.g, BEAM.color.b, BEAM.alpha),
    emissiveColor: BEAM.color, emissiveIntensity: 0.9, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false, roughness: 1, metallic: 0, specularIntensity: 0
  })
  return e
}

/** A beam from a to b (the next of the pool). */
function link(a: Vector3, b: Vector3) {
  if (shown >= beams.length) beams.push(beam())
  const e = beams[shown++]
  const d = Vector3.subtract(b, a)
  const len = Vector3.length(d)
  if (len < 0.01) return
  Transform.createOrReplace(e, {
    position: Vector3.lerp(a, b, 0.5),
    rotation: Quaternion.fromToRotation(Vector3.Up(), Vector3.scale(d, 1 / len)),
    scale: Vector3.create(BEAM.w, len, BEAM.w)
  })
}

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
  return { root, fill }
}

function drawBar(i: number, at: Vector3 | null, left: number) {
  while (bars.length <= i) bars.push(makeBar())
  const b = bars[i]
  Transform.getMutable(b.root).position = at ?? AWAY
  if (!at) return
  const w = (BAR.w - 2 * BAR.edge) * Math.max(0, Math.min(1, left))
  for (const f of b.fill) {
    const t = Transform.getMutable(f)
    // (filled from the left: shrinking towards it)
    t.position = Vector3.create(-(BAR.w - 2 * BAR.edge) / 2 + w / 2, 0, t.position.z)
    t.scale = Vector3.create(Math.max(0.001, w), BAR.h - 2 * BAR.edge, 1)
  }
}

export function setupLinks() {
  engine.addSystem(function linksSystem() {
    shown = 0
    const on = arenaLoaded() && currentPlace() === 'arena' && isCombat(partyPhase())
    const bossRoot = on ? engine.getEntityOrNullByName('arena:Boss') : null
    const from = bossRoot ? Transform.getOrNull(bossRoot)?.position : null
    const a = on ? bossHearts() : null
    for (let i = 0; i < 3; i++) {
      const up = !!a && a.active && (a.hp[i] ?? 0) > 0
      const e = up ? engine.getEntityOrNullByName('arena:Boss Heart ' + i) : null
      const p = e ? Transform.getOrNull(e)?.position : null
      if (p && from) link(Vector3.create(from.x, ARENA.y + BEAM.from, from.z), p)
      drawBar(i, p ? Vector3.create(p.x, p.y + BAR.over, p.z) : null, a ? (a.hp[i] ?? 0) / Math.max(1, a.maxHp) : 0)
    }
    for (let i = shown; i < beams.length; i++) {
      const t = Transform.getMutable(beams[i])
      if (t.position.y !== AWAY.y) t.position = AWAY
    }
  })
}
