// The real server (src/server/server.ts) on a fake clock, with fake players doing what the client does: joining from
// the launch pad, saying where they are, saying when an attack hit them (shared hitAt, as src/client/player/health.ts),
// falling through the collapse, casting skills at the boss, its hearts and its horde. Rules checked every tick; the
// leaderboards after: a winning party's rows by its damage, then by who joined first.
import '../mocks/clock'
import { advance, now } from '../mocks/clock'
import { engine, Entity, PlayerIdentityData, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { deliver, sent } from '../mocks/network'
import { ctl, store } from '../mocks/storage'
import {
  ATK, Atk, Attack, FLOOR, HP, attackLength, bomb, bombCount, discoBalls, discoLandings, glitterStrikes,
  glitterWarnAt, hitAt, pushHit, tileAt, tileState
} from '@src/shared/attacks'
import { CHASE, FIGHT_TIMING, HORDE, SKILLS } from '@src/shared/fight'
import { ARENA, LAUNCH_PAD } from '@src/shared/layout'
import {
  BOARD_ROWS, Boss, BossAttack, BossHearts, BossPose, Horde, Leaderboards, Member, Party, Phase, RAIDS, SKY, TIMING, Tornadoes,
  isCombat
} from '@src/shared/schemas'
import { TORNADO } from '@src/shared/tornado'
import { startServer } from '@src/server/server'

const TICK = 33
let fails = 0
const fail = (...a: unknown[]) => {
  fails++
  if (fails <= 30) console.log(`  FAIL @${((now - T0) / 1000).toFixed(1)}s`, ...a)
}
const ok = (c: boolean, ...a: unknown[]) => c || fail(...a)
const T0 = now

type P = {
  address: string; e: Entity; pos: Vector3; dir: number; hereAt: number; hurtAt: number; cast: number[]
  readyAt: number; inArena: boolean; out: boolean; noTransform: boolean
  /** how often seen knocked out */
  outs: number
  /** standing about: casts nothing */
  idle?: boolean
}
const players: P[] = []
let serverSeesNoOne = false

function addPlayer(i: number): P {
  const address = '0x' + (i + 1).toString(16).padStart(40, '0')
  const e = engine.addEntity()
  if (!serverSeesNoOne) PlayerIdentityData.create(e, { address, isGuest: false })
  const pos = Vector3.create(LAUNCH_PAD.x + (i % 3) - 1, LAUNCH_PAD.top, LAUNCH_PAD.z + Math.floor(i / 3) - 1)
  if (!serverSeesNoOne) Transform.create(e, { position: pos })
  const p: P = { address, e, pos, dir: Math.random() * 6.28, hereAt: 0, hurtAt: 0, cast: SKILLS.map(() => 0), readyAt: 0,
    inArena: false, out: false, noTransform: serverSeesNoOne, outs: 0 }
  players.push(p)
  return p
}
function moveTo(p: P, x: number, y: number, z: number) {
  p.pos = Vector3.create(x, y, z)
  if (!p.noTransform) Transform.getMutable(p.e).position = p.pos
}
const member = (p: P) => {
  for (const [, m] of engine.getEntitiesWith(Member)) if (m.address === p.address) return m
  return null
}
const ofRaid = <T extends { raid: number }>(all: Iterable<[unknown, T]>, r: number) => {
  for (const [, v] of all) if (v.raid === r) return v
  return null
}

// --- what was seen ----------------------------------------------------------------------------------------------------
type Seen = {
  phases: Phase[]; lastHp: number; wasGuarded: boolean; attacks: Atk[]; lastAttackId: number; lastKind: number; hits: number; falls: number;
  outs: number; hordes: number; tornadoes: number; victoryAt: number; fightAt: number; skillLands: number
}
const seen: Seen[] = []
for (let r = 0; r < RAIDS; r++) {
  seen.push({ phases: [Phase.IDLE], lastHp: -1, wasGuarded: false, attacks: [], lastAttackId: 0, lastKind: 0, hits: 0, falls: 0, outs: 0,
    hordes: 0, tornadoes: 0, victoryAt: 0, fightAt: 0, skillLands: 0 })
}
/** every win seen: the fight's time (by the server's clock) and who was in it */
/** each win: its time, and its players (address, damage at the win, when they joined: their place in `players`) */
const wins: { ms: number; who: string[]; dmg: Map<string, number> }[] = []
/** every countdown's length (ms) as it started */
const countdowns: number[] = []
/** each countdown's sky colours (Party.skies) */
const skies: string[] = []
const NEXT: Record<number, Phase[]> = {
  [Phase.IDLE]: [Phase.COUNTDOWN], [Phase.COUNTDOWN]: [Phase.IDLE, Phase.INTRO], [Phase.INTRO]: [Phase.P1, Phase.IDLE],
  [Phase.P1]: [Phase.P2, Phase.VICTORY, Phase.TIMEUP, Phase.IDLE], [Phase.P2]: [Phase.P3, Phase.VICTORY, Phase.TIMEUP, Phase.IDLE],
  [Phase.P3]: [Phase.VICTORY, Phase.TIMEUP, Phase.IDLE], [Phase.VICTORY]: [Phase.IDLE], [Phase.TIMEUP]: [Phase.IDLE]
}

/** The rules, every tick, for every raid. */
function check() {
  for (let r = 0; r < RAIDS; r++) {
    const s = seen[r]
    const party = ofRaid(engine.getEntitiesWith(Party), r)!
    const ph = party.phase
    const last = s.phases[s.phases.length - 1]
    if (ph !== last) {
      ok(NEXT[last].includes(ph), 'raid', r, 'phase', Phase[last], '->', Phase[ph])
      s.phases.push(ph)
      if (ph === Phase.COUNTDOWN) {
        const sk = [...party.skies]
        skies.push(sk.join('/'))
        ok(sk.length === SKY.phases && new Set(sk).size === sk.length && sk.every((h) => Number.isInteger(h) && h >= 0 && h < SKY.hues),
          'raid', r, 'sky colours', sk)
        const inRaid = new Set<string>()
        for (const [, m] of engine.getEntitiesWith(Member)) inRaid.add(m.address.toLowerCase())
        let lobby = 0
        for (const [, id] of engine.getEntitiesWith(PlayerIdentityData)) if (!inRaid.has(id.address.toLowerCase())) lobby++
        const want = Math.min(TIMING.countdownMaxMs, TIMING.countdownMs + TIMING.countdownPerLobbyMs * lobby)
        const got = party.endsAt - party.phaseStartedAt
        countdowns.push(got)
        ok(got === want, 'raid', r, 'countdown', got, 'ms, want', want, 'with', lobby, 'in the lobby')
      }
      if (ph === Phase.P1) {
        s.fightAt = now
        s.lastHp = -1
        s.lastKind = 0
      }
      if (ph === Phase.VICTORY) {
        s.victoryAt = now
        const who: string[] = []
        const dmg = new Map<string, number>()
        for (const [, m] of engine.getEntitiesWith(Member)) {
          if (m.raid !== r) continue
          who.push(m.address)
          dmg.set(m.address, m.damage)
        }
        wins.push({ ms: now - party.fightStartedAt, who, dmg })
      }
    }
    const boss = ofRaid(engine.getEntitiesWith(Boss), r)!
    const pose = ofRaid(engine.getEntitiesWith(BossPose), r)!
    const atk = ofRaid(engine.getEntitiesWith(BossAttack), r)!
    const horde = ofRaid(engine.getEntitiesWith(Horde), r)!
    const tor = ofRaid(engine.getEntitiesWith(Tornadoes), r)!
    const hearts = ofRaid(engine.getEntitiesWith(BossHearts), r)!
    if (isCombat(ph)) {
      ok(boss.hp >= 0 && boss.hp <= boss.maxHp, 'raid', r, 'boss hp', boss.hp, 'of', boss.maxHp)
      if (s.lastHp >= 0) {
        ok(boss.hp <= s.lastHp, 'raid', r, 'boss healed mid-fight', s.lastHp, '->', boss.hp)
        // (guarded since the last tick: a skill landing in the tick the shield or the horde comes still counts)
        if (s.wasGuarded && (boss.shielded || boss.immune)) ok(boss.hp === s.lastHp, 'raid', r, 'boss hurt while shielded or immune')
      }
      s.lastHp = boss.hp
      s.wasGuarded = boss.shielded || boss.immune
      ok(Math.abs(pose.x - ARENA.x) <= CHASE.bounds.x + 1e-6 && Math.abs(pose.z - ARENA.z) <= CHASE.bounds.z + 1e-6,
        'raid', r, 'boss out of bounds', pose.x, pose.z)
      ok(!(boss.shielded && boss.immune), 'raid', r, 'shield and horde at once')
      if (hearts.active) ok(ph === Phase.P2, 'raid', r, 'hearts up in', Phase[ph])
      if (horde.active) ok(ph === Phase.P3 && boss.immune, 'raid', r, 'horde out but boss not immune / not phase 3')
    }
    // (at the fight's end they sink back over TORNADO.fade)
    if (tor.n > 0 && tor.until > now) {
      ok(ph === Phase.P2 || ph === Phase.P3 || tor.until - now <= TORNADO.fade, 'raid', r, 'tornadoes in', Phase[ph])
    }
    // the attack
    if (atk.kind && atk.id !== s.lastAttackId) {
      s.lastAttackId = atk.id
      ok(atk.kind !== s.lastKind, 'raid', r, 'the same attack twice running:', Atk[atk.kind])
      s.lastKind = atk.kind
      s.attacks.push(atk.kind)
      ok(isCombat(ph), 'raid', r, 'an attack outside the fight')
      ok(!horde.active, 'raid', r, 'an attack started with the horde out')
      if (atk.kind === Atk.GLITCH) ok(!boss.shielded, 'raid', r, 'a glitch while shielded')
      if (!TORNADO.with.includes(atk.kind)) {
        ok(!(tor.n > 0 && tor.until > now), 'raid', r, Atk[atk.kind], 'started with tornadoes still up')
      }
    }
    if (atk.kind) {
      const a: Attack = { id: atk.id, kind: atk.kind, at: atk.at, seed: atk.seed, n: atk.n, pts: [...atk.pts] }
      ok(a.pts.every(Number.isFinite), 'raid', r, 'attack points not finite')
      checkCircles(r, a)
    }
    // the members
    for (const [, m] of engine.getEntitiesWith(Member)) {
      if (m.raid !== r) continue
      ok(m.hp >= 0 && m.hp <= HP.max, 'member hp', m.hp)
      ok(!isNaN(m.damage) && m.damage >= 0, 'member damage', m.damage)
    }
    if (tor.n > 0 && tor.at === now - TICK) s.tornadoes++
  }
}

/** The disco's, the bomb's and the glitter's circles: none overlapping another showing at the same time. */
const checked = new Set<string>()
function checkCircles(r: number, a: Attack) {
  const key = a.id + ':' + a.pts.length
  if (checked.has(key)) return
  checked.add(key)
  type C = { x: number; z: number; from: number; to: number; rad: number; ball: number }
  const cs: C[] = []
  if (a.kind === Atk.DISCO) {
    const D = ATK.disco
    for (let k = 0; k < discoBalls(a); k++) {
      for (const l of discoLandings(a, k)) cs.push({ x: l.x, z: l.z, from: l.t - D.warn, to: l.t + D.hit + 80, rad: D.radius, ball: k })
    }
  } else if (a.kind === Atk.BOMB) {
    const B = ATK.bomb
    for (let k = 0; k < bombCount(a); k++) {
      const b = bomb(a, k)
      cs.push({ x: b.x, z: b.z, from: b.thrown, to: b.blows + B.hit + 80, rad: B.radius, ball: k })
    }
  } else if (a.kind === Atk.GLITTER) {
    const G = ATK.glitter
    const perWave = new Map<number, number>()
    for (const s of glitterStrikes(a)) perWave.set(s.wave, (perWave.get(s.wave) ?? 0) + 1)
    for (const [w, n] of perWave) ok(n <= G.strikes, 'raid', r, 'glitter wave', w, 'has', n, 'strikes, more than', G.strikes)
    for (const s of glitterStrikes(a)) {
      const burst = glitterWarnAt(s.wave) + G.warn
      cs.push({ x: s.x, z: s.z, from: burst - G.warn, to: burst + G.hit + 120, rad: G.radius, ball: -1 })
    }
  } else return
  const apart = a.kind === Atk.DISCO ? ATK.disco.apart : a.kind === Atk.BOMB ? ATK.bomb.apart : ATK.glitter.apart
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      const p = cs[i]
      const q = cs[j]
      if (p.to <= q.from || q.to <= p.from) continue
      const d = Math.hypot(p.x - q.x, p.z - q.z)
      if (d < 2 * p.rad + apart - 0.05) {
        ok(false, 'raid', r, Atk[a.kind], 'circles overlap while both show:', d.toFixed(2), 'm apart')
        return
      }
    }
  }
}

