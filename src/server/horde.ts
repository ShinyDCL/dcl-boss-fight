import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { FLOOR, onFloor } from '../shared/attacks'
import { HORDE } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Horde, SYNC } from '../shared/schemas'

/**
 * The horde on the server (shared/fight.ts HORDE): the trios of evil keycaps the boss calls in phase 3, coming in from
 * the floor's edges and hopping after the nearest player. A skill's circle takes out every one in it; while any is up the
 * boss is immune (server.ts turns that on and off with it). Synced a few times a second (Horde); the clients glide
 * them between.
 */

let ent: Entity
const xs: number[] = []
const zs: number[] = []
const alive: boolean[] = []
let active = false
let syncedAt = 0

export function initHorde() {
  ent = engine.addEntity()
  Horde.create(ent, { active: false, xs: [], zs: [], alive: [] })
  syncEntity(ent, [Horde.componentId], SYNC.horde)
}

function sync(now: number) {
  syncedAt = now
  const h = Horde.getMutable(ent)
  h.active = active
  h.xs = xs.map((v) => Math.round(v * 100) / 100)
  h.zs = zs.map((v) => Math.round(v * 100) / 100)
  h.alive = [...alive]
}

export function hordeActive() {
  return active
}

/** Call a horde for a party of n: in from the floor's edges, spread round it. */
export function startHorde(n: number, now: number) {
  const count = HORDE.base + HORDE.perExtra * Math.max(0, n - 1)
  xs.length = zs.length = alive.length = 0
  const a0 = Math.random() * 360
  for (let i = 0; i < count; i++) {
    const a = ((a0 + (i * 360) / count + (Math.random() - 0.5) * 20) * Math.PI) / 180
    const p = onFloor(ARENA.x + Math.sin(a) * FLOOR.hx * 1.5, ARENA.z + Math.cos(a) * FLOOR.hz * 1.5, 2)
    xs.push(p.x)
    zs.push(p.z)
    alive.push(true)
  }
  active = true
  sync(now)
}

/** Every one gone (the fight ended). */
export function clearHorde() {
  if (!active && !alive.length) return
  active = false
  xs.length = zs.length = alive.length = 0
  sync(0)
}

/** The horde's tick: each hops after the nearest player (`players`: where those still in stand), keeping off the
 * others. Whether it is still out. */
export function tickHorde(dt: number, now: number, players: { x: number; z: number }[]) {
  if (!active) return false
  for (let i = 0; i < xs.length; i++) {
    if (!alive[i]) continue
    let best: { x: number; z: number } | null = null
    let bd = 1e9
    for (const p of players) {
      const d = Math.hypot(p.x - xs[i], p.z - zs[i])
      if (d < bd) {
        bd = d
        best = p
      }
    }
    let vx = 0
    let vz = 0
    if (best && bd > 0.6) {
      vx = ((best.x - xs[i]) / bd) * HORDE.speed
      vz = ((best.z - zs[i]) / bd) * HORDE.speed
    }
    // keep apart from each other (a crowd, not one pile)
    for (let j = 0; j < xs.length; j++) {
      if (j === i || !alive[j]) continue
      const dx = xs[i] - xs[j]
      const dz = zs[i] - zs[j]
      const d = Math.hypot(dx, dz)
      if (d > 0.01 && d < HORDE.apart) {
        vx += (dx / d) * 2.5
        vz += (dz / d) * 2.5
      }
    }
    const p = onFloor(xs[i] + vx * dt, zs[i] + vz * dt, 1)
    xs[i] = p.x
    zs[i] = p.z
  }
  if (now - syncedAt >= HORDE.syncMs) sync(now)
  return true
}

/** A skill landing at (x, z), its circle r: every keycap in it is out. How many; the horde is down when the last is. */
export function killInCircle(x: number, z: number, r: number) {
  if (!active) return 0
  let n = 0
  for (let i = 0; i < xs.length; i++) {
    if (alive[i] && Math.hypot(xs[i] - x, zs[i] - z) <= r + HORDE.skillReach) {
      alive[i] = false
      n++
    }
  }
  if (n) {
    if (!alive.some((v) => v)) active = false
    sync(Date.now())
  }
  return n
}

/** Whether keycap i is up and within `slack` of (x, z) (a player says it touched them). */
export function minionNear(i: number, x: number, z: number, slack: number) {
  return active && !!alive[i] && Math.hypot(xs[i] - x, zs[i] - z) <= HORDE.touch + slack
}

/** Whether keycap i is up (a player says it touched them; the server could not see where they are). */
export function minionUp(i: number) {
  return active && !!alive[i]
}
