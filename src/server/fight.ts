import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { PUSH } from '../shared/attacks'
import { ARENA } from '../shared/layout'
import {
  CHASE, SHIELD, SKILLS, TEXT, heartPositions, bossHpFor, skillHitsBoss, startPose
} from '../shared/fight'
import { room } from '../shared/messages'
import { BossHearts, Boss, BossPose, Member, RAIDS, SYNC, raidSync } from '../shared/schemas'
import { killInCircle } from './horde'

/**
 * The boss on the server: its health, its shield and the hearts holding it up, what each skill hit (the horde's
 * keycaps too: server/horde.ts), and its chase (shared/fight.ts CHASE: who it stomps after, where it stands; it
 * stands still while it attacks: server/attacks.ts). The party (server.ts) decides when the fight starts and ends;
 * this keeps the boss's side of it. One of each per raid: every call is about the raid server.ts is running
 * (useFight).
 */

/** skills cast, not yet landed: which (SKILLS index), where, when they land, by whom (their member and address) */
type Cast = { kind: number; x: number; z: number; at: number; member: Entity; from: string }
/** each raid's boss, and the one being run now (src/server/server.ts useRaid) */
type St = {
  raid: number
  bossEnt: Entity
  heartsEnt: Entity
  poseEnt: Entity
  /** where it stands (the truth; synced every CHASE.syncMs), who it chases and when it picks again */
  pose: ReturnType<typeof startPose>
  walking: boolean
  target: string
  pickAt: number
  syncedAt: number
  casts: Cast[]
  /** when its one shield goes up (phase 2's: once its calm is over; never again after) */
  shieldAt: number
}
const all: St[] = []
let s: St

export function useFight(r: number) {
  s = all[r]
}

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

/** A line for the middle of every screen in the raid. */
export function announce(text: string, sub = '', tone = 0) {
  const to: string[] = []
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.raid === s.raid) to.push(m.address)
  if (to.length) void room.send('announce', { text, sub, tone }, { to })
}

export function initBoss() {
  for (let raid = 0; raid < RAIDS; raid++) {
    const bossEnt = engine.addEntity()
    Boss.create(bossEnt, {
      raid, hp: bossHpFor(1), maxHp: bossHpFor(1), shielded: false, immune: false, pushAt: 0, pushX: 0, pushZ: 0
    })
    syncEntity(bossEnt, [Boss.componentId], raidSync(SYNC.boss, raid))
    const heartsEnt = engine.addEntity()
    BossHearts.create(heartsEnt, { raid, active: false, hp: [0, 0, 0], maxHp: 1, pts: [] })
    syncEntity(heartsEnt, [BossHearts.componentId], raidSync(SYNC.bossHearts, raid))
    const pose = startPose()
    const poseEnt = engine.addEntity()
    BossPose.create(poseEnt, { raid, ...pose, walking: false, target: '' })
    syncEntity(poseEnt, [BossPose.componentId], raidSync(SYNC.bossPose, raid))
    all.push({
      raid, bossEnt, heartsEnt, poseEnt, pose, walking: false, target: '', pickAt: 0, syncedAt: 0, casts: [],
      shieldAt: Infinity
    })
  }
}

function syncPose(now: number) {
  s.syncedAt = now
  const p = BossPose.getMutable(s.poseEnt)
  p.x = s.pose.x
  p.z = s.pose.z
  p.face = s.pose.face
  p.walking = s.walking
  p.target = s.target
}

/** Back to the floor's centre, facing the party's landing spot, chasing nobody. */
function resetChase() {
  Object.assign(s.pose, startPose())
  s.walking = false
  s.target = ''
  s.pickAt = 0
  syncPose(0)
}

/** Stand still where it is (the fight ended), still facing the way it did. */
export function stopChase() {
  s.casts = []
  s.walking = false
  s.target = ''
  syncPose(0)
}

/** Where it stands and faces now. */
export function bossPose() {
  return s.pose
}

/** Put it at (x, z) facing `face` at once (the glitch: it is back at one of its copies). */
export function moveBoss(x: number, z: number, face: number) {
  s.pose.x = x
  s.pose.z = z
  s.pose.face = face
  syncPose(0)
}