/** how many times a knocked-out player tried a skill (it must be refused) */
let outCasts = 0

// --- the fake clients -------------------------------------------------------------------------------------------------
function client(p: P, hasHere = true) {
  const m = member(p)
  if (!m) return
  const party = ofRaid(engine.getEntitiesWith(Party), m.raid)!
  const ph = party.phase
  // in the arena once the party is there
  if (!p.inArena && ph >= Phase.INTRO && ph <= Phase.VICTORY) {
    p.inArena = true
    moveTo(p, ARENA.x + (Math.random() - 0.5) * 20, ARENA.y, ARENA.z - 20)
    p.readyAt = now + 2000 + Math.random() * 4000
  }
  if (hasHere && now - p.hereAt >= 250) {
    p.hereAt = now
    deliver('here', { x: p.pos.x, y: p.pos.y, z: p.pos.z }, p.address)
  }
  if (ph === Phase.INTRO && p.readyAt && now >= p.readyAt) {
    p.readyAt = 0
    deliver('ready', {}, p.address)
  }
  if (!isCombat(ph)) return
  // out: on the respawn cloud till the server lets them back
  const isOut = m.outUntil > now
  if (isOut) {
    if (!p.out) {
      p.out = true
      seen[m.raid].outs++
      p.outs++
      // (a client that casts anyway while out, an aimed skill off its cooldown: refused, nobody told of it; with
      // others in the raid, who would be told of a cast)
      const k = [0, 1, 2].find((k) => now - p.cast[k] >= SKILLS[k].cooldownMs + 50)
      const others = [...engine.getEntitiesWith(Member)].filter(([, o]) => o.raid === m.raid && o.address !== m.address).length
      if (k !== undefined && others > 0) {
        const before = sent.length
        const pose = ofRaid(engine.getEntitiesWith(BossPose), m.raid)!
        deliver('skill', { kind: k, x: pose.x, z: pose.z }, p.address)
        ok(!sent.slice(before).some((s) => s.name === 'skillCast'), 'a skill from a knocked-out player was cast', p.address)
        outCasts++
      }
    }
    return
  }
  if (p.out) {
    p.out = false
    moveTo(p, ARENA.x + (Math.random() - 0.5) * 30, ARENA.y, ARENA.z - 20)
  }
  // walk about the floor
  p.dir += (Math.random() - 0.5) * 0.6
  let x = p.pos.x + Math.sin(p.dir) * 5 * (TICK / 1000)
  let z = p.pos.z + Math.cos(p.dir) * 5 * (TICK / 1000)
  if (Math.abs(x - ARENA.x) > FLOOR.hx - 1 || Math.abs(z - ARENA.z) > FLOOR.hz - 1) {
    p.dir += Math.PI
    x = p.pos.x
    z = p.pos.z
  }
  moveTo(p, x, ARENA.y, z)
  const atk = ofRaid(engine.getEntitiesWith(BossAttack), m.raid)!
  const pose = ofRaid(engine.getEntitiesWith(BossPose), m.raid)!
  // hurt (as the client: not again for HP.safeMs)
  if (now - p.hurtAt >= HP.safeMs && m.shieldUntil <= now) {
    let src = -1
    let id = 0
    if (atk.kind) {
      const a: Attack = { id: atk.id, kind: atk.kind, at: atk.at, seed: atk.seed, n: atk.n, pts: [...atk.pts] }
      const t = now - a.at
      if (t <= attackLength(a) + 500) {
        if (hitAt(a, t, p.pos)) {
          src = 0
          id = a.id
        }
        const tile = tileAt(p.pos.x, p.pos.z)
        if (a.kind === Atk.COLLAPSE && tile && tileState(a, tile.c, tile.r, t) === 'down') {
          src = 1
          seen[m.raid].falls++
        }
      }
    }
    if (src < 0 && atk.kind !== Atk.GLITCH && pushHit(pose, p.pos)) src = 3
    const horde = ofRaid(engine.getEntitiesWith(Horde), m.raid)!
    if (src < 0 && horde.active) {
      for (let i = 0; i < horde.xs.length; i++) {
        if (horde.alive[i] && Math.hypot(horde.xs[i] - p.pos.x, horde.zs[i] - p.pos.z) < HORDE.touch) {
          src = 2
          id = i
          break
        }
      }
    }
    if (src >= 0) {
      p.hurtAt = now
      seen[m.raid].hits++
      deliver('hurt', { src, id }, p.address)
    }
  }
  // skills: at a heart, else the nearest of the horde, else the boss (now and then the Shield)
  if (p.idle) return
  const hearts = ofRaid(engine.getEntitiesWith(BossHearts), m.raid)!
  const horde = ofRaid(engine.getEntitiesWith(Horde), m.raid)!
  for (let k = 0; k < SKILLS.length; k++) {
    const sk = SKILLS[k]
    if (now - p.cast[k] < sk.cooldownMs + 50) continue
    if (sk.shieldMs) {
      if (Math.random() < 0.002) {
        p.cast[k] = now
        deliver('skill', { kind: k, x: p.pos.x, z: p.pos.z }, p.address)
      }
      continue
    }
    let tx = pose.x
    let tz = pose.z
    if (hearts.active) {
      const i = hearts.hp.findIndex((v) => v > 0)
      if (i >= 0) {
        tx = hearts.pts[i * 2]
        tz = hearts.pts[i * 2 + 1]
      }
    } else if (horde.active) {
      let best = 1e9
      for (let i = 0; i < horde.xs.length; i++) {
        const d = Math.hypot(horde.xs[i] - p.pos.x, horde.zs[i] - p.pos.z)
        if (horde.alive[i] && d < best) {
          best = d
          tx = horde.xs[i]
          tz = horde.zs[i]
        }
      }
    }
    // (in range: walk towards it if not)
    const d = Math.hypot(tx - p.pos.x, tz - p.pos.z)
    if (d > sk.range - 1) {
      p.dir = Math.atan2(tx - p.pos.x, tz - p.pos.z)
      continue
    }
    p.cast[k] = now
    deliver('skill', { kind: k, x: tx, z: tz }, p.address)
  }
}

