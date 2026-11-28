import {
  AssetLoad, engine, Entity, GltfContainer, GltfNodeModifiers, Material, Physics, PlayerIdentityData, Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector2, Vector3 } from '@dcl/sdk/math'

import { arenaLoaded, onArenaLoad, onArenaUnload } from './arena'
import { keyBusy } from './floor'
import { ARENA, KEYS, PADS, keyCell, keyCentre } from '../shared/layout'

/**
 * The arena's keyboard answers the feet: the keys under and right round anyone on it light up, together, in a colour
 * that runs smoothly through the candy colours as time goes by (never red: the boss's danger colour), and when they step off, the key dims in a few steps back to the plain
 * key, leaving a fading trail behind a runner. Every client draws it for every avatar it sees, from their positions,
 * so nothing is sent.
 *
 * The floor's keys are merged into one model per tile of 3 x 3 keys, so a lit key is a copy of a key (Arena_KeyLit,
 * a hair larger all round) laid over it, from a pool made while the arena is loaded. Kept cheap:
 * - two textures shared by every lit key, the key's cell picked by their offset / tiling, preloaded: the keycaps atlas
 *   (the floor keys' own: slate body, white letter; never tinted, so the letter keeps its colour) and its glow mask
 *   (keys_lit_glow.png: bright in the middle, dimmer to the rim and sides, nothing on the letter). The key's colour
 *   is all glow, through the mask: lit from inside
 * - a copy just painted (GltfNodeModifiers) goes on showing its old look for a few frames, so a copy is always painted
 *   out of sight and shown only READY_MS later: keys a runner comes near are painted ahead, sunk inside the floor key,
 *   and pop up in place when stood on; each step of a fade is painted ahead on a copy tucked inside the shown one,
 *   which takes over when its time comes. At no glow the copy looks just like the floor key, so the last step blends in
 * - idle copies are hidden; none casts a shadow; the feet are checked 30 times a second, not every frame
 *
 * Keys whose tile is red, falling or coming back in the keyboard collapse (src/client/floor.ts) never light: red wins.
 *
 * The landing on the way in (src/client/drop.ts) lights them too, from the same pool: the key landed on, then the ring
 * of keys round it, and the next, racing out one ring at a time in rainbow colours (landingRipple).
 *
 * The jump pads (round keys with an up icon on the floor) throw the local player standing on one up and the way
 * they face.
 */

const MODEL = 'assets/scene/models/Arena_KeyLit.glb'
const ATLAS = 'assets/scene/models/textures/keycaps.png'
const GLOW = 'assets/scene/models/textures/keys_lit_glow.png'

/** copies of a key shared by all lit keys: one shown per lit key, the steps readied after it, and keys about to light */
const POOL = 256
/** keys whose centre is this close to a runner light up (with a 1.6 m pitch: the 2 x 2 keys round their feet) ... */
const LIT_R = 1.25
/** ... and keys this close are painted ahead, so they light the moment they are reached */
const NEAR_R = 2.25
/** one there-and-back of the colours (shown in candyColor) */
const HUE_MS = 5600
/** a key stays fully lit this long after its runner leaves, then fades */
const LINGER_MS = 100
/** going out: this many dimmer glows, each shown FADE_STEP_MS, then the plain key (many small jumps read as a fade) */
const FADE_STEPS = 6
const FADE_STEP_MS = 1000 / 30
/** a copy painted ahead waits this far down, inside the floor key */
const SINK = 0.14
/** a painted copy stays out of sight at least this long, until its new look shows */
const READY_MS = 120
/** a fading key keeps enough dimmer steps painted ahead for each to load; a key stood on keeps one less ready */
const AHEAD = Math.ceil(READY_MS / FADE_STEP_MS) + 1
const AHEAD_STOOD = AHEAD - 1
/** a key painted ahead is let go when no runner has been near for NEAR_MS, repainted in the colour of now after STALE_MS */
const NEAR_MS = 250
const STALE_MS = 900
/** a step painted inside the shown copy is this much smaller and lower, so it stays hidden inside it */
const TUCK_SCALE = 0.985
const TUCK_DROP = 0.01
/** the feet and the fades are looked at 30 times a second (a fade step is only as exact as this) */
const TICK = 1 / 30
/** a step falls due this much early, so steps one tick apart are not pushed to the tick after by timer jitter */
const SLACK_MS = 8
/**
 * how bright a lit key glows: its colour times its glow mask times this. The scene's materials use another scale than
 * the models' (whose glow is capped at 0.6): this is the value tuned in-world in the boss-fight scene
 */
