import {
  Animator, Billboard, BillboardMode, engine, Entity, GltfContainer, MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

import {
  ATK, Atk, Attack, FLOOR, SLAM_CLIPS, attackLength, bar, barCount, barOn, barPos, bomb, bombCount, discoBalls,
  discoLandings, discoPath,
  glitchCopies, glitchRound, glitchRounds, glitterStrikes, glitterWarnAt, PUSH, slamPaws
} from '../../shared/attacks'
import { BOSS } from '../../shared/fight'
import { ARENA } from '../../shared/layout'
import { BossAttack, isCombat } from '../../shared/schemas'
import { arenaLoaded, onArenaLoad, onArenaUnload } from '../world/arenaLoader'
import { currentPlace } from '../world/places'
import { FX, UV, popIn } from '../player/skillFx'
import { report } from '../report'
import { boss, bossPose, ofShownRaid, partyPhase, serverNow } from '../sync'
import { AWAY, MODELS, TEXTURES, glowMaterial, setVisible } from '../util'

/**
 * How the boss's attacks look (shared/attacks.ts), drawn by every client from the synced attack (BossAttack) and the
 * time since it began, frame by frame: nothing is spawned or sent, so a player arriving mid-attack sees it as it is.
 * Every warning is the same red circle on the floor (the danger red, a pinkish red) inside a see-through red wall of
 * light (both one model: Arena_WallDanger), shown until the hit is over (so standing outside it is safe); every ring an
 * impact throws out over the floor is the same red. The players' own aiming circles are warm white (src/client/player/skills.ts).
 * The collapse and the floor shaking at every impact are the floor's (src/client/floor/floor.ts: impacts()); the panda's own
 * moves during an attack (a dance during the collapse, its spin, each slam, standing straight and hiding while it
 * glitches; walking or dancing in the others, as boss.ts has it) are given to src/client/boss/boss.ts by attackLook().
 * - glitter: at each strike a red circle, then a big glint (a four-point star in a thin ring) bursting there and a
 *   red ring racing out over the floor
 * - disco: the spiral of light (arena:Spiral: a line of light in a ribbon of glitter, rings round its foot, turning in
 *   its model's own clip) round the panda; disco balls flying out over the floor and hopping, a red circle where each will land, a red ring
 *   when it does
 * - glitch: the panda flickering out, three copies (arena:Copy 0..2) standing still, flickering out of step, then a
 *   glint and a red ring at each; round after round
 * - bars: red and white candy rollers rolling straight over the floor (Arena_RollerLong across its width,
 *   Arena_RollerShort across its depth), turning as fast as they go, each between the warnings' red walls of light
 *   (Arena_RollerWalls*), as tall as where they hurt (shared/attacks.ts ATK.bars)
 * - slam: red circles where the paws will land, then red rings bursting out from each
 * - bomb: disco balls lobbed high from the panda onto big red circles, bursting the moment they land: a big glint, red
 *   rings and a cloud of red smoke settling over the circle (like the Lightning skill's blue smoke)
 * The pictures are on planes made up front (pools), so they never show as blank squares while their picture loads.
 */

/** the danger red (a pinkish red: asset_pipeline/lib/paint.py DANGER), and how much it glows */
export const DANGER = Color3.create(1, 0.23, 0.42)
const DANGER_GLOW = 0.6
/** no tint: a picture shown in its own colours (the glint's, painted in: asset_pipeline/lib/paint.py glint) */
const WHITE = Color3.White()
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
const FLOOR_Y = ARENA.y + 0.06
/** the red walls' height round a warning */
const WALL_H = 1.1

// --- pools of pictures on planes -----------------------------------------------------------------------------------

type Slot = { e: Entity; alpha: number; color: Color3; shown: boolean }
type Pool = { name: string; tex: string; slots: Slot[]; used: number; face: boolean }

function makePool(name: string, n: number, tex: string, uvs: number[] | undefined, face: boolean): Pool {
  const p: Pool = { name, tex, slots: [], used: 0, face }
  for (let i = 0; i < n; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY, scale: Vector3.Zero() })
    MeshRenderer.setPlane(e, uvs)
    if (face) Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
    const s: Slot = { e, alpha: -1, color: WHITE, shown: true }
    paint(p, s, WHITE, 0, 0)
    p.slots.push(s)
  }
  return p
}

