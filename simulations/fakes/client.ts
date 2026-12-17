// Stands in for the client modules the UI reads (client/sync, world/places, player/drop, player/health,
// player/skills): one plain object the simulation sets, frame by frame.
export const game = {
  place: 'lobby' as 'lobby' | 'arena',
  leaving: false,
  dropping: false,
  inFight: false,
  out: false,
  aiming: -1,
  casts: 0,
  party: null as null | {
    raid: number; phase: number; phaseStartedAt: number; runId: number; fightStartedAt: number; goAt: number; endsAt: number
  },
  inParty: false,
  serverAlive: true,
  shownRaid: 0,
  members: [] as { name: string; address: string; hp: number; outUntil: number; damage: number; raid: number }[],
  boss: null as null | { hp: number; maxHp: number; shielded: boolean; immune: boolean },
  hearts: null as null | { active: boolean; hp: number[]; maxHp: number },
  horde: null as null | { active: boolean; alive: boolean[] },
  leftArena: 0
}

export const local = { address: '0xme' }
export const serverNow = () => Date.now()
export const isServerAlive = () => game.serverAlive
export const shownRaid = () => game.shownRaid
export const ofShownRaid = (_all: unknown) => game.horde as any
export const party = () => game.party as any
export const partyMembers = () => game.members as any[]
export const inParty = () => game.inParty
export const boss = () => game.boss as any
export const bossHearts = () => game.hearts as any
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
