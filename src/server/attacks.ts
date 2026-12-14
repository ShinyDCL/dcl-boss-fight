import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import {
  ATK, ATTACKS, Atk, Attack, BACKWARDS, FLOOR, attackLength, discoPath, glitchCopies, glitchRounds, glitterStrikes, glitterWarnAt,
  inBounds, onFloor, pawAngle, pawSpots, patternLength, slamPhase, WALKS
} from '../shared/attacks'
import { ARENA } from '../shared/layout'
import { BossAttack, RAIDS, SYNC, Tornadoes, raidSync } from '../shared/schemas'
import { TORNADO } from '../shared/tornado'
import { bossPose, faceBoss, moveBoss } from './boss'
import { raidLog } from './log'

/**
 * The boss's attacks on the server (shared/attacks.ts): every so often, while it is not calling its
 * horde, it picks one of its phase's attacks (never the same twice running), aimed at where the players stand, and
 * syncs it (BossAttack); the clients draw it and each tests its own player. Some add their targets as they go, a
 * moment before each shows (the glitter's next wave at the players' latest spots, each slam at its next target, the
 * panda turned so a paw comes down on them); the glitch moves the boss to its real copy each time they burst. The
 * glitter's, the disco's and the bomb's red circles are placed so that no two showing at once overlap. In phases 2
 * and 3 some attacks and the horde bring tornadoes (shared/tornado.ts), for as long as they last (TORNADO.minMs at
 * least); a glitch or a collapse (never with them) waits for any still up to sink first.
 * One of each per raid: every call is about the raid server.ts is running (useAttacks).
 */

/** where a player in the fight stands (server-seen) */
export type Target = { address: string; x: number; z: number }

/** each raid's attacks, and the one being run now (src/server/server.ts useRaid) */
type St = {
  raid: number
  ent: Entity
  tornadoEnt: Entity
  cur: Attack | null
  /** the last attack that ended, and when (a player's hit may arrive just after) */
  last: { id: number; kind: Atk; endAt: number }
  nextAt: number
  lastKind: number
  /** the attacks still to come this round of the phase's (shuffled: each once), and the phase they are for */
  deck: Atk[]
  deckPhase: number
  lastPattern: number
  /** the waves added so far (the glitter's, the slam's), the glitch's rounds the boss has been moved for */
  waves: number
  moved: number
  /** the last slam's way (front or wide), and how many in a row */
  lastWay: number
  sameWay: number
  /** whose the tornadoes up are: an attack's id, or HORDE_OWN; whether the horde was up at the last tick */
  tornadoOwner: number
  wasHorde: boolean
}
const all: St[] = []
let s: St
/** (every raid's attacks numbered apart: a player's hit names one) */
let nextId = 1
const HORDE_OWN = -2

export function useAttacks(r: number) {
  s = all[r]
}

export function initAttacks() {
  for (let raid = 0; raid < RAIDS; raid++) {
    const ent = engine.addEntity()
    BossAttack.create(ent, { raid, id: 0, kind: 0, at: 0, seed: 0, n: 0, pts: [] })
    syncEntity(ent, [BossAttack.componentId], raidSync(SYNC.attack, raid))
    const tornadoEnt = engine.addEntity()
    Tornadoes.create(tornadoEnt, { raid, at: 0, until: 0, seed: 0, n: 0 })
    syncEntity(tornadoEnt, [Tornadoes.componentId], raidSync(SYNC.tornado, raid))
    all.push({
      raid, ent, tornadoEnt, cur: null, last: { id: 0, kind: Atk.NONE, endAt: 0 }, nextAt: 0, lastKind: 0,
      deck: [], deckPhase: -1, lastPattern: -1, waves: 0, moved: 0, lastWay: 0, sameWay: 0, tornadoOwner: 0, wasHorde: false
    })
  }
}

/** The tornadoes sink back into the floor, from `now` on (not before TORNADO.minMs after they rose, unless
 * `atOnce`): only if they are `owner`'s (any: everyone's). */
function endTornadoes(now: number, owner: number | null, atOnce = false) {
  const w = Tornadoes.get(s.tornadoEnt)
  if (!w.n || w.until <= now || (owner !== null && owner !== s.tornadoOwner)) return
  const end = atOnce ? now + TORNADO.fade : Math.max(now + TORNADO.fade, w.at + TORNADO.minMs)
  Tornadoes.getMutable(s.tornadoEnt).until = Math.min(w.until, end)
}

/** Now and then (phase's chance) tornadoes for `owner` until `until`: new ones, or the ones up already kept on (the
 * shield's and the horde's are never taken over by an attack). */