function paint(p: Pool, s: Slot, color: Color3, alpha: number, glow: number) {
  glowMaterial(s.e, p.tex, color, glow * alpha, alpha)
  s.alpha = alpha
  s.color = color
}

/** Show the next picture of pool p this frame: at `at`, `size` across, lying on the floor unless the pool faces the
 * camera, in `color`, `alpha` see-through. (A change of size alone takes no new material.) */
function put(p: Pool, at: Vector3, size: number, color: Color3, alpha: number, glow = 1.1) {
  const s = p.slots[p.used]
  if (!s) {
    ranOut(p.name)
    return
  }
  p.used++
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 12) / 12
  if (Math.abs(a - s.alpha) > 0.01 || s.color !== color) paint(p, s, color, a, glow)
  const t = Transform.getMutable(s.e)
  t.position = at
  t.scale = Vector3.create(size, size, 1)
  if (!p.face) t.rotation = FLAT
  s.shown = true
}

/** Put away every picture of the pool not used this frame. */
function settle(p: Pool) {
  for (let i = p.used; i < p.slots.length; i++) {
    const s = p.slots[i]
    if (!s.shown) continue
    s.shown = false
    Transform.getMutable(s.e).position = AWAY
    if (s.alpha !== 0) paint(p, s, s.color, 0, 0)
  }
  p.used = 0
}

let pools: Pool[] = []
let shocks: Pool
let glints: Pool

/** models moved about each frame, hidden when not used: the red walls round the warnings, the disco balls, the rollers
 * and their walls of light (the long ones, the short ones) */
type Model = { e: Entity; shown: boolean }
type Models = { name: string; list: Model[]; used: number }
const marks: Models = { name: 'warnings', list: [], used: 0 }
const balls: Models = { name: 'disco balls', list: [], used: 0 }
const rollersLong: Models = { name: 'long rollers', list: [], used: 0 }
const rollersShort: Models = { name: 'short rollers', list: [], used: 0 }
const rollerWallsLong: Models = { name: 'long rollers\' walls', list: [], used: 0 }
const rollerWallsShort: Models = { name: 'short rollers\' walls', list: [], used: 0 }
const rollerParts = [rollersLong, rollersShort, rollerWallsLong, rollerWallsShort]
/** the rollers' radius (asset_pipeline/models/arena.py ROLLER: keep in step) */
const ROLLER_R = 0.39
const copies: { root: Entity; model: Entity }[] = []
/** the glitch whose copies were last told to stand (Attack.id) */
let stoodFor = -1

/** A copy standing still: its Stand clip playing (with none, a model can play a clip of its own: the dance). Replaced
 * whole as each glitch starts, so it is always sent: the copies reloaded with the arena come from the renderer's cache
 * and can miss the states sent before. */
function stand(model: Entity) {
  Animator.createOrReplace(model, { states: [{ clip: 'Stand', playing: true, loop: true, speed: 1, weight: 1 }] })
}
/** the bombs' clouds of smoke, each its own emitter, gone once it has faded (an emitter used again with the same
 * settings did not fire again: some bombs blew with no smoke), and the bombs that have blown (attack id and ball) */
const smokes: { e: Entity; until: number }[] = []
const SMOKE_MS = 2500
const blown = new Set<number>()
let spiral: Entity | null = null

/** A set asked this frame for more than it has (sized too small for what an attack draws): told the server's log
 * (once a session), so it shows up there, not as something quietly missing in a fight. */
function ranOut(name: string) {
  report('attackFx: not enough ' + name + ' made for what an attack draws (src/client/boss/attackFx.ts)')
}

function makeModels(m: Models, n: number, file: string) {
  m.list = []
  for (let i = 0; i < n; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: AWAY })
    GltfContainer.create(e, { src: MODELS + file, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    VisibilityComponent.create(e, { visible: false })
    m.list.push({ e, shown: false })
  }
}

/** how long (ms) a disco ball takes to shrink away after its last hop */
const BALL_GONE = 300

/** As many balls as can be in the air at once, in the attack that needs the most: one thrown every `gap`, each shown
 * from its throw till it is gone (the disco's after its flight, its hops and BALL_GONE; a bomb's as it lands). */
