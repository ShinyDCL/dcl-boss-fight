import { ARENA, KEYS, PADS } from './layout'
import { BOSS, CHASE } from './fight'

/**
 * The boss's attacks on the players, shared by the server (which picks them, their targets and when) and every client
 * (which draws them and tests its own player against them): pure functions of the attack (BossAttack: its kind, when
 * it began, a seed and its points) and the time since it began, so everyone sees the same thing at the same moment.
 * Red is the danger colour: every warning on the floor is red.
 *
 * - GLITTER: the panda walks after a player while glitter stars burst in waves all over the floor (at the players and
 *   round it): each a red circle on the floor first, staying while the star bursts there
 * - DISCO: the panda spins on one leg like a chunky ballerina in a warm white spiral of glitter, throwing disco balls
 *   all over the floor that land on red circles and bounce on four times
 * - GLITCH: the panda glitches into three copies round the floor, standing still, each turned its own way and
 *   flickering; they burst, and it is back at one of them; again, four or five times
 * - COLLAPSE: the keyboard falls apart in groups of 3 x 3 keys (red first) in one of six patterns, and
 *   is put back together, then the same pattern backwards; the panda stands on a little stage
 *   meanwhile, doing its robot dance or its shuffle. Falling through knocks a player out
 * - BARS: red and white candy rollers between red walls of light (1.4 m: a running or double jump clears them) roll
 *   straight over the floor from its sides
 * - BOMB: the panda throws disco balls high over the floor; each blows up the moment it lands on its big red circle,
 *   in a cloud of red smoke, throwing whoever is in the circle
 * - SLAM: the panda raises its paws and slams them down, its arms stretching far out in front of it or out to its
 *   sides (red circles where they land), turning between slams, fast, again and again, throwing whoever is there up
 * A hit takes some of a player's health (src/client/player/health.ts); see HP and DAMAGE. In phases 2 and 3 tornadoes may
 * come with any attack but the glitch and the collapse, and with the horde
 * (shared/tornado.ts): they hurt no one, but slow down whoever is in one.
 */

export enum Atk {
  NONE = 0,
  GLITTER = 1,
  DISCO = 2,
  GLITCH = 3,
  COLLAPSE = 4,
  BARS = 5,
  SLAM = 6,
  BOMB = 7
}

/** The attacks the panda walks after a player through (stomping on, the attack going on round it), as it does
 * between attacks; in the others it stands where it is. */
export const WALKS = [Atk.GLITTER, Atk.BARS, Atk.BOMB]

/** The players' health: how much, how long a player hit can't be hit again, how long a player knocked out (no health
 * left, or fallen through the floor) sits out, how long one just back in has their shield up (the Shield's bubble:
 * more than safeMs: they land, look round and get away), and what a touch of the horde takes. */
export const HP = { max: 100, safeMs: 1500, outMs: 5000, backSafeMs: 3000, touch: 10 }

/** What each of the boss's attacks takes when it hits (the collapse hurts only by the fall through the floor). */
export const DAMAGE: Partial<Record<Atk, number>> = {
  [Atk.GLITTER]: 15, [Atk.BARS]: 20, [Atk.GLITCH]: 20, [Atk.DISCO]: 25, [Atk.SLAM]: 30, [Atk.BOMB]: 35
}

/** What a hit takes off a player: src 0 the boss's attack of `kind`, 1 a fall through the floor (all of it: they are
 * knocked out), 2 a touch of the horde, 3 its push. */
export function damageOf(src: number, kind: number) {
  if (src === 1) return HP.max
  if (src === 2) return HP.touch
  if (src === 3) return PUSH.damage
  return DAMAGE[kind as Atk] ?? 0
}

/** The attacks each phase deals out (phase index 0..2: each once, shuffled, then shuffled again; the fight opens
 * with `opener`; the collapse twice in each, never twice running), the pause after one before the next, the first
 * one's delay. */
