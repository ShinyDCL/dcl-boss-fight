import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import {
  ATK, ATTACKS, Atk, Attack, FLOOR, attackLength, discoPath, glitchCopies, glitchRounds, glitterStrikes, glitterWarnAt,
  inBounds, onFloor, pawAngle, pawSpots, patternLength, patternSeed, slamPhase
} from '../shared/attacks'
import { ARENA } from '../shared/layout'
import { BossAttack, SYNC, Tornadoes } from '../shared/schemas'
import { TORNADO } from '../shared/tornado'
import { bossPose, faceBoss, moveBoss } from './fight'

/**
 * The boss's attacks on the server (shared/attacks.ts): every so often, while it is not calling its
 * horde, it picks one of its phase's attacks (never the same twice running), aimed at where the players stand, and
 * syncs it (BossAttack); the clients draw it and each tests its own player. Some add their targets as they go, a
 * moment before each shows (the glitter's next wave at the players' latest spots, each slam at its next target, the
 * panda turned so a paw comes down on them); the glitch moves the boss to its real copy each time they burst. The
 * glitter's, the disco's and the bomb's red circles are placed so that no two showing at once overlap. In phases 2
 * and 3 some attacks, the headphones shield and the horde bring tornadoes (shared/tornado.ts), for as long as they
 * last (TORNADO.minMs at least); while any are up it starts no glitch and no collapse (they never go with them).
 */

/** where a player in the fight stands (server-seen) */
export type Target = { address: string; x: number; z: number }

let ent: Entity
let tornadoEnt: Entity
let cur: Attack | null = null
/** the last attack that ended, and when (a player's hit may arrive just after) */
let last: { id: number; kind: Atk; endAt: number } = { id: 0, kind: Atk.NONE, endAt: 0 }
let nextAt = 0
let nextId = 1
let lastKind = 0
let lastPattern = -1
/** the waves added so far (the glitter's, the slam's), the glitch's rounds the boss has been moved for */
let waves = 0
let moved = 0
/** the last slam's way (front or wide), and how many in a row */
let lastWay = 0
let sameWay = 0
/** whose the tornadoes up are: an attack's id, or SHIELD_OWN / HORDE_OWN; whether the shield and the horde were up
 * at the last tick */
let tornadoOwner = 0
const SHIELD_OWN = -1
const HORDE_OWN = -2
let wasShield = false
let wasHorde = false

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

export function initAttacks() {
  ent = engine.addEntity()
  BossAttack.create(ent, { id: 0, kind: 0, at: 0, seed: 0, n: 0, pts: [] })
  syncEntity(ent, [BossAttack.componentId], SYNC.attack)
  tornadoEnt = engine.addEntity()
  Tornadoes.create(tornadoEnt, { at: 0, until: 0, seed: 0, n: 0 })
  syncEntity(tornadoEnt, [Tornadoes.componentId], SYNC.tornado)
}

/** The tornadoes sink back into the floor, from `now` on (not before TORNADO.minMs after they rose, unless
 * `atOnce`): only if they are `owner`'s (any: everyone's). */
function endTornadoes(now: number, owner: number | null, atOnce = false) {
  const w = Tornadoes.get(tornadoEnt)
  if (!w.n || w.until <= now || (owner !== null && owner !== tornadoOwner)) return
  const end = atOnce ? now + TORNADO.fade : Math.max(now + TORNADO.fade, w.at + TORNADO.minMs)
  Tornadoes.getMutable(tornadoEnt).until = Math.min(w.until, end)
}

/** Now and then (phase's chance) tornadoes for `owner` until `until`: new ones, or the ones up already kept on (the
 * shield's and the horde's are never taken over by an attack). */
function rollTornadoes(owner: number, phase: number, now: number, until: number) {
  const w = Tornadoes.get(tornadoEnt)
  const up = w.n > 0 && w.until > now
  if ((up && owner > 0 && tornadoOwner < 0) || Math.random() >= TORNADO.chance[phase]) return
  tornadoOwner = owner
  if (up) {
    Tornadoes.getMutable(tornadoEnt).until = Math.max(until, w.at + TORNADO.minMs)
    return
  }
  const n = TORNADO.count[phase]
  Tornadoes.createOrReplace(tornadoEnt, { at: now, until, seed: Math.floor(Math.random() * 1e9), n })
  log('tornadoes', n)
}

/** The fight is over: the tornadoes sink back. */
export function endAllTornadoes(now: number) {
  endTornadoes(now, null, true)
}

function write() {
  const a = BossAttack.getMutable(ent)
  if (!cur) {
    a.kind = 0
    a.pts = []
    return
  }
  a.id = cur.id
  a.kind = cur.kind
  a.at = cur.at
  a.seed = cur.seed
  a.n = cur.n
  a.pts = cur.pts.map((v) => Math.round(v * 100) / 100)
}