async function tick(hasHere = true) {
  advance(TICK)
  for (const p of players) client(p, hasHere)
  await engine.update(TICK / 1000)
  check()
}

async function runUntil(cond: () => boolean, maxMs: number, label: string, hasHere = true) {
  const until = now + maxMs
  while (!cond()) {
    if (now > until) {
      fail('timed out:', label)
      return false
    }
    await tick(hasHere)
  }
  return true
}

function joinAll(ps: P[]) {
  for (const p of ps) {
    moveTo(p, LAUNCH_PAD.x + (Math.random() - 0.5) * 3, LAUNCH_PAD.top, LAUNCH_PAD.z + (Math.random() - 0.5) * 3)
    p.inArena = false
    deliver('join', {}, p.address)
  }
}
const phaseOf = (r: number) => ofRaid(engine.getEntitiesWith(Party), r)!.phase
const raidOf = (p: P) => member(p)?.raid ?? -1

function report(r: number, label: string) {
  const s = seen[r]
  const counts: Record<string, number> = {}
  for (const k of s.attacks) counts[Atk[k]] = (counts[Atk[k]] ?? 0) + 1
  const fight = s.victoryAt ? ((s.victoryAt - s.fightAt) / 1000).toFixed(0) + ' s' : 'not won'
  console.log(`  ${label}: phases ${s.phases.map((p) => Phase[p]).join(' > ')}`)
  console.log(`    fight ${fight}; attacks ${s.attacks.length} ${JSON.stringify(counts)}; hits ${s.hits}, falls ${s.falls}, knockouts ${s.outs}`)
}

