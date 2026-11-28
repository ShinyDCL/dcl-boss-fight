import {
  Animator, EasingFunction, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, Tween,
  TextureWrapMode, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'

import { BOSS, CHASE, SHIELD, startPose } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Phase, isCombat } from '../shared/schemas'
import { arenaLoaded } from './arena'
import { attackLook } from './attackFx'
import { after, confettiBurst, stopVictoryShower, victoryShower } from './fx'
import { currentPlace } from './places'
import { amps, boss, bossPose, party, serverNow } from './state'

/**
 * Megapaw from moment to moment, drawn by every client from the synced fight. The panda is one rigged model
 * (asset_pipeline/models/boss_rig.py) and its moves are clips in it, played here. It stands where the server has it
 * (glided there smoothly), facing the way it does, and stomps after the player it chases with its Walk (played as fast
 * as it goes: its feet keep up with the floor); standing, it dances; attacking, it does the attack's move
 * (src/client/attackFx.ts attackLook: its glitter dance, its spin, each slam from its start, gone while it glitches
 * and then at once where it is back, never gliding there); dizzy it sinks, slumps and wobbles; beaten it spins its
 * head, flings up its arms, swells and bursts into confetti. Headphones-on puts an energy shield round it (a honeycomb
 * bubble) with three big hearts floating round the floor holding it up (src/client/links.ts ties them to it).
 *
 * The pieces are the composite's (asset_pipeline/scene.py: arena:Boss, the panda on it, arena:Amp i).
 */

const TEX = 'assets/scene/models/textures/'
/** the clips that make up its moment-to-moment look (one plays at a time) */
const MOVES = ['Dance', 'Walk', 'Dizzy', 'Defeat', 'Shuffle', 'Spin', 'Slam', 'SlamWide']
/** the moves played once (the others loop) */
const ONCE = ['Defeat', 'Slam', 'SlamWide']
/** the Walk clip's speed: it takes a step (asset_pipeline/models/boss_rig.py: 2.2 m at full size) every two beats at
 * 128 BPM; played so its steps cover the ground at the chase's speed */
const WALK_SPEED = (CHASE.speed * ((2 * 60) / 128)) / (2.2 * BOSS.scale)
/** how fast the drawn boss catches up with the synced pose (per second) */
const FOLLOW = 5

type Parts = { root: Entity; model: Entity; amps: Entity[] }
let P: Parts | null = null
let shield: Entity | null = null
let dying = false
let lastRun = -1
let lastPhase = -1
let height = BOSS.y
let move = ''
/** the slam wave playing (each starts the clip again) */
let slamWave = -1
/** the boss as drawn (glided after the synced pose); snapped there on a new party */
const drawn = startPose()
let snap = true
const ampSpin = [0, 0, 0]
let ampsShown = [false, false, false]

function find(name: string) {
  return engine.getEntityOrNullByName(name)
}