function ballsAtOnce() {
  const D = ATK.disco
  const B = ATK.bomb
  const disco = D.flight + D.hops.reduce((s, h) => s + h[0], 0) + BALL_GONE
  return Math.max(Math.min(Math.max(...D.balls), Math.ceil(disco / D.gap)),
    Math.min(Math.max(...B.balls), Math.ceil(B.flight / B.gap)))
}

/** When each warning shows (ms into its attack: `from`, till before `till`), as drawn and as counted for the set of
 * them: a glitter wave's circles, a disco ball's landing at `t`, a bomb, a slam wave's paws. */
type Span = { from: number; till: number }
const glitterWarn = (wave: number): Span =>
  ({ from: glitterWarnAt(wave), till: glitterWarnAt(wave) + ATK.glitter.warn + ATK.glitter.hit + 120 })
const discoWarn = (t: number): Span => ({ from: t - ATK.disco.warn, till: t + ATK.disco.hit + 80 })
const bombWarn = (b: { thrown: number; blows: number }): Span => ({ from: b.thrown, till: b.blows + ATK.bomb.hit + 80 })
const slamWarn = (wave: number): Span => {
  const S = ATK.slam
  return { from: wave * S.wave - S.lead, till: wave * S.wave + S.rise + S.down + S.hit }
}
const shows = (s: Span, t: number) => t >= s.from && t < s.till
/** how far (0..1) t is through span s */
const along = (s: Span, t: number) => (t - s.from) / (s.till - s.from)
/** 0 .. n - 1 */
const upTo = (n: number) => [...Array(n).keys()]

/** When each burst shows (ms into its attack), as drawn: its red rings racing out over the floor, and its star: a
 * glitter wave's, a disco ball's landing at `t`, a bomb's, a glitch round's copies', a slam wave's paws'. */
const glitterBurst = (wave: number): Span => {
  const from = glitterWarnAt(wave) + ATK.glitter.warn
  return { from, till: from + 320 }
}
const discoBurst = (t: number): Span => ({ from: t, till: t + 380 })
const bombBurst = (b: { blows: number }): Span => ({ from: b.blows, till: b.blows + 450 })
const glitchBurst = (round: number): Span => {
  const from = round * ATK.glitch.total + ATK.glitch.burst
  return { from, till: from + 350 }
}
const slamBurst = (wave: number): Span => {
  const from = wave * ATK.slam.wave + ATK.slam.rise + ATK.slam.down
  return { from, till: from + 450 }
}

/** Every bomb of the most thrown (when each is thrown and blows: where does not matter here). */
function mostBombs() {
  const most = Math.max(...ATK.bomb.balls)
  const a: Attack = { id: 0, kind: Atk.BOMB, at: 0, seed: 0, n: 0, pts: Array(most * 2).fill(0) }
  return upTo(most).map((k) => bomb(a, k))
}

/** Each attack's bursts at its most (balls, waves, rounds), each with how many rings and stars it shows as drawn
 * below: a glitter strike a ring and a star, a disco landing a ring, a bomb two rings and a star, each glitch copy a
 * ring and a star, each slam paw two rings. */
function bursts() {
  const G = ATK.glitter
  return [
    upTo(Math.max(...G.waves)).map((w) => ({ ...glitterBurst(w), rings: G.strikes, stars: G.strikes })),
    upTo(Math.max(...ATK.disco.balls))
      .flatMap((k) => discoPath(k, ARENA.x, ARENA.z, 0).map((l) => ({ ...discoBurst(l.t), rings: 1, stars: 0 }))),
    mostBombs().map((b) => ({ ...bombBurst(b), rings: 2, stars: 1 })),
    upTo(Math.max(...ATK.glitch.rounds)).map((k) => ({ ...glitchBurst(k), rings: 3, stars: 3 })),
    upTo(Math.max(...ATK.slam.waves)).map((w) => ({ ...slamBurst(w), rings: 4, stars: 0 }))
  ]
}

/** As many rings as can show at once: the attack that shows the most, and the boss's push (one, with any attack). */
const ringsAtOnce = () => Math.max(...bursts().map((b) => mostAtOnce(b.map((s) => ({ ...s, n: s.rings }))))) + 1
/** As many stars as can show at once, in the attack that shows the most. */
const starsAtOnce = () => Math.max(...bursts().map((b) => mostAtOnce(b.map((s) => ({ ...s, n: s.stars })))))

