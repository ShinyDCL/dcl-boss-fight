import { Atk, FLOOR, rng } from './attacks'
import { ARENA } from './layout'

/**
 * The boss's tornadoes (phases 2 and 3): big tornadoes of cyan and white wind wandering all over the floor while the
 * boss goes on with one of its attacks (TORNADO.with), its headphones shield or its horde, gone when that ends (but
 * never sooner than TORNADO.minMs after they rose; no glitch or collapse starts while they are up): the floor shared
 * out between them in a grid, each wandering its own part of it, so they never cross and together cover all of it.
 * They hurt no one, but whoever is in one is slowed right down (src/client/tornado.ts). The server rolls for them as it
 * starts an attack, the shield or the horde (src/server/attacks.ts) and syncs when they rose, when they go, a seed and
 * how many (Tornadoes); where each one is follows from those and the time, so every client sees them in the same
 * place.
 */
export const TORNADO = {
  /** the attacks they come with (and the shield and the horde), the chance they do in each phase (index 0..2), how
   * many, how long they stay at least (ms) */
  with: [Atk.DISCO, Atk.BOMB, Atk.GLITTER, Atk.SLAM, Atk.BARS],
  chance: [0, 0.5, 0.6],
  count: [0, 8, 12],
  minMs: 6000,
  /** rising out of the floor, and sinking back into it (ms) */
  grow: 1300,
  fade: 1300,
  /** its height (asset_pipeline/models/arena_layout.py TORNADO_H); a player is slowed down inside its inner sheet
   * (tornadoRadius) at this height over their feet (about their knees) */
  h: 13,
  knees: 0.5,
  /** what is left of a player's speed in one, and of their jumps */
  slow: 0.3,
  jump: 0.6,
  /** how far in from the floor's edges its axis keeps, and from the edges of its part of the floor */
  margin: 4,
  inset: 1,
  /** how fast it wanders (its waves' speeds, radians a second, from .. to) */
  speed: [0.36, 0.6]
}

/** The tornadoes as synced: when they rose and when they go (server ms; they sink back over TORNADO.fade before it),
 * a seed, how many (0: none). */
export type Tornadoes = { at: number; until: number; seed: number; n: number }

/** How the floor is shared out between n tornadoes: a grid of cols x rows parts, about square. */
function grid(n: number) {
  const cols = Math.max(1, Math.ceil(Math.sqrt((n * FLOOR.hx) / FLOOR.hz)))
  return { cols, rows: Math.ceil(n / cols) }
}

/** Tornado k's axis (world x, z), t ms after they rose: wandering all over its own part of the floor (the floor in a
 * grid, one part each) on a winding path of its own (two waves across and two along, each its own speed, way and
 * start). */
export function tornadoAt(w: Tornadoes, k: number, t: number) {
  const r = rng(w.seed + k * 7919)
  const { cols, rows } = grid(w.n)
  const cw = (2 * (FLOOR.hx - TORNADO.margin)) / cols
  const ch = (2 * (FLOOR.hz - TORNADO.margin)) / rows
  const cx = ARENA.x - (FLOOR.hx - TORNADO.margin) + ((k % cols) + 0.5) * cw
  const cz = ARENA.z - (FLOOR.hz - TORNADO.margin) + (Math.floor(k / cols) + 0.5) * ch
  const s = t / 1000
  const wave = (half: number) => {
    const f = (TORNADO.speed[0] + r() * (TORNADO.speed[1] - TORNADO.speed[0])) * (r() < 0.5 ? -1 : 1)
    const p = r() * Math.PI * 2
    const q = r() * Math.PI * 2
    return Math.max(0, half - TORNADO.inset) * (0.75 * Math.sin(f * s + p) + 0.25 * Math.sin(2.3 * f * s + q))
  }
  return { x: cx + wave(cw / 2), z: cz + wave(ch / 2) }
}

/** A tornado's inner sheet's radius (m, at full size) y m over the floor: its splash out over the floor at its foot,
 * its column, its crown at its top (asset_pipeline/models/arena_layout.py tornado_profile, and its inner sheet that
 * much out of it: models/arena.py TORNADO inner; keep in step). */
export function tornadoRadius(y: number) {
  const t = Math.max(0, Math.min(1, y / TORNADO.h))
  return 2.2 + 0.2 * t + 3.8 * Math.exp(-t / 0.07) + 5.1 * Math.pow(Math.max(0, (t - 0.55) / 0.45), 2.2) + 0.12
}

/** How far tornadoes `w` have risen at server time `now` (0 none .. 1 full), easing in and out. */
export function tornadoSize(w: Tornadoes, now: number) {
  if (!w.n || now < w.at || now >= w.until) return 0
  const k = Math.min(1, (now - w.at) / TORNADO.grow, (w.until - now) / TORNADO.fade)
  return k * k * (3 - 2 * k)
}