export const ATTACKS = {
  pool: [
    [Atk.GLITTER, Atk.DISCO, Atk.BARS, Atk.SLAM, Atk.COLLAPSE, Atk.BOMB, Atk.COLLAPSE],
    [Atk.GLITTER, Atk.DISCO, Atk.BARS, Atk.SLAM, Atk.GLITCH, Atk.COLLAPSE, Atk.BOMB, Atk.COLLAPSE],
    [Atk.GLITTER, Atk.DISCO, Atk.BARS, Atk.SLAM, Atk.GLITCH, Atk.COLLAPSE, Atk.BOMB, Atk.COLLAPSE]
  ],
  gapMs: [3200, 2600, 2200],
  firstMs: 2500,
  opener: Atk.SLAM
}

/** Every attack's numbers (ms, metres). */
/** the collapse's patterns (patternOrder) */
type Pattern = 'diagonal' | 'checker' | 'spiral' | 'lines' | 'holes' | 'cross'

export const ATK = {
  /** waves of `strikes` strikes `gap` apart from `first`: each a red circle for `warn`, then the star (hits for `hit`);
   * the first at the players, the rest round the floor (no two circles showing at once overlapping: `apart` between
   * their edges); the server sends each wave `lead` before its circles show (so they show from their start everywhere) */
  glitter: {
    first: 1200, gap: 560, warn: 750, hit: 160, radius: 2.2, waves: [15, 18, 21], strikes: 11, tail: 500, lead: 1100,
    apart: 1
  },
  /** the panda spins from the attack's start (its spiral with it), `first` before the first ball; balls thrown `gap` apart from `first`, flying `flight`
   * to their first landing, then hopping on along their way (`hops`: each its time and length); each landing hits
   * round it for `hit` either side; red circles `warn` ahead (no two showing at once overlapping, a ball's own
   * landings included: `apart` between their edges, so each hop is at least 2 * radius + apart long) */
  disco: {
    first: 700, gap: 280, flight: 1100, hops: [[560, 7], [500, 6.5], [440, 6], [380, 6]], radius: 2.3,
    hit: 120, warn: 800, balls: [22, 28, 34], tail: 600, ballR: 1.1, apart: 1
  },
  /** `rounds` of: the panda flickers `flicker`, then three copies stand till `burst`, when they burst (hitting
   * `radius` round each for `hit`); it is back at the real one; the next round `total` after */
  glitch: { flicker: 600, burst: 2300, hit: 160, radius: 5, total: 3100, apart: 11, rounds: [4, 4, 5] },
  /** the `patterns` (patternOrder; a collapse's points carry their index), each sweeping the floor in its `sweep`
   * (those with only a few groups in turn, the cross, quicker, so their groups don't fall far apart; its first group
   * turning red `lead` after it starts); each group's red warning lasts `warn` before it falls, it takes `fall` to drop
   * away, stays down `stay`, takes `rise` to come back; a collapse plays its pattern forward, then the same backwards */
  collapse: {
    patterns: [
      { name: 'diagonal', sweep: 3000 },
      { name: 'checker', sweep: 3000 },
      { name: 'spiral', sweep: 3000 },
      { name: 'lines', sweep: 3000 },
      { name: 'holes', sweep: 3000 },
      { name: 'cross', sweep: 800 }
    ] as { name: Pattern; sweep: number }[],
    lead: 500, warn: 900, fall: 750, stay: 1000, rise: 600, tail: 400
  },
  /** `count` rollers (by phase: the later, the more; the first to the last 6.8, 8.5 and 10.2 s), `gap` apart in every
   * phase, each sweeping at `speed` from `past` beyond the floor's edge where it comes in (just clear of it) to as far
   * beyond the other, `h` tall and `thick` deep: between its red walls of light (as drawn: src/client/boss/attackFx.ts,
   * asset_pipeline/models/arena.py ROLLER: keep in step; a player touching a wall is hit: `body`, an avatar's half
   * width, past its faces) */
  bars: { gap: 1700, speed: 7.2, past: 1, thick: 0.8, h: 1.4, body: 0.3, count: [5, 6, 7] },
  /** waves `wave` apart: the paws rise `rise`, slam down in `down`, hit for `hit`, stay, and come back up
   * (asset_pipeline/models/boss_rig.py SLAM_MS); the server sends each wave's paws `lead` before it starts (so their
   * circles show from its start everywhere) */
  slam: { wave: 1150, rise: 330, down: 100, hit: 200, radius: 3.2, waves: [9, 10, 12], tail: 200, lead: 400 },
  /** balls thrown `gap` apart from `first`, flying `flight` (higher than the disco's), blowing up as they land,
   * hitting `radius` round them for `hit`; their red circles show from the throw (no two showing at once
   * overlapping: `apart` between their edges) */
  bomb: { first: 600, gap: 520, flight: 1400, hit: 200, radius: 4.2, balls: [15, 18, 21], tail: 900, apart: 1 }
}

