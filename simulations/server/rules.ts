// The shared rules (src/shared/*.ts), run over many seeds: the collapse's patterns, every attack's hit test and
// length, the tornadoes' paths, the hearts' spots.
import '../mocks/clock'
import {
  ATK, Atk, Attack, BACKWARDS, FLOOR, TC, TR, attackLength, bar, barCount, barOn, bomb, discoPath, glitchCopies,
  hitAt, inBounds, patternLength, tileCentre, tileState, tileTimes, underPad
} from '@src/shared/attacks'
import { BOSS, CHASE, SHIELD, heartPositions } from '@src/shared/fight'
import { ARENA } from '@src/shared/layout'
import { TORNADO, tornadoAt, tornadoRadius, tornadoSize } from '@src/shared/tornado'

let fails = 0
const fail = (...a: unknown[]) => {
  fails++
  if (fails < 40) console.log('FAIL', ...a)
}
const ok = (c: boolean, ...a: unknown[]) => c || fail(...a)

// --- the collapse ---------------------------------------------------------------------------------------------------
console.log('collapse patterns (forward then backwards), 200 seeds each:')
for (let p = 0; p < ATK.collapse.patterns.length; p++) {
  let minUp = 1
  let maxGap = 0
  let groups = 0
  let len = 0
  let sunkAtOnceMax = 0
  for (let seed = 0; seed < 200; seed++) {
    const a: Attack = { id: 1, kind: Atk.COLLAPSE, at: 0, seed, n: 0, pts: [p, 0, p + BACKWARDS, patternLength(p, seed)] }
    const L = attackLength(a)
    len = Math.max(len, L)
    // every group's warning times, forward
    const warns = new Set<number>()
    for (let c = 0; c < TC; c++) {
      for (let r = 0; r < TR; r++) {
        const tt = tileTimes(a, c, r, a.pts[3] - 1)
        if (tt) warns.add(Math.round(tt.warn))
        // the forward run is over before the backwards one reaches this tile
        const back = tileTimes(a, c, r, L)
        if (tt && back && back.warn !== tt.warn) {
          ok(tt.back + ATK.collapse.rise <= back.warn + 1, 'pattern', p, 'seed', seed, 'tile', c, r, 'falls again before it is back')
        }
        ok(tileState(a, c, r, L) === 'up', 'pattern', p, 'seed', seed, 'tile', c, r, 'not back up at the end')
      }
    }
    const ws = [...warns].sort((x, y) => x - y)
    groups = Math.max(groups, ws.length)
    for (let i = 1; i < ws.length; i++) maxGap = Math.max(maxGap, ws[i] - ws[i - 1])
    // how much of the floor is left to stand on, all along
    for (let t = 0; t <= L; t += 50) {
      let up = 0
      let sunk = 0
      for (let c = 0; c < TC; c++) {
        for (let r = 0; r < TR; r++) {
          const s = tileState(a, c, r, t)
          if (s === 'up') up++
          if (s === 'down' || s === 'rising') sunk++
        }
      }
      minUp = Math.min(minUp, up / (TC * TR))
      sunkAtOnceMax = Math.max(sunkAtOnceMax, sunk / (TC * TR))
    }
  }
  console.log(
    `  ${p} ${ATK.collapse.patterns[p].name.padEnd(9)} groups ${String(groups).padStart(3)}  widest gap ${String(maxGap).padStart(4)} ms` +
    `  length ${(len / 1000).toFixed(1)} s  floor down at most ${(sunkAtOnceMax * 100).toFixed(0)}%  never under ${(minUp * 100).toFixed(0)}% up`
  )
  ok(sunkAtOnceMax < 0.95, 'pattern', p, 'drops almost the whole floor at once')
}
// the tiles a pad sits on are known
let pads = 0
for (let c = 0; c < TC; c++) for (let r = 0; r < TR; r++) if (underPad(c, r)) pads++
ok(pads >= 10, 'only', pads, 'tiles marked under a pad')
// tile centres agree with the floor
ok(Math.abs(tileCentre(0, 0).x - (ARENA.x - FLOOR.hx + 2.4)) < 1e-6, 'tileCentre off the floor')

