import { engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { FIGHT_TIMING, SHOTS, TEXT } from '../shared/fight'
import { LAUNCH_PAD } from '../shared/layout'
import { room } from '../shared/messages'
import { Heartbeat, Member, Party, Phase, SYNC, TIMING, canJoin, isCombat } from '../shared/schemas'
import {
  Ray, announce, bossDown, bossGrows, bossShare, clearShield, initBoss, resetBoss, shieldDue, shieldUp, shielded,
  stopChase, tickChase,
  shoot, tickShield
} from './fight'

/**
 * The Multiplayer Server: it runs the party and its fight. Players step onto the lobby's launch pad to join; the first
 * starts a countdown, and when it runs out everyone in the party goes to the arena, where Megapaw wakes (players
 * joining mid-fight go straight there, and the boss grows). The fight runs through three phases (shared/fight.ts) to a
 * victory or the time running out; then the party is emptied and everyone returns to the lobby. Clients only send intent
 * (join, leave, a shot along a ray); the server decides what it did. It keeps nothing in Storage yet.
 */

type Mem = { entity: Entity; name: string; lastShotAt: number }

const members = new Map<string, Mem>()
/** when the server last saw each member in the scene */
const seenAt = new Map<string, number>()
let partyEnt: Entity
let hbEnt: Entity
let lastHeartbeat = 0
let lastPresence = 0
let lastTick = 0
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

function noPosition(address: string, what: string) {
  if (noTransform.has(address)) return
  noTransform.add(address)
  log(what + ': no position for', address, '- accepted without the position check')
}

function join(address: string, name: string) {
  if (members.has(address) || !canJoin(phase())) return
  // only from the launch pad: when the server can read the player's position, they must be on (or right by) it
  const p = positionOf(address)
  if (p) {
    if (Math.hypot(p.x - LAUNCH_PAD.x, p.z - LAUNCH_PAD.z) > LAUNCH_PAD.daisR + 3) {
      log('join refused (not at the launch pad)', address)
      return
    }
  } else noPosition(address, 'join')
  const entity = engine.addEntity()
  const n = (name || 'Raver').slice(0, 18)
  Member.create(entity, { address, name: n, damage: 0 })
  syncEntity(entity, [Member.componentId])
  members.set(address, { entity, name: n, lastShotAt: 0 })
  seenAt.set(address, Date.now())
  log('join', n, address, 'members', members.size)
  // joining a fight in progress: the boss grows
  const ph = phase()
  if (ph === Phase.INTRO || isCombat(ph)) bossGrows()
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
  clearShield()
  setPhase(Phase.IDLE)
}

function onShoot(address: string, from: string, d: Ray) {
  const m = members.get(address)
  if (!m || !isCombat(phase())) return
  const vals = [d.ox, d.oy, d.oz, d.dx, d.dy, d.dz]
  if (!vals.every(Number.isFinite)) return
  const l = Math.hypot(d.dx, d.dy, d.dz)
  if (l < 1e-4) return
  const now = Date.now()
  if (now - m.lastShotAt < SHOTS.minMs) return
  m.lastShotAt = now
  const ray = { ox: d.ox, oy: d.oy, oz: d.oz, dx: d.dx / l, dy: d.dy / l, dz: d.dz / l }
  // the shot starts at the camera, which trails the avatar: not further than that from where the server sees them
  const p = positionOf(address)
  if (p && Math.hypot(ray.ox - p.x, ray.oy - p.y, ray.oz - p.z) > SHOTS.maxOriginDist) {
    log('shot refused (too far from its shooter)', m.name)
    return
  }
  if (!p) noPosition(address, 'shoot')
  const others = [...members.keys()].filter((a) => a !== address)
  shoot(m.entity, from, ray, phase() === Phase.P3, others, now, p ? { x: p.x, y: p.y + 1.4, z: p.z } : null)
}

function presence(t: number) {
  const present = new Set<string>()
  for (const [, id] of engine.getEntitiesWith(PlayerIdentityData)) present.add(id.address.toLowerCase())
  for (const address of [...members.keys()]) {
    if (present.has(address)) seenAt.set(address, t)
    else if (t - (seenAt.get(address) ?? 0) > TIMING.goneMs) leave(address, 'gone')
  }
}

function startFight(t: number) {
  const party = Party.getMutable(partyEnt)
  party.fightStartedAt = t
  party.deadline = t + FIGHT_TIMING.fightMs
  setPhase(Phase.P1)
  announce(TEXT.wake[0], TEXT.wake[1], 1)
}

function tick(t: number, dt: number) {
  const party = Party.get(partyEnt)
  const elapsed = t - party.phaseStartedAt
  emptySince = members.size ? 0 : emptySince || t
  const ph = phase()
  // a fight everyone has left ends
  if ((ph === Phase.INTRO || isCombat(ph)) && emptySince && t - emptySince > TIMING.emptyEndMs) {
    endParty('everyone left')
    return
  }
  switch (ph) {
    case Phase.IDLE:
      if (members.size) setPhase(Phase.COUNTDOWN)
      break
    case Phase.COUNTDOWN:
      if (!members.size) setPhase(Phase.IDLE)
      else if (elapsed >= TIMING.countdownMs) {
        resetBoss(members.size)
        setPhase(Phase.INTRO)
      }
      break
    case Phase.INTRO:
      if (elapsed >= FIGHT_TIMING.introMs) startFight(t)
      break
    case Phase.P1:
    case Phase.P2:
    case Phase.P3:
      tickShield(dt, t)
      tickChase(dt, t, [...members.keys()], positionOf)
      if (bossDown()) {
        stopChase()
        clearShield()
        setPhase(Phase.VICTORY)
        announce(TEXT.victory[0], TEXT.victory[1], 3)
        log('VICTORY in', t - party.fightStartedAt, 'ms with', members.size, 'players')
      } else if (t >= party.deadline) {
        stopChase()
        clearShield()
        setPhase(Phase.DEFEAT)
        announce(TEXT.defeat[0], TEXT.defeat[1], 4)
        log('DEFEAT')
      } else if (ph === Phase.P1 && bossShare() <= 2 / 3) {
        setPhase(Phase.P2)
        announce(TEXT.p2[0], TEXT.p2[1], 1)
        shieldUp(members.size, t, false)
      } else if (ph === Phase.P2 && bossShare() <= 1 / 3 && !shielded()) {
        setPhase(Phase.P3)
        announce(TEXT.p3[0], TEXT.p3[1], 1)
      } else if (ph === Phase.P2 && shieldDue(t)) shieldUp(members.size, t)
      break
    case Phase.VICTORY:
      if (elapsed >= FIGHT_TIMING.victoryMs) endParty('victory')
      break
    case Phase.DEFEAT:
      if (elapsed >= FIGHT_TIMING.defeatMs) endParty('time ran out')
      break
  }
}

export function startServer() {
  hbEnt = engine.addEntity()
  Heartbeat.create(hbEnt, { at: Date.now() })
  syncEntity(hbEnt, [Heartbeat.componentId], SYNC.heartbeat)
  partyEnt = engine.addEntity()
  Party.create(partyEnt, { phase: Phase.IDLE, phaseStartedAt: Date.now(), runId: 0, fightStartedAt: 0, deadline: 0 })
  syncEntity(partyEnt, [Party.componentId], SYNC.party)
  initBoss()

  room.onMessage('join', guard('join', (d, ctx) => ctx && join(ctx.from.toLowerCase(), d.name)))
  room.onMessage('leave', guard('leave', (_d, ctx) => ctx && leave(ctx.from.toLowerCase(), 'left')))
  room.onMessage('shoot', guard('shoot', (d, ctx) => ctx && onShoot(ctx.from.toLowerCase(), ctx.from, d)))

  engine.addSystem(guard('tick', () => {
    const t = Date.now()
    const dt = lastTick ? Math.min(0.5, (t - lastTick) / 1000) : 0
    lastTick = t
    if (t - lastHeartbeat > 2000) {
      lastHeartbeat = t
      Heartbeat.getMutable(hbEnt).at = t
    }
    if (t - lastPresence > 1000) {
      lastPresence = t
      presence(t)
    }
    tick(t, dt)
  }))
  log('started')
}