/** The tiles the floor falls apart in: TILE x TILE keys each, TC across (west to east) and TR deep (south to north). */
export const TILE = 3
export const TC = KEYS.nx / TILE
export const TR = KEYS.nz / TILE
const TILE_M = TILE * KEYS.pitch

/** Where the paws land in each slam, at full size: this far in front of the panda's centre, this far either side of
 * it (asset_pipeline/models/boss_rig.py SLAM_ARMS: its Slam and SlamWide clips, held down); its index is the slam's
 * `way` (its clip: SLAM_CLIPS) */
const SLAM_PAWS = [{ fwd: 17.1, side: 5.1 }, { fwd: 7.3, side: 14 }]
export const SLAM_CLIPS = ['Slam', 'SlamWide']

/** A seeded random number source (the same numbers on every client for the same seed). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An attack as synced: its id, kind, when it began (server ms), its seed, its variant (n: the phase, 0..2) and its
 * points (each kind's own: see below). */
export type Attack = { id: number; kind: number; at: number; seed: number; n: number; pts: number[] }

/** The floor's half extents (metres from its centre). */
export const FLOOR = { hx: (KEYS.nx * KEYS.pitch) / 2, hz: (KEYS.nz * KEYS.pitch) / 2 }

/** A point kept on the floor, `m` in from its edges. */
export function onFloor(x: number, z: number, m = 2) {
  return {
    x: Math.max(ARENA.x - FLOOR.hx + m, Math.min(ARENA.x + FLOOR.hx - m, x)),
    z: Math.max(ARENA.z - FLOOR.hz + m, Math.min(ARENA.z + FLOOR.hz - m, z))
  }
}

// --- glitter ------------------------------------------------------------------------------------------------------

/** The strikes so far (x, z, wave), from the attack's points. */
export function glitterStrikes(a: Attack) {
  const out: { x: number; z: number; wave: number }[] = []
  for (let i = 0; i + 2 < a.pts.length; i += 3) out.push({ x: a.pts[i], z: a.pts[i + 1], wave: a.pts[i + 2] })
  return out
}

/** When wave k's warnings start (ms after the attack began); its stars burst ATK.glitter.warn later. */
export function glitterWarnAt(k: number) {
  return ATK.glitter.first + k * ATK.glitter.gap
}

// --- disco --------------------------------------------------------------------------------------------------------

/** Ball k's landings: where and when (ms after the attack began). Its points: x, z (first landing), the way it hops
 * (degrees, 0 towards +z) for every ball. */
export function discoLandings(a: Attack, k: number) {
  return discoPath(k, a.pts[k * 3], a.pts[k * 3 + 1], a.pts[k * 3 + 2])
}

/** Ball k's landings, first landing at (x0, z0), hopping on `deg` (0 towards +z). */
export function discoPath(k: number, x0: number, z0: number, deg: number) {
  const d = ATK.disco
  const dir = (deg * Math.PI) / 180
  let t = d.first + k * d.gap + d.flight
  let x = x0
  let z = z0
  const out = [{ x, z, t }]
  for (const [ms, len] of d.hops) {
    t += ms
    const p = onFloor(x + Math.sin(dir) * len, z + Math.cos(dir) * len, 1)
    x = p.x
    z = p.z
    out.push({ x, z, t })
  }
  return out
}

export const discoBalls = (a: Attack) => Math.floor(a.pts.length / 3)

// --- bomb ---------------------------------------------------------------------------------------------------------

/** Bomb k: where it lands, when it is thrown and when it lands and blows up (ms after the attack began). Its points: x, z for
 * every ball. */
export function bomb(a: Attack, k: number) {
  const b = ATK.bomb
  const thrown = b.first + k * b.gap
  return { x: a.pts[k * 2], z: a.pts[k * 2 + 1], thrown, blows: thrown + b.flight }
}

