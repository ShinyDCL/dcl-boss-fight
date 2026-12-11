import { engine, Schemas } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

/**
 * Synced, server-written state, split by how often it changes: the party on phase changes, the boss on every hit,
 * where the boss stands a few times a second while it moves, the shield's hearts while it is up, the boss's attack as it
 * goes, the horde while it runs, the heartbeat every 2 s, one member per player in the party, the leaderboards after a
 * fight.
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
  VICTORY = 6,
  /** the fight's time ran out (shared/fight.ts FIGHT_TIMING.maxMs) with the boss still up; then everyone returns to the
   * lobby */
  TIMEUP = 7
}

/** The party is in the arena (its players go there). */
export const inArenaPhase = (p: number) => p >= Phase.INTRO && p <= Phase.TIMEUP
export const isCombat = (p: number) => p === Phase.P1 || p === Phase.P2 || p === Phase.P3
/** whether a raid takes players stepping onto the launch pad (only before it goes: a later one is another raid) */
export const canJoin = (p: number) => p === Phase.IDLE || p === Phase.COUNTDOWN

/** how many raids (each its own party, boss and fight, in the one arena) can run at once; each player's client
 * shows only their own raid's (and hides the other raids' players in the arena). (raidSync gives each raid its own ten
 * ids: the ninth's are 83 to 89, clear of the heartbeat's 2 and the leaderboards' 90.) */
export const RAIDS = 9

export const TIMING = {
  /** from the first player stepping onto the launch pad to the party going to the arena: countdownMs, and
   * countdownPerLobbyMs more for each player in the lobby not on the launch pad as it starts (time to come), up to countdownMaxMs
   * in all (src/server/server.ts countdownEnd) */
  countdownMs: 9000,
  countdownPerLobbyMs: 5000,
  countdownMaxMs: 20000,
  /** a fight with nobody left in it ends after this long */
  emptyEndMs: 6000,
  /** a member the server no longer sees in the scene is dropped after this long */
  goneMs: 6000
}

/** A raid's party (sync id raidSync(SYNC.party, raid)). */
export const Party = engine.defineComponent('boss::Party', {
  raid: Schemas.Int,
  phase: Schemas.Int,
  /** server time the phase began (Int64: Date.now() is 13 digits) */
  phaseStartedAt: Schemas.Int64,
  /** counts up with every countdown (across every raid), so clients can tell one party from the next */
  runId: Schemas.Int,
  /** the first strike (server time) */
  fightStartedAt: Schemas.Int64,
  /** when the fight starts (server time), set once every player's way in has reached its end (0 until then) */
  goAt: Schemas.Int64,
  /** when its countdown runs out (server time; set as it starts) */
  endsAt: Schemas.Int64
})

/** A raid's boss (sync id raidSync(SYNC.boss, raid)): its health, its shield, immune (while its horde is out), its
 * last push (shared/attacks.ts PUSH): when it burst (server time; 0 none yet) and where. */
export const Boss = engine.defineComponent('boss::Boss', {
  raid: Schemas.Int,
  hp: Schemas.Int,
  maxHp: Schemas.Int,
  shielded: Schemas.Boolean,
  immune: Schemas.Boolean,
  pushAt: Schemas.Int64,
  pushX: Schemas.Number,
  pushZ: Schemas.Number
})

/** A raid's boss's attack (sync id raidSync(SYNC.attack, raid)): shared/attacks.ts Attack; kind 0 none. Its points
 * grow while it runs (the next wave's targets). */
export const BossAttack = engine.defineComponent('boss::BossAttack', {
  raid: Schemas.Int,
  id: Schemas.Int,
  kind: Schemas.Int,
  at: Schemas.Int64,
  seed: Schemas.Int,
  n: Schemas.Int,
  pts: Schemas.Array(Schemas.Number)
})

/** A raid's tornadoes (sync id raidSync(SYNC.tornado, raid)): shared/tornado.ts Tornadoes; n 0 none. */
export const Tornadoes = engine.defineComponent('boss::Tornadoes', {
  raid: Schemas.Int,
  at: Schemas.Int64,
  until: Schemas.Int64,
  seed: Schemas.Int,
  n: Schemas.Int
})