/** Turn it to face `face` (degrees, 0 towards +z) at once (the slam: a paw towards its target). */
export function faceBoss(face: number) {
  s.pose.face = ((face % 360) + 360) % 360
  syncPose(0)
}

/**
 * The chase's tick: every so often a new player to stomp after, at random (`players`: the party's addresses still
 * in), then turn to them and stomp closer (`positionOf`: where the server sees a player, or null). `still`
 * (the calm at a new phase's start, and any attack but those it walks through: shared/attacks.ts WALKS), it stands.
 */
export function tickChase(
  dt: number, now: number, players: string[], positionOf: (a: string) => { x: number; z: number } | null, still: boolean
) {
  const wasWalking = s.walking
  const lastTarget = s.target
  if (still) {
    s.walking = false
    if (s.walking !== wasWalking || now - s.syncedAt >= CHASE.syncMs * 5) syncPose(now)
    return
  }
  if (!players.includes(s.target) || now >= s.pickAt) {
    const others = players.filter((a) => a !== s.target)
    const from = others.length ? others : players
    s.target = from.length ? from[Math.floor(Math.random() * from.length)] : ''
    s.pickAt = now + CHASE.pickMinMs + Math.random() * (CHASE.pickMaxMs - CHASE.pickMinMs)
  }
  const at = s.target ? positionOf(s.target) : null
  s.walking = false
  if (at) {
    const dx = at.x - s.pose.x
    const dz = at.z - s.pose.z
    const want = (Math.atan2(dx, dz) * 180) / Math.PI
    let turn = ((want - s.pose.face + 540) % 360) - 180
    const maxTurn = CHASE.turnDegPerSec * dt
    turn = Math.max(-maxTurn, Math.min(maxTurn, turn))
    s.pose.face = (s.pose.face + turn + 360) % 360
    const off = Math.abs(((want - s.pose.face + 540) % 360) - 180)
    if (Math.hypot(dx, dz) > CHASE.stopDist && off < CHASE.walkWithinDeg) {
      const f = (s.pose.face * Math.PI) / 180
      const step = CHASE.speed * dt
      const x0 = s.pose.x
      const z0 = s.pose.z
      s.pose.x = Math.max(ARENA.x - CHASE.bounds.x, Math.min(ARENA.x + CHASE.bounds.x, x0 + Math.sin(f) * step))
      s.pose.z = Math.max(ARENA.z - CHASE.bounds.z, Math.min(ARENA.z + CHASE.bounds.z, z0 + Math.cos(f) * step))
      // walking only while it gets somewhere (not pressed against the floor's edge)
      s.walking = Math.hypot(s.pose.x - x0, s.pose.z - z0) > step * 0.3
    }
  }
  if (s.walking !== wasWalking || s.target !== lastTarget || now - s.syncedAt >= CHASE.syncMs) syncPose(now)
}

/** A fresh boss for a party of n: full health, no shield. */
export function resetBoss(n: number) {
  const b = Boss.getMutable(s.bossEnt)
  b.maxHp = bossHpFor(n)
  b.hp = b.maxHp
  b.shielded = false
  b.immune = false
  b.pushAt = 0
  BossHearts.getMutable(s.heartsEnt).active = false
  s.shieldAt = Infinity
  s.casts = []
  resetChase()
}

/** A player at p (unknown: null) says its push (shared/attacks.ts PUSH) threw them: whether they were near enough,
 * give or take the lag; if so it bursts where it stands, for everyone to see. */
export function pushOn(now: number, p: { x: number; z: number } | null) {
  const at = s.pose
  if (p && Math.hypot(p.x - at.x, p.z - at.z) > PUSH.near + 4) return false
  const b = Boss.getMutable(s.bossEnt)
  b.pushAt = now
  b.pushX = at.x
  b.pushZ = at.z
  return true
}

export function bossShare() {
  const b = Boss.get(s.bossEnt)
  return b.hp / b.maxHp
}

export function bossDown() {
  return Boss.get(s.bossEnt).hp <= 0
}

export function shielded() {
  return Boss.get(s.bossEnt).shielded
}

/** Immune while its horde is out. */
export function setImmune(on: boolean) {
  Boss.getMutable(s.bossEnt).immune = on
}