// --- the scenarios ----------------------------------------------------------------------------------------------------
async function main() {
  serverSeesNoOne = process.env.NO_POSITIONS === '1'
  // (the real limit: the scene may have a shorter one in for a test)
  FIGHT_TIMING.maxMs = 10 * 60 * 1000
  startServer()
  await tick()

  console.log(serverSeesNoOne ? 'server sees no players of its own (only their reports):' : 'server sees players itself:')

  // 1. four players: the whole fight, back to the lobby
  const team = [0, 1, 2, 3].map(addPlayer)
  joinAll(team)
  await tick()
  ok(team.every((p) => raidOf(p) === 0), 'the team is not all in raid 0', team.map(raidOf))
  await runUntil(() => phaseOf(0) === Phase.P1, 40000, 'raid 0 to the fight')
  // 2. two more step onto the launch pad meanwhile: a second raid of their own
  const late = [4, 5].map(addPlayer)
  joinAll(late)
  await tick()
  ok(late.every((p) => raidOf(p) === 1), 'the late pair not in raid 1', late.map(raidOf))
  // 3. raid 1: everyone leaves mid-fight; it ends by itself
  await runUntil(() => phaseOf(1) === Phase.P1, 60000, 'raid 1 to the fight')
  await runUntil(() => now - seen[1].fightAt > 20000, 30000, 'raid 1 fights a while')
  for (const p of late) deliver('leave', {}, p.address)
  await tick()
  ok(late.every((p) => raidOf(p) === -1), 'leavers still listed')
  await runUntil(() => phaseOf(1) === Phase.IDLE, 10000, 'raid 1 ends with nobody in it')
  const a1 = ofRaid(engine.getEntitiesWith(BossAttack), 1)!
  const h1 = ofRaid(engine.getEntitiesWith(Horde), 1)!
  ok(!a1.kind && !h1.active, 'raid 1 left an attack or a horde behind')
  report(1, 'raid 1 (2 players, left mid-fight)')
  // raid 0 on to its victory
  await runUntil(() => phaseOf(0) === Phase.VICTORY, 20 * 60000, 'raid 0 to victory')
  await runUntil(() => phaseOf(0) === Phase.IDLE, 30000, 'raid 0 back to idle')
  ok(team.every((p) => raidOf(p) === -1), 'raid 0 members still listed after the round')
  report(0, 'raid 0 (4 players)')

  // 4. stepping off during the countdown: the party empties, the countdown stops
  const solo = addPlayer(6)
  joinAll([solo])
  await runUntil(() => phaseOf(0) === Phase.COUNTDOWN || phaseOf(1) === Phase.COUNTDOWN, 3000, 'a countdown')
  const r = raidOf(solo)
  deliver('leave', {}, solo.address)
  await runUntil(() => phaseOf(r) === Phase.IDLE, 3000, 'the countdown stops')

  // 5. every raid busy: one more group cannot join
  // (a group joining while a countdown runs is in that raid: each waits till the last has gone to the arena)
  for (let i = 0; i < RAIDS; i++) {
    const id = 20 + i
    const g = [addPlayer(id)]
    joinAll(g)
    await tick()
    const gr = raidOf(g[0])
    ok(gr >= 0, 'player', id, 'could not join with a raid free')
    if (gr >= 0) await runUntil(() => phaseOf(gr) >= Phase.INTRO, TIMING.countdownMaxMs + 5000, 'raid ' + gr + ' to the arena')
  }
  const extra = addPlayer(20 + RAIDS)
  ok(seen.every((_, x) => phaseOf(x) >= Phase.INTRO), 'not every raid busy')
  joinAll([extra])
  await tick()
  ok(raidOf(extra) === -1, 'joined with every raid busy')

  // 6. a party that never wins: its time runs out, it is told so, and goes back to the lobby
  for (let x = 0; x < RAIDS; x++) await runUntil(() => phaseOf(x) === Phase.IDLE, 20 * 60000, 'raid ' + x + ' ends')
  const idlers = [11, 12].map(addPlayer)
  for (const p of idlers) p.idle = true
  joinAll(idlers)
  await tick()
  const ir = raidOf(idlers[0])
  await runUntil(() => phaseOf(ir) === Phase.P1, 40000, 'the idle party to the fight')
  const startedAt = now
  await runUntil(() => phaseOf(ir) === Phase.TIMEUP, FIGHT_TIMING.maxMs + 60000, "the idle party's time up")
  const upAt = now - startedAt
  ok(Math.abs(upAt - FIGHT_TIMING.maxMs) <= 200, "time's up at the wrong moment", upAt)
  ok(idlers.every((p) => raidOf(p) === ir), 'the idle party not kept till it is sent back')
  await tick()
  const ai = ofRaid(engine.getEntitiesWith(BossAttack), ir)!
  ok(!ai.kind, 'an attack left on after the time ran out')
  await runUntil(() => phaseOf(ir) === Phase.IDLE, FIGHT_TIMING.timeUpMs + 2000, 'the idle party sent back')
  const back = now - startedAt - upAt
  ok(Math.abs(back - FIGHT_TIMING.timeUpMs) <= 200, 'sent back at the wrong moment', back)
  ok(idlers.every((p) => raidOf(p) === -1), 'the idle party still listed after its time ran out')
  ok(outCasts > 0, 'no knocked-out player ever tried a skill: the refusal not checked')
  console.log(`  knocked-out players' skills refused: ${outCasts}`)
  console.log(`  idle party: time up after ${(upAt / 1000).toFixed(1)} s, back to the lobby ${(back / 1000).toFixed(1)} s later`)

  // the leaderboards: every win and knockout counted, as saved and as shown
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setTimeout(r, 0))
  type Row = { address: string; name: string; value: number }
  const boards = JSON.parse(store.scene.get('leaderboards') ?? 'null') as { fastest: Row[]; knockouts: Row[] } | null
  ok(!!boards, 'no leaderboards saved')
  if (boards) {
    const best = new Map<string, number>()
    for (const w of wins) for (const a of w.who) best.set(a, Math.min(best.get(a) ?? Infinity, w.ms))
    const want = [...best.values()].sort((x, y) => x - y).slice(0, BOARD_ROWS)
    ok(JSON.stringify(boards.fastest.map((r) => r.value)) === JSON.stringify(want), 'fastest kills', boards.fastest, 'not', want)
    for (const r of boards.fastest) ok(best.get(r.address) === r.value, 'a fastest row not the best of that player', r)
    // (a winning party's rows: the most damage first, on equal damage who joined first)
    const joined = (a: string) => players.findIndex((p) => p.address === a)
    for (const w of wins) {
      const got = boards.fastest.filter((r) => r.value === w.ms && w.dmg.has(r.address)).map((r) => r.address)
      const want = [...got].sort((a, b) => w.dmg.get(b)! - w.dmg.get(a)! || joined(a) - joined(b))
      ok(JSON.stringify(got) === JSON.stringify(want), 'a party not by damage then joining', got, w.dmg)
      if (got.length > 1) console.log(`  party of ${got.length} on the board by damage: ${got.map((a: string) => w.dmg.get(a)).join(', ')}`)
    }
    for (const p of players) {
      const saved = JSON.parse(store.player.get(p.address + '/knockouts') ?? '0')
      ok(saved === p.outs, 'player', p.address.slice(-2), 'knockouts saved', saved, 'seen', p.outs)
    }
    const kos = players.filter((p) => p.outs).map((p) => p.outs).sort((x, y) => y - x).slice(0, BOARD_ROWS)
    ok(JSON.stringify(boards.knockouts.map((r) => r.value)) === JSON.stringify(kos), 'most knockouts', boards.knockouts, 'not', kos)
    const lb = [...engine.getEntitiesWith(Leaderboards)][0][1]
    const strip = (rows: readonly { name: string; value: number }[]) => JSON.stringify(rows.map((r) => ({ name: r.name, value: r.value })))
    ok(strip(lb.fastest) === strip(boards.fastest) && strip(lb.knockouts) === strip(boards.knockouts), 'shown differs from saved')
    ok(ctl.maxInFlight <= 1, 'Storage calls at once:', ctl.maxInFlight)
    console.log(`  leaderboards: ${wins.length} wins (${wins.map((w) => w.who.length + ' in ' + (w.ms / 1000).toFixed(0) + ' s').join(', ')}), ` +
      `${players.reduce((n, p) => n + p.outs, 0)} knockouts; Storage calls ${ctl.calls}`)
  }

  const big = sent.reduce((m, s) => Math.max(m, JSON.stringify(s.data).length), 0)
  ok(big < 13000, 'a message over 13 KB')
  console.log(`  messages sent ${sent.length}, largest ${big} bytes`)
  console.log(`  countdowns (s): ${countdowns.map((m) => m / 1000).join(", ")}`)
  // (at random: with this many countdowns, all alike would be a fixed order, not a pick)
  ok(skies.length < 3 || new Set(skies).size > 1, 'every fight the same sky colours', skies)
  console.log(`  sky colours by countdown: ${skies.join(', ')}`)
  console.log(fails ? `\n${fails} FAILED` : '\nall server checks passed')
  process.exitCode = fails ? 1 : 0
}
void main()