// --- each attack's hit test --------------------------------------------------------------------------------------
const at = (x: number, z: number, y = ARENA.y) => ({ x, y, z })
const X = ARENA.x + 3
const Z = ARENA.z - 4
{
  const G = ATK.glitter
  const a: Attack = { id: 1, kind: Atk.GLITTER, at: 0, seed: 1, n: 0, pts: [X, Z, 2] }
  const burst = G.first + 2 * G.gap + G.warn
  ok(!!hitAt(a, burst + G.hit / 2, at(X, Z)), 'glitter: no hit in the middle as it bursts')
  ok(!hitAt(a, burst - 20, at(X, Z)), 'glitter: hit before it bursts')
  ok(!hitAt(a, burst + 10, at(X + G.radius + 0.05, Z)), 'glitter: hit outside its circle')
  ok(!hitAt(a, burst + 10, at(X, Z, ARENA.y + 3.5)), 'glitter: hit high in the air')
  ok(attackLength(a) >= burst + G.hit, 'glitter ends before its last strike')
}
{
  const D = ATK.disco
  const a: Attack = { id: 1, kind: Atk.DISCO, at: 0, seed: 1, n: 0, pts: [X, Z, 90] }
  const L = discoPath(0, X, Z, 90)
  for (const l of L) {
    ok(!!hitAt(a, l.t, at(l.x, l.z)), 'disco: no hit where it lands')
    ok(Math.abs(l.x - ARENA.x) <= FLOOR.hx && Math.abs(l.z - ARENA.z) <= FLOOR.hz, 'disco lands off the floor')
  }
  ok(!hitAt(a, L[0].t - D.hit - 5, at(L[0].x, L[0].z)), 'disco: hit before it lands')
  ok(attackLength(a) >= L[L.length - 1].t + D.hit, 'disco ends before its last hop')
}
{
  const B = ATK.bomb
  const a: Attack = { id: 1, kind: Atk.BOMB, at: 0, seed: 1, n: 0, pts: [X, Z, X - 10, Z] }
  const b = bomb(a, 1)
  ok(!!hitAt(a, b.blows + 5, at(b.x + B.radius - 0.1, b.z)), 'bomb: no hit at the edge of its circle')
  ok(!hitAt(a, b.blows - 5, at(b.x, b.z)), 'bomb: hit before it blows')
  ok(attackLength(a) >= b.blows + B.hit, 'bomb ends before its last blast')
}
{
  const S = ATK.slam
  const a: Attack = { id: 1, kind: Atk.SLAM, at: 0, seed: 1, n: 0, pts: [X, Z, X + 8, Z, 0] }
  ok(!!hitAt(a, S.rise + S.down + 10, at(X, Z)), 'slam: no hit under the paw')
  ok(!hitAt(a, S.rise, at(X, Z)), 'slam: hit before the paw lands')
  ok(!hitAt(a, S.wave + S.rise + S.down + 10, at(X, Z)), 'slam: a wave with no paws yet hit')
}
{
  const G = ATK.glitch
  for (let seed = 0; seed < 300; seed++) {
    const pts: number[] = []
    for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) pts.push(ARENA.x + i * 12 - 12, ARENA.z + k)
    const a: Attack = { id: 1, kind: Atk.GLITCH, at: 0, seed, n: 0, pts }
    for (let k = 0; k < 4; k++) {
      const g = glitchCopies(a, k)
      ok(g.real >= 0 && g.real < 3, 'glitch: real copy out of range')
      const faces = g.copies.map((c) => c.face)
      ok(new Set(faces.map((f) => Math.round(f))).size === 3, 'glitch: two copies face the same way')
    }
    const c = glitchCopies(a, 1).copies[0]
    ok(!!hitAt(a, G.total + G.burst + 10, at(c.x, c.z)), 'glitch: no hit at a copy as it bursts')
    ok(!hitAt(a, G.total + G.burst - 10, at(c.x, c.z)), 'glitch: hit before it bursts')
  }
}
{
  const B = ATK.bars
  for (const angle of [0, 90, 180, 270]) {
    const a: Attack = { id: 1, kind: Atk.BARS, at: 0, seed: 1, n: 0, pts: [angle] }
    // sweep across the middle: the player there is hit once the wall reaches them, and the wall leaves the floor
    let hitAtMs = -1
    for (let t = 0; t < attackLength(a); t += 5) if (hitAt(a, t, at(ARENA.x, ARENA.z)) && hitAtMs < 0) hitAtMs = t
    ok(hitAtMs > 0, 'bars: a wall at', angle, 'never reached the middle')
    ok(!hitAt(a, hitAtMs, at(ARENA.x, ARENA.z, ARENA.y + B.h + 0.05)), 'bars: hit over the wall')
    ok(!barOn(a, 0, attackLength(a)), 'bars: a wall still on its way at the end')
    ok(bar(a, 0).moveAt === 0 && barCount(a) === 1, 'bars: points read wrong')
  }
}

// --- the tornadoes ----------------------------------------------------------------------------------------------
{
  let off = 0
  let closest = 1e9
  for (const n of TORNADO.count.filter((v) => v > 0)) {
    for (let seed = 0; seed < 100; seed++) {
      const w = { at: 0, until: 60000, seed: seed * 7777, n }
      for (let t = 0; t < 60000; t += 250) {
        const ps = [] as { x: number; z: number }[]
        for (let k = 0; k < n; k++) {
          const p = tornadoAt(w, k, t)
          if (Math.abs(p.x - ARENA.x) > FLOOR.hx - TORNADO.margin + 0.01 || Math.abs(p.z - ARENA.z) > FLOOR.hz - TORNADO.margin + 0.01) off++
          for (const q of ps) closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z))
          ps.push(p)
        }
      }
    }
  }
  ok(off === 0, 'tornadoes: an axis left the floor', off, 'times')
  console.log(`tornadoes: axes always on the floor; closest two came ${closest.toFixed(2)} m apart (knee-high sheet radius ${tornadoRadius(TORNADO.knees).toFixed(2)} m)`)
  const w = { at: 1000, until: 9000, seed: 1, n: 8 }
  ok(tornadoSize(w, 999) === 0 && tornadoSize(w, 9000) === 0 && tornadoSize(w, 5000) === 1, 'tornadoSize wrong at its ends')
}

// --- the hearts, the boss's bounds ----------------------------------------------------------------------------------
for (let seed = 0; seed < 360; seed++) {
  const h = heartPositions(seed)
  for (let i = 0; i < 3; i++) {
    ok(Math.abs(h[i * 2] - ARENA.x) < FLOOR.hx - SHIELD.heartRadius && Math.abs(h[i * 2 + 1] - ARENA.z) < FLOOR.hz - SHIELD.heartRadius,
      'heart off the floor, seed', seed)
  }
}
const b = inBounds(1e6, -1e6)
ok(b.x === ARENA.x + CHASE.bounds.x && b.z === ARENA.z - CHASE.bounds.z, 'inBounds does not clamp')
ok(Math.abs(BOSS.z - ARENA.z) < CHASE.bounds.z, 'the boss starts out of its own bounds')

console.log(fails ? `\n${fails} FAILED` : '\nall rules checks passed')
process.exitCode = fails ? 1 : 0