/** The most warnings showing at one moment, of these (each `n` circles). */
function mostAtOnce(spans: (Span & { n: number })[]) {
  let most = 0
  for (const s of spans) most = Math.max(most, spans.reduce((c, o) => c + (shows(o, s.from) ? o.n : 0), 0))
  return most
}

/** As many warnings as can show at once, in the attack that shows the most (at its most balls, waves). */
function marksAtOnce() {
  const G = ATK.glitter
  const S = ATK.slam
  const glitter = mostAtOnce(upTo(Math.max(...G.waves)).map((w) => ({ ...glitterWarn(w), n: G.strikes })))
  const disco = mostAtOnce(upTo(Math.max(...ATK.disco.balls))
    .flatMap((k) => discoPath(k, ARENA.x, ARENA.z, 0).map((l) => ({ ...discoWarn(l.t), n: 1 }))))
  const bombs = mostAtOnce(mostBombs().map((b) => ({ ...bombWarn(b), n: 1 })))
  const slams = mostAtOnce(upTo(Math.max(...S.waves)).map((w) => ({ ...slamWarn(w), n: 2 })))
  return Math.max(glitter, disco, bombs, slams)
}

/** As many rollers of a kind as can be on their way at once (all of the attack's that kind, one every ATK.bars.gap):
 * each from `edge` + `past` off the floor's middle to as far the other side (its last moment included), the long ones
 * across the floor's depth (FLOOR.hz), the short ones across its width (FLOOR.hx). */
function rollersAtOnce(edge: number) {
  const B = ATK.bars
  return Math.min(Math.max(...B.count), Math.floor((2 * (edge + B.past) * 1000) / B.speed / B.gap) + 1)
}

function model(m: Models, at: Vector3, rot: Quaternion, scale: Vector3) {
  const o = m.list[m.used++]
  if (!o) {
    ranOut(m.name)
    return
  }
  if (!o.shown) VisibilityComponent.createOrReplace(o.e, { visible: true })
  o.shown = true
  Transform.createOrReplace(o.e, { position: at, rotation: rot, scale })
}

function settleModels(m: Models) {
  for (let i = m.used; i < m.list.length; i++) {
    if (!m.list[i].shown) continue
    m.list[i].shown = false
    VisibilityComponent.createOrReplace(m.list[i].e, { visible: false })
    Transform.getMutable(m.list[i].e).position = AWAY
  }
  m.used = 0
}

function setup() {
  shocks = makePool('red rings', ringsAtOnce(), FX.file, UV.shock, false)
  glints = makePool('stars', starsAtOnce(), FX.file, UV.glint, true)
  pools = [shocks, glints]
}

/** The disco balls, the walls and the rollers, made with the arena (their models load on the way there, not in the
 * lobby); the copies and the spiral are the composite's. */
function setupArenaParts() {
  makeModels(balls, ballsAtOnce(), 'Arena_DiscoBall.glb')
  makeModels(marks, marksAtOnce(), 'Arena_WallDanger.glb')
  for (const size of ['Long', 'Short']) {
    const n = rollersAtOnce(size === 'Long' ? FLOOR.hz : FLOOR.hx)
    makeModels(size === 'Long' ? rollersLong : rollersShort, n, 'Arena_Roller' + size + '.glb')
    makeModels(size === 'Long' ? rollerWallsLong : rollerWallsShort, n, 'Arena_RollerWalls' + size + '.glb')
  }
  spiral = engine.getEntityOrNullByName('arena:Spiral')
  copies.length = 0
  stoodFor = -1
  for (let i = 0; i < 3; i++) {
    const root = engine.getEntityOrNullByName('arena:Copy ' + i)
    const model = engine.getEntityOrNullByName('arena:Copy Model ' + i)
    if (!root || !model) continue
    stand(model)
    copies.push({ root, model })
  }
}

function dropArenaParts() {
  for (const m of [balls, marks, ...rollerParts]) {
    for (const o of m.list) engine.removeEntity(o.e)
    m.list = []
    m.used = 0
  }
}

// --- the attack now --------------------------------------------------------------------------------------------

/** the last attack read (its copy and length are worked out again only when it changes: the server only adds points) */
let read: { attack: Attack; length: number } | null = null