const GLOW_INTENSITY = 1.1
/** about how bright the plain key looks beside that glow (its lit slate body); sets the fade's tail */
const PLAIN = 0.1
/** the atlas's legends in cell order (asset_pipeline/lib/paint.py KEY_LEGENDS), LEGEND_GRID cells a row */
const LEGENDS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const LEGEND_GRID = 8
const CELL = Vector2.create(1 / LEGEND_GRID, 1 / LEGEND_GRID)
const QWERTY = ['ZXCVBNM', 'ASDFGHJKL', 'QWERTYUIOP', '1234567890']
/** keys this close to a pad's centre are under it: never lit */
const UNDER_PAD = PADS.radius + 0.6
/** the landing's rings of keys: a new one every ringMs, each lit for `lit` rings' time, this many rings out */
const RIPPLE = { ringMs: 110, lit: 2, rings: 9 }

type Copy = { e: Entity; free: boolean }
/** a copy painted for brightness step `level` (0 full, FADE_STEPS the dimmest), out of sight; it may show from `ready` */
type Step = { cp: Copy; level: number; ready: number }
/**
 * A key lit or about to be: its colour (fixed when first painted) and whose rainbow it came from, the copy shown (none
 * yet while only painted ahead), its step and when it began, the copies painted ahead (in order), and when a runner
 * was last on it (seen) and near it.
 */
type Lit = {
  id: string; c: number; r: number; col: Color3; runner: string
  front: Copy | null; level: number; shownAt: number; queue: Step[]
  seen: number; near: number
}

/** the landing's ripple going on: from key (c, r), since `at` (ms); its rings, each its copies once painted ahead
 * (sunk) and whether they are up */
type Ripple = { c: number; r: number; at: number; rings: { copies: Copy[]; painted: boolean; up: boolean; done: boolean }[] }
let ripple: Ripple | null = null

let copies: Copy[] = []
const lit = new Map<string, Lit>()
const padReadyAt = new Map<number, number>()
let preload: Entity | null = null
let acc = 0

const parked = () => Vector3.create(ARENA.x, ARENA.y - 3, ARENA.z)

/** The letter printed on floor key (c, r): every block the same (asset_pipeline/models/arena.py letter()). */
function letter(c: number, r: number) {
  const bc = c % KEYS.block
  const br = r % KEYS.block
  const row = QWERTY[br % QWERTY.length]
  return row[(bc + 2 * Math.floor(br / QWERTY.length)) % row.length]
}

/** Where a letter's face sits in the atlas (texture offset: the cell's bottom-left corner, uv origin bottom-left). */
function cellOffset(ch: string) {
  const i = Math.max(0, LEGENDS.indexOf(ch))
  return Vector2.create((i % LEGEND_GRID) / LEGEND_GRID, 1 - (Math.floor(i / LEGEND_GRID) + 1) / LEGEND_GRID)
}

function hsv(h: number, s: number, v: number) {
  const i = Math.floor(h * 6)
  const f = h * 6 - i
  const p = v * (1 - s)
  const q = v * (1 - f * s)
  const t = v * (1 - (1 - f) * s)
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6]
  return Color3.create(r, g, b)
}

/** the colours lit keys run through: round the colour wheel from golden yellow over green, blue and violet to hot
 * pink, and back the same way (never through red: the boss's danger colour), so it changes smoothly all along */
const HUE_FROM = 0.12
const HUE_TO = 0.9

/** A colour of that run, x of the way (one there-and-back for every 1). */
export function candyColor(x: number) {
  const p = (((x % 1) + 1) % 1) * 2
  return hsv(HUE_FROM + (HUE_TO - HUE_FROM) * (p < 1 ? p : 2 - p), 0.85, 1)
}

/** The colour now, for a runner (each starts at their own place in the run). */
export function hueNow(runner: string) {
  let off = 0
  for (let i = 0; i < runner.length; i++) off = (off * 31 + runner.charCodeAt(i)) % 997
  return candyColor(Date.now() / HUE_MS + off / 997)
}

function underPad(c: number, r: number) {
  const k = keyCentre(c, r)
  return PADS.at.some(([px, pz]) => Math.hypot(k.x - px, k.z - pz) < UNDER_PAD)
}