function parts(): Parts | null {
  if (P) return P
  const root = find('arena:Boss')
  const model = find('arena:Boss Model')
  const ampEnts = [find('arena:Amp 0'), find('arena:Amp 1'), find('arena:Amp 2')]
  if (!root || !model || ampEnts.some((e) => !e)) {
    console.error('[scene] boss entities missing from main.composite')
    return null
  }
  Animator.createOrReplace(model, {
    states: [
      ...MOVES.map((clip) => ({
        clip, playing: false, loop: !ONCE.includes(clip), speed: clip === 'Walk' ? WALK_SPEED : 1, weight: 1
      }))
    ]
  })
  P = { root, model, amps: ampEnts as Entity[] }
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

function show(e: Entity, on: boolean) {
  const v = VisibilityComponent.getOrNull(e)
  if (!v || v.visible !== on) VisibilityComponent.createOrReplace(e, { visible: on })
}

/** The headphones-on shield: an iridescent bubble with a honeycomb of light over it, round the panda. */
function shieldOf(root: Entity) {
  if (!shield) {
    shield = engine.addEntity()
    Transform.create(shield, { parent: root, scale: Vector3.create(19, 22, 19), position: Vector3.create(0, -0.5, 0) })
    MeshRenderer.setSphere(shield)
    // (the honeycomb 3 times round and twice up: cells about 3 m across)
    const tex = Material.Texture.Common({
      src: TEX + 'fx_shield.png', wrapMode: TextureWrapMode.TWM_REPEAT, tiling: Vector2.create(3, 2)
    })
    Material.setPbrMaterial(shield, {
      texture: tex, emissiveTexture: tex, emissiveColor: Color3.White(), emissiveIntensity: 1.1,
      albedoColor: Color4.create(1, 1, 1, 0.5), transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      castShadows: false, roughness: 1, metallic: 0
    })
    VisibilityComponent.create(shield, { visible: false })
    Tween.setRotateContinuous(shield, Quaternion.fromEulerDegrees(0, 90, 0), 20)
  }
  return shield
}

/** Whole and at rest, waiting for the next party. */
function resetBoss(p: Parts) {
  dying = false
  stopVictoryShower()
  Tween.deleteFrom(p.model)
  Transform.getMutable(p.model).scale = Vector3.One()
  for (const e of [p.root, p.model]) show(e, true)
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
  t.position = Vector3.create(drawn.x, height, drawn.z)
  t.scale = Vector3.create(BOSS.scale, BOSS.scale, BOSS.scale)          // (the shield on it with it)
  // the model's face looks down its -z: turned so that is the way it faces
  t.rotation = Quaternion.fromEulerDegrees(0, drawn.face + 180 + spin, 0)
}

/** Beaten: it spins its head, flings up its arms, swells, and bursts into confetti. */
function die(p: Parts) {
  if (dying) return
  dying = true
  const c = Vector3.create(drawn.x, height, drawn.z)
  play(p, 'Defeat')
  Tween.createOrReplace(p.model, {
    mode: Tween.Mode.Scale({ start: Vector3.One(), end: Vector3.create(1.25, 1.25, 1.25) }),
    duration: 2200,
    easingFunction: EasingFunction.EF_EASEINQUAD
  })
  after(2300, () => {
    if (!dying) return
    confettiBurst(c, Color4.create(1, 0.45, 0.78, 1), 120, 16)
    victoryShower(c)
    Tween.createOrReplace(p.model, {
      mode: Tween.Mode.Scale({ start: Transform.get(p.model).scale, end: Vector3.create(0.01, 0.01, 0.01) }),
      duration: 500,
      easingFunction: EasingFunction.EF_EASEINBACK
    })
  })
  after(2900, () => {
    if (dying) show(p.model, false)
  })
}

/** The shield's hearts: where the server put them, bobbing and spinning, popped ones gone. */
function drawAmps(p: Parts, dt: number) {
  const a = amps()
  for (let i = 0; i < 3; i++) {
    const e = p.amps[i]
    const on = !!a && a.active && (a.hp[i] ?? 0) > 0
    if (ampsShown[i] && !on && a && (a.hp[i] ?? 0) <= 0) {
      confettiBurst(Transform.get(e).position, Color4.create(1, 0.45, 0.78, 1), 60, 10)
    }
    ampsShown[i] = on
    show(e, on)
    if (!on || !a) continue
    ampSpin[i] = (ampSpin[i] + dt * 70) % 360
    const bob = Math.sin(Date.now() / 420 + i * 2.1) * 0.35
    Transform.createOrReplace(e, {
      position: Vector3.create(a.pts[i * 2], ARENA.y + SHIELD.ampY + bob, a.pts[i * 2 + 1]),
      rotation: Quaternion.fromEulerDegrees(0, ampSpin[i], 0)
    })
  }
}

export function setupBoss() {
  engine.addSystem(function bossSystem(dt: number) {
    if (!arenaLoaded() || currentPlace() !== 'arena') return
    const p = parts()
    if (!p) return
    const pt = party()
    const ph = (pt?.phase ?? Phase.IDLE) as Phase
    const b = boss()
    const now = serverNow()

    if (pt && pt.runId !== lastRun) {
      lastRun = pt.runId
      resetBoss(p)
    }
    if (ph !== lastPhase) {
      if (ph === Phase.VICTORY) die(p)
      else if (lastPhase === Phase.VICTORY) resetBoss(p)
      lastPhase = ph
    }
    drawAmps(p, dt)
    const sh = shieldOf(p.root)
    const look = attackLook()
    // (the bubble goes with the panda: not left standing where it glitched away)
    show(sh, !!b && (b.shielded || b.immune) && isCombat(ph) && !dying && !look.hidden)
    if (dying) return
    const dizzy = !!b && b.dizzyUntil > now
    const target = dizzy ? BOSS.y - BOSS.staggerDrop : BOSS.y
    height += (target - height) * (1 - Math.exp(-dt * 4))
    if (look.hidden) snap = true
    placeBoss(p, dt, look.spin, look.at)
    show(p.model, !look.hidden)
    // dizzy it slumps; attacking it does the attack's move (each slam from its start: stopped a frame first); walking
    // it stomps, standing it dances
    if (dizzy) play(p, 'Dizzy')
    else if (look.clip) {
      if (ONCE.includes(look.clip) && look.wave !== slamWave) {
        slamWave = look.wave
        stopAll(p)
        return
      }
      play(p, look.clip)
    } else {
      slamWave = -1
      play(p, isCombat(ph) && bossPose().walking ? 'Walk' : 'Dance')
    }
  })
}
