// Stands in for what src/client/boss/attackFx.ts reads of the rest of the client (sync, arenaLoader, places, skillFx,
// report, util): the attack is raid 0's BossAttack as the real server code writes it, the boss where the server has it.
import { Entity, VisibilityComponent } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { ARENA } from '@src/shared/layout'
import { Phase } from '@src/shared/schemas'
import { bossPose as serverPose } from '@src/server/boss'

export const fx = {
  phase: Phase.P1 as number,
  loaded: false,
  reports: [] as string[],
  load: [] as (() => void)[],
  unload: [] as (() => void)[]
}
// sync
export const partyPhase = () => fx.phase
export const serverNow = () => Date.now()
export const boss = () => ({ pushAt: 0, pushX: 0, pushZ: 0 })
export const bossPose = () => ({ ...serverPose(), walking: false, target: '' })
export function ofShownRaid<T extends { raid: number }>(all: Iterable<[Entity, T]>): T | null {
  for (const [, v] of all) if (v.raid === 0) return v
  return null
}
// world/arenaLoader, world/places
export const arenaLoaded = () => fx.loaded
export const onArenaLoad = (f: () => void) => fx.load.push(f)
export const onArenaUnload = (f: () => void) => fx.unload.push(f)
export const currentPlace = () => 'arena'
// player/skillFx
export const FX = { file: 'fx_atlas.png', size: 1024 }
export const UV = { shock: undefined as number[] | undefined }
export const popIn = (ms: number) => Math.min(1, Math.max(0, ms / 160))
// report
export function report(text: string) {
  fx.reports.push(text)
}
// util
export const MODELS = 'assets/scene/models/'
export const TEXTURES = MODELS + 'textures/'
export const AWAY = Vector3.create(ARENA.x, ARENA.y - 40, ARENA.z)
export function glowMaterial(..._a: unknown[]) {}
export function setVisible(e: Entity, on: boolean) {
  VisibilityComponent.createOrReplace(e, { visible: on })
}