/** A raid's horde (sync id raidSync(SYNC.horde, raid)): the evil keycaps the boss calls while it is immune; where
 * each is (x, z) and whether it is still up. */
export const Horde = engine.defineComponent('boss::Horde', {
  raid: Schemas.Int,
  active: Schemas.Boolean,
  xs: Schemas.Array(Schemas.Number),
  zs: Schemas.Array(Schemas.Number),
  alive: Schemas.Array(Schemas.Boolean)
})

/**
 * Where a raid's boss stands (sync id raidSync(SYNC.bossPose, raid)): its centre (x, z world), which way it faces
 * (degrees, 0 towards +z), whether it is walking, and who it chases (an address, lower case; '' nobody).
 */
export const BossPose = engine.defineComponent('boss::BossPose', {
  raid: Schemas.Int,
  x: Schemas.Number,
  z: Schemas.Number,
  face: Schemas.Number,
  walking: Schemas.Boolean,
  target: Schemas.String
})

/** A raid's shield's three hearts (sync id raidSync(SYNC.bossHearts, raid)): up or not, each one's health, where they
 * float (x, z). */
export const BossHearts = engine.defineComponent('boss::BossHearts', {
  raid: Schemas.Int,
  active: Schemas.Boolean,
  hp: Schemas.Array(Schemas.Int),
  maxHp: Schemas.Int,
  pts: Schemas.Array(Schemas.Number)
})

/** Server liveness and clock (one, sync id SYNC.heartbeat). */
export const Heartbeat = engine.defineComponent('boss::Heartbeat', { at: Schemas.Int64 })

/** One per player in a raid's party (auto sync id; matched by `address`, lower case). */
export const Member = engine.defineComponent('boss::Member', {
  address: Schemas.String,
  /** which raid (0 .. RAIDS - 1) */
  raid: Schemas.Int,
  name: Schemas.String,
  /** damage dealt to the boss this fight */
  damage: Schemas.Int,
  /** health left (shared/attacks.ts HP), and knocked out until (server time; 0: in) */
  hp: Schemas.Int,
  outUntil: Schemas.Int64,
  /** their shield (shared/fight.ts SKILLS: the Shield) is up until (server time; 0: none) */
  shieldUntil: Schemas.Int64
})

/** how many players each leaderboard shows */
export const BOARD_ROWS = 10
const BoardRow = Schemas.Map({ name: Schemas.String, value: Schemas.Int })
/** The lobby's leaderboards (one, sync id SYNC.leaderboards; kept by server/leaderboards.ts), best first, one row per
 * player: the fastest kills (value: ms from the fight's start to the boss going down) and the most knockouts (value:
 * how many, in every fight). */
export const Leaderboards = engine.defineComponent('boss::Leaderboards', {
  fastest: Schemas.Array(BoardRow),
  knockouts: Schemas.Array(BoardRow)
})

/** Explicit sync ids of the singletons (each raid's: raidSync, 3 to 89; the heartbeat's and the leaderboards' on ids
 * no raid's takes). The players' Members are synced with ids of their own (the server's network id, not these). */
export const SYNC = {
  heartbeat: 2, party: 3, boss: 4, bossHearts: 5, bossPose: 6, attack: 7, horde: 8, tornado: 9, leaderboards: 90
}
/** raid r's sync id of one of its singletons (`id`: SYNC's) */
export const raidSync = (id: number, r: number) => id + 10 * r

if (isServer()) {
  const serverOnly = (value: { senderAddress: string }) =>
    value.senderAddress.toLowerCase() === AUTH_SERVER_PEER_ID.toLowerCase()
  Party.validateBeforeChange(serverOnly)
  Heartbeat.validateBeforeChange(serverOnly)
  Member.validateBeforeChange(serverOnly)
  Boss.validateBeforeChange(serverOnly)
  BossPose.validateBeforeChange(serverOnly)
  BossHearts.validateBeforeChange(serverOnly)
  BossAttack.validateBeforeChange(serverOnly)
  Horde.validateBeforeChange(serverOnly)
  Tornadoes.validateBeforeChange(serverOnly)
  Leaderboards.validateBeforeChange(serverOnly)
}