function rollTornadoes(owner: number, phase: number, now: number, until: number) {
  const w = Tornadoes.get(s.tornadoEnt)
  const up = w.n > 0 && w.until > now
  if ((up && owner > 0 && s.tornadoOwner < 0) || Math.random() >= TORNADO.chance[phase]) return
  s.tornadoOwner = owner
  if (up) {
    Tornadoes.getMutable(s.tornadoEnt).until = Math.max(until, w.at + TORNADO.minMs)
    return
  }
  const n = TORNADO.count[phase]
  Tornadoes.createOrReplace(s.tornadoEnt, { raid: s.raid, at: now, until, seed: Math.floor(Math.random() * 1e9), n })
  raidLog('tornadoes', n)
}

/** The fight is over: the tornadoes sink back. */
export function endAllTornadoes(now: number) {
  endTornadoes(now, null, true)
}

function write() {
  const a = BossAttack.getMutable(s.ent)
  if (!s.cur) {
    a.kind = 0
    a.pts = []
    return
  }
  a.id = s.cur.id
  a.kind = s.cur.kind
  a.at = s.cur.at
  a.seed = s.cur.seed
  a.n = s.cur.n
  a.pts = s.cur.pts.map((v) => Math.round(v * 100) / 100)
}

/** The fight starts: the first attack a little after. */
export function resetAttacks(now: number) {
  s.cur = null
  s.nextAt = now + ATTACKS.firstMs
  s.lastKind = 0
  // (it opens with the opener, then the rest of phase 1's shuffled)
  s.deck = [ATTACKS.opener, ...shuffled(ATTACKS.pool[0].filter((k) => k !== ATTACKS.opener))]
  s.deckPhase = 0
  s.wasHorde = false
  write()
  endTornadoes(now, null, true)
}

/** No attack (the fight ended, or the boss calls its horde); the next one `after` ms from now. */
export function stopAttack(now: number, after = 0) {
  if (s.cur) {
    s.last = { id: s.cur.id, kind: s.cur.kind, endAt: now }
    endTornadoes(now, s.cur.id)
    s.cur = null
    write()
  }
  s.nextAt = Math.max(s.nextAt, now + after)
}

/** Whether the boss walks now: between attacks, and through the attacks it walks through (shared/attacks.ts WALKS). */
export function walksNow() {
  return !s.cur || WALKS.includes(s.cur.kind)
}

