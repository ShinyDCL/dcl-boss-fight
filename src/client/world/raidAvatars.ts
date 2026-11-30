import { AvatarModifierArea, AvatarModifierType, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

import { ARENA } from '../../shared/layout'
import { Member } from '../../shared/schemas'
import { local, myRaid } from '../sync'

/**
 * The other raids' players hidden: up to RAIDS raids fight in the one arena at once (shared/schemas.ts), so while the
 * local player is in one, everyone else in the arena (their body, nametag and passport) is hidden from them, but for
 * their own raid's players. A box round the arena only (AREA: from under the floor to over the respawn cloud, not up
 * to the lobby 16 m over it), this client's alone.
 */

/** the box (centred on the arena's floor): wide and deep past the floor's edges, 12 m under and over it */
const AREA = Vector3.create(100, 24, 80)

let area: Entity | null = null
let shown = ''

export function setupRaidAvatars() {
  engine.addSystem(function raidAvatarsSystem() {
    const r = myRaid()
    if (r < 0) {
      if (area) engine.removeEntity(area)
      area = null
      shown = ''
      return
    }
    const keep = [local.address]
    for (const [, m] of engine.getEntitiesWith(Member)) {
      if (m.raid === r && m.address !== local.address) keep.push(m.address)
    }
    const key = keep.join(',')
    if (area && key === shown) return
    shown = key
    if (!area) {
      area = engine.addEntity()
      Transform.create(area, { position: Vector3.create(ARENA.x, ARENA.y, ARENA.z), scale: AREA })
    }
    AvatarModifierArea.createOrReplace(area, {
      area: AREA,
      modifiers: [AvatarModifierType.AMT_HIDE_AVATARS, AvatarModifierType.AMT_DISABLE_PASSPORTS],
      excludeIds: keep
    })
  })
}