/**
 * How bright step `level` glows. The eye sees ratios, not differences, so each step takes the same fraction off the
 * key's whole brightness (glow + plain body), from full glow down to the plain key one step past FADE_STEPS.
 */
function glowAt(level: number) {
  if (level <= 0) return GLOW_INTENSITY
  const q = Math.pow(PLAIN / (PLAIN + GLOW_INTENSITY), 1 / (FADE_STEPS + 1))
  return Math.max(0, (PLAIN + GLOW_INTENSITY) * Math.pow(q, level) - PLAIN)
}

function paint(e: Entity, c: number, r: number, col: Color3, level: number) {
  const cell = cellOffset(letter(c, r))
  GltfNodeModifiers.createOrReplace(e, {
    modifiers: [{
      path: '',
      castShadows: false,
      material: {
        material: {
          $case: 'pbr',
          pbr: {
            texture: Material.Texture.Common({ src: ATLAS, offset: cell, tiling: CELL }),
            albedoColor: Color4.White(),
            emissiveTexture: Material.Texture.Common({ src: GLOW, offset: cell, tiling: CELL }),
            emissiveColor: col,
            emissiveIntensity: glowAt(level),
            roughness: 0.4,
            specularIntensity: 0.2,      // little shine: a grey sheen washes the colour out
            metallic: 0
          }
        }
      }
    }]
  })
}

function keyTop(c: number, r: number) {
  const k = keyCentre(c, r)
  return Vector3.create(ARENA.x + k.x, ARENA.y, ARENA.z + k.z)
}

function release(cp: Copy) {
  const t = Transform.getMutable(cp.e)
  t.position = parked()
  t.scale = Vector3.One()
  VisibilityComponent.getMutable(cp.e).visible = false
  cp.free = true
}

/** Let go of the key's copies painted ahead, from the `from`th on. */
function drop(l: Lit, from = 0) {
  for (const s of l.queue.splice(from)) release(s.cp)
}

function putOut(l: Lit) {
  if (l.front) release(l.front)
  drop(l)
  lit.delete(l.id)
}

/**
 * A free copy. When none is and `must`: keys only painted ahead are let go first, then the key no one has stood on
 * longest goes out (never `keep`).
 */
function take(keep: Lit | null, must: boolean): Copy | null {
  let cp = copies.find((x) => x.free)
  if (!cp && must) {
    const rank = (l: Lit) => (l.front ? l.seen : l.near - 1e13)
    let victim: Lit | null = null
    for (const l of lit.values()) if (l !== keep && (!victim || rank(l) < rank(victim))) victim = l
    if (victim) putOut(victim)
    cp = copies.find((x) => x.free)
  }
  if (cp) cp.free = false
  return cp ?? null
}

/** Paint step `level` of a key onto a copy out of sight: tucked inside the shown copy, or sunk in the floor key. */
function ready(l: Lit, level: number, now: number, must: boolean) {
  const cp = take(l, must)
  if (!cp) return false
  paint(cp.e, l.c, l.r, l.col, level)
  const top = keyTop(l.c, l.r)
  const t = Transform.getMutable(cp.e)
  if (l.front) {
    t.position = Vector3.create(top.x, top.y - TUCK_DROP, top.z)
    t.scale = Vector3.create(TUCK_SCALE, TUCK_SCALE, TUCK_SCALE)
  } else {
    t.position = Vector3.create(top.x, top.y - SINK, top.z)
    t.scale = Vector3.One()
  }
  VisibilityComponent.getMutable(cp.e).visible = true
  l.queue.push({ cp, level, ready: now + READY_MS })
  return true
}

/** The next copy painted ahead takes over, in place: out of the floor key (the first) or out of the shown one. */
function swap(l: Lit, now: number) {
  const s = l.queue.shift()
  if (!s) return
  if (l.front) release(l.front)
  const t = Transform.getMutable(s.cp.e)
  t.position = keyTop(l.c, l.r)
  t.scale = Vector3.One()
  l.front = s.cp
  l.level = s.level
  l.shownAt = now
}

/** A runner is near key (c, r), and on it when `on`: paint it ahead if it is not yet. */
function touch(c: number, r: number, runner: string, now: number, on: boolean) {
  const id = c + ':' + r
  let l = lit.get(id)
  if (!l) {
    l = { id, c, r, col: hueNow(runner), runner, front: null, level: 0, shownAt: 0, queue: [], seen: 0, near: now }
    if (!ready(l, 0, now, on)) return
    lit.set(id, l)
  }
  l.near = now
  if (on) l.seen = now
}

