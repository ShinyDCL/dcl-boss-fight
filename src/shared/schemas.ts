import { engine, Schemas } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

/**
 * Synced, server-written state, split by how often it changes: the party on phase changes, the boss on every hit,
 * where the boss stands a few times a second while it moves, the shield's amps while it is up, the boss's attack as it
 * goes, the horde while it runs, the heartbeat every 2 s, one member per player in the party.
 * Reached by a static import from index.ts: defineComponent must run before the engine seals.
 */

export enum Phase {
  /** nobody in the party: the launch pad waits */
  IDLE = 0,
  /** someone stepped onto the launch pad: whoever is on it when it runs out goes to the arena */
  COUNTDOWN = 1,
  /** the party has arrived in the arena; the boss wakes */
  INTRO = 2,
  /** the fight's three phases (shared/fight.ts) */
  P1 = 3,
  P2 = 4,
  P3 = 5,
  /** the boss is down; then everyone returns to the lobby */
  VICTORY = 6
}

/** The party is in the arena (players go there, and late joiners straight in). */
export const inArenaPhase = (p: number) => p >= Phase.INTRO && p <= Phase.VICTORY
export const isCombat = (p: number) => p === Phase.P1 || p === Phase.P2 || p === Phase.P3
export const canJoin = (p: number) => p !== Phase.VICTORY

export const TIMING = {
  /** from the first player stepping onto the launch pad to the party going to the arena */
  countdownMs: 10000,
  /** a fight with nobody left in it ends after this long */
  emptyEndMs: 6000,
  /** a member the server no longer sees in the scene is dropped after this long */
  goneMs: 6000
}

/** The party (one, sync id SYNC.party). */
export const Party = engine.defineComponent('boss::Party', {
  phase: Schemas.Int,
  /** server time the phase began (Int64: Date.now() is 13 digits) */
  phaseStartedAt: Schemas.Int64,
  /** counts up with every countdown, so clients can tell one party from the next */
  runId: Schemas.Int,
  /** the first strike (server time) */
  fightStartedAt: Schemas.Int64,
  /** when the fight starts (server time), set once every player's way in has reached its end (0 until then) */
  goAt: Schemas.Int64
})

/** The boss (one, sync id SYNC.boss): its health, its shield, immune (while its horde is out), dizzy until (server
 * time). */
export const Boss = engine.defineComponent('boss::Boss', {
  hp: Schemas.Int,
  maxHp: Schemas.Int,
  shielded: Schemas.Boolean,
  immune: Schemas.Boolean,
  dizzyUntil: Schemas.Int64
})

/** The boss's attack (one, sync id SYNC.attack): shared/attacks.ts Attack; kind 0 none. Its points grow while it
 * runs (the next wave's targets). */
export const BossAttack = engine.defineComponent('boss::BossAttack', {
  id: Schemas.Int,
  kind: Schemas.Int,
  at: Schemas.Int64,
  seed: Schemas.Int,
  n: Schemas.Int,
  pts: Schemas.Array(Schemas.Number)
})

/** The boss's tornadoes (one, sync id SYNC.tornado): shared/tornado.ts Tornadoes; n 0 none. */
export const Tornadoes = engine.defineComponent('boss::Tornadoes', {
  at: Schemas.Int64,
  until: Schemas.Int64,
  seed: Schemas.Int,
  n: Schemas.Int
})

/** The horde (one, sync id SYNC.horde): the evil keycaps the boss calls while it is immune; where each is (x, z) and
 * whether it is still up. */
export const Horde = engine.defineComponent('boss::Horde', {
  active: Schemas.Boolean,
  xs: Schemas.Array(Schemas.Number),
  zs: Schemas.Array(Schemas.Number),
  alive: Schemas.Array(Schemas.Boolean)
})

/**
 * Where the boss stands (one, sync id SYNC.bossPose): its centre (x, z world), which way it faces (degrees, 0
 * towards +z), whether it is walking, and who it chases (an address, lower case; '' nobody).
 */
export const BossPose = engine.defineComponent('boss::BossPose', {
  x: Schemas.Number,
  z: Schemas.Number,
  face: Schemas.Number,
  walking: Schemas.Boolean,
  target: Schemas.String
})

/** The shield's three heart amps (one, sync id SYNC.amps): up or not, each one's health, where they float (x, z). */
export const Amps = engine.defineComponent('boss::Amps', {
  active: Schemas.Boolean,
  hp: Schemas.Array(Schemas.Int),
  maxHp: Schemas.Int,
  pts: Schemas.Array(Schemas.Number)
})

/** Server liveness and clock (one, sync id SYNC.heartbeat). */
export const Heartbeat = engine.defineComponent('boss::Heartbeat', { at: Schemas.Int64 })

/** One per player in the party (auto sync id; matched by `address`, lower case). */
export const Member = engine.defineComponent('boss::Member', {
  address: Schemas.String,
  name: Schemas.String,
  /** damage dealt to the boss this fight */
  damage: Schemas.Int,
  /** health left (shared/attacks.ts HP), and knocked out until (server time; 0: in) */
  hp: Schemas.Int,
  outUntil: Schemas.Int64,
  /** their shield (shared/fight.ts SKILLS: the Shield) is up until (server time; 0: none) */
  shieldUntil: Schemas.Int64
})

/** Explicit sync ids of the singletons. */
export const SYNC = { heartbeat: 2, party: 3, boss: 4, amps: 5, bossPose: 6, attack: 7, horde: 8, tornado: 9 }

if (isServer()) {
  const serverOnly = (value: { senderAddress: string }) =>
    value.senderAddress.toLowerCase() === AUTH_SERVER_PEER_ID.toLowerCase()
  Party.validateBeforeChange(serverOnly)
  Heartbeat.validateBeforeChange(serverOnly)
  Member.validateBeforeChange(serverOnly)
  Boss.validateBeforeChange(serverOnly)
  BossPose.validateBeforeChange(serverOnly)
  Amps.validateBeforeChange(serverOnly)
  BossAttack.validateBeforeChange(serverOnly)
  Horde.validateBeforeChange(serverOnly)
  Tornadoes.validateBeforeChange(serverOnly)
}
