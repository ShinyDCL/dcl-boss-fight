import { engine, Entity } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'

import { ARENA } from '../shared/layout'
import { CHASE, HP, SHIELD, SHOTS, TEXT, ampPositions, bossHpFor, startPose, traceShot } from '../shared/fight'
import { room } from '../shared/messages'
import { Amps, Boss, BossPose, Member, SYNC } from '../shared/schemas'

/**
 * The boss on the server: its health, its shield and the heart amps holding it up, what each shot hit, and its chase
 * (shared/fight.ts CHASE: who it stomps after, where it stands). The party (server.ts) decides when the fight starts
 * and ends; this keeps the boss's side of it.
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
/** health healed behind the shield, not yet whole */
let healCarry = 0
let shieldUpAt = 0
let shieldDownAt = 0

const log = (...a: unknown[]) => console.log('[SERVER]', ...a)

export type Ray = { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }

export function announce(text: string, sub = '', tone = 0) {
  void room.send('announce', { text, sub, tone })
}

export function initBoss() {
  bossEnt = engine.addEntity()
  Boss.create(bossEnt, { hp: bossHpFor(1), maxHp: bossHpFor(1), shielded: false, dizzyUntil: 0 })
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
  walking = false
  target = ''
  syncPose(0)
}

/**
 * The chase's tick: every so often a new player to stomp after, at random (`players`: the party's addresses), then
 * turn to them and stomp closer (`positionOf`: where the server sees a player, or null). Dizzy, it stands.
 */
export function tickChase(
  dt: number, now: number, players: string[], positionOf: (a: string) => { x: number; z: number } | null
) {
  const wasWalking = walking
  const lastTarget = target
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
  b.dizzyUntil = 0
  Amps.getMutable(ampsEnt).active = false
  healCarry = 0
  shieldUpAt = 0
  shieldDownAt = 0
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

function dizzy(now: number) {
  return Boss.get(bossEnt).dizzyUntil > now
}

/** Headphones on: the shield goes up, three amps appear round the floor (`say`: announce it). */
export function shieldUp(n: number, now: number, say = true) {
  const hp = SHIELD.ampHp + SHIELD.ampPerExtra * Math.max(0, n - 1)
  const a = Amps.getMutable(ampsEnt)
  a.active = true
  a.maxHp = hp
  a.hp = [hp, hp, hp]
  a.pts = ampPositions(Math.floor(Math.random() * 360))
  Boss.getMutable(bossEnt).shielded = true
  healCarry = 0
  shieldUpAt = now
  if (say) announce(TEXT.shield[0], TEXT.shield[1], 2)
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

/** Whether the shield is due again in phase 2 (it went down long enough ago). */
export function shieldDue(now: number) {
  return !shielded() && now - Math.max(shieldDownAt, shieldUpAt) > SHIELD.againMs
}

/** The shield's tick: the boss heals behind it; it falls when every amp is popped, or bursts after a while. */
export function tickShield(dt: number, now: number) {
  if (!shielded()) return
  const a = Amps.get(ampsEnt)
  if (a.hp.every((v) => v <= 0)) return shieldDown(now, true)
  if (now - shieldUpAt > SHIELD.holdMs) return shieldDown(now, false)
  const b = Boss.get(bossEnt)
  healCarry += b.maxHp * SHIELD.healPerSec * dt
  if (healCarry >= 1) {
    const add = Math.floor(healCarry)
    healCarry -= add
    const bm = Boss.getMutable(bossEnt)
    bm.hp = Math.min(bm.maxHp, bm.hp + add)
  }
}

/** Drop the shield without a word (the fight ended). */
export function clearShield() {
  Boss.getMutable(bossEnt).shielded = false
  Amps.getMutable(ampsEnt).active = false
}

/**
 * A shot from a member: what it hit (the server's own trace), the damage done, and the shot drawn for everyone
 * else (from `start`, the shooter's hand as the server sees it, else the camera). `exposed`: the heart takes the
 * higher multiplier (phase 3).
 */
export function shoot(
  member: Entity, from: string, ray: Ray, exposed: boolean, others: string[], now: number,
  start: { x: number; y: number; z: number } | null
) {
  const o = { x: ray.ox, y: ray.oy, z: ray.oz }
  const d = { x: ray.dx, y: ray.dy, z: ray.dz }
  const a = Amps.get(ampsEnt)
  const isDizzy = dizzy(now)
  const hit = traceShot(o, d, isDizzy, { active: a.active, hp: [...a.hp], pts: [...a.pts] }, pose)
  const t = hit ? hit.t : 60
  let dmg = 0
  let kind = 0
  if (hit && hit.kind === 'amp') {
    const am = Amps.getMutable(ampsEnt)
    const hp = [...am.hp]
    dmg = Math.min(hp[hit.index], SHOTS.amp)
    hp[hit.index] -= dmg
    am.hp = hp
    kind = 2
    if (hp[hit.index] <= 0) {
      const left = hp.filter((v) => v > 0).length
      announce('HEART AMP POPPED', left ? left + ' left' : 'The shield is down!', 3)
    }
  } else if (hit && shielded()) {
    kind = 3
  } else if (hit) {
    const heart = hit.kind === 'heart'
    const mult = heart ? (exposed || isDizzy ? SHOTS.exposedHeart : SHOTS.heart) : 1
    const aerial = ray.oy > ARENA.y + SHOTS.aerialY ? SHOTS.aerial : 1
    const b = Boss.getMutable(bossEnt)
    dmg = Math.min(b.hp, Math.round(SHOTS.damage * mult * aerial))
    b.hp -= dmg
    const m = Member.getMutableOrNull(member)
    if (m) m.damage += dmg
    kind = heart ? 1 : 0
  }
  const x1 = ray.ox + ray.dx * t
  const y1 = ray.oy + ray.dy * t
  const z1 = ray.oz + ray.dz * t
  if (hit) void room.send('bossHit', { dmg, kind, x: x1, y: y1, z: z1 }, { to: [from] })
  const s = start ?? { x: ray.ox, y: ray.oy, z: ray.oz }
  if (others.length) void room.send('bolt', { x0: s.x, y0: s.y, z0: s.z, x1, y1, z1, from }, { to: others })
}
