import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import {
  ATK, ATTACKS, Atk, Attack, FLOOR, attackLength, glitchCopies, glitchRounds, glitterWarnAt, inBounds, onFloor, pawAngle,
  pawSpots, slamPhase
} from '../shared/attacks'
import { ARENA } from '../shared/layout'
import { BossAttack, SYNC, Tornadoes } from '../shared/schemas'
import { TORNADO } from '../shared/tornado'
import { bossPose, faceBoss, moveBoss } from './fight'

/**
 * The boss's attacks on the server (shared/attacks.ts): every so often, while it is not dizzy and not calling its
 * horde, it picks one of its phase's attacks (never the same twice running), aimed at where the players stand, and
 * syncs it (BossAttack); the clients draw it and each tests its own player. Some add their targets as they go, a
 * moment before each shows (the glitter's next wave at the players' latest spots, each slam at its next target, the
 * panda turned so a paw comes down on them); the glitch moves the boss to its real copy each time they burst. In
 * phases 2 and 3 some attacks bring tornadoes (shared/tornado.ts), for as long as they last.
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

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

export function initAttacks() {
  ent = engine.addEntity()
  BossAttack.create(ent, { id: 0, kind: 0, at: 0, seed: 0, n: 0, pts: [] })
  syncEntity(ent, [BossAttack.componentId], SYNC.attack)
  tornadoEnt = engine.addEntity()
  Tornadoes.create(tornadoEnt, { at: 0, until: 0, seed: 0, n: 0 })
  syncEntity(tornadoEnt, [Tornadoes.componentId], SYNC.tornado)
}

/** The tornadoes sink back into the floor, from `now` on. */
function endTornadoes(now: number) {
  const w = Tornadoes.get(tornadoEnt)
  if (!w.n || w.until <= now) return
  Tornadoes.getMutable(tornadoEnt).until = Math.min(w.until, now + TORNADO.fade)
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
  write()
  endTornadoes(now)
}

/** No attack (the fight ended, or the boss is dizzy); the next one `after` ms from now. */
export function stopAttack(now: number, after = 0) {
  if (cur) {
    last = { id: cur.id, kind: cur.kind, endAt: now }
    cur = null
    write()
    endTornadoes(now)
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

function begin(kind: Atk, phase: number, now: number, targets: Target[]) {
  const seed = Math.floor(Math.random() * 1e9)
  const a: Attack = { id: nextId++, kind, at: now, seed, n: phase, pts: [] }
  switch (kind) {
    case Atk.DISCO: {
      const balls = ATK.disco.balls[phase]
      // one at (about) each player, the rest all over the floor, each hopping on whichever way
      for (let k = 0; k < balls; k++) {
        const t = k < targets.length ? targets[k] : null
        const p = t
          ? onFloor(t.x + jitter(2), t.z + jitter(2))
          : onFloor(ARENA.x + jitter(FLOOR.hx - 3), ARENA.z + jitter(FLOOR.hz - 3))
        a.pts.push(p.x, p.z, Math.floor(Math.random() * 360))
      }
      break
    }
    case Atk.BOMB: {
      // one at (about) each player, the rest all over the floor, none right on top of another
      for (let k = 0; k < ATK.bomb.balls[phase]; k++) {
        const t = k < targets.length ? targets[k] : null
        let p = onFloor(ARENA.x, ARENA.z)
        for (let tries = 0; tries < 20; tries++) {
          p = t
            ? onFloor(t.x + jitter(1.5), t.z + jitter(1.5), 3)
            : onFloor(ARENA.x + jitter(FLOOR.hx - 4), ARENA.z + jitter(FLOOR.hz - 4), 3)
          let ok = true
          for (let i = 0; i + 1 < a.pts.length; i += 2) if (Math.hypot(a.pts[i] - p.x, a.pts[i + 1] - p.z) < 5) ok = false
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
      let p = Math.floor(Math.random() * ATK.collapse.patterns)
      if (p === lastPattern) p = (p + 1) % ATK.collapse.patterns
      lastPattern = p
      a.n = p
      break
    }
    case Atk.BARS: {
      // straight across, from a different side each
      const ways = [0, 90, 180, 270].sort(() => Math.random() - 0.5)
      for (let k = 0; k < ATK.bars.count[phase]; k++) a.pts.push(ways[k])
      break
    }
  }
  cur = a
  waves = 0
  moved = 0
  lastKind = kind
  write()
  log('attack', Atk[kind], 'phase', phase + 1, 'id', a.id)
  // tornadoes with it, now and then: wandering the floor for as long as it lasts
  if (TORNADO.with.includes(kind) && Math.random() < TORNADO.chance[phase]) {
    const n = TORNADO.count[phase]
    const until = now + attackLength(a)
    Tornadoes.createOrReplace(tornadoEnt, { at: now, until, seed: Math.floor(Math.random() * 1e9), n })
    log('tornadoes', n)
  }
}

/** The glitter's next wave: a strike at (round) every player, and a few more round them. */
function glitterWave(a: Attack, targets: Target[]) {
  for (const t of targets) a.pts.push(t.x + jitter(1), t.z + jitter(1), waves)
  for (let i = 0; i < ATK.glitter.extra; i++) {
    const p = onFloor(ARENA.x + jitter(FLOOR.hx - 2), ARENA.z + jitter(FLOOR.hz - 2))
    a.pts.push(p.x, p.z, waves)
  }
}

/** The attacks that don't go with the headphones-on shield: the glitch (the panda would vanish out of its bubble and
 * turn up somewhere else without it) and the slam (its arms would reach out through the bubble). */
const NOT_SHIELDED = [Atk.GLITCH, Atk.SLAM]

/**
 * The attacks' tick (`phase`: 0..2; `targets`: the players still in, where the server sees them; `busy`: dizzy or
 * calling its horde: no attack starts, one on stops; `shield`: its shield is up: only the attacks that go with it,
 * one that doesn't stops).
 */
export function tickAttacks(now: number, phase: number, targets: Target[], busy: boolean, shield: boolean) {
  if (busy || (shield && cur && NOT_SHIELDED.includes(cur.kind))) {
    stopAttack(now, ATTACKS.gapMs[phase])
    return
  }
  if (!cur) {
    if (now < nextAt || !targets.length) return
    const pool = ATTACKS.pool[phase].filter((k) => k !== lastKind && !(shield && NOT_SHIELDED.includes(k)))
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
