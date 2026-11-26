import { ARENA } from './layout'

/**
 * Every number the boss fight is tuned by, shared by the server (the rules) and the clients (visuals, their own guess
 * at what a shot hits). The fight: MEGAPAW, a giant rave panda, stands in the middle of the arena's floor; the party
 * shoots it down before time runs out, while it stomps after one of them (a new one every so often, at random), in
 * three phases:
 * - phase 1: shoot it; its belly heart (the weak point) takes double
 * - phase 2 (at 2/3 of its health): headphones on - a bubble shield it heals behind, held up by three heart amps
 *   floating round the floor; popping all three drops the shield and leaves it dizzy, its heart exposed (triple)
 * - phase 3 (at 1/3): its heart is out for good (triple)
 * Its heart is on its front: whoever it chases faces it.
 * Keep the boss's geometry in step with asset_pipeline/models/boss.py and scene.py.
 */

/** The boss's hit spheres: its body (centre BOSS.y over the floor, radius) and its heart (on its front). */
export const BOSS = {
  /** where it starts: on the floor's centre, its centre this high over the keys (its feet 9 m below) */
  x: ARENA.x,
  y: ARENA.y + 9,
  z: ARENA.z,
  bodyRadius: 6.6,
  heartRadius: 1.6,
  /** the heart sits this far in front of the centre, and this far below it */
  heartForward: 3.9,
  heartUp: -3.3,
  /** dizzy, it sinks this far */
  staggerDrop: 1.4
}

/**
 * The chase: every so often (between pickMinMs and pickMaxMs) it picks a player in the party at random (not the one
 * it just chased, when there is anyone else) and stomps after them - turning to face them, walking only once it
 * roughly does - slow enough to outrun, stopping stopDist short of them, never off the floor (bounds: how far its
 * centre may go from the floor's centre). Dizzy, it stands. The server moves it and syncs its pose every syncMs.
 */
export const CHASE = {
  /** metres a second: a stomp every two beats (128 BPM), each 2.2 m (the Walk clip's stride) */
  speed: 2.35,
  turnDegPerSec: 80,
  /** it walks only facing within this of its target */
  walkWithinDeg: 50,
  stopDist: 9,
  pickMinMs: 8000,
  pickMaxMs: 12000,
  bounds: { x: 27, z: 18 },
  syncMs: 200,
  /** where it faces before it first moves: south, where the party lands (degrees: 0 north, +z) */
  startFace: 180
}

/** Where the boss stands and faces (x, z world; face: degrees, 0 towards +z, 90 towards +x). */
export type BossPose = { x: number; z: number; face: number }

export const HP = {
  /** the boss's health for one player, and how much more for each other player in the party */
  bossBase: 3900,
  bossPerExtra: 2860,
  /** share of one player's worth added when someone joins mid-fight */
  lateJoinShare: 0.6
}

export const SHOTS = {
  damage: 10,
  /** the heart takes this many times a shot's damage, or `exposedHeart` while dizzy or in phase 3 */
  heart: 2,
  exposedHeart: 3,
  /** shots from up high (thrown up by a jump pad) hit harder */
  aerial: 1.5,
  aerialY: 6.5,
  /** a shot at a heart amp */
  amp: 15,
  /** the client's cooldown (seconds) and the server's minimum between two shots of one player (ms) */
  cooldown: 0.26,
  minMs: 200,
  /** a shot must start this close to where the server sees its shooter (the camera trails the avatar) */
  maxOriginDist: 9
}

/** Headphones on: the shield, held up by three heart amps. */
export const SHIELD = {
  /** how long it holds before the amps burst on their own (the boss healed behind it) */
  holdMs: 16000,
  /** health it heals per second behind it (share of its maximum) */
  healPerSec: 0.012,
  /** the amps: health for one player and per other player, their height over the floor, hit radius, distance out */
  ampHp: 182,
  ampPerExtra: 117,
  ampY: 1.9,
  ampRadius: 1.35,
  ampOut: 16.8,
  /** dizzy once all three are popped */
  staggerMs: 6500,
  /** in phase 2, it puts its headphones on again this long after the last time ended */
  againMs: 30000
}

