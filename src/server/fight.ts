import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { ARENA } from '../shared/layout'
import {
  CHASE, DIZZY_DAMAGE, HP, SHIELD, SKILLS, TEXT, ampPositions, bossHpFor, skillHitsBoss, startPose
} from '../shared/fight'
import { room } from '../shared/messages'
import { Amps, Boss, BossPose, Member, SYNC } from '../shared/schemas'
import { killInCircle } from './horde'

/**
 * The boss on the server: its health, its shield and the heart amps holding it up, what each skill hit (the horde's
 * keycaps too: server/horde.ts), and its chase (shared/fight.ts CHASE: who it stomps after, where it stands; it
 * stands still while it attacks: server/attacks.ts). The party (server.ts) decides when the fight starts and ends;
 * this keeps the boss's side of it.
 */

let bossEnt: Entity
let ampsEnt: Entity
let poseEnt: Entity
/** where it stands (the truth; synced every CHASE.syncMs), who it chases and when it picks again */
const pose = startPose()
let walking = false
let target = ''
let pickAt = 0
let syncedAt = 0
/** skills cast, not yet landed: which (SKILLS index), where, when they land, by whom (their member and address) */
type Cast = { kind: number; x: number; z: number; at: number; member: Entity; from: string }
let casts: Cast[] = []
let shieldUpAt = 0
let shieldDownAt = 0

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

export function announce(text: string, sub = '', tone = 0) {
  void room.send('announce', { text, sub, tone })
}

export function initBoss() {
  bossEnt = engine.addEntity()
  Boss.create(bossEnt, { hp: bossHpFor(1), maxHp: bossHpFor(1), shielded: false, immune: false, dizzyUntil: 0 })
  syncEntity(bossEnt, [Boss.componentId], SYNC.boss)
  ampsEnt = engine.addEntity()
  Amps.create(ampsEnt, { active: false, hp: [0, 0, 0], maxHp: 1, pts: [] })
  syncEntity(ampsEnt, [Amps.componentId], SYNC.amps)
  poseEnt = engine.addEntity()
  BossPose.create(poseEnt, { ...pose, walking: false, target: '' })
  syncEntity(poseEnt, [BossPose.componentId], SYNC.bossPose)
}

function syncPose(now: number) {
  syncedAt = now
  const p = BossPose.getMutable(poseEnt)
  p.x = pose.x
  p.z = pose.z
  p.face = pose.face
  p.walking = walking
  p.target = target
}

/** Back to the floor's centre, facing the party's landing spot, chasing nobody. */
function resetChase() {
  Object.assign(pose, startPose())
  walking = false
  target = ''
  pickAt = 0
  syncPose(0)
}

/** Stand still where it is (the fight ended), still facing the way it did. */
export function stopChase() {
  casts = []
  walking = false
  target = ''
  syncPose(0)
}

/** Where it stands and faces now. */
export function bossPose() {
  return pose
}

/** Put it at (x, z) facing `face` at once (the glitch: it is back at one of its copies). */
export function moveBoss(x: number, z: number, face: number) {
  pose.x = x
  pose.z = z
  pose.face = face
  syncPose(0)
}

/** Turn it to face `face` (degrees, 0 towards +z) at once (the slam: a paw towards its target). */
export function faceBoss(face: number) {
  pose.face = ((face % 360) + 360) % 360
  syncPose(0)
}

/**
 * The chase's tick: every so often a new player to stomp after, at random (`players`: the party's addresses still
 * in), then turn to them and stomp closer (`positionOf`: where the server sees a player, or null). Dizzy, or `still`
 * (attacking), it stands.
 */
