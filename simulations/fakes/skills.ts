// Stands in for what src/client/player/skills.ts and quickTarget.ts read of the rest of the client (sync, places, util,
// health, skillFx, the hit texts' HUD driver): one plain object the simulation sets, and what they asked for recorded.
// (The sync stand-ins typed as the real ones, the fields these modules don't read filled in.)
import { Vector3 } from '@dcl/sdk/math'
import type * as Sync from '@src/client/sync'

export const game = {
  place: 'arena' as 'lobby' | 'arena',
  inFight: false,
  out: false,
  fx: [] as { kind: number; x: number; z: number }[],
  floats: [] as { at: Vector3 | null; text: string; row: number; slot: number }[],
  /** the boss: where it stands, and shielded or immune (null: no boss synced) */
  pose: { x: 96, z: 100 },
  boss: { shielded: false, immune: false } as null | { shielded: boolean; immune: boolean },
  hearts: null as null | { active: boolean; hp: number[]; maxHp: number; pts: number[] },
  horde: null as null | { active: boolean; xs: number[]; zs: number[]; alive: boolean[] }
}
// sync
export const local = { address: '0xme' }
export const bossPose: typeof Sync.bossPose = () => ({ ...game.pose, face: 0, walking: false, target: '' })
export const boss: typeof Sync.boss = () =>
  game.boss && { raid: 0, hp: 1, maxHp: 1, pushAt: 0, pushX: 0, pushZ: 0, ...game.boss }
export const bossHearts: typeof Sync.bossHearts = () => game.hearts && { raid: 0, ...game.hearts }
export const horde: typeof Sync.horde = () => game.horde && { raid: 0, ...game.horde }
// world/places
export const currentPlace = () => game.place
// util
export const MODELS = 'assets/scene/models/'
// player/health
export const inFight = () => game.inFight
export const amOut = () => game.out
// player/skillFx
// (as the real one: from nothing, past 1 on the way, 1 after 180 ms)
export function popIn(ms: number) {
  const k = Math.min(1, Math.max(0, ms / 180)) - 1
  return 1 + 2.7 * k * k * k + 1.7 * k * k
}
export function skillFx(kind: number, x: number, z: number) {
  game.fx.push({ kind, x, z })
}
// ui/drivers/damageHud
export function showHitText(at: Vector3 | null, text: string, row = 0, slot = -1) {
  game.floats.push({ at, text, row, slot })
}