/** Whether attack `id` is on now or just ended (a player says it hit them), and its kind. */
export function attackFor(id: number, now: number) {
  if (s.cur && s.cur.id === id) return { ok: true, kind: s.cur.kind }
  return { ok: s.last.id === id && now - s.last.endAt < 1500, kind: s.last.kind }
}

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
function shuffled<T>(xs: T[]) {
  const out = xs.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
const jitter = (m: number) => (Math.random() * 2 - 1) * m
/** a spot anywhere on the floor, `m` in from its edges */
const anywhere = (m: number) => onFloor(ARENA.x + jitter(FLOOR.hx - m), ARENA.z + jitter(FLOOR.hz - m), m)

function begin(kind: Atk, phase: number, now: number, targets: Target[]) {
  const seed = Math.floor(Math.random() * 1e9)
  const a: Attack = { id: nextId++, kind, at: now, seed, n: phase, pts: [] }
  switch (kind) {
    case Atk.DISCO: {
      // one at (about) each player, the rest all over the floor, each hopping on whichever way; none of its circles
      // overlapping another showing at the same time, its own ball's included (a ball with no clear way is left out)
      const D = ATK.disco
      // (a landing's circle shows from `warn` before it till `hit` + 80 after: src/client/boss/attackFx.ts)
      const clash = (l: { x: number; z: number; t: number }, m: { x: number; z: number; t: number }) =>
        Math.abs(l.t - m.t) < D.warn + D.hit + 80 && Math.hypot(l.x - m.x, l.z - m.z) < 2 * D.radius + D.apart
      const landed: { x: number; z: number; t: number }[] = []
      for (let k = 0; k < D.balls[phase]; k++) {
        const t = k < targets.length ? targets[k] : null
        // (its place in the throws: the balls left out leave no gap)
        const i = a.pts.length / 3
        for (let tries = 0; tries < 60; tries++) {
          const p = t && tries < 20 ? onFloor(t.x + jitter(2), t.z + jitter(2)) : anywhere(3)
          const dir = Math.floor(Math.random() * 360)
          const path = discoPath(i, p.x, p.z, dir)
          if (path.some((l, j) => landed.some((m) => clash(l, m)) || path.slice(0, j).some((m) => clash(l, m)))) {
            continue
          }
          landed.push(...path)
          a.pts.push(p.x, p.z, dir)
          break
        }
      }
      break
    }
    case Atk.BOMB: {
      // one at (about) each player, the rest all over the floor, none of their circles overlapping another showing at
      // the same time (from its throw till `hit` + 80 after it blows up: src/client/boss/attackFx.ts; a ball with no clear
      // spot is left out)
      const B = ATK.bomb
      const near = Math.ceil((B.flight + B.hit + 80) / B.gap)
      for (let k = 0; k < B.balls[phase]; k++) {
        const t = k < targets.length ? targets[k] : null
        // (its place in the throws: the balls left out leave no gap)
        const i = a.pts.length / 2
        for (let tries = 0; tries < 60; tries++) {
          const p = t && tries < 20 ? onFloor(t.x + jitter(1.5), t.z + jitter(1.5), 3) : anywhere(3)
          let ok = true
          for (let j = Math.max(0, i - near); j < i; j++) {
            if (Math.hypot(a.pts[j * 2] - p.x, a.pts[j * 2 + 1] - p.z) < 2 * B.radius + B.apart) ok = false
          }
          if (ok) {
            a.pts.push(p.x, p.z)
            break
          }
        }
      }
      break
    }
    case Atk.GLITCH: {
      // each round its own three spots, one of them near a player
      for (let k = 0; k < ATK.glitch.rounds[phase]; k++) {
        const spots: { x: number; z: number }[] = []
        const t = pick(targets)
        for (let tries = 0; spots.length < 3 && tries < 60; tries++) {
          const near = spots.length === 0 && t
          const p = near
            ? inBounds(t.x + jitter(6), t.z + jitter(6))
            : inBounds(ARENA.x + jitter(30), ARENA.z + jitter(20))
          if (spots.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= ATK.glitch.apart)) spots.push(p)
        }
        while (spots.length < 3) spots.push(inBounds(ARENA.x + jitter(30), ARENA.z + jitter(20)))
        for (const o of spots) a.pts.push(o.x, o.z)
      }
      break
    }
    case Atk.COLLAPSE: {
      // one pattern (never the last collapse's), forward, then the same backwards once it is over
      const n = ATK.collapse.patterns.length
      let p = Math.floor(Math.random() * n)
      if (p === s.lastPattern) p = (p + 1) % n
      s.lastPattern = p
      a.pts.push(p, 0, p + BACKWARDS, patternLength(p, seed))
      break
    }
    case Atk.BARS: {
      // straight across, each from another side than the one before
      let way = -1
      for (let k = 0; k < ATK.bars.count[phase]; k++) {
        const ways = [0, 90, 180, 270].filter((w) => w !== way)
        way = pick(ways)
        a.pts.push(way)
      }
      break
    }
  }
  s.cur = a
  s.waves = 0
  s.moved = 0
  s.lastKind = kind
  write()
  raidLog('attack', Atk[kind], 'phase', phase + 1, 'id', a.id)
  // tornadoes with it, now and then: wandering the floor for as long as it lasts (none with a glitch or a collapse)
  if (TORNADO.with.includes(kind)) rollTornadoes(a.id, phase, now, now + attackLength(a))
}

/** The glitter's next wave: ATK.glitter.strikes strikes, the first at (round) the players, the rest all over the floor;
 * no circle overlapping another showing at the same time, the last wave's included (a player standing close to another
 * is in the one strike; one still in the last wave's circle is not struck again till it is over; either way that
 * strike goes elsewhere on the floor; a strike with no clear spot is left out). */
function glitterWave(a: Attack, targets: Target[]) {
  const G = ATK.glitter
  const showing = Math.ceil((G.warn + G.hit + 120) / G.gap)
  const old = glitterStrikes(a).filter((g) => g.wave < s.waves && s.waves - g.wave < showing)
  const mine: { x: number; z: number }[] = []
  const clear = (p: { x: number; z: number }, of: { x: number; z: number }[]) =>
    of.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= 2 * G.radius + G.apart)
  const add = (p: { x: number; z: number }) => {
    mine.push(p)
    a.pts.push(p.x, p.z, s.waves)
  }
  for (const t of targets.slice(0, G.strikes)) {
    const p = { x: t.x + jitter(1), z: t.z + jitter(1) }
    if (clear(p, mine) && clear(p, old)) add(p)
  }
  const more = G.strikes - mine.length
  for (let i = 0; i < more; i++) {
    for (let tries = 0; tries < 20; tries++) {
      const p = anywhere(2)
      if (clear(p, mine) && clear(p, old)) {
        add(p)
        break
      }
    }
  }
}