export function tickChase(
  dt: number, now: number, players: string[], positionOf: (a: string) => { x: number; z: number } | null, still: boolean
) {
  const wasWalking = walking
  const lastTarget = target
  if (still) {
    walking = false
    if (walking !== wasWalking || now - syncedAt >= CHASE.syncMs * 5) syncPose(now)
    return
  }
  if (!players.includes(target) || now >= pickAt) {
    const others = players.filter((a) => a !== target)
    const from = others.length ? others : players
    target = from.length ? from[Math.floor(Math.random() * from.length)] : ''
    pickAt = now + CHASE.pickMinMs + Math.random() * (CHASE.pickMaxMs - CHASE.pickMinMs)
  }
  const at = target ? positionOf(target) : null
  walking = false
  if (at && !dizzy(now)) {
    const dx = at.x - pose.x
    const dz = at.z - pose.z
    const want = (Math.atan2(dx, dz) * 180) / Math.PI
    let turn = ((want - pose.face + 540) % 360) - 180
    const maxTurn = CHASE.turnDegPerSec * dt
    turn = Math.max(-maxTurn, Math.min(maxTurn, turn))
    pose.face = (pose.face + turn + 360) % 360
    const off = Math.abs(((want - pose.face + 540) % 360) - 180)
    if (Math.hypot(dx, dz) > CHASE.stopDist && off < CHASE.walkWithinDeg) {
      const f = (pose.face * Math.PI) / 180
      const step = CHASE.speed * dt
      const x0 = pose.x
      const z0 = pose.z
      pose.x = Math.max(ARENA.x - CHASE.bounds.x, Math.min(ARENA.x + CHASE.bounds.x, x0 + Math.sin(f) * step))
      pose.z = Math.max(ARENA.z - CHASE.bounds.z, Math.min(ARENA.z + CHASE.bounds.z, z0 + Math.cos(f) * step))
      // walking only while it gets somewhere (not pressed against the floor's edge)
      walking = Math.hypot(pose.x - x0, pose.z - z0) > step * 0.3
    }
  }
  if (walking !== wasWalking || target !== lastTarget || now - syncedAt >= CHASE.syncMs) syncPose(now)
}

/** A fresh boss for a party of n: full health, no shield. */
export function resetBoss(n: number) {
  const b = Boss.getMutable(bossEnt)
  b.maxHp = bossHpFor(n)
  b.hp = b.maxHp
  b.shielded = false
  b.immune = false
  b.dizzyUntil = 0
  Amps.getMutable(ampsEnt).active = false
  shieldUpAt = 0
  shieldDownAt = 0
  casts = []
  resetChase()
}

/** Someone joined mid-fight: the boss grows. */
export function bossGrows() {
  const add = Math.round(HP.bossPerExtra * HP.lateJoinShare)
  const b = Boss.getMutable(bossEnt)
  b.maxHp += add
  b.hp += add
}

export function bossShare() {
  const b = Boss.get(bossEnt)
  return b.hp / b.maxHp
}

export function bossDown() {
  return Boss.get(bossEnt).hp <= 0
}

export function shielded() {
  return Boss.get(bossEnt).shielded
}

export function dizzy(now: number) {
  return Boss.get(bossEnt).dizzyUntil > now
}

/** Immune while its horde is out. */
export function setImmune(on: boolean) {
  Boss.getMutable(bossEnt).immune = on
}

/** Headphones on: the shield goes up, three amps appear round the floor, announced. */
export function shieldUp(n: number, now: number) {
  const hp = SHIELD.ampHp + SHIELD.ampPerExtra * Math.max(0, n - 1)
  const a = Amps.getMutable(ampsEnt)
  a.active = true
  a.maxHp = hp
  a.hp = [hp, hp, hp]
  a.pts = ampPositions(Math.floor(Math.random() * 360))
  Boss.getMutable(bossEnt).shielded = true
  shieldUpAt = now
  announce(TEXT.shield[0], TEXT.shield[1], 2)
  log('shield up')
}

function shieldDown(now: number, popped: boolean) {
  const b = Boss.getMutable(bossEnt)
  b.shielded = false
  Amps.getMutable(ampsEnt).active = false
  shieldDownAt = now
  if (popped) {
    b.dizzyUntil = now + SHIELD.staggerMs
    announce(TEXT.stagger[0], TEXT.stagger[1], 3)
  } else announce(TEXT.burst[0], TEXT.burst[1], 4)
  log('shield down', popped ? '(popped)' : '(burst)')
}