/** The boss's attack now (as synced), how far in (ms) and how long it lasts, or null. */
export function attackNow(): { attack: Attack; t: number; length: number } | null {
  if (!isCombat(partyPhase())) return null
  const a = ofShownRaid(engine.getEntitiesWith(BossAttack))
  if (!a || !a.kind) return null
  const r = read?.attack
  if (!r || r.id !== a.id || r.kind !== a.kind || r.at !== a.at || r.pts.length !== a.pts.length) {
    const attack: Attack = { id: a.id, kind: a.kind, at: a.at, seed: a.seed, n: a.n, pts: [...a.pts] }
    read = { attack, length: attackLength(attack) }
  }
  const { attack, length } = read!
  const t = serverNow() - a.at
  if (t < 0 || t > length + 500) return null
  return { attack, t, length }
}

/** Where the panda is during a glitch, t in: at the real copy of the round whose copies last burst (null before the
 * first burst: where it stood). */
function glitchAt(a: Attack, t: number) {
  const r = glitchRound(a, t)
  const k = r.t >= ATK.glitch.burst ? r.k : r.k - 1
  if (k < 0) return null
  const g = glitchCopies(a, k)
  return g.copies[g.real]
}

/** What the panda does now: which clip plays (null: its own), which slam wave (each starts it again), how far it has
 * spun (degrees), whether it is hidden (glitched away), and where it is (null: where the server has it). */
export function attackLook(): {
  clip: string | null; wave: number; spin: number; hidden: boolean; at: { x: number; z: number; face: number } | null
} {
  const n = attackNow()
  const none = { clip: null, wave: 0, spin: 0, hidden: false, at: null }
  if (!n) return none
  const { attack: a, t } = n
  switch (a.kind) {
    case Atk.COLLAPSE:
      // a dance on its stage: the robot or the shuffle (each collapse its own)
      return { ...none, clip: a.seed % 2 ? 'Robot' : 'Shuffle' }
    case Atk.DISCO:
      return { ...none, clip: 'Spin', spin: t * 0.54 }
    case Atk.GLITCH: {
      const r = glitchRound(a, t)
      const G = ATK.glitch
      const hidden = r.t < G.flicker ? Math.floor(r.t / 70) % 2 === 0 : r.t < G.burst
      return { ...none, clip: 'Stand', hidden, at: glitchAt(a, t) }
    }
    case Atk.SLAM: {
      const k = Math.floor(t / ATK.slam.wave)
      const s = slamPaws(a, k)
      return { ...none, clip: SLAM_CLIPS[s?.way ?? 0] ?? 'Slam', wave: k }
    }
  }
  return none
}

/** The impacts of attack `a` that hit the floor in the last half second, t ms in: where, how long ago (ms), how far
 * round they shake the floor and how hard, whether as hard all the way out (`even`; else less the further off) and
 * whether they heave it up (`pop`: a blast) (src/client/floor/floor.ts). A few big shakes, not many small ones: the disco's
 * balls shake it only as they first land. */
export function impacts(a: Attack, t: number) {
  const out: { x: number; z: number; age: number; r: number; strength: number; even: boolean; pop: boolean }[] = []
  const add = (x: number, z: number, at: number, r: number, strength: number, even = false, pop = false) => {
    if (t >= at && t - at < 500) out.push({ x, z, age: t - at, r, strength, even, pop })
  }
  if (a.kind === Atk.SLAM) {
    const S = ATK.slam
    for (let k = 0; k * S.wave <= t; k++) {
      for (const p of slamPaws(a, k)?.paws ?? []) add(p.x, p.z, k * S.wave + S.rise + S.down, 30, 0.6, true)
    }
  } else if (a.kind === Atk.DISCO) {
    for (let k = 0; k < discoBalls(a); k++) {
      const l = discoLandings(a, k)[0]
      add(l.x, l.z, l.t, 12, 0.35)
    }
  } else if (a.kind === Atk.GLITCH) {
    for (let k = 0; k < glitchRounds(a); k++) {
      for (const c of glitchCopies(a, k).copies) add(c.x, c.z, k * ATK.glitch.total + ATK.glitch.burst, 12, 0.4)
    }
  } else if (a.kind === Atk.GLITTER) {
    for (const s of glitterStrikes(a)) add(s.x, s.z, glitterWarnAt(s.wave) + ATK.glitter.warn, 5, 0.14)
  } else if (a.kind === Atk.BOMB) {
    for (let k = 0; k < bombCount(a); k++) {
      const b = bomb(a, k)
      add(b.x, b.z, b.blows, 18, 0.8, false, true)
    }
  }
  return out
}

