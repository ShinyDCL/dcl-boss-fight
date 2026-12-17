// The boss attacks' looks: the scene's real src/client/boss/attackFx.ts run headless, frame by frame on a fake clock,
// on the attacks the real server code (src/server/attacks.ts) picks and aims at moving players, every phase, parties of
// several sizes. Checks that no set of pictures or models made up front is ever asked for more than it has (no
// report sent), how full each gets at its fullest, and that everything is put away once the attacks stop.
import '../mocks/clock'
import { advance, now } from '../mocks/clock'
import { Billboard, engine, GltfContainer, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { fx } from '../fakes/attackfx'
import { setupAttackFx } from '@src/client/boss/attackFx'
import { initBoss, resetBoss, useFight } from '@src/server/boss'
import { initAttacks, resetAttacks, stopAttack, tickAttacks, useAttacks, Target } from '@src/server/attacks'
import { Atk, FLOOR } from '@src/shared/attacks'
import { ARENA } from '@src/shared/layout'
import { BossAttack, Phase } from '@src/shared/schemas'

let fails = 0
function ok(cond: unknown, ...msg: unknown[]) {
  if (!cond) {
    fails++
    console.log('  FAIL', ...msg)
  }
}
const FRAME = 33
const AWAY_Y = ARENA.y - 40

/** what is showing now: each model file's shown count and the planes (rings: flat; stars: facing) out in view */
function showing() {
  const models = new Map<string, number>()
  for (const [e, g] of engine.getEntitiesWith(GltfContainer)) {
    const v = VisibilityComponent.getOrNull(e)
    if (v && v.visible) models.set(g.src, (models.get(g.src) ?? 0) + 1)
  }
  let rings = 0
  let stars = 0
  for (const [e] of engine.getEntitiesWith(MeshRenderer)) {
    if (Transform.get(e).position.y <= AWAY_Y + 1) continue
    if (Billboard.has(e)) stars++
    else rings++
  }
  return { models, rings, stars }
}
function made() {
  const models = new Map<string, number>()
  for (const [, g] of engine.getEntitiesWith(GltfContainer)) models.set(g.src, (models.get(g.src) ?? 0) + 1)
  let rings = 0
  let stars = 0
  for (const [e] of engine.getEntitiesWith(MeshRenderer)) Billboard.has(e) ? stars++ : rings++
  return { models, rings, stars }
}

async function main() {
  initBoss()
  initAttacks()
  useFight(0)
  useAttacks(0)
  setupAttackFx()
  fx.loaded = true
  for (const f of fx.load) f()
  await engine.update(FRAME / 1000)
  const sizes = made()
  const peak = { models: new Map<string, number>(), rings: 0, stars: 0 }
  const kinds = new Map<number, Set<number>>()
  const MIN = Number(process.env.MINUTES ?? 4)

  for (let ph = 0; ph < 3; ph++) {
    for (const n of [1, 4, 11, 16]) {
      fx.phase = Phase.P1 + ph
      resetBoss(n)
      resetAttacks(now)
      const tg: Target[] = Array.from({ length: n }, (_, i) => ({
        address: '0x' + i.toString(16).padStart(40, '0'),
        x: ARENA.x + (Math.random() * 2 - 1) * FLOOR.hx * 0.85,
        z: ARENA.z + (Math.random() * 2 - 1) * FLOOR.hz * 0.85
      }))
      const end = now + MIN * 60000
      while (now < end) {
        for (const p of tg) {
          p.x = Math.max(ARENA.x - FLOOR.hx * 0.9, Math.min(ARENA.x + FLOOR.hx * 0.9, p.x + (Math.random() - 0.5) * 0.5))
          p.z = Math.max(ARENA.z - FLOOR.hz * 0.9, Math.min(ARENA.z + FLOOR.hz * 0.9, p.z + (Math.random() - 0.5) * 0.5))
        }
        tickAttacks(now, ph, tg, false, false)
        advance(FRAME)
        await engine.update(FRAME / 1000)
        for (const [, a] of engine.getEntitiesWith(BossAttack)) {
          if (a.raid !== 0 || !a.kind) continue
          if (!kinds.has(a.kind)) kinds.set(a.kind, new Set())
          kinds.get(a.kind)!.add(a.id)
        }
        const s = showing()
        for (const [src, c] of s.models) peak.models.set(src, Math.max(peak.models.get(src) ?? 0, c))
        peak.rings = Math.max(peak.rings, s.rings)
        peak.stars = Math.max(peak.stars, s.stars)
      }
      // the attacks stop: everything put away
      stopAttack(now)
      for (let i = 0; i < 40; i++) {
        advance(FRAME)
        await engine.update(FRAME / 1000)
      }
      const s = showing()
      ok(s.models.size === 0, 'phase', ph + 1, 'party', n, 'models still showing after the attacks stopped', [...s.models])
      ok(s.rings === 0 && s.stars === 0, 'phase', ph + 1, 'party', n, 'pictures still out after the attacks stopped', s.rings, s.stars)
    }
  }

  ok(fx.reports.length === 0, 'a set ran out:', fx.reports)
  for (const k of [Atk.GLITTER, Atk.DISCO, Atk.GLITCH, Atk.BARS, Atk.SLAM, Atk.BOMB]) ok(kinds.get(k)?.size, 'never ran', Atk[k])
  console.log('attacks run:', [...kinds].map(([k, ids]) => Atk[k] + ' ' + ids.size).join(', '))
  console.log('at their fullest (shown / made):')
  for (const [src, c] of sizes.models) console.log('  ' + src.replace(/^.*\//, '') + ': ' + (peak.models.get(src) ?? 0) + ' / ' + c)
  console.log('  red rings: ' + peak.rings + ' / ' + sizes.rings + ', stars: ' + peak.stars + ' / ' + sizes.stars)

  // the arena unloaded and loaded again: the models made afresh, as many
  for (const f of fx.unload) f()
  await engine.update(FRAME / 1000)
  ok(made().models.size === 0, 'models left after the arena unloaded')
  for (const f of fx.load) f()
  await engine.update(FRAME / 1000)
  const again = made()
  for (const [src, c] of sizes.models) ok(again.models.get(src) === c, 'remade', src, again.models.get(src), 'not', c)

  console.log(fails ? `\n${fails} FAILED` : '\nall attack look checks passed')
  if (fails) process.exitCode = 1
}
void main()
