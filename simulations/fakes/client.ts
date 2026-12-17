// Stands in for the client modules the UI reads (client/sync, world/places, player/drop, player/health,
// player/skills): one plain object the simulation sets, frame by frame. (Typed as the real modules: a fake that
// drifts from them fails the type check.)
import type * as Sync from '@src/client/sync'
import type { Boss, BossHearts, Horde, Member, Party } from '@src/shared/schemas'

type Of<C extends { getMutable: (...a: never[]) => unknown }> = ReturnType<C['getMutable']>

export const game = {
  place: 'lobby' as 'lobby' | 'arena',
  leaving: false,
  dropping: false,
  inFight: false,
  out: false,
  aiming: -1,
  casts: 0,
  party: null as null | Of<typeof Party>,
  inParty: false,
  serverAlive: true,
  shownRaid: 0,
  members: [] as Of<typeof Member>[],
  boss: null as null | Of<typeof Boss>,
  hearts: null as null | Of<typeof BossHearts>,
  horde: null as null | Of<typeof Horde>,
  leftArena: 0
}

export const local = { address: '0xme' }
export const serverNow: typeof Sync.serverNow = () => Date.now()
export const isServerAlive: typeof Sync.isServerAlive = () => game.serverAlive
export const shownRaid: typeof Sync.shownRaid = () => game.shownRaid
export const horde: typeof Sync.horde = () => game.horde
export const party: typeof Sync.party = () => game.party
export const partyMembers: typeof Sync.partyMembers = () => game.members
export const inParty: typeof Sync.inParty = () => game.inParty
export const boss: typeof Sync.boss = () => game.boss
export const bossHearts: typeof Sync.bossHearts = () => game.hearts
export const currentPlace = () => game.place
export const leaving = () => game.leaving
export const leaveArena = () => {
  game.leftArena++
}
export const dropping = () => game.dropping
export const inFight = () => game.inFight
export const amOut = () => game.out
export const aimingSkill = () => game.aiming
export const castCount = () => game.casts
