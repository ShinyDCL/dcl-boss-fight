import { engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { HP, attackLength, damageOf, hitAt } from '../shared/attacks'
import { FIGHT_TIMING, HORDE, SKILLS, TEXT } from '../shared/fight'
import { ARENA, LAUNCH_PAD } from '../shared/layout'
import { room } from '../shared/messages'
import { Heartbeat, Member, Party, Phase, SYNC, TIMING, canJoin, isCombat } from '../shared/schemas'
import {
  Target, attackFor, attacking, endAllTornadoes, initAttacks, resetAttacks, stopAttack, tickAttacks
} from './attacks'
import {
  announce, bossDown, bossGrows, bossShare, clearShield, initBoss, resetBoss, setImmune,
  shieldDue, shieldFrom, shieldUp, shielded, castSkill, stopChase, tickChase, tickSkills, tickShield
} from './fight'
import { clearHorde, hordeActive, initHorde, minionNear, minionUp, startHorde, tickHorde } from './horde'
import { PLACEHOLDER, lookUpName } from './names'

/**
 * The Multiplayer Server: it runs the party and its fight. Players step onto the lobby's launch pad to join; the first
 * starts a countdown, and when it runs out everyone in the party goes to the arena, where Megapaw wakes once
 * everyone's way in has reached its end (or after FIGHT_TIMING.introMaxMs; players joining mid-fight go straight
 * there, and the boss grows). The fight runs through three phases (shared/fight.ts) to a victory (no time limit: it
 * goes on until the boss is down or everyone has left); then the party is emptied and everyone returns to the lobby.
 * All the while the boss attacks (attacks.ts), each player has health (shared/attacks.ts HP: knocked out when it runs
 * out or they fall through the floor, they sit out a moment and come back with all of it), and in phase 3 the boss
 * calls its horde (horde.ts) and is immune until it is down. Phases 2 and 3 open with a calm (FIGHT_TIMING.switchMs):
 * no attacks, the boss dancing on the spot. Clients only send intent (join, leave, a skill cast here, that hit me, my
 * way in is done); the server decides what it did. Names come from players' profiles (names.ts), not from them. It
 * keeps nothing in Storage yet.
 */

type Mem = {
  entity: Entity
  name: string
  /** when each skill (SKILLS index) was last cast */
  lastSkillAt: number[]
  /** when they were last hurt */
  lastHitAt: number
}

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
/** when the boss calls its next horde (phase 3), and whether one was out last tick */
let nextHordeAt = 0
let hordeWasOut = false
/** the players whose way in has reached its end (the intro) */
const ready = new Set<string>()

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

function join(address: string) {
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
  Member.create(entity, { address, name: PLACEHOLDER, damage: 0, hp: HP.max, outUntil: 0, shieldUntil: 0 })
  syncEntity(entity, [Member.componentId])
  members.set(address, { entity, name: PLACEHOLDER, lastSkillAt: SKILLS.map(() => 0), lastHitAt: 0 })
  seenAt.set(address, Date.now())
  log('join', address, 'members', members.size)
  // their name from their profile, once looked up (if they are still in the party then)
  lookUpName(address, (name) => {
    const m = members.get(address)
    if (!m || m.entity !== entity) return
    m.name = name
    Member.getMutable(entity).name = name
    log('name', name, address)
  })
  // joining a fight in progress: the boss grows
  const ph = phase()
  if (ph === Phase.INTRO || isCombat(ph)) bossGrows()
}

function leave(address: string, why: string) {
  const m = members.get(address)
  if (!m) return
  members.delete(address)
  seenAt.delete(address)
  ready.delete(address)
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
  endFight(Date.now())
  setPhase(Phase.IDLE)
}

/** The fight is over (won or abandoned): the boss stops, its attack and its horde go. */
function endFight(now: number) {
  stopChase()
  clearShield()
  stopAttack(now)
  endAllTornadoes(now)
  clearHorde()
  hordeWasOut = false
}

/** Whether a member is sitting out (knocked out). */
function isOut(m: Mem, now: number) {
  return (Member.getOrNull(m.entity)?.outUntil ?? 0) > now
}

/** The players still in the fight, where the server sees them (on the floor: not sitting out, not fallen far). */
function targets(now: number): Target[] {
  const out: Target[] = []
  for (const [address, m] of members) {
    if (isOut(m, now)) continue
    const p = positionOf(address)
    if (p && p.y > ARENA.y - 3 && Math.abs(p.z - ARENA.z) < 32) out.push({ address, x: p.x, z: p.z })
  }
  return out
}

/** Every member's health back (a new fight), those sitting out back in too. */
function refillHp() {
  for (const m of members.values()) {
    const mm = Member.getMutableOrNull(m.entity)
    if (!mm) continue
    mm.hp = HP.max
    mm.outUntil = 0
    mm.shieldUntil = 0
  }
}

/** A player says the boss hurt them (src: 0 its attack `id`, 1 a fall through the floor, 2 keycap `id` of the
 * horde): health off (shared/attacks.ts damageOf), unless just hit or behind their shield (a fall counts anyway);
 * with none left, they sit out a while. */
function onHurt(address: string, d: { src: number; id: number }) {
  const m = members.get(address)
  const mm = m ? Member.getMutableOrNull(m.entity) : null
  const now = Date.now()
  if (!m || !mm || !isCombat(phase()) || mm.outUntil > now) return
  if (d.src !== 1 && (now - m.lastHitAt < HP.safeMs - 300 || mm.shieldUntil > now)) return
  const p = positionOf(address)
  let kind = 0
  if (d.src === 0) {
    const f = attackFor(d.id, now)
    if (!f.ok) return
    kind = f.kind
    // when the server sees them, roughly where it hit (it sees players a moment late: a generous check)
    if (f.attack && p) {
      const t = now - f.attack.at
      let near = false
      for (let dt = -900; dt <= 300 && !near; dt += 100) {
        for (const [ox, oz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
          const at = Math.max(0, Math.min(t + dt, attackLength(f.attack)))
          if (hitAt(f.attack, at, { x: p.x + ox, y: p.y, z: p.z + oz })) near = true
        }
      }
      if (!near) {
        log('hurt refused (not near the attack)', m.name)
        return
      }
    }
  } else if (d.src === 2) {
    if (p ? !minionNear(d.id, p.x, p.z, 3.5) : !minionUp(d.id)) return
  } else if (d.src !== 1) return
  const dmg = damageOf(d.src, kind)
  if (!dmg) return
  m.lastHitAt = now
  mm.hp = Math.max(0, mm.hp - dmg)
  if (mm.hp === 0) {
    mm.outUntil = now + HP.outMs
    mm.shieldUntil = 0
    log('out', m.name, d.src === 1 ? '(fell)' : '')
  }
}

/** A skill cast at (x, z): a known one, in the fight, off cooldown, on the floor and within reach of where the server
 * sees them (the Shield: not aimed, up round them at once, not while they sit out). */
function onSkill(address: string, from: string, d: { kind: number; x: number; z: number }) {
  const m = members.get(address)
  const skill = SKILLS[d.kind]
  if (!m || !skill || !isCombat(phase()) || !Number.isFinite(d.x) || !Number.isFinite(d.z)) return
  const now = Date.now()
  // (a little slack: the client's cooldown started when it sent the last one)
  if (now - m.lastSkillAt[d.kind] < skill.cooldownMs - 400) return
  if (skill.shieldMs) {
    const mm = Member.getMutableOrNull(m.entity)
    if (!mm || mm.outUntil > now) return
    m.lastSkillAt[d.kind] = now
    mm.shieldUntil = now + skill.shieldMs
    return
  }
  if (Math.abs(d.x - ARENA.x) > 40 || Math.abs(d.z - ARENA.z) > 30) return
  const p = positionOf(address)
  if (p && Math.hypot(d.x - p.x, d.z - p.z) > skill.range + 3) {
    log('skill refused (too far from its caster)', m.name, skill.name)
    return
  }
  if (!p) noPosition(address, 'skill')
  m.lastSkillAt[d.kind] = now
  castSkill(d.kind, m.entity, from, d.x, d.z, now, [...members.keys()].filter((a) => a !== address))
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
  resetAttacks(t)
  refillHp()
  // (the call to fight goes up on each player's screen as their way in ends: src/client/drop.ts)
  setPhase(Phase.P1)
}

/** The fight's tick, every phase alike (`tg`: the players still in); whether the horde is out. */
function fightTick(t: number, dt: number, ph: Phase, tg: Target[]) {
  tickShield(t)
  // the calm at a new phase's start: an attack on stops, the next waits for its end, the boss stays where it is
  const calmEnd = Party.get(partyEnt).phaseStartedAt + FIGHT_TIMING.switchMs
  const calm = ph !== Phase.P1 && t < calmEnd
  if (calm) stopAttack(t, calmEnd - t)
  else tickAttacks(t, ph - Phase.P1, tg, hordeActive(), shielded())
  tickChase(dt, t, tg.map((v) => v.address), positionOf, calm || attacking())
  tickSkills(t)
  const out = tickHorde(dt, t, tg)
  if (hordeWasOut && !out) {
    // the last of the horde is down: the boss can be hurt again, and calls the next one a while later
    setImmune(false)
    nextHordeAt = t + HORDE.againMs
    announce(TEXT.hordeDown[0], TEXT.hordeDown[1], 3)
  }
  hordeWasOut = out
  // back in: those whose time out is up, all their health back
  for (const m of members.values()) {
    const mm = Member.getOrNull(m.entity)
    if (mm && mm.outUntil > 0 && mm.outUntil <= t) {
      const w = Member.getMutable(m.entity)
      w.outUntil = 0
      w.hp = HP.max
      // safe for a moment after coming back (not hurt the moment they land)
      m.lastHitAt = t + HP.backSafeMs
    }
  }
  return out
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
        ready.clear()
        Party.getMutable(partyEnt).goAt = 0
        setPhase(Phase.INTRO)
      }
      break
    case Phase.INTRO: {
      // everyone's way in at its end (or waited for long enough): the last shot, then the fight
      const all = [...members.keys()].every((a) => ready.has(a))
      if (!party.goAt && (all || elapsed >= FIGHT_TIMING.introMaxMs)) {
        Party.getMutable(partyEnt).goAt = t + FIGHT_TIMING.revealMs
        log('intro over', all ? 'everyone ready' : 'waited too long', 'after', elapsed, 'ms')
      }
      if (party.goAt && t >= party.goAt) startFight(t)
      break
    }
    case Phase.P1:
    case Phase.P2:
    case Phase.P3: {
      const tg = targets(t)
      const out = fightTick(t, dt, ph, tg)
      if (bossDown()) {
        endFight(t)
        setPhase(Phase.VICTORY)
        announce(TEXT.victory[0], TEXT.victory[1], 3)
        log('VICTORY in', t - party.fightStartedAt, 'ms with', members.size, 'players')
      } else if (ph === Phase.P1 && bossShare() <= 2 / 3) {
        setPhase(Phase.P2)
        announce(TEXT.p2[0], TEXT.p2[1], 1)
        // its first shield once the calm is over
        shieldFrom(t + FIGHT_TIMING.switchMs)
      } else if (ph === Phase.P2 && bossShare() <= 1 / 3 && !shielded() && elapsed > FIGHT_TIMING.switchMs) {
        // (not in the calm: its first shield has to go up first)
        setPhase(Phase.P3)
        announce(TEXT.p3[0], TEXT.p3[1], 1)
        // its horde once the phase's calm is over
        nextHordeAt = t + FIGHT_TIMING.switchMs
      } else if (ph === Phase.P2 && shieldDue(t)) shieldUp(members.size)
      else if (ph === Phase.P3 && !out && t >= nextHordeAt) {
        startHorde(members.size, t)
        log('horde')
        setImmune(true)
        hordeWasOut = true
        announce(TEXT.horde[0], TEXT.horde[1], 2)
      }
      break
    }
    case Phase.VICTORY:
      if (elapsed >= FIGHT_TIMING.victoryMs) endParty('victory')
      break
  }
}