/** The boss's push (shared/attacks.ts PUSH) shown: where and when (Date.now()) it burst; the last one the server told. */
let ring = { x: 0, z: 0, at: 0 }
let toldAt = 0

/** The boss's push bursting at (x, z) now, shown (the local player thrown by it: shown at once). */
export function pushFx(x: number, z: number) {
  ring = { x, z, at: Date.now() }
}

/** The boss's push, t ms after it burst (null: none on). Someone else thrown (the server tells): shown too, unless it
 * is the local player's own, already showing. */
function pushNow() {
  const b = boss()
  if (b && b.pushAt !== toldAt) {
    toldAt = b.pushAt
    if (b.pushAt && serverNow() - b.pushAt < 1000 && Date.now() - ring.at > 1000) pushFx(b.pushX, b.pushZ)
  }
  const t = Date.now() - ring.at
  return t < 500 ? { x: ring.x, z: ring.z, t } : null
}

/** The push's impact for the floor's shake (as impacts()): a blast heaving the floor round it. */
export function pushImpact() {
  const p = pushNow()
  return p ? [{ x: p.x, z: p.z, age: p.t, r: PUSH.radius + 4, strength: 0.7, even: false, pop: true }] : []
}

/** The push: its red ring racing out from the boss to its reach. */
function push() {
  const p = pushNow()
  if (p) shock(p.x, p.z, PUSH.radius / 1.6, p.t / 500)
}

// --- each attack ---------------------------------------------------------------------------------------------------

const at = (x: number, y: number, z: number) => Vector3.create(x, y, z)
const pop = (k: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, k)))

/** A warning at (x, z), `r` round: the red circle on the floor in its see-through red wall (one model), popping up as
 * it shows (`ms`: how long it has shown). */
function warn(x: number, z: number, r0: number, ms: number) {
  const r = r0 * popIn(ms)
  model(marks, at(x, ARENA.y + 0.02, z), Quaternion.Identity(), Vector3.create(r, WALL_H, r))
}

/** An impact's red ring racing out over the floor from (x, z), `k` (0..1) of the way through, `r` round at its start. */
function shock(x: number, z: number, r: number, k: number) {
  put(shocks, at(x, FLOOR_Y + 0.01, z), r * 2 * (0.7 + 0.9 * k), DANGER, 1 - k, DANGER_GLOW * 2)
}

function glitter(a: Attack, t: number) {
  const G = ATK.glitter
  for (const s of glitterStrikes(a)) {
    // the circle until the strike is over; the star and the ring as it bursts
    const w = glitterWarn(s.wave)
    if (shows(w, t)) warn(s.x, s.z, G.radius, t - w.from)
    const sb = glitterBurst(s.wave)
    if (shows(sb, t)) {
      const k = along(sb, t)
      put(glints, at(s.x, ARENA.y + 1.6, s.z), 7 * pop(k * 1.3), WHITE, 1, 1.4)
      shock(s.x, s.z, G.radius, k)
    }
  }
}

/** The spiral of light round the panda during the disco spin (turning in its clip), growing in as the spin starts and
 * shrinking away at the end; written only when it changes. */
function drawSpiral(t: number, len: number) {
  if (!spiral) return
  const grow = Math.min(1, Math.max(0, t / 300), Math.max(0, (len - t) / 300))
  setVisible(spiral, grow > 0)
  if (grow <= 0) return
  const b = bossPose()
  const position = at(b.x, ARENA.y, b.z)
  const now = Transform.get(spiral)
  if (now.scale.x === grow && Vector3.equals(now.position, position)) return
  Transform.createOrReplace(spiral, { position, scale: Vector3.create(grow, grow, grow) })
}

