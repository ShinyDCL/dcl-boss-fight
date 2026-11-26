import { engine } from '@dcl/sdk/ecs'
import { isStateSyncronized } from '@dcl/sdk/network'
import { getPlayer } from '@dcl/sdk/players'

import { BossPose as Pose, startPose } from '../shared/fight'
import { Amps, Boss, BossPose, Heartbeat, Member, Party, Phase } from '../shared/schemas'

/**
 * What the client knows of the server: who the local player is, whether the server is awake (its heartbeat), and
 * the party it runs.
 */
export const local = { address: '', name: '' }

/** Find out who the local player is (their wallet address, lower case, and name) once it is known. */
export function resolveIdentity() {
  engine.addSystem(function identitySystem() {
    const p = getPlayer()
    if (!p || !p.userId) return
    local.address = p.userId.toLowerCase()
    local.name = p.name || 'Raver'
    engine.removeSystem(identitySystem)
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
export function party() {
  for (const [, p] of engine.getEntitiesWith(Party)) return p
  return null
}

export function partyPhase(): Phase {
  return (party()?.phase ?? Phase.IDLE) as Phase
}

/** How many players are in the party. */
export function partySize() {
  let n = 0
  for (const _ of engine.getEntitiesWith(Member)) n++
  return n
}

/** Whether the local player is in the party (queued on the launch pad or in the arena). */
export function inParty() {
  if (!local.address) return false
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.address === local.address) return true
  return false
}

// --- the fight ----------------------------------------------------------------------------------------------------
export function boss() {
  for (const [, b] of engine.getEntitiesWith(Boss)) return b
  return null
}

/** Where the server has the boss: its pose, whether it walks, who it chases. */
export function bossPose(): Pose & { walking: boolean; target: string } {
  for (const [, b] of engine.getEntitiesWith(BossPose)) return b
  return { ...startPose(), walking: false, target: '' }
}

export function amps() {
  for (const [, a] of engine.getEntitiesWith(Amps)) return a
  return null
}