export const FIGHT_TIMING = {
  /** the party drops in (src/client/drop.ts: the flash, the fall, the landing, the boss's entrance), then it wakes */
  introMs: 14000,
  /** from the first strike to the time running out */
  fightMs: 240000,
  victoryMs: 14000,
  defeatMs: 10000
}

export const TEXT = {
  wake: ['MEGAPAW WAKES UP', 'Take it down before time runs out'],
  p2: ['PHASE 2', 'Headphones on - pop the three Heart Amps!'],
  p3: ['PHASE 3', 'Its heart is out - hit it!'],
  shield: ['HEADPHONES ON', 'Pop the three Heart Amps!'],
  stagger: ['DIZZY!', 'Its heart is exposed!'],
  burst: ['THE AMPS BURST', 'It healed behind its shield'],
  victory: ['MEGAPAW IS DOWN!', 'The party saved the dance floor'],
  defeat: ["TIME'S UP", 'Megapaw out-danced you']
}

/** Where the three heart amps float (x, z pairs, world), from a seed: evenly round the boss, turned at random. */
export function ampPositions(seed: number) {
  const base = ((seed % 360) + 360) % 360
  const pts: number[] = []
  for (let k = 0; k < 3; k++) {
    const a = ((base + k * 120) * Math.PI) / 180
    pts.push(BOSS.x + Math.sin(a) * SHIELD.ampOut, BOSS.z + Math.cos(a) * SHIELD.ampOut)
  }
  return pts
}

/** The boss's health for a party of n. */
export function bossHpFor(n: number) {
  return HP.bossBase + HP.bossPerExtra * Math.max(0, n - 1)
}

/** Ray-sphere: distance along the (normalised) ray to the sphere, or -1. */
export function raySphere(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number, r: number
) {
  const lx = ox - cx
  const ly = oy - cy
  const lz = oz - cz
  const b = lx * dx + ly * dy + lz * dz
  const c = lx * lx + ly * ly + lz * lz - r * r
  const disc = b * b - c
  if (disc < 0) return -1
  const s = Math.sqrt(disc)
  let t = -b - s
  if (t < 0) t = -b + s
  return t < 0 ? -1 : t
}

/** The boss's centre now (where it stands, lower while dizzy). */
export function bossCentre(dizzy: boolean, pose: BossPose) {
  return { x: pose.x, y: BOSS.y - (dizzy ? BOSS.staggerDrop : 0), z: pose.z }
}

/** The pose it starts each fight in. */
export function startPose(): BossPose {
  return { x: BOSS.x, z: BOSS.z, face: CHASE.startFace }
}

/**
 * What a shot from (o) along (d) hits first: a heart amp (index), the boss's heart, its body, or nothing (-1).
 * The heart sits on its front (the way it faces).
 */
export function traceShot(
  o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number },
  dizzy: boolean, amps: { hp: number[]; pts: number[]; active: boolean } | null, pose: BossPose
) {
  type Hit = { kind: 'amp' | 'heart' | 'body'; t: number; index: number }
  let best: Hit | null = null
  if (amps && amps.active) {
    for (let i = 0; i < 3; i++) {
      if ((amps.hp[i] ?? 0) <= 0) continue
      const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, amps.pts[i * 2], ARENA.y + SHIELD.ampY, amps.pts[i * 2 + 1],
        SHIELD.ampRadius)
      if (t >= 0 && (!best || t < best.t)) best = { kind: 'amp', t, index: i }
    }
  }
  const b = bossCentre(dizzy, pose)
  const f = (pose.face * Math.PI) / 180
  const hx = b.x + Math.sin(f) * BOSS.heartForward
  const hy = b.y + BOSS.heartUp
  const hz = b.z + Math.cos(f) * BOSS.heartForward
  const th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, hx, hy, hz, BOSS.heartRadius)
  if (th >= 0 && (!best || th < best.t)) best = { kind: 'heart', t: th, index: 0 }
  const tb = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, b.x, b.y, b.z, BOSS.bodyRadius)
  if (tb >= 0 && (!best || tb < best.t - 0.3)) best = { kind: 'body', t: tb, index: 0 }
  return best
}