/** The fight starts: the first attack a little after. */
export function resetAttacks(now: number) {
  cur = null
  nextAt = now + ATTACKS.firstMs
  lastKind = 0
  wasShield = wasHorde = false
  write()
  endTornadoes(now, null, true)
}

/** No attack (the fight ended, or the boss calls its horde); the next one `after` ms from now. */
export function stopAttack(now: number, after = 0) {
  if (cur) {
    last = { id: cur.id, kind: cur.kind, endAt: now }
    endTornadoes(now, cur.id)
    cur = null
    write()
  }
  nextAt = Math.max(nextAt, now + after)
}

export function attacking() {
  return cur !== null
}

/** Whether attack `id` is on now or just ended (a player says it hit them), and the attack itself while it is on. */
export function attackFor(id: number, now: number) {
  if (cur && cur.id === id) return { ok: true, attack: cur, kind: cur.kind }
  return { ok: last.id === id && now - last.endAt < 1500, attack: null, kind: last.kind }
}

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
const jitter = (m: number) => (Math.random() * 2 - 1) * m
/** a spot anywhere on the floor, `m` in from its edges */
const anywhere = (m: number) => onFloor(ARENA.x + jitter(FLOOR.hx - m), ARENA.z + jitter(FLOOR.hz - m), m)

