import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { FLOOR, onFloor } from '../shared/attacks'
import { HORDE } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Horde, RAIDS, SYNC, raidSync } from '../shared/schemas'

/**
 * The horde on the server (shared/fight.ts HORDE): the trios of evil keycaps the boss calls in phase 3, coming in from
 * the floor's edges and hopping after the nearest player. A skill's circle takes out every one in it; while any is up the
 * boss is immune (server.ts turns that on and off with it). Synced a few times a second (Horde); the clients glide
 * them between. One per raid: every call is about the raid server.ts is running (useHorde).
 */

/** each raid's horde, and the one being run now (src/server/server.ts useRaid) */
type St = { ent: Entity; xs: number[]; zs: number[]; alive: boolean[]; active: boolean; syncedAt: number }
const all: St[] = []
let s: St

export function useHorde(r: number) {
  s = all[r]
}

export function initHorde() {
  for (let r = 0; r < RAIDS; r++) {
    const ent = engine.addEntity()
    Horde.create(ent, { raid: r, active: false, xs: [], zs: [], alive: [] })
    syncEntity(ent, [Horde.componentId], raidSync(SYNC.horde, r))
    all.push({ ent, xs: [], zs: [], alive: [], active: false, syncedAt: 0 })
  }
}

function sync(now: number) {
  s.syncedAt = now
  const h = Horde.getMutable(s.ent)
  h.active = s.active
  h.xs = s.xs.map((v) => Math.round(v * 100) / 100)
  h.zs = s.zs.map((v) => Math.round(v * 100) / 100)
  h.alive = [...s.alive]
}

export function hordeActive() {
  return s.active
}

/** Call a horde for a party of n: in from the floor's edges, spread round it. */
export function startHorde(n: number, now: number) {
  const count = HORDE.base + HORDE.perExtra * Math.max(0, n - 1)
  s.xs.length = s.zs.length = s.alive.length = 0
  const a0 = Math.random() * 360
  for (let i = 0; i < count; i++) {
    const a = ((a0 + (i * 360) / count + (Math.random() - 0.5) * 20) * Math.PI) / 180
    const p = onFloor(ARENA.x + Math.sin(a) * FLOOR.hx * 1.5, ARENA.z + Math.cos(a) * FLOOR.hz * 1.5, 2)
    s.xs.push(p.x)
    s.zs.push(p.z)
    s.alive.push(true)
  }
  s.active = true
  sync(now)
}

/** Every one gone (the fight ended). */
export function clearHorde() {
  if (!s.active && !s.alive.length) return
  s.active = false
  s.xs.length = s.zs.length = s.alive.length = 0
  sync(0)
}

/** The horde's tick: each hops after the nearest player (`players`: where those still in stand), keeping off the
 * others. Whether it is still out. */
export function tickHorde(dt: number, now: number, players: { x: number; z: number }[]) {
  if (!s.active) return false
  for (let i = 0; i < s.xs.length; i++) {
    if (!s.alive[i]) continue
    let best: { x: number; z: number } | null = null
    let bd = 1e9
    for (const p of players) {
      const d = Math.hypot(p.x - s.xs[i], p.z - s.zs[i])
      if (d < bd) {
        bd = d
        best = p
      }
    }
    let vx = 0
    let vz = 0
    if (best && bd > 0.6) {
      vx = ((best.x - s.xs[i]) / bd) * HORDE.speed
      vz = ((best.z - s.zs[i]) / bd) * HORDE.speed
    }
    // keep apart from each other (a crowd, not one pile)
    for (let j = 0; j < s.xs.length; j++) {
      if (j === i || !s.alive[j]) continue
      const dx = s.xs[i] - s.xs[j]
      const dz = s.zs[i] - s.zs[j]
      const d = Math.hypot(dx, dz)
      if (d > 0.01 && d < HORDE.apart) {
        vx += (dx / d) * 2.5
        vz += (dz / d) * 2.5
      }
    }
    const p = onFloor(s.xs[i] + vx * dt, s.zs[i] + vz * dt, 1)
    s.xs[i] = p.x
    s.zs[i] = p.z
  }
  if (now - s.syncedAt >= HORDE.syncMs) sync(now)
  return true
}

/** A skill landing at (x, z), its circle r: every keycap in it is out. How many; the horde is down when the last is. */
export function killInCircle(x: number, z: number, r: number) {
  if (!s.active) return 0
  let n = 0
  for (let i = 0; i < s.xs.length; i++) {
    if (s.alive[i] && Math.hypot(s.xs[i] - x, s.zs[i] - z) <= r + HORDE.skillReach) {
      s.alive[i] = false
      n++
    }
  }
  if (n) {
    if (!s.alive.some((v) => v)) s.active = false
    sync(Date.now())
  }
  return n
}

/** Whether keycap i is up (a player says it touched them). */
export function minionUp(i: number) {
  return s.active && !!s.alive[i]
}
