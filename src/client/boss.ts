import {
  Animator, EasingFunction, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, Tween,
  TextureWrapMode, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import { BOSS, SHIELD, startPose } from '../shared/fight'
import { ARENA } from '../shared/layout'
import { Phase, isCombat } from '../shared/schemas'
import { arenaLoaded } from './arena'
import { after, confettiBurst, stopVictoryShower, victoryShower } from './fx'
import { currentPlace } from './places'
import { amps, boss, bossPose, party, serverNow } from './state'

/**
 * Megapaw from moment to moment, drawn by every client from the synced fight. The panda is one rigged model
 * (asset_pipeline/models/boss_rig.py) and its moves are clips in it, played here. It stands where the server has it
 * (glided there smoothly), facing the way it does, and stomps after the player it chases with its Walk; standing, it
 * dances; in the last phase its belly heart (the weak point) is big and throbbing; a hit swells it; dizzy it sinks,
 * slumps and wobbles; beaten it spins its head, flings up its arms, swells and bursts into confetti. Headphones-on puts a bubble
 * shield round it with three heart amps floating round the floor.
 *
 * The pieces are the composite's (asset_pipeline/scene.py: arena:Boss, the panda on it, arena:Amp i).
 */

const TEX = 'assets/scene/models/textures/'
/** the clips that make up its moment-to-moment look (one plays at a time); HeartHit plays over them */
const MOVES = ['Dance', 'DanceExposed', 'Walk', 'WalkExposed', 'Dizzy', 'Defeat']
/** how fast the drawn boss catches up with the synced pose (per second) */
const FOLLOW = 5

type Parts = { root: Entity; model: Entity; amps: Entity[] }
let P: Parts | null = null
let shield: Entity | null = null
let dying = false
let lastRun = -1
let lastPhase = -1
let height = BOSS.y
let lastFlash = 0
let hitPending = false
let move = ''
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
      ...MOVES.map((clip) => ({ clip, playing: false, loop: clip !== 'Defeat', speed: 1, weight: 1 })),
      { clip: 'HeartHit', playing: false, loop: false, speed: 1, weight: 1 }
    ]
  })
  P = { root, model, amps: ampEnts as Entity[] }
  return P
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

/** The headphones-on shield: an iridescent bubble round the panda. */
function shieldOf(root: Entity) {
  if (!shield) {
    shield = engine.addEntity()
    Transform.create(shield, { parent: root, scale: Vector3.create(19, 22, 19), position: Vector3.create(0, -0.5, 0) })
    MeshRenderer.setSphere(shield)
    const tex = Material.Texture.Common({ src: TEX + 'fx_shield.png', wrapMode: TextureWrapMode.TWM_REPEAT })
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

/** A quick swell of the heart when a shot hits it (at most ~3 a second: photosensitivity). */
export function flashHeart() {
  const now = Date.now()
  if (now - lastFlash < 340) return
  lastFlash = now
  hitPending = true
}

/** HeartHit from its start: stopped one frame, then played again from the top. */
function heartHit(p: Parts) {
  if (!hitPending) return
  const st = Animator.getClip(p.model, 'HeartHit')
  if (st.playing) {
    st.playing = false
    return
  }
  st.playing = true
  st.shouldReset = true
  hitPending = false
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

/** Where the boss stands and faces: glided after the synced pose (snapped there after a reset). */
function placeBoss(p: Parts, dt: number) {
  const s = bossPose()
  const k = snap ? 1 : 1 - Math.exp(-dt * FOLLOW)
  snap = false
  drawn.x += (s.x - drawn.x) * k
  drawn.z += (s.z - drawn.z) * k
  drawn.face += ((((s.face - drawn.face + 540) % 360) - 180) * k)
  const t = Transform.getMutable(p.root)
  t.position = Vector3.create(drawn.x, height, drawn.z)
  // the model's face looks down its -z: turned so that is the way it faces
  t.rotation = Quaternion.fromEulerDegrees(0, drawn.face + 180, 0)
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

/** The heart amps: where the server put them, bobbing and spinning, popped ones gone. */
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
    show(sh, !!b?.shielded && isCombat(ph) && !dying)
    if (dying) return

    const dizzy = !!b && b.dizzyUntil > now
    const target = dizzy ? BOSS.y - BOSS.staggerDrop : BOSS.y
    height += (target - height) * (1 - Math.exp(-dt * 4))
    placeBoss(p, dt)

    // dizzy it slumps; walking it stomps, standing it dances; in the last phase its heart is out and throbbing
    const exposed = ph === Phase.P3 ? 'Exposed' : ''
    if (dizzy) play(p, 'Dizzy')
    else play(p, (isCombat(ph) && bossPose().walking ? 'Walk' : 'Dance') + exposed)
    heartHit(p)
  })
}