function disco(a: Attack, t: number, len: number) {
  const b = bossPose()
  drawSpiral(t, len)
  const D = ATK.disco
  for (let k = 0; k < discoBalls(a); k++) {
    const L = discoLandings(a, k)
    const thrown = D.first + k * D.gap
    // where the ball is
    if (t >= thrown && t < L[L.length - 1].t + BALL_GONE) {
      let p: Vector3
      if (t < L[0].t) {
        const u = (t - thrown) / D.flight
        p = at(b.x + (L[0].x - b.x) * u, ARENA.y + 6 + (D.ballR - 6) * u + 7 * pop(u), b.z + (L[0].z - b.z) * u)
      } else {
        let i = 0
        while (i < L.length - 1 && t >= L[i + 1].t) i++
        if (i < L.length - 1) {
          const u = (t - L[i].t) / (L[i + 1].t - L[i].t)
          p = at(L[i].x + (L[i + 1].x - L[i].x) * u, ARENA.y + D.ballR + (3.2 - i * 0.5) * pop(u),
            L[i].z + (L[i + 1].z - L[i].z) * u)
        } else p = at(L[i].x, ARENA.y + D.ballR, L[i].z)
      }
      const gone = Math.max(0, t - L[L.length - 1].t) / BALL_GONE
      const s = D.ballR * (1 - gone)
      model(balls, p, Quaternion.fromEulerDegrees(0, t * 0.4 + k * 40, 0), Vector3.create(s, s, s))
    }
    for (const l of L) {
      const w = discoWarn(l.t)
      if (shows(w, t)) warn(l.x, l.z, D.radius, t - w.from)
      const sb = discoBurst(l.t)
      if (shows(sb, t)) shock(l.x, l.z, D.radius, along(sb, t))
    }
  }
}

/** A cloud of red smoke settling over the floor where a bomb blew: a few big clouds over a flat patch the size of its
 * circle, barely drifting, fading (the Lightning skill's smoke, src/client/player/skillFx.ts, in red). */
