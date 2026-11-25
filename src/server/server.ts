import { engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { LAUNCH_PAD } from '../shared/layout'
import { room } from '../shared/messages'
import { Heartbeat, Member, Party, Phase, SYNC, TIMING } from '../shared/schemas'

/**
 * The Multiplayer Server: it runs the party. Players step onto the lobby's launch pad to join; the first starts a
 * countdown, and when it runs out everyone in the party goes to the arena for the show (players joining during the
 * show go straight there). When the show ends, or everyone has left it, the party is emptied and everyone returns to
 * the lobby. Clients only send intent (join, leave); the server decides who is in. It keeps nothing in Storage yet.
 */

type Mem = { entity: Entity; name: string }

const members = new Map<string, Mem>()
/** when the server last saw each member in the scene */
const seenAt = new Map<string, number>()
let partyEnt: Entity
let hbEnt: Entity
let lastHeartbeat = 0
let lastPresence = 0
let emptySince = 0
/** players whose position the server could not read, logged once each */
const noTransform = new Set<string>()

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

/** A handler that logs its failure instead of throwing (a throw in a system stops the local server). */
function guard<T extends unknown[]>(name: string, fn: (...a: T) => void) {
  return (...a: T) => {
    try {
      fn(...a)
    } catch (e) {
      console.error('[SERVER] ' + name + ' failed', e)
    }
  }
}

function phase() {
  return Party.get(partyEnt).phase as Phase
}

function setPhase(p: Phase) {
  const party = Party.getMutable(partyEnt)
  log('phase', Phase[party.phase], '->', Phase[p], 'members', members.size)
  if (p === Phase.COUNTDOWN) party.runId += 1
  party.phase = p
  party.phaseStartedAt = Date.now()
}

/** Where the server sees a player, or null if it cannot read their position. */
function positionOf(address: string) {
  for (const [e, id] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (id.address.toLowerCase() !== address) continue
    return Transform.getOrNull(e)?.position ?? null
  }
  return null
}

function join(address: string, name: string) {
  if (members.has(address)) return
  // only from the launch pad: when the server can read the player's position, they must be on (or right by) it
  const p = positionOf(address)
  if (p) {
    if (Math.hypot(p.x - LAUNCH_PAD.x, p.z - LAUNCH_PAD.z) > LAUNCH_PAD.daisR + 3) {
      log('join refused (not at the launch pad)', address)
      return
    }
  } else if (!noTransform.has(address)) {
    noTransform.add(address)
    log('join: no position for', address, '- accepted without the launch pad check')
  }
  const entity = engine.addEntity()
  const n = (name || 'Raver').slice(0, 18)
  Member.create(entity, { address, name: n })
  syncEntity(entity, [Member.componentId])
  members.set(address, { entity, name: n })
  seenAt.set(address, Date.now())
  log('join', n, address, 'members', members.size)
}

function leave(address: string, why: string) {
  const m = members.get(address)
  if (!m) return
  members.delete(address)
  seenAt.delete(address)
  try {
    engine.removeEntity(m.entity)
  } catch {
    /* already gone */
  }
  log('leave', m.name, why, 'members', members.size)
}

/** The party is over: empty it (every client still in the arena sees it is no longer in one and goes back). */
function endParty(why: string) {
  log('party over:', why)
  for (const address of [...members.keys()]) leave(address, 'party over')
  setPhase(Phase.IDLE)
}

function presence(t: number) {
  const present = new Set<string>()
  for (const [, id] of engine.getEntitiesWith(PlayerIdentityData)) present.add(id.address.toLowerCase())
  for (const address of [...members.keys()]) {
    if (present.has(address)) seenAt.set(address, t)
    else if (t - (seenAt.get(address) ?? 0) > TIMING.goneMs) leave(address, 'gone')
  }
}

function tick(t: number) {
  const elapsed = t - Party.get(partyEnt).phaseStartedAt
  emptySince = members.size ? 0 : emptySince || t
  switch (phase()) {
    case Phase.IDLE:
      if (members.size) setPhase(Phase.COUNTDOWN)
      break
    case Phase.COUNTDOWN:
      if (!members.size) setPhase(Phase.IDLE)
      else if (elapsed >= TIMING.countdownMs) setPhase(Phase.SHOW)
      break
    case Phase.SHOW:
      if (emptySince && t - emptySince > TIMING.emptyEndMs) endParty('everyone left')
      else if (elapsed >= TIMING.showMs) endParty('the show ended')
      break
  }
}

export function startServer() {
  hbEnt = engine.addEntity()
  Heartbeat.create(hbEnt, { at: Date.now() })
  syncEntity(hbEnt, [Heartbeat.componentId], SYNC.heartbeat)
  partyEnt = engine.addEntity()
  Party.create(partyEnt, { phase: Phase.IDLE, phaseStartedAt: Date.now(), runId: 0 })
  syncEntity(partyEnt, [Party.componentId], SYNC.party)

  room.onMessage('join', guard('join', (d, ctx) => ctx && join(ctx.from.toLowerCase(), d.name)))
  room.onMessage('leave', guard('leave', (_d, ctx) => ctx && leave(ctx.from.toLowerCase(), 'left')))

  engine.addSystem(guard('tick', () => {
    const t = Date.now()
    if (t - lastHeartbeat > 2000) {
      lastHeartbeat = t
      Heartbeat.getMutable(hbEnt).at = t
    }
    if (t - lastPresence > 1000) {
      lastPresence = t
      presence(t)
    }
    tick(t)
  }))
  log('started')
}