function begin(kind: Atk, phase: number, now: number, targets: Target[]) {
  const seed = Math.floor(Math.random() * 1e9)
  const a: Attack = { id: nextId++, kind, at: now, seed, n: phase, pts: [] }
  switch (kind) {
    case Atk.DISCO: {
      const balls = ATK.disco.balls[phase]
      // one at (about) each player, the rest all over the floor, each hopping on whichever way; none of its circles
      // overlapping another showing at the same time (the closest try, if none is clear)
      const D = ATK.disco
      const landed: { x: number; z: number; t: number }[] = []
      for (let k = 0; k < balls; k++) {
        const t = k < targets.length ? targets[k] : null
        let best = { x: 0, z: 0, dir: 0, path: [] as { x: number; z: number; t: number }[], bad: Infinity }
        for (let tries = 0; tries < 30 && best.bad > 0; tries++) {
          const p = t && tries < 15 ? onFloor(t.x + jitter(2), t.z + jitter(2)) : anywhere(3)
          const dir = Math.floor(Math.random() * 360)
          const path = discoPath(k, p.x, p.z, dir)
          let bad = 0
          for (const l of path) {
            for (const m of landed) {
              const both = Math.abs(l.t - m.t) < D.warn + D.hit
              if (both && Math.hypot(l.x - m.x, l.z - m.z) < 2 * D.radius + D.apart) bad++
            }
          }
          if (bad < best.bad) best = { x: p.x, z: p.z, dir, path, bad }
        }
        landed.push(...best.path)
        a.pts.push(best.x, best.z, best.dir)
      }
      break
    }
    case Atk.BOMB: {
      // one at (about) each player, the rest all over the floor, none of their circles overlapping another showing at
      // the same time (from its throw till it blows up)
      const B = ATK.bomb
      const near = Math.ceil((B.flight + B.hit) / B.gap)
      for (let k = 0; k < B.balls[phase]; k++) {
        const t = k < targets.length ? targets[k] : null
        let p = anywhere(3)
        for (let tries = 0; tries < 30; tries++) {
          p = t && tries < 15 ? onFloor(t.x + jitter(1.5), t.z + jitter(1.5), 3) : anywhere(3)
          let ok = true
          for (let j = Math.max(0, k - near); j < k; j++) {
            if (Math.hypot(a.pts[j * 2] - p.x, a.pts[j * 2 + 1] - p.z) < 2 * B.radius + B.apart) ok = false
          }
          if (ok) break
        }
        a.pts.push(p.x, p.z)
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
          if (spots.every((s) => Math.hypot(s.x - p.x, s.z - p.z) >= ATK.glitch.apart)) spots.push(p)
        }
        while (spots.length < 3) spots.push(inBounds(ARENA.x + jitter(30), ARENA.z + jitter(20)))
        for (const s of spots) a.pts.push(s.x, s.z)
      }
      break
    }
    case Atk.COLLAPSE: {
      // patterns one after another (never the same twice running), each once the last is over, until it lasts long
      // enough
      const C = ATK.collapse
      let at = 0
      while (at + C.tail < C.minMs) {
        let p = Math.floor(Math.random() * C.patterns)
        if (p === lastPattern) p = (p + 1) % C.patterns
        lastPattern = p
        const i = a.pts.length / 2
        a.pts.push(p, at)
        at += patternLength(p, patternSeed(seed, i))
      }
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
  cur = a
  waves = 0
  moved = 0
  lastKind = kind
  write()
  log('attack', Atk[kind], 'phase', phase + 1, 'id', a.id)
  // tornadoes with it, now and then: wandering the floor for as long as it lasts (none with a glitch or a collapse)
  if (TORNADO.with.includes(kind)) rollTornadoes(a.id, phase, now, now + attackLength(a))
}

/** The glitter's next wave: a strike at (round) every player, and a few more all over the floor; no circle overlapping
 * another showing at the same time (the strikes at the players minding only their own wave's: a player standing
 * close to another is in the one strike, a player standing still is struck again; a strike with no clear spot is
 * left out). */
function glitterWave(a: Attack, targets: Target[]) {
  const G = ATK.glitter
  const showing = Math.ceil((G.warn + G.hit + 120) / G.gap)
  const old = glitterStrikes(a).filter((s) => s.wave < waves && waves - s.wave < showing)
  const mine: { x: number; z: number }[] = []
  const clear = (p: { x: number; z: number }, of: { x: number; z: number }[]) =>
    of.every((s) => Math.hypot(s.x - p.x, s.z - p.z) >= 2 * G.radius + G.apart)
  const add = (p: { x: number; z: number }) => {
    mine.push(p)
    a.pts.push(p.x, p.z, waves)
  }
  for (const t of targets) {
    const p = { x: t.x + jitter(1), z: t.z + jitter(1) }
    if (clear(p, mine)) add(p)
  }
  for (let i = 0; i < G.extra; i++) {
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
 * turn up somewhere else without it) and the slam (its arms would reach out through the bubble). */
const NOT_SHIELDED = [Atk.GLITCH, Atk.SLAM]

/**
 * The attacks' tick (`phase`: 0..2; `targets`: the players still in, where the server sees them; `busy`:
 * calling its horde: no attack starts, one on stops; `shield`: its shield is up: only the attacks that go with it,
 * one that doesn't stops).
 */
export function tickAttacks(now: number, phase: number, targets: Target[], busy: boolean, shield: boolean) {
  // tornadoes with the shield and the horde, now and then, while they are up (an hour: till they go down)
  if (shield !== wasShield) {
    if (shield) rollTornadoes(SHIELD_OWN, phase, now, now + 3600000)
    else endTornadoes(now, SHIELD_OWN)
    wasShield = shield
  }
  if (busy !== wasHorde) {
    if (busy) rollTornadoes(HORDE_OWN, phase, now, now + 3600000)
    else endTornadoes(now, HORDE_OWN)
    wasHorde = busy
  }
  if (busy || (shield && cur && NOT_SHIELDED.includes(cur.kind))) {
    stopAttack(now, ATTACKS.gapMs[phase])
    return
  }
  if (!cur) {
    if (now < nextAt || !targets.length) return
    // (none that tornadoes don't go with while some are up: they would have to go at once)
    const w = Tornadoes.get(tornadoEnt)
    const windy = w.n > 0 && w.until > now
    const pool = ATTACKS.pool[phase].filter(
      (k) => k !== lastKind && !(shield && NOT_SHIELDED.includes(k)) && !(windy && !TORNADO.with.includes(k))
    )
    begin(pick(pool), phase, now, targets)
    return
  }
  const a = cur
  const t = now - a.at
  let changed = false
  switch (a.kind) {
    case Atk.GLITTER:
      // each wave's targets a moment before its warnings show, at the players' latest spots
      while (waves < ATK.glitter.waves[a.n] && t >= glitterWarnAt(waves) - ATK.glitter.lead) {
        glitterWave(a, targets)
        waves++
        changed = true
      }
      break
    case Atk.SLAM:
      // each wave: a slam in front or out to the sides (never three alike running), turned so one paw comes down on
      // a player (give or take)
      while (waves < ATK.slam.waves[slamPhase(a)] && t >= waves * ATK.slam.wave - ATK.slam.lead) {
        let way = Math.random() < 0.5 ? 0 : 1
        if (way === lastWay && sameWay >= 2) way = 1 - way
        sameWay = way === lastWay ? sameWay + 1 : 1
        lastWay = way
        const tg = targets[(a.seed + waves) % Math.max(1, targets.length)]
        const p = bossPose()
        if (tg) {
          const to = (Math.atan2(tg.x - p.x, tg.z - p.z) * 180) / Math.PI
          faceBoss(to + (Math.random() < 0.5 ? -1 : 1) * pawAngle(way) + jitter(12))
        }
        a.pts.push(...pawSpots(p.x, p.z, p.face, way), way)
        waves++
        changed = true
      }
      break
    case Atk.GLITCH:
      // each round, as the copies burst: the boss is back at its real one
      while (moved < glitchRounds(a) && t >= moved * ATK.glitch.total + ATK.glitch.burst) {
        const g = glitchCopies(a, moved)
        const c = g.copies[g.real]
        moveBoss(c.x, c.z, c.face)
        moved++
      }
      break
  }
  if (changed) write()
  if (t >= attackLength(a)) stopAttack(now, ATTACKS.gapMs[phase])
}
