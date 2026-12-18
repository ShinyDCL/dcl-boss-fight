import { engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { FLOOR, HP, damageOf } from '../shared/attacks'
import { FIGHT_TIMING, SKILLS, TEXT } from '../shared/fight'
import { ARENA, LAUNCH_PAD } from '../shared/layout'
import { REPORTS, room } from '../shared/messages'
import { Heartbeat, Member, Party, Phase, RAIDS, SKY, SYNC, TIMING, canJoin, isCombat, raidSync } from '../shared/schemas'
import {
  Target, attackFor, endAllTornadoes, initAttacks, resetAttacks, stopAttack, tickAttacks, useAttacks, walksNow
} from './attacks'
import {
  announce, bossDown, bossShare, clearShield, initBoss, pushOn, resetBoss, setImmune,
  shieldDue, shieldFrom, shieldUp, shielded, castSkill, stopChase, tickChase, tickSkills, tickShield, useFight
} from './boss'
import {
  clearHorde, hordeActive, initHorde, minionUp, startHorde, tickHorde, useHorde
} from './horde'
import { initLeaderboards, recordKnockouts, recordWin } from './leaderboards'
import { forgetLogs, log, logAbout, logError, logOnce, raidLog, raidLogOf } from './log'
import { PLACEHOLDER, lookUpName } from './names'

/**
 * The Multiplayer Server: it runs the raids, up to RAIDS at once (shared/schemas.ts), each its own party, boss and
 * fight in the one arena (each player's client shows only their own raid's). Players step onto the lobby's launch pad
 * to join the raid whose countdown runs, or the first one free (its countdown starts); with every raid busy, nobody
 * joins until one ends. The countdown is longer for each player in the lobby not on the launch pad as it starts
 * (countdownEnd). When it runs out everyone in that party goes to the arena (whoever steps on later is in the next
 * raid), where Megapaw wakes once everyone's way in has reached its end (or after FIGHT_TIMING.introMaxMs). The fight runs through three phases (shared/fight.ts) to a victory, until everyone has
 * left, or until its time is up (FIGHT_TIMING.maxMs: Phase.TIMEUP); then the party is emptied and everyone returns to
 * the lobby.
 * All the while the boss attacks (attacks.ts), each player has health (shared/attacks.ts HP: knocked out when it runs
 * out or they fall through the floor, they sit out a moment and come back with all of it), and in phase 3 the boss
 * calls its horde (horde.ts) and is immune until it is down. Phases 2 and 3 open with a calm (FIGHT_TIMING.switchMs):
 * no attacks, the boss dancing on the spot. Clients only send intent (join, leave, a skill cast here, that hit me, my
 * way in is done) and where they are; the server decides what it did. Names come from players' profiles (names.ts),
 * not from them. Its leaderboards (leaderboards.ts) are kept in Storage. Its log (log.ts) says which raid each line is
 * about, and every minute how each busy raid is doing; clients' own reports of something gone wrong on their side go
 * into it too (onReport).
 */

type Mem = {
  /** which raid they are in */
  raid: number
  entity: Entity
  name: string
  /** when each skill (SKILLS index) was last cast */
  lastSkillAt: number[]
  /** when they were last hurt */
  lastHitAt: number
  /** how often they were knocked out (counted on the leaderboard when they leave the party) */
  knockouts: number
}

/** every raid's members */
const members = new Map<string, Mem>()
/** when the server last saw each member in the scene */
const seenAt = new Map<string, number>()
let hbEnt: Entity
let lastHeartbeat = 0
let lastPresence = 0
let lastTick = 0
let lastStatus = 0
/** how often each busy raid's state is logged (ms): a raid stuck somewhere shows in the log */
const STATUS_MS = 60000
/** the last party's number (Party.runId: every raid's numbered apart) */
let runs = 0
/** where each member last said they are, and when (shared/messages.ts here) */
const reported = new Map<string, { x: number; y: number; z: number; at: number }>()
/** a report older than this (ms) no longer counts */
const REPORT_MS = 2000
/** each raid's own: its party (synced), since when nobody has been in it, when its boss calls its next horde (phase
 * 3) and whether one was out last tick, the players whose way in has reached its end (the intro) */
type Raid = {
  r: number
  partyEnt: Entity
  emptySince: number
  nextHordeAt: number
  hordeWasOut: boolean
  ready: Set<string>
}
const raids: Raid[] = []
/** the raid being run now (useRaid) */
let raid: Raid

/** A handler that logs its failure instead of throwing (a throw in a system stops the local server). */
function guard<T extends unknown[]>(name: string, fn: (...a: T) => void) {
  return (...a: T) => {
    try {
      fn(...a)
    } catch (e) {
      logError(name, e)
    }
  }
}

/** Run raid r from here on: every call (here, in boss.ts, attacks.ts, horde.ts) is about it. */
function useRaid(r: number) {
  raid = raids[r]
  logAbout(r)
  useFight(r)
  useAttacks(r)
  useHorde(r)
}

/** The members of the raid being run now (address, member). */
function crew() {
  return [...members].filter(([, m]) => m.raid === raid.r)
}

/** Run `fn` for the raid a member is in (nothing if they are in none). */
function inRaidOf(address: string, fn: () => void) {
  const m = members.get(address)
  if (!m) return
  useRaid(m.raid)
  fn()
}

function phase() {
  return Party.get(raid.partyEnt).phase
}

/** A fight's sky colours (Party.skies): one for each phase, at random from those not yet picked. */
function pickSkies() {
  const left = Array.from({ length: SKY.hues }, (_, i) => i)
  const out: number[] = []
  for (let i = 0; i < SKY.phases; i++) out.push(left.splice(Math.floor(Math.random() * left.length), 1)[0])
  return out
}

function setPhase(p: Phase) {
  const party = Party.getMutable(raid.partyEnt)
  raidLog('phase', Phase[party.phase], '->', Phase[p], 'members', crew().length)
  if (p === Phase.COUNTDOWN) {
    party.runId = ++runs
    party.skies = pickSkies()
  }
  party.phase = p
  party.phaseStartedAt = Date.now()
}

/** Where a player is: where they last said (if lately), else where the server sees them, or null if neither.
 * (Deployed, the boss never attacked: likely the server had no positions of its own, so nobody to aim at.) */
function positionOf(address: string) {
  const r = reported.get(address)
  let own: { x: number; y: number; z: number } | null = null
  for (const [e, id] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (id.address.toLowerCase() === address) own = Transform.getOrNull(e)?.position ?? null
  }
  if (!own && r) logOnce(address, 'unseen', 'no position of its own for', address, '- using their reports')
  if (r && Date.now() - r.at < REPORT_MS) return r
  return own
}

/** how many lines each player's client has put in the log (no more than REPORTS.max a player while the server runs) */
const reportCounts = new Map<string, number>()

/** A client's report of something gone wrong on its side (src/client/report.ts): into the log, with who sent it and
 * their raid; one line, cut to REPORTS.len, and no more than REPORTS.max from a player (a broken or modified client
 * can't flood it). */
function onReport(address: string, text: string) {
  const n = reportCounts.get(address) ?? 0
  if (n >= REPORTS.max) return
  reportCounts.set(address, n + 1)
  const line = String(text).replace(/\s+/g, ' ').slice(0, REPORTS.len)
  const m = members.get(address)
  if (m) raidLogOf(m.raid, 'client report from', m.name, address + ':', line)
  else log('client report from', address + ':', line)
  if (n + 1 === REPORTS.max) log('client reports from', address, 'reached', REPORTS.max, '- no more taken from them')
}

function onHere(address: string, d: { x: number; y: number; z: number }) {
  if (!members.has(address) || ![d.x, d.y, d.z].every(Number.isFinite)) return
  reported.set(address, { x: d.x, y: d.y, z: d.z, at: Date.now() })
}

function noPosition(address: string, what: string) {
  logOnce(address, 'nopos', what + ': no position for', address, '- accepted without the position check')
}

/** Into the raid whose countdown runs, else the first one free (its countdown starts); none free: not now. */
function join(address: string) {
  if (members.has(address)) return
  const ph = (r: Raid) => Party.get(r.partyEnt).phase
  const into = raids.find((r) => ph(r) === Phase.COUNTDOWN) ?? raids.find((r) => canJoin(ph(r)))
  if (!into) return
  useRaid(into.r)
  // only from the launch pad: when the server can read the player's position, they must be on (or right by) it
  const p = positionOf(address)
  if (p) {
    if (Math.hypot(p.x - LAUNCH_PAD.x, p.z - LAUNCH_PAD.z) > LAUNCH_PAD.daisR + 3) {
      log('join refused (not at the launch pad)', address)
      return
    }
  } else noPosition(address, 'join')
  const entity = engine.addEntity()
  Member.create(entity, {
    address, raid: raid.r, name: PLACEHOLDER, damage: 0, hp: HP.max, outUntil: 0, shieldUntil: 0
  })
  syncEntity(entity, [Member.componentId])
  members.set(address, {
    raid: raid.r, entity, name: PLACEHOLDER, lastSkillAt: SKILLS.map(() => 0), lastHitAt: 0, knockouts: 0
  })
  seenAt.set(address, Date.now())
  raidLog('join', address, 'members', crew().length)
  // their name from their profile, once looked up (if they are still in the party then)
  lookUpName(address, (name) => {
    const m = members.get(address)
    if (!m || m.entity !== entity) return
    m.name = name
    Member.getMutable(entity).name = name
    log('name', name, address)
  })
}

function leave(address: string, why: string) {
  const m = members.get(address)
  if (!m) return
  members.delete(address)
  seenAt.delete(address)
  reported.delete(address)
  raids[m.raid].ready.delete(address)
  forgetLogs(address)
  if (m.knockouts) recordKnockouts(address, m.name, m.knockouts)
  try {
    engine.removeEntity(m.entity)
  } catch {
    /* already gone */
  }
  raidLogOf(m.raid, 'leave', m.name, address, why)
}

/** The party is over: empty it (every client still in the arena sees it is no longer in one and goes back). */
function endParty(why: string) {
  raidLog('party over:', why)
  for (const [address] of crew()) leave(address, 'party over')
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
  raid.hordeWasOut = false
}

/** Whether a member is sitting out (knocked out). */
function isOut(m: Mem, now: number) {
  return (Member.getOrNull(m.entity)?.outUntil ?? 0) > now
}

/** The players still in the fight, where the server sees them (over the floor: not sitting out, not fallen far, not
 * on the respawn cloud). */
function targets(now: number): Target[] {
  const out: Target[] = []
  for (const [address, m] of crew()) {
    if (isOut(m, now)) continue
    const p = positionOf(address)
    if (!p || p.y < ARENA.y - 3) continue
    if (Math.abs(p.x - ARENA.x) < FLOOR.hx + 3 && Math.abs(p.z - ARENA.z) < FLOOR.hz + 3) out.push({ address, x: p.x, z: p.z })
  }
  return out
}

/** Every member's health back (a new fight), those sitting out back in too. */
function refillHp() {
  for (const [, m] of crew()) {
    const mm = Member.getMutableOrNull(m.entity)
    if (!mm) continue
    mm.hp = HP.max
    mm.outUntil = 0
    mm.shieldUntil = 0
  }
}

/** A player says the boss hurt them (src: 0 its attack `id`, 1 a fall through the floor, 2 keycap `id` of the
 * horde): health off (shared/attacks.ts damageOf), unless just hit or behind their shield (a fall counts anyway);
 * with none left, they sit out a while. Taken as said, as long as that attack is on (or just ended) or that keycap
 * is up: their client tests them against it every frame, where they really are, and a player can only hurt
 * themselves (the server, seeing them only from their reports, a moment late, refused hits that were real). */
function onHurt(address: string, d: { src: number; id: number }) {
  const m = members.get(address)
  const mm = m ? Member.getMutableOrNull(m.entity) : null
  const now = Date.now()
  if (!m || !mm || !isCombat(phase()) || mm.outUntil > now) return
  if (d.src !== 1 && (now - m.lastHitAt < HP.safeMs - 300 || mm.shieldUntil > now)) return
  let kind = 0
  if (d.src === 0) {
    const f = attackFor(d.id, now)
    if (!f.ok) return
    kind = f.kind
  } else if (d.src === 2) {
    if (!minionUp(d.id)) return
  } else if (d.src === 3) {
    if (!pushOn(now, positionOf(address))) return
  } else if (d.src !== 1) return
  const dmg = damageOf(d.src, kind)
  if (!dmg) return
  m.lastHitAt = now
  mm.hp = Math.max(0, mm.hp - dmg)
  if (mm.hp === 0) {
    mm.outUntil = now + HP.outMs
    mm.shieldUntil = 0
    m.knockouts++
    raidLog('out', m.name, d.src === 1 ? '(fell)' : '')
  }
}

/** A skill cast at (x, z): a known one, in the fight, not while they sit out (knocked out), off cooldown, on the floor
 * and within reach of where the server sees them (the Shield: not aimed, up round them at once). */
function onSkill(address: string, from: string, d: { kind: number; x: number; z: number }) {
  const m = members.get(address)
  const skill = SKILLS[d.kind]
  if (!m || !skill || !isCombat(phase()) || !Number.isFinite(d.x) || !Number.isFinite(d.z)) return
  const now = Date.now()
  // (a little slack: the client's cooldown started when it sent the last one)
  if (now - m.lastSkillAt[d.kind] < skill.cooldownMs - 400) return
  const mm = Member.getOrNull(m.entity)
  if (!mm || mm.outUntil > now) return
  if (skill.shieldMs) {
    m.lastSkillAt[d.kind] = now
    Member.getMutable(m.entity).shieldUntil = now + skill.shieldMs
    return
  }
  // (on the floor, give or take)
  if (Math.abs(d.x - ARENA.x) > FLOOR.hx + 2 || Math.abs(d.z - ARENA.z) > FLOOR.hz + 2) return
  const p = positionOf(address)
  if (p && Math.hypot(d.x - p.x, d.z - p.z) > skill.range + 3) {
    raidLog('skill refused (too far from its caster)', m.name, skill.name)
    return
  }
  if (!p) noPosition(address, 'skill')
  m.lastSkillAt[d.kind] = now
  castSkill(d.kind, m.entity, from, d.x, d.z, now, crew().map(([a]) => a).filter((a) => a !== address))
}

function presence(t: number) {
  const present = new Set<string>()
  for (const [, id] of engine.getEntitiesWith(PlayerIdentityData)) present.add(id.address.toLowerCase())
  for (const address of [...members.keys()]) {
    // (seen by the server, or lately saying where they are: its own view of players may not arrive)
    if (present.has(address) || t - (reported.get(address)?.at ?? 0) < REPORT_MS) seenAt.set(address, t)
    else if (t - (seenAt.get(address) ?? 0) > TIMING.goneMs) leave(address, 'gone')
  }
}

/** How many players in the scene are in no raid (in the lobby, or on their way back to it). */
function lobbyCount() {
  let n = 0
  for (const [, id] of engine.getEntitiesWith(PlayerIdentityData)) if (!members.has(id.address.toLowerCase())) n++
  return n
}

/** When the countdown of the raid being run runs out (set as it starts): longer for each player then in the lobby not
 * on the launch pad (time to come), up to TIMING.countdownMaxMs. */
function countdownEnd(lobby: number) {
  const ms = Math.min(TIMING.countdownMaxMs, TIMING.countdownMs + TIMING.countdownPerLobbyMs * lobby)
  return Party.get(raid.partyEnt).phaseStartedAt + ms
}

function startFight(t: number) {
  const party = Party.getMutable(raid.partyEnt)
  party.fightStartedAt = t
  resetAttacks(t)
  refillHp()
  // (the call to fight goes up on each player's screen as their way in ends: src/client/player/drop.ts)
  setPhase(Phase.P1)
}

/** The fight's tick, every phase alike (`tg`: the players still in); whether the horde is out. */
function fightTick(t: number, dt: number, ph: Phase, tg: Target[]) {
  tickShield()
  // the calm at a new phase's start: an attack on stops, the next waits for its end, the boss stays where it is
  const calmEnd = Party.get(raid.partyEnt).phaseStartedAt + FIGHT_TIMING.switchMs
  const calm = ph !== Phase.P1 && t < calmEnd
  if (calm) stopAttack(t, calmEnd - t)
  // (its horde and its shield count from the tick they come, below: no attack starts just to be stopped the next tick)
  else {
    const horde = hordeActive() || (ph === Phase.P3 && t >= raid.nextHordeAt)
    tickAttacks(t, ph - Phase.P1, tg, horde, shielded() || (ph === Phase.P2 && shieldDue(t)))
  }
  tickChase(dt, t, tg.map((v) => v.address), positionOf, calm || !walksNow())
  tickSkills(t)
  const out = tickHorde(dt, t, tg)
  if (raid.hordeWasOut && !out) {
    // the last of the horde is down: the boss can be hurt again (and calls no other: one horde a fight)
    setImmune(false)
    raid.nextHordeAt = Infinity
    announce(TEXT.hordeDown[0], TEXT.hordeDown[1], 3)
  }
  raid.hordeWasOut = out
  // back in: those whose time out is up, all their health back
  for (const [, m] of crew()) {
    const mm = Member.getOrNull(m.entity)
    if (mm && mm.outUntil > 0 && mm.outUntil <= t) {
      const w = Member.getMutable(m.entity)
      w.outUntil = 0
      w.hp = HP.max
      // their shield up for a moment after coming back (not hurt the moment they land; everyone sees it)
      w.shieldUntil = t + HP.backSafeMs
    }
  }
  return out
}

function tick(t: number, dt: number) {
  const party = Party.get(raid.partyEnt)
  const elapsed = t - party.phaseStartedAt
  const n = crew().length
  raid.emptySince = n ? 0 : raid.emptySince || t
  const ph = phase()
  // a fight everyone has left ends
  if (isCombat(ph) && raid.emptySince && t - raid.emptySince > TIMING.emptyEndMs) {
    endParty('everyone left')
    return
  }
  switch (ph) {
    case Phase.IDLE:
      if (n) {
        setPhase(Phase.COUNTDOWN)
        // its length set once, as it starts: whoever comes or steps on later does not change it
        const lobby = lobbyCount()
        Party.getMutable(raid.partyEnt).endsAt = countdownEnd(lobby)
        raidLog('countdown', Party.get(raid.partyEnt).endsAt - t, 'ms', 'lobby', lobby)
      }
      break
    case Phase.COUNTDOWN:
      if (!n) setPhase(Phase.IDLE)
      else if (t >= party.endsAt) {
        resetBoss(n)
        raid.ready.clear()
        Party.getMutable(raid.partyEnt).goAt = 0
        setPhase(Phase.INTRO)
      }
      break
    case Phase.INTRO: {
      // everyone gone before the fight (the last one stepped off the launch pad as it launched): no fight at all
      if (!n) {
        endParty('everyone left')
        break
      }
      // everyone's way in at its end (or waited for long enough): the last shot, then the fight
      const all = crew().every(([a]) => raid.ready.has(a))
      if (!party.goAt && (all || elapsed >= FIGHT_TIMING.introMaxMs)) {
        Party.getMutable(raid.partyEnt).goAt = t + FIGHT_TIMING.revealMs
        raidLog('intro over', all ? 'everyone ready' : 'waited too long', 'after', elapsed, 'ms')
      }
      if (party.goAt && t >= party.goAt) startFight(t)
      break
    }
    case Phase.P1:
    case Phase.P2:
    case Phase.P3: {
      if (t - party.fightStartedAt >= FIGHT_TIMING.maxMs) {
        endFight(t)
        raidLog("time's up in", Phase[ph], 'boss at', Math.round(bossShare() * 100) + '%')
        setPhase(Phase.TIMEUP)
        break
      }
      const tg = targets(t)
      const out = fightTick(t, dt, ph, tg)
      if (bossDown()) {
        endFight(t)
        setPhase(Phase.VICTORY)
        announce(TEXT.victory[0], TEXT.victory[1], 3)
        raidLog('VICTORY in', t - party.fightStartedAt, 'ms with', n, 'players')
        // (the party's most damage first; on equal damage, who joined first)
        const ranked = crew().map(([address, m]) => ({ address, name: m.name, damage: Member.get(m.entity).damage }))
        recordWin(ranked.sort((a, b) => b.damage - a.damage), t - party.fightStartedAt)
      } else if (ph === Phase.P1 && bossShare() <= 2 / 3) {
        setPhase(Phase.P2)
        announce(TEXT.p2[0], TEXT.p2[1], 1)
        // its first shield once the calm is over
        shieldFrom(t + FIGHT_TIMING.switchMs)
      } else if (ph === Phase.P2 && bossShare() <= 1 / 3 && !shielded() && !shieldDue(t) && elapsed > FIGHT_TIMING.switchMs) {
        // (not in the calm: its first shield has to go up first, and be taken down)
        setPhase(Phase.P3)
        announce(TEXT.p3[0], TEXT.p3[1], 1)
        // its horde once the phase's calm is over
        raid.nextHordeAt = t + FIGHT_TIMING.switchMs
      } else if (ph === Phase.P2 && shieldDue(t)) shieldUp(n)
      else if (ph === Phase.P3 && !out && t >= raid.nextHordeAt) {
        startHorde(n, t)
        raidLog('horde')
        setImmune(true)
        raid.hordeWasOut = true
        announce(TEXT.horde[0], TEXT.horde[1], 2)
      }
      break
    }
    case Phase.VICTORY:
      if (elapsed >= FIGHT_TIMING.victoryMs) endParty('victory')
      break
    case Phase.TIMEUP:
      if (elapsed >= FIGHT_TIMING.timeUpMs) endParty('time up')
      break
  }
}

/** How the raid being run is doing, for the log (nothing while it is idle). */
function logStatus(t: number) {
  const party = Party.get(raid.partyEnt)
  const ph = party.phase
  if (ph === Phase.IDLE) return
  const fight = isCombat(ph) ? ['fight', Math.round((t - party.fightStartedAt) / 1000) + ' s', 'boss at',
    Math.round(bossShare() * 100) + '%'] : []
  raidLog('status', Phase[ph], 'for', Math.round((t - party.phaseStartedAt) / 1000) + ' s', 'members', crew().length, ...fight)
}

/** each raid's tick (and, now and then, its status line), guarded on its own */
const raidTicks = Array.from({ length: RAIDS }, (_, r) =>
  guard('raid ' + (r + 1) + ' tick', (t: number, dt: number, status: boolean) => {
    useRaid(r)
    tick(t, dt)
    if (status) logStatus(t)
  }))

export function startServer() {
  hbEnt = engine.addEntity()
  Heartbeat.create(hbEnt, { at: Date.now() })
  syncEntity(hbEnt, [Heartbeat.componentId], SYNC.heartbeat)
  for (let r = 0; r < RAIDS; r++) {
    const partyEnt = engine.addEntity()
    Party.create(partyEnt, {
      raid: r, phase: Phase.IDLE, phaseStartedAt: Date.now(), runId: 0, fightStartedAt: 0, goAt: 0, endsAt: 0,
      skies: []
    })
    syncEntity(partyEnt, [Party.componentId], raidSync(SYNC.party, r))
    raids.push({ r, partyEnt, emptySince: 0, nextHordeAt: 0, hordeWasOut: false, ready: new Set() })
  }
  initBoss()
  initAttacks()
  initHorde()
  initLeaderboards()

  room.onMessage('join', guard('join', (_d, ctx) => ctx && join(ctx.from.toLowerCase())))
  room.onMessage('leave', guard('leave', (_d, ctx) => ctx && leave(ctx.from.toLowerCase(), 'left')))
  room.onMessage('skill', guard('skill', (d, ctx) => {
    if (ctx) inRaidOf(ctx.from.toLowerCase(), () => onSkill(ctx.from.toLowerCase(), ctx.from, d))
  }))
  room.onMessage('hurt', guard('hurt', (d, ctx) => {
    if (ctx) inRaidOf(ctx.from.toLowerCase(), () => onHurt(ctx.from.toLowerCase(), d))
  }))
  room.onMessage('here', guard('here', (d, ctx) => ctx && onHere(ctx.from.toLowerCase(), d)))
  room.onMessage('report', guard('report', (d, ctx) => ctx && onReport(ctx.from.toLowerCase(), d.text)))
  room.onMessage('ready', guard('ready', (_d, ctx) => {
    const address = ctx?.from.toLowerCase()
    if (!address) return
    inRaidOf(address, () => {
      if (phase() === Phase.INTRO) raid.ready.add(address)
    })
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
    const status = t - lastStatus >= STATUS_MS
    if (status) lastStatus = t
    // (each raid on its own: one failing does not stop the others)
    for (let r = 0; r < RAIDS; r++) raidTicks[r](t, dt, status)
  }))
  log('started')
}