export const bombCount = (a: Attack) => Math.floor(a.pts.length / 2)

// --- glitch -------------------------------------------------------------------------------------------------------

/** Round k's three copies: where they stand and which way each faces (all different), and which one is the panda.
 * Its points: x, z of each copy, for every round. */
export function glitchCopies(a: Attack, k: number) {
  const r = rng(a.seed + k * 101)
  const out: { x: number; z: number; face: number }[] = []
  for (let i = 0; i < 3; i++) {
    out.push({ x: a.pts[k * 6 + i * 2], z: a.pts[k * 6 + i * 2 + 1], face: (i * 120 + r() * 80) % 360 })
  }
  return { copies: out, real: Math.floor(r() * 3) }
}

export const glitchRounds = (a: Attack) => Math.floor(a.pts.length / 6)

/** Which glitch round is on at t, and how far into it. */
export function glitchRound(a: Attack, t: number) {
  const k = Math.max(0, Math.min(glitchRounds(a) - 1, Math.floor(t / ATK.glitch.total)))
  return { k, t: t - k * ATK.glitch.total }
}

// --- collapse -----------------------------------------------------------------------------------------------------

/** Tile (c, r)'s centre (world x, z). */
export function tileCentre(c: number, r: number) {
  return { x: ARENA.x + (c - TC / 2 + 0.5) * TILE_M, z: ARENA.z + (r - TR / 2 + 0.5) * TILE_M }
}

/** The tile under world (x, z), or null off the floor. */
export function tileAt(x: number, z: number) {
  const c = Math.floor((x - ARENA.x) / TILE_M + TC / 2)
  const r = Math.floor((z - ARENA.z) / TILE_M + TR / 2)
  if (c < 0 || r < 0 || c >= TC || r >= TR) return null
  return { c, r }
}

/** The tiles with a jump pad in their middle (asset_pipeline/models/arena_layout.py pad_spots): the pad falls with
 * its tile (src/client/floor/floor.ts); nobody is put back onto one. */
const padTiles = new Set<number>()
for (const [px, pz] of PADS.at) {
  for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]]) {
    const t = tileAt(ARENA.x + px + dx * PADS.radius, ARENA.z + pz + dz * PADS.radius)
    if (t) padTiles.add(t.r * TC + t.c)
  }
}
export const underPad = (c: number, r: number) => padTiles.has(r * TC + c)

/** A pattern number marked as played backwards (its order reversed: the last group to fall the first). */
export const BACKWARDS = 100

/**
 * How far through pattern `p`'s sweep tile (c, r) turns red (0: at its start, 1: at its end), in pattern `p` (seed
 * `s`), or null if it stays. Every group falls and stays down the same time; each pattern sweeps the floor in its own
 * time (ATK.collapse.patterns). The patterns:
 * - diagonal: a wave crumbling across from one corner, the floor put back together behind it
 * - checker: a checkerboard: one colour falls, comes back, then the other
 * - spiral: a sweep turning round the middle, further round the further out
 * - lines: falling one by one from one of the floor's short ends (west or east) to the other
 * - holes: random holes
 * - cross: a cross through the middle, splitting the floor in four, growing out from the middle
 */
function patternOrder(p: number, s: number, c: number, r: number): number | null {
  switch (ATK.collapse.patterns[p]?.name) {
    case 'diagonal': {
      const fc = s & 1 ? c : TC - 1 - c
      const fr = s & 2 ? r : TR - 1 - r
      return (fc + fr) / (TC - 1 + TR - 1)
    }
    case 'checker':
      return (c + r + s) % 2 === 1 ? 0 : 1
    case 'spiral': {
      const q = tileCentre(c, r)
      const dx = (q.x - ARENA.x) / FLOOR.hx
      const dz = (q.z - ARENA.z) / FLOOR.hz
      const rad = Math.hypot(dx, dz)
      if (rad < 0.3) return null
      const ang = (Math.atan2(dx, dz) / (2 * Math.PI) + 1 + (s % 4) / 4) % 1
      return (ang + rad * 0.5) % 1
    }
    case 'lines':
      return (s & 1 ? c : TC - 1 - c) / (TC - 1)
    case 'holes': {
      const q = rng(s * 977 + r * TC + c)
      return q() < 0.38 ? q() : null
    }
    case 'cross': {
      const mc = TC / 2 - 0.5
      const mr = TR / 2 - 0.5
      const midC = Math.abs(c - mc) < 1
      const midR = Math.abs(r - mr) < 1
      if (!midC && !midR) return null
      // (out from the middle along each arm)
      const along = Math.min(midC ? (Math.abs(r - mr) - 0.5) / (mr - 0.5) : 1, midR ? (Math.abs(c - mc) - 0.5) / (mc - 0.5) : 1)
      return Math.max(0, along)
    }
  }
  return null
}