function smokeAt(x: number, z: number) {
  const e = engine.addEntity()
  smokes.push({ e, until: Date.now() + SMOKE_MS })
  const r = ATK.bomb.radius
  Transform.createOrReplace(e, { position: at(x, ARENA.y + 1, z) })
  ParticleSystem.createOrReplace(e, {
    active: true, rate: 0, lifetime: 1, maxParticles: 10, gravity: 0, loop: false,
    initialSize: { start: 3.5, end: 5.5 }, sizeOverTime: { start: 0.85, end: 1.3 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    initialColor: { start: Color4.create(1, 0.27, 0.45, 0.9), end: Color4.create(0.9, 0.2, 0.38, 0.85) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    texture: { src: TEXTURES + 'p_smoke_cloud.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, billboard: true,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(r * 1.6, 0.1, r * 1.6) }),
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    bursts: { values: [{ time: 0, count: 10, cycles: 1, interval: 0.01, probability: 1 }] }
  })
}

function bombs(a: Attack, t: number) {
  const B = ATK.bomb
  const boss = bossPose()
  for (let k = 0; k < bombCount(a); k++) {
    const b = bomb(a, k)
    // the ball: lobbed high from the panda, gone as it lands (and blows)
    if (t >= b.thrown && t < b.blows) {
      const u = (t - b.thrown) / B.flight
      const p = at(boss.x + (b.x - boss.x) * u, ARENA.y + 6 + (ATK.disco.ballR - 6) * u + 11 * pop(u), boss.z + (b.z - boss.z) * u)
      const s = ATK.disco.ballR
      model(balls, p, Quaternion.fromEulerDegrees(0, t * 0.4 + k * 40, 0), Vector3.create(s, s, s))
    }
    const w = bombWarn(b)
    if (shows(w, t)) warn(b.x, b.z, B.radius, t - w.from)
    // the burst
    const sb = bombBurst(b)
    if (shows(sb, t)) {
      const u = along(sb, t)
      put(glints, at(b.x, ARENA.y + 2, b.z), 12 * pop(u * 1.2), WHITE, 1, 1.4)
      shock(b.x, b.z, B.radius, u)
      put(shocks, at(b.x, FLOOR_Y + 0.02, b.z), B.radius * 2 * (0.3 + 0.8 * u), DANGER, (1 - u) * 0.8, DANGER_GLOW * 2)
      const key = a.id * 64 + k
      if (!blown.has(key)) {
        blown.add(key)
        smokeAt(b.x, b.z)
      }
    }
  }
}

function glitch(a: Attack, t: number) {
  const G = ATK.glitch
  if (a.id !== stoodFor) {
    stoodFor = a.id
    for (const cp of copies) stand(cp.model)
  }
  const r = glitchRound(a, t)
  const g = glitchCopies(a, r.k)
  for (let i = 0; i < copies.length; i++) {
    const c = g.copies[i]
    const cp = copies[i]
    const on = r.t >= G.flicker && r.t < G.burst && Math.sin(r.t / 45 + i * 2.1) < 0.7
    setVisible(cp.root, on)
    setVisible(cp.model, on)
    if (r.t >= G.flicker && r.t < G.burst) {
      Transform.createOrReplace(cp.root, {
        position: at(c.x, BOSS.y, c.z),
        rotation: Quaternion.fromEulerDegrees(0, c.face + 180, 0),
        scale: Vector3.create(BOSS.scale, BOSS.scale, BOSS.scale)
      })
    } else if (shows(glitchBurst(r.k), t)) {
      const k = along(glitchBurst(r.k), t)
      put(glints, at(c.x, ARENA.y + 3, c.z), 11 * pop(k * 1.2), WHITE, 1, 1.4)
      shock(c.x, c.z, G.radius, k)
    }
  }
}

function bars(a: Attack, t: number) {
  for (let k = 0; k < barCount(a); k++) {
    const b = bar(a, k)
    if (t < b.moveAt || !barOn(a, k, t)) continue
    const r = (b.angle * Math.PI) / 180
    const pos = barPos(a, k, t)
    const x = ARENA.x + Math.sin(r) * pos
    const z = ARENA.z + Math.cos(r) * pos
    const yaw = Quaternion.fromEulerDegrees(0, b.angle, 0)
    // (across the way it sweeps: the floor's width sweeping north or south, its depth east or west), rolling: turned
    // as far as it has gone over its radius (its top forwards)
    const long = b.angle % 180 === 0
    const roll = Quaternion.fromEulerDegrees(((pos / ROLLER_R) * (180 / Math.PI)) % 360, 0, 0)
    model(long ? rollersLong : rollersShort, at(x, ARENA.y + ROLLER_R, z), Quaternion.multiply(yaw, roll), Vector3.One())
    model(long ? rollerWallsLong : rollerWallsShort, at(x, ARENA.y, z), yaw, Vector3.One())
  }
}

function slam(a: Attack, t: number) {
  const S = ATK.slam
  const now = Math.floor(t / S.wave)
  // this wave and the next (its paws come a moment early: their circles show from its start); the circles until the
  // hit is over, the rings as the paws land
  for (let k = now; k <= now + 1; k++) {
    const s = slamPaws(a, k)
    if (!s) continue
    const sw = slamWarn(k)
    const sb = slamBurst(k)
    for (const p of s.paws) {
      if (shows(sw, t)) warn(p.x, p.z, S.radius, t - sw.from)
      if (shows(sb, t)) {
        const u = along(sb, t)
        shock(p.x, p.z, S.radius * 1.3, u)
        put(shocks, at(p.x, FLOOR_Y + 0.02, p.z), S.radius * 2 * (0.4 + 0.7 * u), DANGER, (1 - u) * 0.8, DANGER_GLOW * 2)
      }
    }
  }
}

export function setupAttackFx() {
  setup()
  onArenaLoad(setupArenaParts)
  onArenaUnload(dropArenaParts)
  engine.addSystem(function attackFxSystem() {
    const n = arenaLoaded() && currentPlace() === 'arena' ? attackNow() : null
    if (n) {
      const { attack: a, t, length } = n
      if (a.kind === Atk.GLITTER) glitter(a, t)
      else if (a.kind === Atk.DISCO) disco(a, t, length)
      else if (a.kind === Atk.GLITCH) glitch(a, t)
      else if (a.kind === Atk.BARS) bars(a, t)
      else if (a.kind === Atk.SLAM) slam(a, t)
      else if (a.kind === Atk.BOMB) bombs(a, t)
    }
    if (arenaLoaded() && currentPlace() === 'arena') push()
    if (!n) blown.clear()
    for (let i = smokes.length - 1; i >= 0; i--) {
      if (Date.now() < smokes[i].until) continue
      engine.removeEntity(smokes[i].e)
      smokes.splice(i, 1)
    }
    if (!n || n.attack.kind !== Atk.GLITCH) {
      for (const c of copies) {
        setVisible(c.root, false)
        setVisible(c.model, false)
      }
    }
    if (spiral && (!n || n.attack.kind !== Atk.DISCO)) setVisible(spiral, false)
    for (const p of pools) settle(p)
    settleModels(balls)
    settleModels(marks)
    for (const m of rollerParts) settleModels(m)
  })
}