/** The shield is next due at `at` (phase 2's first: once the phase's calm is over). */
export function shieldFrom(at: number) {
  shieldUpAt = shieldDownAt = at - SHIELD.againMs
}

/** Whether the shield is due again in phase 2 (it went down long enough ago). */
export function shieldDue(now: number) {
  return !shielded() && now - Math.max(shieldDownAt, shieldUpAt) > SHIELD.againMs
}

/** The shield's tick: it falls when every amp is popped (the boss dizzy), or bursts after a while (not dizzy). */
export function tickShield(now: number) {
  if (!shielded()) return
  const a = Amps.get(ampsEnt)
  if (a.hp.every((v) => v <= 0)) return shieldDown(now, true)
  if (now - shieldUpAt > SHIELD.holdMs) shieldDown(now, false)
}

/** The boss takes up to `amount` (no more than it has left), credited to the member; what it took. */
function hurtBoss(member: Entity, amount: number) {
  const b = Boss.getMutable(bossEnt)
  const dmg = Math.min(b.hp, amount)
  b.hp -= dmg
  const m = Member.getMutableOrNull(member)
  if (m) m.damage += dmg
  return dmg
}

/** A skill (its kind: SKILLS index) cast by a member at (x, z) (the server checked where and when): it lands after its
 * delay; everyone else draws it meanwhile. */
export function castSkill(kind: number, member: Entity, from: string, x: number, z: number, now: number, others: string[]) {
  casts.push({ kind, x, z, at: now + SKILLS[kind].delayMs, member, from })
  if (others.length) void room.send('skillCast', { kind, x, z, from }, { to: others })
}

/** Take up to `d` off heart amp i (in `hp`, a copy the caller writes back), announcing it popping; what it took. */
function hurtAmp(hp: number[], i: number, d: number) {
  const took = Math.min(hp[i], d)
  hp[i] -= took
  if (took > 0 && hp[i] <= 0) {
    const left = hp.filter((v) => v > 0).length
    announce('HEART AMP POPPED', left ? left + ' left' : 'The shield is down!', 3)
  }
  return took
}

/** The skills landing now: the boss (unless shielded or immune; double while dizzy), any heart amp and any of the
 * horde in the circle hurt; the caster told what. */
export function tickSkills(now: number) {
  const due = casts.filter((c) => c.at <= now)
  if (!due.length) return
  casts = casts.filter((c) => c.at > now)
  for (const c of due) {
    const skill = SKILLS[c.kind]
    let dmg = 0
    let hit = 0
    const a = Amps.get(ampsEnt)
    if (a.active) {
      const hp = [...a.hp]
      for (let i = 0; i < 3; i++) {
        if (hp[i] <= 0 || Math.hypot(a.pts[i * 2] - c.x, a.pts[i * 2 + 1] - c.z) > skill.radius + SHIELD.ampRadius) continue
        dmg += hurtAmp(hp, i, skill.amp)
      }
      Amps.getMutable(ampsEnt).hp = hp
    }
    const kills = killInCircle(c.x, c.z, skill.radius)
    if (skillHitsBoss(skill, c.x, c.z, pose)) {
      const b = Boss.get(bossEnt)
      if (b.shielded || b.immune) hit = 2
      else {
        hit = 1
        dmg += hurtBoss(c.member, skill.damage * (dizzy(now) ? DIZZY_DAMAGE : 1))
      }
    }
    void room.send('skillLand', { kind: c.kind, x: c.x, z: c.z, hit, dmg, kills }, { to: [c.from] })
  }
}

/** Drop the shield without a word (the fight ended). */
export function clearShield() {
  Boss.getMutable(bossEnt).shielded = false
  Boss.getMutable(bossEnt).immune = false
  Amps.getMutable(ampsEnt).active = false
}