/** The attacks that don't go with the headphones-on shield: the glitch (the panda would vanish out of its bubble and
 * turn up somewhere else without it). */
const NOT_SHIELDED = [Atk.GLITCH]

/**
 * The attacks' tick (`phase`: 0..2; `targets`: the players still in, where the server sees them; `busy`:
 * calling its horde: no attack starts, one on stops; `shield`: its shield is up: only the attacks that go with it,
 * one that doesn't stops).
 */
export function tickAttacks(now: number, phase: number, targets: Target[], busy: boolean, shield: boolean) {
  // tornadoes with the horde, now and then, while it is up (an hour: till it goes down)
  if (busy !== s.wasHorde) {
    if (busy) rollTornadoes(HORDE_OWN, phase, now, now + 3600000)
    else endTornadoes(now, HORDE_OWN)
    s.wasHorde = busy
  }
  if (busy || (shield && s.cur && NOT_SHIELDED.includes(s.cur.kind))) {
    stopAttack(now, ATTACKS.gapMs[phase])
    return
  }
  if (!s.cur) {
    if (now < s.nextAt || !targets.length) return
    const ok = (k: Atk) => k !== s.lastKind && !(shield && NOT_SHIELDED.includes(k))
    // the next in the deck that may go now (one that may not waits in it for its turn); a new phase, a new deck
    if (s.deckPhase !== phase) {
      s.deck = shuffled(ATTACKS.pool[phase])
      s.deckPhase = phase
    }
    // (none in it may: the phase's others join it, never one twice)
    if (!s.deck.some(ok)) s.deck.push(...shuffled(ATTACKS.pool[phase].filter((k) => !s.deck.includes(k))))
    const i = s.deck.findIndex(ok)
    const pool = ATTACKS.pool[phase].filter(ok)
    const kind = i >= 0 ? s.deck[i] : pool.length ? pick(pool) : null
    if (kind === null) return
    // tornadoes still up (the last attack's, the horde's) and this one doesn't go with them: they sink first
    const w = Tornadoes.get(s.tornadoEnt)
    if (w.n > 0 && w.until > now && !TORNADO.with.includes(kind)) {
      endTornadoes(now, null, true)
      s.nextAt = now + TORNADO.fade
      return
    }
    if (i >= 0) s.deck.splice(i, 1)
    begin(kind, phase, now, targets)
    return
  }
  const a = s.cur
  const t = now - a.at
  let changed = false
  switch (a.kind) {
    case Atk.GLITTER:
      // each wave's targets a moment before its warnings show, at the players' latest spots
      while (s.waves < ATK.glitter.waves[a.n] && t >= glitterWarnAt(s.waves) - ATK.glitter.lead) {
        glitterWave(a, targets)
        s.waves++
        changed = true
      }
      break
    case Atk.SLAM:
      // each wave: a slam in front or out to the sides (never three alike running), turned so one paw comes down on
      // a player (give or take)
      while (s.waves < ATK.slam.waves[slamPhase(a)] && t >= s.waves * ATK.slam.wave - ATK.slam.lead) {
        let way = Math.random() < 0.5 ? 0 : 1
        if (way === s.lastWay && s.sameWay >= 2) way = 1 - way
        s.sameWay = way === s.lastWay ? s.sameWay + 1 : 1
        s.lastWay = way
        const tg = targets[(a.seed + s.waves) % Math.max(1, targets.length)]
        const p = bossPose()
        if (tg) {
          const to = (Math.atan2(tg.x - p.x, tg.z - p.z) * 180) / Math.PI
          faceBoss(to + (Math.random() < 0.5 ? -1 : 1) * pawAngle(way) + jitter(12))
        }
        a.pts.push(...pawSpots(p.x, p.z, p.face, way), way)
        s.waves++
        changed = true
      }
      break
    case Atk.GLITCH:
      // each round, as the copies burst: the boss is back at its real one
      while (s.moved < glitchRounds(a) && t >= s.moved * ATK.glitch.total + ATK.glitch.burst) {
        const g = glitchCopies(a, s.moved)
        const c = g.copies[g.real]
        moveBoss(c.x, c.z, c.face)
        s.moved++
      }
      break
  }
  if (changed) write()
  if (t >= attackLength(a)) stopAttack(now, ATTACKS.gapMs[phase])
}