/** When tile (c, r) turns red (ms after its pattern began; it falls ATK.collapse.warn later) and when it comes back
 * up, in pattern `p` (seed `s`; BACKWARDS added: played backwards), or null if it stays. */
function patternTimes(p: number, s: number, c: number, r: number): { warn: number; back: number } | null {
  const C = ATK.collapse
  const k = patternOrder(p % BACKWARDS, s, c, r)
  if (k === null) return null
  const warn = C.lead + (p >= BACKWARDS ? 1 - k : k) * C.patterns[p % BACKWARDS].sweep
  return { warn, back: warn + C.warn + C.fall + C.stay }
}

/** How long pattern `p` (seed `s`) takes, every tile back and settled. */
export function patternLength(p: number, s: number) {
  let end = 0
  for (let c = 0; c < TC; c++) {
    for (let r = 0; r < TR; r++) {
      const t = patternTimes(p, s, c, r)
      if (t) end = Math.max(end, t.back + ATK.collapse.rise)
    }
  }
  return end
}

/** A collapse's patterns, one after another: which and when each starts (ms after the attack began), all with the
 * attack's seed (played backwards, the same pattern). Its points: the pattern and its start, for each. */
function patterns(a: Attack) {
  const out: { p: number; at: number; s: number }[] = []
  for (let i = 0; i + 1 < a.pts.length; i += 2) out.push({ p: a.pts[i], at: a.pts[i + 1], s: a.seed })
  return out
}

/** How long a collapse lasts, every tile back and settled after its last pattern. */
function collapseLength(a: Attack) {
  const ps = patterns(a)
  const l = ps[ps.length - 1]
  return (l ? l.at + patternLength(l.p, l.s) : 0) + ATK.collapse.tail
}

/** When tile (c, r) last turned red by t and when it comes back up (ms after the attack began), or null if it has not
 * yet (each pattern starts once the one before is over, so they never overlap). */
export function tileTimes(a: Attack, c: number, r: number, t: number): { warn: number; back: number } | null {
  let out: { warn: number; back: number } | null = null
  for (const q of patterns(a)) {
    const pt = patternTimes(q.p, q.s, c, r)
    if (pt && t >= q.at + pt.warn) out = { warn: q.at + pt.warn, back: q.at + pt.back }
  }
  return out
}

/** Tile (c, r)'s state at t: 'up', 'warn' (red), 'down' (fallen: nothing to stand on) or 'rising'. */
export function tileState(a: Attack, c: number, r: number, t: number) {
  const tt = tileTimes(a, c, r, t)
  if (!tt || t < tt.warn) return 'up'
  if (t < tt.warn + ATK.collapse.warn) return 'warn'
  if (t < tt.back) return 'down'
  if (t < tt.back + ATK.collapse.rise) return 'rising'
  return 'up'
}

// --- bars ---------------------------------------------------------------------------------------------------------

/** Wall k: the way it sweeps (degrees, 0 towards +z: 0, 90, 180 or 270, straight across), when it starts. Its points:
 * the angle, for every wall. */
export function bar(a: Attack, k: number) {
  return { angle: a.pts[k], moveAt: k * ATK.bars.gap }
}

export const barCount = (a: Attack) => a.pts.length

/** How far from the floor's middle a bar sweeping along `angle` comes onto the floor (its edge, or corner). */
function barEdge(angle: number) {
  const r = (angle * Math.PI) / 180
  return Math.abs(Math.sin(r)) * FLOOR.hx + Math.abs(Math.cos(r)) * FLOOR.hz
}

