import { Animator, EasingFunction, engine, Entity, MeshRenderer, Transform, Tween, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'

import { BOSS, CHASE, SHIELD, SKILLS, skillHitsBoss, startPose } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { Phase, isCombat } from '../../shared/schemas'
import { arenaLoaded } from '../world/arenaLoader'
import { attackLook } from './attackFx'
import { after, glowMaterial, setVisible } from '../util'
import { confettiPour, stopVictoryShower, victoryShower } from './confetti'
import { currentPlace } from '../world/places'
import { bossHearts, boss, bossPose, party } from '../sync'

/**
 * Megapaw from moment to moment, drawn by every client from the synced fight. The panda is one rigged model
 * (asset_pipeline/models/boss_rig.py) and its moves are clips in it, played here. It stands where the server has it
 * (glided there smoothly), facing the way it does, and stomps after the player it chases with its Walk (played as fast
 * as it goes: its feet keep up with the floor; between attacks and in those it walks through, shared/attacks.ts
 * WALKS);
 * standing, it dances (its Jump); some attacks have their own move (src/client/boss/attackFx.ts attackLook: a dance on its
 * stage in the collapse, its spin, each slam from its start, standing straight while it glitches, gone and then at
 * once where it is back, never gliding there); beaten it is knocked out (dizzy, falling flat on its back) and
 * shrinks away in confetti. Headphones-on puts an energy shield round it (a bubble
 * with a white honeycomb of light) with three big hearts round the floor holding it up, each held in claws on a stand (its heart turning: the
 * model's own clip; src/client/boss/heartBars.ts shows their health).
 *
 * The pieces are the composite's (asset_pipeline/scene.py: arena:Boss, the panda on it, arena:Boss Heart i).
 */

/** the clips that make up its moment-to-moment look (one plays at a time) */
const MOVES = ['Jump', 'Walk', 'Defeat', 'Shuffle', 'Spin', 'Slam', 'SlamWide', 'Robot', 'Stand']
/** the moves played once (the others loop) */
const ONCE = ['Defeat', 'Slam', 'SlamWide']
/** the Walk clip's speed: it takes a step (asset_pipeline/models/boss_rig.py: 2.2 m at full size) every two beats at
 * 128 BPM; played so its steps cover the ground at the chase's speed */
const WALK_SPEED = (CHASE.speed * ((2 * 60) / 128)) / (2.2 * BOSS.scale)
/** how long it keeps walking after it stops (ms): a short stop (turning to its player, at the 6 m it stops short of
 * them, sliding along the floor's edge) is walked through, not a dance cut off at once; turning round takes ~1.6 s */
const WALK_ON_MS = 1600
/** how fast the drawn boss catches up with the synced pose (per second) */
const FOLLOW = 5
type Parts = { root: Entity; model: Entity; bossHearts: Entity[] }
let P: Parts | null = null
let shield: Entity | null = null
let dying = false
let lastRun = -1
let lastPhase = -1
let move = ''
/** when it was last seen walking (ms) */
let walkedAt = 0
/** the slam wave playing (each starts the clip again) */
let slamWave = -1
/** the boss as drawn (glided after the synced pose); snapped there on a new party */
const drawn = startPose()
let snap = true
/** when each heart came up (ms; its pop up: HEART_POP) */
const heartUpAt = [0, 0, 0]
/** where each shown heart was put (null: not shown) */
const heartAt: (Vector3 | null)[] = [null, null, null]
/** a heart coming up pops up: grows from nothing past its size and settles back, over this long (ms) */
const HEART_POP = 450
/** its Defeat clip's timing (asset_pipeline/models/boss_rig.py DEFEAT; ms): it lands on its back this far in, pops
 * (shrinking away in the clip) this far in, and is all but gone by this far in (hidden); where it lies then (its
 * model's own m, boss_rig.py DEFEAT_LIES: behind it, low), and the confetti pouring out over this far round it (m) */
const DEFEAT = { landMs: 4250, popMs: 5600, goneMs: 6200, lies: Vector3.create(0, -4.7, 10.5), radius: 3.5 }
/** stops the confetti pouring out of it (null: none) */
let stopPour: (() => void) | null = null

/**
 * Being hit: the panda and each heart shake the moment a skill's look strikes them (skillLanded; the panda's walk and
 * dances bob it up and down already, a bounce is lost in them): side to side and rocking (the panda about its middle,
 * a heart about its foot), quickly, dying out over SHAKE.ms (`side`: how far at most, m; `roll`: how far they rock,
 * degrees); a hit while one shakes doesn't start it again. Done on the transform, under the clips: the panda's dance
 * or walk and a heart's turning play on through it.
 */
const SHAKE = { ms: 200, hz: 13, fade: 0.06 }
const PANDA_SHAKE = { side: 1.15, roll: 9 }
/** (a heart's stand is about 6 m tall) */
const HEART_SHAKE = { side: 0.4, roll: 7 }
/** when each was hit (ms; 0: settled), the panda's and each heart's */
let pandaHitAt = 0
const heartHitAt = [0, 0, 0]

/** How far into a shake (-1..1), `ms` since it started; null once over. */
function shake(ms: number): number | null {
  if (ms >= SHAKE.ms) return null
  const t = ms / 1000
  return Math.sin(t * SHAKE.hz * 2 * Math.PI) * Math.exp(-t / SHAKE.fade)
}

/** A skill's look striking at (x, z) (src/client/player/skillFx.ts, for anyone's skill): whatever it catches shakes,
 * as the server judges it: a heart still standing within its circle (and a heart's reach); the panda if not shielded
 * or immune, the circle reaching it. */
export function skillLanded(kind: number, x: number, z: number) {
  const skill = SKILLS[kind]
  if (!skill?.damage || !isCombat(party()?.phase ?? Phase.IDLE)) return
  const now = Date.now()
  const a = bossHearts()
  for (let i = 0; a && a.active && i < 3; i++) {
    const near = Math.hypot(a.pts[i * 2] - x, a.pts[i * 2 + 1] - z) <= skill.radius + SHIELD.heartRadius
    if ((a.hp[i] ?? 0) > 0 && near && now - heartHitAt[i] >= SHAKE.ms) heartHitAt[i] = now
  }
  const b = boss()
  if (!b || b.shielded || b.immune) return
  if (now - pandaHitAt >= SHAKE.ms && skillHitsBoss(skill, x, z, bossPose())) pandaHitAt = now
}

function find(name: string) {
  return engine.getEntityOrNullByName(name)
}

function parts(): Parts | null {
  if (P) return P
  const root = find('arena:Boss')
  const model = find('arena:Boss Model')
  const heartEnts = [find('arena:Boss Heart 0'), find('arena:Boss Heart 1'), find('arena:Boss Heart 2')].filter((e) => e !== null)
  if (!root || !model || heartEnts.length < 3) {
    console.error('[scene] boss entities missing from main.composite')
    return null
  }
  Animator.createOrReplace(model, {
    states: MOVES.map((clip) => ({
      clip, playing: false, loop: !ONCE.includes(clip), speed: clip === 'Walk' ? WALK_SPEED : 1, weight: 1
    }))
  })
  P = { root, model, bossHearts: heartEnts }
  return P
}

/** Every move stopped (a once-only move then plays again from its start: stopped for a frame and started again,
 * both are changes the renderer sees; setting it to start again while it plays is no change, and was missed). */
function stopAll(p: Parts) {
  move = ''
  for (const name of MOVES) {
    const st = Animator.getClip(p.model, name)
    st.playing = false
    st.shouldReset = false
  }
}

/** Play one of the moves (the others stop); nothing changes if it already plays. */
function play(p: Parts, clip: string) {
  if (move === clip) return
  move = clip
  for (const name of MOVES) {
    const st = Animator.getClip(p.model, name)
    st.playing = name === clip
    st.shouldReset = true
  }
}

/** The headphones-on shield: a bubble with a honeycomb of light round the panda, in warm white (its picture's own
 * colour, asset_pipeline/lib/paint.py shield: the players' shields are the same). */
function shieldOf(root: Entity) {
  if (!shield) {
    shield = engine.addEntity()
    Transform.create(shield, { parent: root, scale: Vector3.create(19, 22, 19), position: Vector3.create(0, -0.5, 0) })
    MeshRenderer.setSphere(shield)
    // (the picture 3 times round and once up: cells about 2 m across)
    glowMaterial(shield, 'fx_shield.png', Color3.White(), 1.1, 0.5, Vector2.create(3, 1))
    VisibilityComponent.create(shield, { visible: false })
    Tween.setRotateContinuous(shield, Quaternion.fromEulerDegrees(0, 90, 0), 20)
  }
  return shield
}

/** Whole and at rest, waiting for the next party. */
function resetBoss(p: Parts) {
  dying = false
  stopPour?.()
  stopPour = null
  stopVictoryShower()
  for (const e of [p.root, p.model]) setVisible(e, true)
  move = ''
  snap = true
}

/** Where the boss stands and faces: glided after the synced pose (snapped there after a reset, while it is hidden, or
 * to `at`: where the attack has it), turned on by `spin` degrees (its ballerina spin). */
function placeBoss(p: Parts, dt: number, spin: number, at: { x: number; z: number; face: number } | null) {
  if (at) snap = true
  const s = at ?? bossPose()
  const k = snap ? 1 : 1 - Math.exp(-dt * FOLLOW)
  snap = false
  drawn.x += (s.x - drawn.x) * k
  drawn.z += (s.z - drawn.z) * k
  drawn.face += ((((s.face - drawn.face + 540) % 360) - 180) * k)
  const t = Transform.getMutable(p.root)
  t.position = Vector3.create(drawn.x, BOSS.y, drawn.z)
  t.scale = Vector3.create(BOSS.scale, BOSS.scale, BOSS.scale)          // (the shield on it with it)
  // the model's face looks down its -z: turned so that is the way it faces
  t.rotation = Quaternion.fromEulerDegrees(0, drawn.face + 180 + spin, 0)
}

/** The panda's shake, on its model (under the root, which places and faces it: side to side is along its x). */
function shakePanda(p: Parts, now: number) {
  if (!pandaHitAt) return
  const w = shake(now - pandaHitAt)
  if (w === null) pandaHitAt = 0
  const k = w ?? 0
  const t = Transform.getMutable(p.model)
  t.position = Vector3.create((PANDA_SHAKE.side * k) / BOSS.scale, 0, 0)
  t.rotation = Quaternion.fromEulerDegrees(0, 0, PANDA_SHAKE.roll * k)
}

/** Where the boss is shown standing (gliding after the synced pose). */
export function bossShownAt() {
  return drawn
}

/** Beaten: its Defeat clip (the knockout: dizzy, its head spinning, it falls flat on its back, bounces, and shrinks
 * away), confetti pouring out of it from when it lands till it is gone, and the victory shower from when it pops. */
function die(p: Parts) {
  if (dying) return
  dying = true
  const t = Transform.get(p.root)
  const c = Vector3.add(t.position, Vector3.rotate(Vector3.scale(DEFEAT.lies, BOSS.scale), t.rotation))
  play(p, 'Defeat')
  after(DEFEAT.landMs, () => {
    if (dying) stopPour = confettiPour(c, DEFEAT.radius)
  })
  after(DEFEAT.popMs, () => {
    if (dying) victoryShower(c)
  })
  after(DEFEAT.goneMs, () => {
    if (!dying) return
    setVisible(p.model, false)
    stopPour?.()
    stopPour = null
  })
}

/** The shield's hearts' stands: on the floor where the server put them, popping up (the renderer's tween, done once
 * where it comes up), popped ones gone: sized to nothing too, as their colliders stay with a hidden model. */
function drawHearts(p: Parts) {
  const a = bossHearts()
  const now = Date.now()
  for (let i = 0; i < 3; i++) {
    const e = p.bossHearts[i]
    const on = !!a && a.active && (a.hp[i] ?? 0) > 0
    setVisible(e, on)
    if (!on || !a) {
      heartAt[i] = null
      heartHitAt[i] = 0
      if (Tween.has(e)) Tween.deleteFrom(e)
      const t = Transform.getOrNull(e)
      if (t && !Vector3.equals(t.scale, Vector3.Zero())) Transform.getMutable(e).scale = Vector3.Zero()
      continue
    }
    const at = Vector3.create(a.pts[i * 2], ARENA.y, a.pts[i * 2 + 1])
    const was = heartAt[i]
    if (!was || !Vector3.equals(was, at)) {
      heartAt[i] = at
      heartUpAt[i] = now
      Transform.createOrReplace(e, { position: at, scale: Vector3.Zero() })
      Tween.createOrReplace(e, {
        mode: Tween.Mode.Scale({ start: Vector3.Zero(), end: Vector3.One() }),
        duration: HEART_POP,
        easingFunction: EasingFunction.EF_EASEOUTBACK
      })
    } else if (Tween.has(e) && now - heartUpAt[i] >= HEART_POP) {
      // popped up: the tween done with (its end written in)
      Tween.deleteFrom(e)
      Transform.getMutable(e).scale = Vector3.One()
    } else if (heartHitAt[i] && !Tween.has(e)) {
      // hit: its shake (rocking about its foot, where it stands)
      const w = shake(now - heartHitAt[i])
      if (w === null) heartHitAt[i] = 0
      const k = w ?? 0
      const t = Transform.getMutable(e)
      t.position = Vector3.create(at.x + HEART_SHAKE.side * k, at.y, at.z)
      t.rotation = Quaternion.fromEulerDegrees(0, 0, HEART_SHAKE.roll * k)
    }
  }
}

export function setupBoss() {
  engine.addSystem(function bossSystem(dt: number) {
    if (!arenaLoaded() || currentPlace() !== 'arena') return
    const p = parts()
    if (!p) return
    const pt = party()
    const ph = pt?.phase ?? Phase.IDLE
    const b = boss()

    if (pt && pt.runId !== lastRun) {
      lastRun = pt.runId
      resetBoss(p)
    }
    if (ph !== lastPhase) {
      if (ph === Phase.VICTORY) die(p)
      else if (lastPhase === Phase.VICTORY) resetBoss(p)
      lastPhase = ph
    }
    drawHearts(p)
    shakePanda(p, Date.now())
    const sh = shieldOf(p.root)
    const look = attackLook()
    // (the bubble goes with the panda: not left standing where it glitched away)
    setVisible(sh, !!b && (b.shielded || b.immune) && isCombat(ph) && !dying && !look.hidden)
    if (dying) return
    if (look.hidden) snap = true
    placeBoss(p, dt, look.spin, look.at)
    setVisible(p.model, !look.hidden)
    // attacking it does the attack's move (each slam from its start: stopped a frame first); walking
    // it stomps, standing it dances
    if (look.clip) {
      if (ONCE.includes(look.clip) && look.wave !== slamWave) {
        slamWave = look.wave
        stopAll(p)
        return
      }
      play(p, look.clip)
    } else {
      slamWave = -1
      if (isCombat(ph) && bossPose().walking) walkedAt = Date.now()
      play(p, isCombat(ph) && Date.now() - walkedAt < WALK_ON_MS ? 'Walk' : 'Jump')
    }
  })
}