export function startServer() {
  hbEnt = engine.addEntity()
  Heartbeat.create(hbEnt, { at: Date.now() })
  syncEntity(hbEnt, [Heartbeat.componentId], SYNC.heartbeat)
  partyEnt = engine.addEntity()
  Party.create(partyEnt, { phase: Phase.IDLE, phaseStartedAt: Date.now(), runId: 0, fightStartedAt: 0, goAt: 0 })
  syncEntity(partyEnt, [Party.componentId], SYNC.party)
  initBoss()
  initAttacks()
  initHorde()

  room.onMessage('join', guard('join', (_d, ctx) => ctx && join(ctx.from.toLowerCase())))
  room.onMessage('leave', guard('leave', (_d, ctx) => ctx && leave(ctx.from.toLowerCase(), 'left')))
  room.onMessage('skill', guard('skill', (d, ctx) => ctx && onSkill(ctx.from.toLowerCase(), ctx.from, d)))
  room.onMessage('hurt', guard('hurt', (d, ctx) => ctx && onHurt(ctx.from.toLowerCase(), d)))
  room.onMessage('ready', guard('ready', (_d, ctx) => {
    const address = ctx?.from.toLowerCase()
    if (address && members.has(address) && phase() === Phase.INTRO) ready.add(address)
  }))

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
