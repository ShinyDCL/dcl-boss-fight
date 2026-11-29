import { ARENA } from './layout'

/**
 * Every number the boss fight is tuned by, shared by the server (the rules) and the clients (visuals). The fight:
 * MEGAPAW, a giant rave panda, stands in the middle of the arena's floor; the party takes it down (no time limit),
 * while it stomps after one of them (a new one every so often, at random), in three phases:
 * - phase 1: cast skills at it, each aimed with a circle on the floor (SKILLS: the Shockwave, the Lightning, the
 *   Spikes), or put up a shield round yourself (the Shield)
 * - phase 2 (at 2/3 of its health): headphones on - a bubble shield (no damage gets through), held up by three heart
 *   amps floating round the floor; popping all three drops the shield and leaves it dizzy
 * - phase 3 (at 1/3): the last stretch; it calls its horde of evil keycaps and is immune until every one is down
 * All along it attacks the players (shared/attacks.ts), who have 100 HP each (shared/attacks.ts HP). Dizzy, it takes
 * double damage.
 * (Its belly heart is only how it looks: it plays no part in the fight.)
 * Keep the boss's geometry in step with asset_pipeline/models/boss.py and scene.py.
 */

/** The boss's body: how big it is drawn (its model's size times this), where it starts, how high its centre is (BOSS.y
 * over the floor). */
const BOSS_SCALE = 0.6
export const BOSS = {
  scale: BOSS_SCALE,
  /** where it starts: on the floor's centre, its centre this high over the keys (its feet as far below) */
  x: ARENA.x,
  y: ARENA.y + 9 * BOSS_SCALE,
  z: ARENA.z,
  /** dizzy, it sinks this far */
  staggerDrop: 1.4 * BOSS_SCALE
}

/**
 * The chase: every so often (between pickMinMs and pickMaxMs) it picks a player in the party at random (not the one
 * it just chased, when there is anyone else) and stomps after them - turning to face them, walking only once it
 * roughly does - slow enough to outrun, stopping stopDist short of them, never off the floor (bounds: how far its
 * centre may go from the floor's centre). Dizzy, it stands. The server moves it and syncs its pose every syncMs.
 */
export const CHASE = {
  /** metres a second (src/client/boss.ts plays its Walk as fast, so its feet keep up with the floor) */
  speed: 3.0,
  turnDegPerSec: 80,
  /** it walks only facing within this of its target */
  walkWithinDeg: 50,
  stopDist: 6,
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

/**
 * The players' skills, each on a number key (1 to 4: src/client/skills.ts), aimed with a circle on the floor (up to
 * `range` from the player, the circle `radius`): it lands `delayMs` after it is cast; the boss takes `damage` if its
 * feet are in the circle then (its centre within radius + BOSS_REACH), any heart amp in it `amp`, any of the horde in
 * it is taken out. Again after `cooldownMs`. A skill with `shieldMs` is not aimed: it puts a shield round the caster
 * for that long instead, which every hit but a fall leaves them unhurt by (and unpushed). Their index is their kind in
 * the messages.
 */
export type Skill = {
  name: string
  range: number
  radius: number
  delayMs: number
  damage: number
  amp: number
  cooldownMs: number
  shieldMs?: number
}
export const SKILLS: Skill[] = [
  /** the Shockwave: pink shockwaves bursting out where it lands, lightning round its middle */
  { name: 'SHOCKWAVE', range: 24, radius: 4, delayMs: 250, damage: 160, amp: 60, cooldownMs: 7000 },
  /** the Lightning: a thick bolt from the sky, dark smoke spreading over the floor */
  { name: 'LIGHTNING', range: 30, radius: 3, delayMs: 350, damage: 260, amp: 90, cooldownMs: 12000 },
  /** the Spikes: rings of green spikes shooting up out of the floor, one ring after another, racing outwards */
  { name: 'SPIKES', range: 24, radius: 3.5, delayMs: 200, damage: 110, amp: 45, cooldownMs: 9000 },
  /** the Shield: a blue bubble round the caster */
  { name: 'SHIELD', range: 0, radius: 0, delayMs: 0, damage: 0, amp: 0, cooldownMs: 20000, shieldMs: 4000 }
]
/** how far past a circle's edge the boss's centre may be and still be caught (its feet reach out this far) */
const BOSS_REACH = 2

/** Whether a skill landing at (x, z) catches the boss standing at `pose`. */
export function skillHitsBoss(skill: Skill, x: number, z: number, pose: BossPose) {
  return Math.hypot(x - pose.x, z - pose.z) <= skill.radius + BOSS_REACH
}

/** Headphones on: the shield, held up by three heart amps. */
export const SHIELD = {
  /** how long it holds before the amps burst on their own (the boss not dizzy then) */
  holdMs: 16000,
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

/** The horde: how many of its evil keycap trios (for one player, and more per other player), how fast they hop after
 * the nearest player, how close is a touch (health lost: a trio is about 3 m across), how much further than a
 * skill's circle they are caught, how far apart they keep, how long after the last horde is down the boss calls the
 * next, the server's sync rate. */
export const HORDE = {
  base: 16, perExtra: 6, speed: 3.4, touch: 1.8, skillReach: 1.2, apart: 3.4, againMs: 40000, syncMs: 200
}

/** how much more a skill takes off the boss while it is dizzy */
export const DIZZY_DAMAGE = 2

export const FIGHT_TIMING = {
  /** the party drops in (src/client/drop.ts: the flash, the fall, the landing, the boss's entrance), each player's
   * camera held on the boss at its end till everyone's way in has got there; then the last shot (behind the player)
   * for revealMs and the fight starts. Nobody waits longer than introMaxMs in: a way in takes about 10 s (measured in a
   * local preview), and the rest get 4 s more */
  introMaxMs: 14000,
  revealMs: 1600,
  victoryMs: 14000,
  /** the calm at the start of phases 2 and 3: no attacks, the panda only dances, the keyboard's light show
   * (src/client/floor.ts: 5 s) plays out and the sky turns (src/client/sky.ts); then the attacks start again (and in
   * phase 2 its headphones shield goes up) */
  switchMs: 5000
}

export const TEXT = {
  wake: ['DEFEAT MEGAPAW!', ''],
  p2: ['PHASE 2', ''],
  p3: ['PHASE 3', 'Finish it off!'],
  shield: ['HEADPHONES ON', 'Pop the three hearts!'],
  stagger: ['DIZZY!', 'It stopped - hit it now!'],
  burst: ['THE HEARTS BURST', 'Too slow - no dizzy this time'],
  horde: ['THE HORDE!', 'It is immune - take out every evil keycap!'],
  hordeDown: ['HORDE DOWN', 'It can be hurt again!'],
  victory: ['MEGAPAW IS DOWN!', 'The party saved the dance floor'],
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

/** The pose it starts each fight in. */
export function startPose(): BossPose {
  return { x: BOSS.x, z: BOSS.z, face: CHASE.startFace }
}
