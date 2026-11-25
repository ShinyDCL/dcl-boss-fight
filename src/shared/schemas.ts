import { engine, Schemas } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

/**
 * Synced, server-written state, split by how often it changes: the party on phase changes, the heartbeat every 2 s,
 * one member per player in the party. Reached by a static import from index.ts: defineComponent must run before the
 * engine seals.
 */

export enum Phase {
  /** nobody in the party: the launch pad waits */
  IDLE = 0,
  /** someone stepped onto the launch pad: whoever is on it when it runs out goes to the arena */
  COUNTDOWN = 1,
  /** the party is in the arena (late joiners go straight there); everyone returns to the lobby when it ends */
  SHOW = 2
}

export const TIMING = {
  /** from the first player stepping onto the launch pad to the party going to the arena */
  countdownMs: 12000,
  /** how long a show lasts (until there is something to win, a timed dance session) */
  showMs: 240000,
  /** a show with nobody left in it ends after this long */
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
  runId: Schemas.Int
})

/** Server liveness and clock (one, sync id SYNC.heartbeat). */
export const Heartbeat = engine.defineComponent('boss::Heartbeat', { at: Schemas.Int64 })

/** One per player in the party (auto sync id; matched by `address`, lower case). */
export const Member = engine.defineComponent('boss::Member', {
  address: Schemas.String,
  name: Schemas.String
})

/** Explicit sync ids of the singletons. */
export const SYNC = { heartbeat: 2, party: 3 }

if (isServer()) {
  const serverOnly = (value: { senderAddress: string }) =>
    value.senderAddress.toLowerCase() === AUTH_SERVER_PEER_ID.toLowerCase()
  Party.validateBeforeChange(serverOnly)
  Heartbeat.validateBeforeChange(serverOnly)
  Member.validateBeforeChange(serverOnly)
}