/** How far bar k has gone at t: its distance along its way from the floor's middle (from -reach to reach, `reach`
 * just past the floor's edge that way). */
export function barPos(a: Attack, k: number, t: number) {
  const b = bar(a, k)
  return -(barEdge(b.angle) + ATK.bars.past) + (ATK.bars.speed * Math.max(0, t - b.moveAt)) / 1000
}

/** Whether bar k is still on its way at t (not yet past the far side). */
export function barOn(a: Attack, k: number, t: number) {
  return barPos(a, k, t) <= barEdge(bar(a, k).angle) + ATK.bars.past
}

function barsLength(a: Attack) {
  let end = 0
  for (let k = 0; k < barCount(a); k++) {
    const b = bar(a, k)
    end = Math.max(end, b.moveAt + (2 * (barEdge(b.angle) + ATK.bars.past) * 1000) / ATK.bars.speed)
  }
  // (whole ms: the server keeps when it ends, and when the tornadoes with it end, as whole numbers, Schemas.Int64)
  return Math.ceil(end) + 300
}

/** How far along wall k's sweep a point is (from the floor's middle). */
function barAlong(angleDeg: number, x: number, z: number) {
  const a = (angleDeg * Math.PI) / 180
  return (x - ARENA.x) * Math.sin(a) + (z - ARENA.z) * Math.cos(a)
}

// --- slam ---------------------------------------------------------------------------------------------------------

/** Wave k's two paw spots (x, z each) and which slam it is (`way`: SLAM_CLIPS), from the attack's points (appended
 * as each wave starts: the two spots, then the way). */
export function slamPaws(a: Attack, k: number) {
  if (a.pts.length < (k + 1) * 5) return null
  const p = a.pts.slice(k * 5, k * 5 + 5)
  return { paws: [{ x: p[0], z: p[1] }, { x: p[2], z: p[3] }], way: p[4] }
}

/** How far round from straight ahead each of slam `way`'s paws lands (degrees). */
export function pawAngle(way: number) {
  return (Math.atan2(SLAM_PAWS[way].side, SLAM_PAWS[way].fwd) * 180) / Math.PI
}

/** Where the paws land in slam `way` for the panda at (x, z) facing `face`. */
export function pawSpots(x: number, z: number, face: number, way: number) {
  const f = (face * Math.PI) / 180
  const fwd = SLAM_PAWS[way].fwd * BOSS.scale
  const side = SLAM_PAWS[way].side * BOSS.scale
  const out: number[] = []
  for (const s of [-1, 1]) {
    out.push(x + Math.sin(f) * fwd + Math.cos(f) * side * s, z + Math.cos(f) * fwd - Math.sin(f) * side * s)
  }
  return out
}

// --- all ----------------------------------------------------------------------------------------------------------

/** How long attack `a` lasts (ms). */
export function attackLength(a: Attack) {
  const ph = Math.max(0, Math.min(2, a.n))
  switch (a.kind) {
    case Atk.GLITTER:
      return glitterWarnAt(ATK.glitter.waves[ph] - 1) + ATK.glitter.warn + ATK.glitter.tail
    case Atk.DISCO: {
      const last = discoBalls(a) - 1
      const hops = ATK.disco.hops.reduce((s, h) => s + h[0], 0)
      return ATK.disco.first + last * ATK.disco.gap + ATK.disco.flight + hops + ATK.disco.tail
    }
    case Atk.GLITCH:
      return glitchRounds(a) * ATK.glitch.total
    case Atk.COLLAPSE:
      return collapseLength(a)
    case Atk.BARS:
      return barsLength(a)
    case Atk.SLAM:
      return ATK.slam.waves[slamPhase(a)] * ATK.slam.wave + ATK.slam.tail
    case Atk.BOMB:
      return bomb(a, Math.max(0, bombCount(a) - 1)).blows + ATK.bomb.tail
  }
  return 1000
}

/** A slam's phase (0..2: how many waves), its n. */
export const slamPhase = (a: Attack) => Math.max(0, Math.min(2, a.n))

/** A hit: where it came from (for the push) and how hard it throws up (0..1). */
type Hit = { x: number; z: number; up: number }

