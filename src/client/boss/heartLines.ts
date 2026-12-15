import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

import { BOSS } from '../../shared/fight'
import { isCombat } from '../../shared/schemas'
import { arenaLoaded } from '../world/arenaLoader'
import { currentPlace } from '../world/places'
import { partyPhase } from '../sync'
import { AWAY, setVisible } from '../util'
import { attackLook } from './attackFx'
import { bossShownAt, heartMiddles } from './boss'

/**
 * What ties the panda to its shield's hearts: from each heart shown (src/client/boss/boss.ts) a straight red line of
 * light to the middle of the panda's body (none while it is glitched away). The lines are the composite's
 * (asset_pipeline/scene.py arena:Heart Line h, models/boss.py Boss_HeartLine), each a metre long, stretched.
 *
 * Laid again only when it comes up or when either end has moved more than FOLLOW since: in between nothing is
 * written.
 */

/** how far an end may move before the line is laid again (m) */
const FOLLOW = 0.15

type Line = { e: Entity; a: Vector3 | null; b: Vector3 | null }
let lines: Line[] | null = null

function find(): Line[] | null {
  const out: Line[] = []
  for (let h = 0; h < 3; h++) {
    const e = engine.getEntityOrNullByName('arena:Heart Line ' + h)
    if (!e) {
      console.error('[scene] heart lines missing from main.composite')
      return null
    }
    out.push({ e, a: null, b: null })
  }
  return out
}

/** The line from a to b. */
function lay(line: Line, a: Vector3, b: Vector3) {
  const d = Vector3.subtract(b, a)
  const len = Math.max(Vector3.length(d), 0.01)
  setVisible(line.e, true)
  Transform.createOrReplace(line.e, {
    position: a,
    rotation: Quaternion.fromToRotation(Vector3.Forward(), Vector3.scale(d, 1 / len)),
    scale: Vector3.create(1, 1, len)
  })
  line.a = a
  line.b = b
}

function hide(line: Line) {
  setVisible(line.e, false)
  if (Transform.get(line.e).position.y !== AWAY.y) Transform.getMutable(line.e).position = AWAY
  line.a = line.b = null
}

export function setupHeartLines() {
  engine.addSystem(function heartLinesSystem() {
    if (!arenaLoaded()) return
    lines ??= find()
    if (!lines) return
    const on = currentPlace() === 'arena' && isCombat(partyPhase()) && !attackLook().hidden
    const mids = heartMiddles()
    const at = bossShownAt()
    const b = Vector3.create(at.x, BOSS.y, at.z)
    lines.forEach((line, h) => {
      const a = on ? mids[h] : null
      if (!a) {
        if (line.a) hide(line)
        return
      }
      if (!line.a || !line.b || Vector3.distance(a, line.a) > FOLLOW || Vector3.distance(b, line.b) > FOLLOW) {
        lay(line, a, b)
      }
    })
  })
}
