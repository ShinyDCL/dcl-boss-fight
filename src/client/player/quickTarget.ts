import { engine, Transform, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

import { HORDE, SHIELD, Skill, skillHitsBoss } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { Horde } from '../../shared/schemas'
import { boss, bossHearts, bossPose, ofShownRaid } from '../sync'

type Spot = { x: number; z: number; d: number }

/** on a phone no skill reaches further than this (m), whatever its own range */
export const PHONE_RANGE = 15
/** the phone's view (the app keeps its own, about this many degrees top to bottom: a scene camera's fov is not used),
 * and how much of it counts as on the screen (towards its edges a target is hard to make out) */
const VIEW_DEG = 60
const ON_SCREEN = 0.9

/**
 * Where a quick cast lands (on a phone a tap on a skill casts it at once: src/client/player/skills.ts), right on what
 * needs hitting now, which must be on the screen and within reach of the player (the skill's range, at most
 * PHONE_RANGE): while the shield's hearts are up, the nearest one; while the horde is out, the keycap whose spot catches
 * the most of it (the nearest of those, as the server judges: src/server/horde.ts killInCircle); else the boss, unless
 * it is shielded or immune. Stricter than aiming on the desktop, where the circle's edge (and the boss's feet) may reach
 * past the range: on a phone the aim is not the player's, so only what they plainly see near them is hit.
 *
 * With nothing to hit, why: 'unseen' when something was in reach but off the screen, else 'far'.
 */
export function quickTarget(skill: Skill, me: { x: number; z: number }): { x: number; z: number } | 'far' | 'unseen' {
  const range = Math.min(skill.range, PHONE_RANGE)
  const seen = viewCheck()
  let offScreen = false
  /** (x, z) and how far it is, if it is in reach and on the screen */
  const hittable = (x: number, z: number): Spot | null => {
    const d = Math.hypot(x - me.x, z - me.z)
    if (d > range) return null
    if (!seen(x, z)) {
      offScreen = true
      return null
    }
    return { x, z, d }
  }
  const why = () => (offScreen ? 'unseen' : 'far')
  let best: Spot | null = null
  const a = bossHearts()
  if (a && a.active) {
    for (let i = 0; i < a.hp.length; i++) {
      if (a.hp[i] <= 0) continue
      const s = hittable(a.pts[i * 2], a.pts[i * 2 + 1])
      if (s && (!best || s.d < best.d)) best = s
    }
    if (best) return best
  }
  const h = ofShownRaid(engine.getEntitiesWith(Horde))
  if (h && h.active) {
    const reach = skill.radius + HORDE.skillReach
    let most = 0
    for (let i = 0; i < h.xs.length; i++) {
      if (!h.alive[i]) continue
      const s = hittable(h.xs[i], h.zs[i])
      if (!s) continue
      let n = 0
      for (let j = 0; j < h.xs.length; j++) if (h.alive[j] && Math.hypot(h.xs[j] - s.x, h.zs[j] - s.z) <= reach) n++
      if (n > most || (n === most && best && s.d < best.d)) {
        most = n
        best = s
      }
    }
    if (best) return best
  }
  const b = boss()
  if (b && !b.shielded && !b.immune) {
    const pose = bossPose()
    return hittable(pose.x, pose.z) ?? why()
  }
  return why()
}

/** Whether skill `skill` landing at (x, z) now would hurt anything, as the server judges (src/server/boss.ts
 * tickSkills): a heart still up, any of the horde, or the boss unless it is shielded or immune. */
export function hurtsSomething(skill: Skill, x: number, z: number) {
  const a = bossHearts()
  if (a && a.active) {
    for (let i = 0; i < a.hp.length; i++) {
      if (a.hp[i] > 0 && Math.hypot(a.pts[i * 2] - x, a.pts[i * 2 + 1] - z) <= skill.radius + SHIELD.heartRadius) return true
    }
  }
  const h = ofShownRaid(engine.getEntitiesWith(Horde))
  if (h && h.active) {
    for (let i = 0; i < h.xs.length; i++) {
      if (h.alive[i] && Math.hypot(h.xs[i] - x, h.zs[i] - z) <= skill.radius + HORDE.skillReach) return true
    }
  }
  const b = boss()
  return !!b && !b.shielded && !b.immune && skillHitsBoss(skill, x, z, bossPose())
}

/** Whether a spot on the floor is on the screen now (well inside its edges), as the camera sees it; everything counts as
 * seen while the camera is not known. */
function viewCheck() {
  const cam = Transform.getOrNull(engine.CameraEntity)
  if (!cam) return () => true
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  const aspect = canvas && canvas.height > 0 ? canvas.width / canvas.height : 16 / 9
  const up = Math.tan(((VIEW_DEG / 2) * Math.PI) / 180) * ON_SCREEN
  const side = up * aspect
  // (the camera's turn undone: a rotation's inverse is its conjugate)
  const r = cam.rotation
  const back = Quaternion.create(-r.x, -r.y, -r.z, r.w)
  return (x: number, z: number) => {
    // (in the camera's own frame: z ahead, x to the right, y up)
    const p = Vector3.rotate(Vector3.create(x - cam.position.x, ARENA.y - cam.position.y, z - cam.position.z), back)
    return p.z > 0.5 && Math.abs(p.x / p.z) <= side && Math.abs(p.y / p.z) <= up
  }
}