/** Headphones on: the shield goes up, three hearts appear round the floor, announced. */
export function shieldUp(n: number) {
  const hp = SHIELD.heartHp + SHIELD.heartPerExtra * Math.max(0, n - 1)
  const a = BossHearts.getMutable(s.heartsEnt)
  a.active = true
  a.maxHp = hp
  a.hp = [hp, hp, hp]
  a.pts = heartPositions(Math.floor(Math.random() * 360))
  Boss.getMutable(s.bossEnt).shielded = true
  // (never again this fight)
  s.shieldAt = Infinity
  announce(TEXT.shield[0], TEXT.shield[1], 2)
  log('shield up')
}

function shieldDown() {
  Boss.getMutable(s.bossEnt).shielded = false
  BossHearts.getMutable(s.heartsEnt).active = false
  log('shield down')
}

/** The shield is due at `at` (phase 2's: once the phase's calm is over). */
export function shieldFrom(at: number) {
  s.shieldAt = at
}

/** Whether the shield is due (once a fight: never again once it has gone up). */
export function shieldDue(now: number) {
  return !shielded() && now >= s.shieldAt
}

/** The shield's tick: it falls once every heart is popped (announced as the last one pops), never on its own. */
export function tickShield() {
  if (shielded() && BossHearts.get(s.heartsEnt).hp.every((v) => v <= 0)) shieldDown()
}

/** The boss takes up to `amount` (no more than it has left), credited to the member; what it took. */
function hurtBoss(member: Entity, amount: number) {
  const b = Boss.getMutable(s.bossEnt)
  const dmg = Math.min(b.hp, amount)
  b.hp -= dmg
  const m = Member.getMutableOrNull(member)
  if (m) m.damage += dmg
  return dmg
}

/** A skill (its kind: SKILLS index) cast by a member at (x, z) (the server checked where and when): it lands after its
 * delay; everyone else draws it meanwhile. */
export function castSkill(kind: number, member: Entity, from: string, x: number, z: number, now: number, others: string[]) {
  s.casts.push({ kind, x, z, at: now + SKILLS[kind].delayMs, member, from })
  if (others.length) void room.send('skillCast', { kind, x, z, from }, { to: others })
}

/** Take up to `d` off heart i (in `hp`, a copy the caller writes back), announcing it when the last one is
 * destroyed; what it took. */
function hurtHeart(hp: number[], i: number, d: number) {
  const took = Math.min(hp[i], d)
  hp[i] -= took
  if (took > 0 && hp[i] <= 0 && hp.every((v) => v <= 0)) announce(TEXT.heartsDown[0], TEXT.heartsDown[1], 3)
  return took
}

/** The skills landing now: the boss (unless shielded or immune), any heart and any of the
 * horde in the circle hurt; the caster told what. */
export function tickSkills(now: number) {
  const due = s.casts.filter((c) => c.at <= now)
  if (!due.length) return
  s.casts = s.casts.filter((c) => c.at > now)
  for (const c of due) {
    const skill = SKILLS[c.kind]
    let dmg = 0
    let hit = 0
    const a = BossHearts.get(s.heartsEnt)
    if (a.active) {
      const hp = [...a.hp]
      for (let i = 0; i < 3; i++) {
        if (hp[i] <= 0 || Math.hypot(a.pts[i * 2] - c.x, a.pts[i * 2 + 1] - c.z) > skill.radius + SHIELD.heartRadius) continue
        dmg += hurtHeart(hp, i, skill.heart)
      }
      BossHearts.getMutable(s.heartsEnt).hp = hp
    }
    const kills = killInCircle(c.x, c.z, skill.radius)
    if (skillHitsBoss(skill, c.x, c.z, s.pose)) {
      const b = Boss.get(s.bossEnt)
      if (b.shielded || b.immune) hit = 2
      else {
        hit = 1
        dmg += hurtBoss(c.member, skill.damage)
      }
    }
    void room.send('skillLand', { kind: c.kind, x: c.x, z: c.z, hit, dmg, kills }, { to: [c.from] })
  }
}

/** Drop the shield without a word (the fight ended). */
export function clearShield() {
  Boss.getMutable(s.bossEnt).shielded = false
  Boss.getMutable(s.bossEnt).immune = false
  BossHearts.getMutable(s.heartsEnt).active = false
}