/**
 * The boss's push, on top of its attacks: a player coming within `near` of its middle (not while it glitches) is
 * thrown away at once by a shockwave bursting out of it (its ring racing out to `radius`), taking `damage`. Their own
 * scene sees it and throws them, with no wait for the server, which only checks they were near.
 */
export const PUSH = { near: 5, radius: 7.5, damage: 10, up: 0.6 }

/** Whether the boss standing at b pushes a player standing at p (world; y their feet). */
export function pushHit(b: { x: number; z: number }, p: { x: number; y: number; z: number }): Hit | null {
  if (p.y - ARENA.y > 3) return null
  return Math.hypot(p.x - b.x, p.z - b.z) < PUSH.near ? { x: b.x, z: b.z, up: PUSH.up } : null
}

/**
 * Whether attack `a`, t ms after it began, hits a player standing at p (world; y their feet). Falling through the
 * floor is not a hit here (the client sees it on its own).
 */
export function hitAt(a: Attack, t: number, p: { x: number; y: number; z: number }): Hit | null {
  const feet = p.y - ARENA.y
  switch (a.kind) {
    case Atk.GLITTER: {
      if (feet > 3) return null
      for (const s of glitterStrikes(a)) {
        const b = glitterWarnAt(s.wave) + ATK.glitter.warn
        if (t >= b && t <= b + ATK.glitter.hit && Math.hypot(p.x - s.x, p.z - s.z) < ATK.glitter.radius) {
          return { x: s.x, z: s.z, up: 0.3 }
        }
      }
      return null
    }
    case Atk.DISCO: {
      if (feet > 2.5) return null
      for (let k = 0; k < discoBalls(a); k++) {
        for (const l of discoLandings(a, k)) {
          if (Math.abs(t - l.t) <= ATK.disco.hit && Math.hypot(p.x - l.x, p.z - l.z) < ATK.disco.radius) {
            return { x: l.x, z: l.z, up: 0.4 }
          }
        }
      }
      return null
    }
    case Atk.GLITCH: {
      const G = ATK.glitch
      const r = glitchRound(a, t)
      if (r.t < G.burst || r.t > G.burst + G.hit || feet > 4) return null
      for (const c of glitchCopies(a, r.k).copies) {
        if (Math.hypot(p.x - c.x, p.z - c.z) < G.radius) return { x: c.x, z: c.z, up: 0.5 }
      }
      return null
    }
    case Atk.BARS: {
      const B = ATK.bars
      for (let k = 0; k < barCount(a); k++) {
        const b = bar(a, k)
        if (t < b.moveAt || feet > B.h) continue
        if (Math.abs(barAlong(b.angle, p.x, p.z) - barPos(a, k, t)) > B.thick / 2 + B.body) continue
        const ang = (b.angle * Math.PI) / 180
        // pushed on the way it sweeps: from a point just behind the player
        return { x: p.x - Math.sin(ang) * 2, z: p.z - Math.cos(ang) * 2, up: 0.25 }
      }
      return null
    }
    case Atk.BOMB: {
      if (feet > 3) return null
      for (let k = 0; k < bombCount(a); k++) {
        const b = bomb(a, k)
        if (t >= b.blows && t <= b.blows + ATK.bomb.hit && Math.hypot(p.x - b.x, p.z - b.z) < ATK.bomb.radius) {
          return { x: b.x, z: b.z, up: 0.6 }
        }
      }
      return null
    }
    case Atk.SLAM: {
      const S = ATK.slam
      if (feet > 2.5) return null
      const k = Math.floor(t / S.wave)
      const w = t - k * S.wave
      const s = slamPaws(a, k)
      if (!s || w < S.rise + S.down || w > S.rise + S.down + S.hit) return null
      for (const q of s.paws) if (Math.hypot(p.x - q.x, p.z - q.z) < S.radius) return { x: q.x, z: q.z, up: 1 }
      return null
    }
  }
  return null
}

/** The spots the boss may stand at (its centre kept within CHASE.bounds). */
export function inBounds(x: number, z: number) {
  return {
    x: Math.max(ARENA.x - CHASE.bounds.x, Math.min(ARENA.x + CHASE.bounds.x, x)),
    z: Math.max(ARENA.z - CHASE.bounds.z, Math.min(ARENA.z + CHASE.bounds.z, z))
  }
}