/** Light the keys round one runner standing at (x, y, z), and paint the ones a step further ahead. */
function feet(id: string, x: number, y: number, z: number, now: number) {
  const dy = y - ARENA.y
  if (dy < -0.4 || dy > 1.4) return
  const lx = x - ARENA.x
  const lz = z - ARENA.z
  const cell = keyCell(lx, lz)
  if (!cell) return
  for (let dc = -2; dc <= 2; dc++) {
    for (let dr = -2; dr <= 2; dr++) {
      const c = cell.c + dc
      const r = cell.r + dr
      if (c < 0 || r < 0 || c >= KEYS.nx || r >= KEYS.nz) continue
      const k = keyCentre(c, r)
      const d = Math.hypot(k.x - lx, k.z - lz)
      if (d > NEAR_R || underPad(c, r) || keyBusy(c, r)) continue
      touch(c, r, id, now, d <= LIT_R)
    }
  }
}

/** A key only painted ahead: it shows once stood on and loaded; let go when left behind; repainted when its colour is old. */
function waiting(l: Lit, now: number) {
  const s = l.queue[0]
  if (!s) return putOut(l)
  if (l.seen) {
    if (now >= s.ready) swap(l, now)
    return
  }
  if (now - l.near > NEAR_MS) return putOut(l)
  if (now - s.ready > STALE_MS - READY_MS) {
    l.col = hueNow(l.runner)
    paint(s.cp.e, l.c, l.r, l.col, 0)
    s.ready = now + READY_MS
  }
}

/**
 * Move a lit key along: brighter again when stood on, dimmer when left. A step only takes over once it has loaded,
 * and the next steps are painted ahead, so each shows for FADE_STEP_MS (to the tick).
 */
function update(l: Lit, now: number) {
  if (lit.get(l.id) !== l) return
  if (!l.front) return waiting(l, now)
  if (now - l.seen <= LINGER_MS) {
    if (l.level > 0) {
      // brighter again: full glow, painted inside, takes over once loaded
      const s = l.queue[0]
      if (s && s.level === 0) {
        if (now >= s.ready) swap(l, now)
      } else {
        drop(l)
        ready(l, 0, now, true)
      }
      return
    }
    // full glow: keep the first dim steps painted, for the moment the runner leaves
    drop(l, AHEAD_STOOD)
    while (l.queue.length < AHEAD_STOOD) {
      const next = (l.queue.length ? l.queue[l.queue.length - 1].level : 0) + 1
      if (next > FADE_STEPS || !ready(l, next, now, false)) break
    }
    return
  }
  // going out. A brighter step painted for a runner who has gone again is not wanted
  while (l.queue.length && l.queue[0].level <= l.level) release(l.queue.shift()!.cp)
  const s = l.queue[0]
  if (s) {
    const due = l.level === 0 ? l.seen + LINGER_MS : l.shownAt + FADE_STEP_MS
    if (now + SLACK_MS >= Math.max(due, s.ready)) swap(l, now)
  } else if (l.level >= FADE_STEPS) {
    if (now + SLACK_MS >= l.shownAt + FADE_STEP_MS) putOut(l)
    return
  }
  while (l.queue.length < AHEAD) {
    const next = (l.queue.length ? l.queue[l.queue.length - 1].level : l.level) + 1
    if (next > FADE_STEPS) break
    if (!ready(l, next, now, true)) return putOut(l)
  }
}

/**
 * The jump pads: standing on one throws the local player up and a little the way they face (PADS.out sideways per 1
 * up), off the pad. Only from standing on it (its top PADS.top over the keys): never while in the air above it.
 */
function pads(now: number) {
  const tr = Transform.getOrNull(engine.PlayerEntity)
  if (!tr) return
  const p = tr.position
  const dy = p.y - ARENA.y
  if (dy < -0.1 || dy > PADS.top + 0.25) return
  for (let i = 0; i < PADS.at.length; i++) {
    const [px, pz] = PADS.at[i]
    if (Math.hypot(p.x - (ARENA.x + px), p.z - (ARENA.z + pz)) > PADS.radius) continue
    if (now < (padReadyAt.get(i) ?? 0)) continue
    padReadyAt.set(i, now + PADS.cooldownMs)
    const f = Vector3.rotate(Vector3.Forward(), tr.rotation)
    const flat = Math.hypot(f.x, f.z) || 1
    const dir = Vector3.normalize(Vector3.create((f.x / flat) * PADS.out, 1, (f.z / flat) * PADS.out))
    Physics.applyImpulseToPlayer(dir, PADS.mag)
  }
}

