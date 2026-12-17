import { engine, Transform } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { getPlayer } from '@dcl/sdk/players'

import { BossPose as Pose, startPose } from '../shared/fight'
import { room } from '../shared/messages'
import { BossHearts, Boss, BossPose, Heartbeat, Horde, Member, Party, Phase, canJoin } from '../shared/schemas'

/**
 * What the client knows of the server: who the local player is, whether the server is awake (its heartbeat), and
 * the raid it follows (shownRaid): the server runs up to RAIDS at once (shared/schemas.ts), and every read here of a
 * party, its members, the boss and its doings is that raid's.
 */
export const local = { address: '' }

/** Find out who the local player is (their wallet address, lower case) once it is known. (One system for good, idle
 * once it is known: a system added or removed while the others run shifts the engine's list of them, and one of them
 * misses that frame.) */
export function resolveIdentity() {
  engine.addSystem(function identitySystem() {
    if (local.address) return
    const p = getPlayer()
    if (!p || !p.userId) return
    local.address = p.userId.toLowerCase()
  })
}

// --- the server's heartbeat ---------------------------------------------------------------------------------------
let lastHb = 0
let lastHbSeenAt = 0
/** the server's clock less this client's (estimated from the heartbeat) */
let offset = 0

/** The server's time now, as near as this client can tell (for countdowns the server started). */
export function serverNow() {
  return Date.now() + offset
}

/**
 * Whether the server is awake: its heartbeat (every 2 s) was seen to change in the last 6.5 s. The first value seen
 * may be left over from an earlier server run, so only a change counts (a cold start takes ~15 s in production).
 */
export function isServerAlive() {
  return isStateSyncronized() && lastHbSeenAt > 0 && Date.now() - lastHbSeenAt < 6500
}

export function startHeartbeatWatch() {
  engine.addSystem(function heartbeatSystem() {
    let latest = 0
    for (const [, hb] of engine.getEntitiesWith(Heartbeat)) latest = Math.max(latest, hb.at)
    if (!latest || latest === lastHb) return
    const sample = latest - Date.now()
    if (lastHb !== 0) {
      // a pulse seen arriving: the server is awake, and its clock is about this far from ours (smoothed)
      offset = lastHbSeenAt > 0 ? offset * 0.7 + sample * 0.3 : sample
      lastHbSeenAt = Date.now()
    } else offset = sample
    lastHb = latest
  })
}

// --- the party ----------------------------------------------------------------------------------------------------
/** The local player's place in a raid's party, or null. */
export function myMember() {
  if (!local.address) return null
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.address === local.address) return m
  return null
}

/** The raid the local player is in, or -1. */
export function myRaid() {
  return myMember()?.raid ?? -1
}

/** The raid this client follows: the local player's; out of any, the one the launch pad would put them in (its
 * countdown running, else the first one free); -1: every raid is busy. */
export function shownRaid() {
  const mine = myRaid()
  if (mine >= 0) return mine
  let free = -1
  for (const [, p] of engine.getEntitiesWith(Party)) {
    if (p.phase === Phase.COUNTDOWN) return p.raid
    if (canJoin(p.phase) && (free < 0 || p.raid < free)) free = p.raid
  }
  return free
}

/** The shown raid's one of a raid's things (`all`: engine.getEntitiesWith(it)), or null. */
export function ofShownRaid<T extends { raid: number }>(all: Iterable<[unknown, T]>): T | null {
  const r = shownRaid()
  for (const [, v] of all) if (v.raid === r) return v
  return null
}

export function party() {
  return ofShownRaid(engine.getEntitiesWith(Party))
}

export function partyPhase(): Phase {
  return party()?.phase ?? Phase.IDLE
}

/** The party's players (the shown raid's members). */
export function partyMembers() {
  const r = shownRaid()
  const out: ReturnType<typeof Member.get>[] = []
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.raid === r) out.push(m)
  return out
}

/** Whether the local player is in the party (queued on the launch pad or in the arena). */
export function inParty() {
  return myRaid() >= 0
}

/** how often the local player tells the server where they are while in the party (ms) */
const HERE_MS = 250

/** Tell the server where the local player is, every HERE_MS while they are in the party (it aims the boss with it:
 * src/server/server.ts positionOf). */
export function startPositionReports() {
  let sentAt = 0
  engine.addSystem(function positionReportSystem() {
    const now = Date.now()
    if (now - sentAt < HERE_MS || !isStateSyncronized() || !inParty()) return
    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!p) return
    sentAt = now
    void room.send('here', { x: p.x, y: p.y, z: p.z })
  })
}

// --- the fight ----------------------------------------------------------------------------------------------------
export function boss() {
  return ofShownRaid(engine.getEntitiesWith(Boss))
}

/** Where the server has the boss: its pose, whether it walks, who it chases. */
export function bossPose(): Pose & { walking: boolean; target: string } {
  return ofShownRaid(engine.getEntitiesWith(BossPose)) ?? { ...startPose(), walking: false, target: '' }
}

export function bossHearts() {
  return ofShownRaid(engine.getEntitiesWith(BossHearts))
}

export function horde() {
  return ofShownRaid(engine.getEntitiesWith(Horde))
}