/** The landing on the way in at (x, z): the key landed on lights up, then the rings of keys round it, one ring at a
 * time, racing out in rainbow colours (src/client/drop.ts). */
export function landingRipple(x: number, z: number) {
  const cell = keyCell(x - ARENA.x, z - ARENA.z)
  if (!cell) return
  ripple = { c: cell.c, r: cell.r, at: Date.now(), rings: [] }
  for (let k = 0; k < RIPPLE.rings; k++) ripple.rings.push({ copies: [], painted: false, up: false, done: false })
}

/** The landing's ripple: each ring painted ahead out of sight, up when its time comes, out a little later. Keys lit
 * by feet, under a pad or in the collapse are left alone. */
function rippleTick(now: number) {
  const rp = ripple
  if (!rp) return
  for (let k = 0; k < rp.rings.length; k++) {
    const ring = rp.rings[k]
    const from = rp.at + k * RIPPLE.ringMs
    if (!ring.painted && now >= from - READY_MS - 2 * TICK * 1000) {
      ring.painted = true
      const col = candyColor(k / 12)
      for (let c = rp.c - k; c <= rp.c + k; c++) {
        for (let r = rp.r - k; r <= rp.r + k; r++) {
          if (Math.max(Math.abs(c - rp.c), Math.abs(r - rp.r)) !== k) continue
          if (c < 0 || r < 0 || c >= KEYS.nx || r >= KEYS.nz || underPad(c, r) || keyBusy(c, r) || lit.has(c + ':' + r)) continue
          const cp = take(null, false)
          if (!cp) break
          paint(cp.e, c, r, col, 0)
          const top = keyTop(c, r)
          Transform.getMutable(cp.e).position = Vector3.create(top.x, top.y - SINK, top.z)
          VisibilityComponent.getMutable(cp.e).visible = true
          ring.copies.push(cp)
        }
      }
    }
    if (ring.painted && !ring.up && now >= from) {
      ring.up = true
      for (const cp of ring.copies) {
        const t = Transform.getMutable(cp.e)
        t.position = Vector3.create(t.position.x, ARENA.y, t.position.z)
      }
    }
    if (!ring.done && now >= from + RIPPLE.lit * RIPPLE.ringMs) {
      ring.done = true
      for (const cp of ring.copies) release(cp)
      ring.copies = []
    }
  }
  if (rp.rings.every((g) => g.done)) ripple = null
}

function keysSystem(dt: number) {
  acc += dt
  if (acc < TICK) return
  acc = 0
  if (!arenaLoaded() || copies.length === 0) return
  const now = Date.now()
  let me = false
  for (const [e, id] of engine.getEntitiesWith(PlayerIdentityData)) {
    const tr = Transform.getOrNull(e)
    if (!tr) continue
    if (e === engine.PlayerEntity) me = true
    feet(id.address, tr.position.x, tr.position.y, tr.position.z, now)
  }
  if (!me) {
    const tr = Transform.getOrNull(engine.PlayerEntity)
    if (tr) feet('me', tr.position.x, tr.position.y, tr.position.z, now)
  }
  pads(now)
  rippleTick(now)
  for (const l of [...lit.values()]) {
    if (keyBusy(l.c, l.r)) putOut(l)
    else update(l, now)
  }
}

/** The pool of lit keys and the textures, while the arena is loaded. */
function makePool() {
  for (let i = 0; i < POOL; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: parked() })
    GltfContainer.create(e, { src: MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    VisibilityComponent.create(e, { visible: false })
    copies.push({ e, free: true })
  }
  // the textures, so the first key lit shows at once
  preload = engine.addEntity()
  AssetLoad.create(preload, { assets: [ATLAS, GLOW] })
}

function dropPool() {
  lit.clear()
  ripple = null
  for (const cp of copies) engine.removeEntity(cp.e)
  copies = []
  if (preload !== null) engine.removeEntity(preload)
  preload = null
}

export function setupKeys() {
  onArenaLoad(makePool)
  onArenaUnload(dropPool)
  engine.addSystem(keysSystem)
}
