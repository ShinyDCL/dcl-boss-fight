import { engine, Entity, GltfNodeModifiers, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Quaternion, Vector3 } from '@dcl/sdk/math'

import {
  ATK, Atk, Attack, FLOOR, TC, TILE, TR, rng, tileAt, tileCentre, tileState, tileTimes, underPad
} from '../shared/attacks'
import { ARENA, KEYS, PADS } from '../shared/layout'
import { Phase } from '../shared/schemas'
import { arenaLoaded, onArenaLoad } from './arena'
import { attackNow, impacts } from './attackFx'
import { LIT_GLOW, RED, candyColor, keyLook } from './keyLook'
import { currentPlace } from './places'
import { stageHue } from './sky'
import { bossPose, partyPhase, serverNow } from './state'

/**
 * The arena's floor, tile by tile (3 x 3 keys each, entities arena:Tile <column> <row>: asset_pipeline/scene.py):
 * - the keyboard collapse (shared/attacks.ts COLLAPSE): a tile about to fall lights up red (as a key lit by feet),
 *   then swings down like a trapdoor (hinged on its edge towards the tile that fell just before it, so they go one
 *   after another like dominoes; outwards if none did) and drops away (a jump pad in its middle with it), and comes
 *   back up later; the panda stands on its little stage (arena:Stage) meanwhile. Red wins over everything: a tile
 *   that is red, falling or coming back shows no light show, and no footsteps light its keys (src/client/keys.ts)
 * - the light show, like an RGB keyboard's effects, for the big moments (a player landing on the way in lights the
 *   keys themselves: src/client/keys.ts landingRipple): the fight starting (a rainbow ripple swirling out from the middle,
 *   begun in the way in's last shot: src/client/drop.ts), phases 2 and 3 (a ripple out from the panda in the
 *   phase's colour - its sky's hue: src/client/sky.ts - then tiles twinkling in it, 5 s in all: the phase's calm,
 *   shared/fight.ts FIGHT_TIMING.switchMs, lasts as long), victory (three rainbow ripples
 *   from the panda, then rainbow twinkles)
 * A tile is lit by swapping its one material for the lit keys' look (src/client/keyLook.ts); a new paint shows a few
 * frames late, which a ripple and a warning can take. Only tiles whose look
 * changes are painted again.
 */

/** how far a fallen tile drops (out of sight below the floor), and how far below it starts coming back up */
const DROP = 26
const RISE_FROM = 5
/** a falling tile swings down this far (degrees) over the first `swing` of its fall, then drops; a neighbour that
 * turned red up to `pushMs` before it is the one it falls after (its hinge on that side) */
const TIP = { deg: 100, swing: 0.55, pushMs: 1500 }
const HALF = (TILE * KEYS.pitch) / 2
/** the light show's looks are worked out this often (seconds) */
const TICK = 1 / 20

/** a tile: its entity, column and row, look, collapse state, resting place, and the jump pad in its middle (if any:
 * it falls with it) */
type Tile = {
  e: Entity; c: number; r: number; look: string; state: string; at: Vector3; pad: Entity | null; shaken: boolean
  /** the way it swings down (a unit x, z: away from its hinge) */
  dir: { x: number; z: number }
}
let tiles: Tile[] = []
/** the tiles by tileIndex */
const byIndex = new Map<number, Tile>()
let stage: Entity | null = null
let acc = 0

/** a light show going on: its kind, when it began (ms), from where */
type Show = { kind: 'ripple' | 'rainbow' | 'twinkle'; at: number; x: number; z: number; color: Color3; until: number }
let shows: Show[] = []
let lastPhase = -1
/** the fight's light show already began in the way in's last shot (it doesn't start again when the fight does) */
let fightShowEarly = false

function find() {
  tiles = []
  byIndex.clear()
  for (let c = 0; c < TC; c++) {
    for (let r = 0; r < TR; r++) {
      const e = engine.getEntityOrNullByName('arena:Tile ' + c + ' ' + r)
      if (!e) continue
      const p = tileCentre(c, r)
      const at = Vector3.create(p.x, ARENA.y, p.z)
      tiles.push({ e, c, r, look: '', state: 'up', at, pad: null, shaken: false, dir: { x: 0, z: 1 } })
      byIndex.set(tileIndex(c, r), tiles[tiles.length - 1])
    }
  }
  for (let i = 0; i < PADS.at.length; i++) {
    const e = engine.getEntityOrNullByName('arena:Pad ' + i)
    const at = tileAt(ARENA.x + PADS.at[i][0], ARENA.z + PADS.at[i][1])
    const t = at && tiles.find((v) => v.c === at.c && v.r === at.r)
    if (e && t) t.pad = e
  }
  stage = engine.getEntityOrNullByName('arena:Stage')
}

/** Tile (column, row)'s place in the lists: row * TC + column. */
const tileIndex = (c: number, r: number) => r * TC + c

/** A tile lit up (`look` names the look: only a new one is painted). */
function paint(t: Tile, look: string, color: Color3, glow: number) {
  if (t.look === look) return
  t.look = look
  keyLook(t.e, color, glow)
}

/** A tile back to its plain keys. */
function plain(t: Tile) {
  if (t.look === '') return
  t.look = ''
  GltfNodeModifiers.deleteFrom(t.e)
}

// --- the light show --------------------------------------------------------------------------------------------

function startShows(ph: number, now: number) {
  const b = bossPose()
  if (ph === Phase.P1) shows.push({ kind: 'rainbow', at: now, x: ARENA.x, z: ARENA.z, color: Color3.White(), until: now + 3500 })
  if (ph === Phase.P2 || ph === Phase.P3) {
    const color = stageHue(ph - Phase.P1)
    shows.push({ kind: 'ripple', at: now, x: b.x, z: b.z, color, until: now + 3000 })
    shows.push({ kind: 'twinkle', at: now + 1200, x: b.x, z: b.z, color, until: now + 5000 })
  }
  if (ph === Phase.VICTORY) {
    for (let i = 0; i < 3; i++) {
      shows.push({ kind: 'rainbow', at: now + i * 900, x: b.x, z: b.z, color: Color3.White(), until: now + i * 900 + 3500 })
    }
    shows.push({ kind: 'twinkle', at: now + 2500, x: b.x, z: b.z, color: Color3.White(), until: now + 12000 })
  }
}

/** The fight's light show, started a moment before the fight does (src/client/drop.ts: in the way in's last shot). */
export function startFightShow() {
  if (fightShowEarly || partyPhase() !== Phase.INTRO) return
  fightShowEarly = true
  startShows(Phase.P1, serverNow())
}

/** The light show's colour and glow on a tile now, or null. */
function showOn(t: Tile, now: number): { color: Color3; glow: number; key: string } | null {
  for (const s of shows) {
    const k = now - s.at
    if (k < 0) continue
    const d = Math.hypot(t.at.x - s.x, t.at.z - s.z)
    if (s.kind === 'ripple' || s.kind === 'rainbow') {
      const front = (k / 1000) * 26
      if (Math.abs(d - front) < 4) {
        // (a new look only every twelfth of the run: fewer repaints)
        const x = Math.floor((d / 80 + k / 3000) * 12) / 12
        const color = s.kind === 'rainbow' ? candyColor(x) : s.color
        return { color, glow: LIT_GLOW, key: s.kind + (s.kind === 'rainbow' ? x : s.color.r) }
      }
    } else {
      // twinkles: a few tiles at a time, each lit a quarter of a second
      const slot = Math.floor(k / 250)
      const q = rng(slot * 7919 + t.c * 131 + t.r * 17)
      if (q() < 0.07) {
        const color = s.color.r === 1 && s.color.g === 1 ? candyColor(q()) : s.color
        return { color, glow: 0.9, key: 'tw' + slot }
      }
    }
  }
  return null
}

// --- the collapse --------------------------------------------------------------------------------------------------

/** A tile (and its pad) `y` over its resting place, shaken about by up to `shake`, swung down `tip` degrees about
 * its hinge (its edge behind t.dir). */
function place(t: Tile, y: number, shake: number, tip = 0) {
  const a = (tip * Math.PI) / 180
  // (the hinge stays put: the middle swings down round it)
  const out = HALF * (Math.cos(a) - 1)
  const p = Vector3.create(
    t.at.x + t.dir.x * out + shake * (Math.random() - 0.5),
    t.at.y + y - HALF * Math.sin(a),
    t.at.z + t.dir.z * out + shake * (Math.random() - 0.5)
  )
  const rotation = tip ? Quaternion.fromAngleAxis(tip, Vector3.create(t.dir.z, 0, -t.dir.x)) : Quaternion.Identity()
  for (const e of t.pad ? [t.e, t.pad] : [t.e]) {
    const tr = Transform.getMutable(e)
    tr.position = p
    tr.rotation = rotation
  }
}

/** Which way tile t swings down in collapse `a`, turning red at `warn`: away from the neighbour that turned red last
 * before it (within TIP.pushMs), or out from the floor's middle if none did. */
function tipWay(t: Tile, a: Attack, warn: number) {
  let best: { x: number; z: number } | null = null
  let bestAt = -Infinity
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = t.c + dc
    const r = t.r + dr
    if (c < 0 || r < 0 || c >= TC || r >= TR) continue
    const n = tileTimes(a, c, r, warn - 1)
    if (n && n.warn > warn - TIP.pushMs && n.warn > bestAt) {
      bestAt = n.warn
      best = { x: -dc, z: -dr }
    }
  }
  if (best) return best
  const dx = t.at.x - ARENA.x
  const dz = t.at.z - ARENA.z
  if (Math.abs(dx) / FLOOR.hx >= Math.abs(dz) / FLOOR.hz) return { x: Math.sign(dx) || 1, z: 0 }
  return { x: 0, z: Math.sign(dz) || 1 }
}

/** A tile shown or not, its pad with it. */
function showTile(t: Tile, on: boolean) {
  show(t.e, on)
  if (t.pad) show(t.pad, on)
}

function show(e: Entity, on: boolean) {
  const v = VisibilityComponent.getOrNull(e)
  if (!v || v.visible !== on) VisibilityComponent.createOrReplace(e, { visible: on })
}

/** A tile's place while a collapse goes on (`a`, `ms` in; null: none): red and still, swinging down and dropping
 * away out of sight, coming back up, in place. */
function collapse(t: Tile, a: Attack | null, ms: number, st: string) {
  const tt = a ? tileTimes(a, t.c, t.r, ms) : null
  if (st === 'warn' && t.state !== 'warn' && a && tt) {
    t.dir = tipWay(t, a, tt.warn)
    // (still while red: not left where an impact last shook it)
    if (t.shaken) place(t, 0, 0)
    t.shaken = false
  }
  if (st === 'down' && tt) {
    const k = Math.min(1, (ms - tt.warn - ATK.collapse.warn) / ATK.collapse.fall)
    const s = Math.min(1, k / TIP.swing)
    const d = Math.max(0, (k - TIP.swing) / (1 - TIP.swing))
    place(t, -DROP * d * d, 0, TIP.deg * s * s)
    showTile(t, k < 1)
  } else if (st === 'rising' && tt) {
    const k = Math.min(1, (ms - tt.back) / ATK.collapse.rise)
    showTile(t, true)
    place(t, -RISE_FROM * (1 - k) * (1 - k), 0)
  } else if (st !== 'warn' && t.state !== 'up') {
    showTile(t, true)
    place(t, 0, 0)
  }
  t.state = st
}

/** The floor shaking round the boss's impacts (src/client/attackFx.ts impacts): each tile standing near one jolts
 * about, less the longer ago and (but for an `even` one) the further off, heaved up by a blast (`pop`); settled
 * again after. */
function quake(hits: { x: number; z: number; age: number; r: number; amp: number; even: boolean; pop: boolean }[]) {
  for (const t of tiles) {
    if (t.state !== 'up') continue
    let amp = 0
    let pop = false
    for (const h of hits) {
      const d = Math.hypot(t.at.x - h.x, t.at.z - h.z)
      const a = d < h.r ? h.amp * (1 - h.age / 500) * (h.even ? 1 : 1 - d / h.r) : 0
      if (a > amp) {
        amp = a
        pop = h.pop
      }
    }
    if (amp > 0.005) {
      place(t, pop ? amp * (0.5 + 0.5 * Math.random()) : (Math.random() - 0.5) * 2 * amp, amp)
      t.shaken = true
    } else if (t.shaken) {
      place(t, 0, 0)
      t.shaken = false
    }
  }
}

/** The stage under the panda while the keyboard collapses: up from below as it starts, down again at its end. */
function drawStage(a: Attack | null, ms: number, len: number) {
  if (!stage) return
  if (!a) {
    show(stage, false)
    return
  }
  const p = bossPose()
  const up = Math.min(1, ms / 500)
  const down = Math.min(1, Math.max(0, (len - ms) / 500))
  const k = Math.min(up, down)
  show(stage, k > 0)
  Transform.createOrReplace(stage, {
    position: Vector3.create(p.x, ARENA.y - 3 * (1 - k * (2 - k)), p.z),
    rotation: Quaternion.Identity()
  })
}

// --- for the rest of the scene -------------------------------------------------------------------------------------

const busy = new Set<number>()

/** Whether the tile under floor key (column, row) is red, fallen or coming back (no footsteps light it then). */
export function keyBusy(c: number, r: number) {
  return busy.has(tileIndex(Math.floor(c / TILE), Math.floor(r / TILE)))
}

/** The tile under floor key (column, row): its entity and where it rests, or null (src/client/keys.ts puts a lit key
 * on it, so it shakes with it). */
export function keyTile(c: number, r: number): { e: Entity; at: Vector3 } | null {
  return byIndex.get(tileIndex(Math.floor(c / TILE), Math.floor(r / TILE))) ?? null
}

/** The nearest place to stand to (x, z): the middle of a tile that is up and not about to fall. */
export function safeSpot(x: number, z: number) {
  let best: Vector3 | null = null
  let bd = 1e9
  for (const t of tiles) {
    if (busy.has(tileIndex(t.c, t.r)) || underPad(t.c, t.r)) continue
    const d = Math.hypot(t.at.x - x, t.at.z - z)
    if (d < bd) {
      bd = d
      best = t.at
    }
  }
  const p = best ?? Vector3.create(x, ARENA.y, z)
  return Vector3.create(p.x, ARENA.y + 0.3, p.z)
}

/** The nearest place to stand to (x, z) at least `clear` from every point of `avoid` (a safe tile's middle, as
 * safeSpot); if there is none that far, the one farthest from them. */
export function safeSpotAway(x: number, z: number, avoid: { x: number; z: number }[], clear: number) {
  let near: Vector3 | null = null
  let nd = 1e9
  let far: Vector3 | null = null
  let fd = -1
  for (const t of tiles) {
    if (busy.has(tileIndex(t.c, t.r)) || underPad(t.c, t.r)) continue
    let gap = 1e9
    for (const a of avoid) gap = Math.min(gap, Math.hypot(t.at.x - a.x, t.at.z - a.z))
    if (gap > fd) {
      fd = gap
      far = t.at
    }
    const d = Math.hypot(t.at.x - x, t.at.z - z)
    if (gap >= clear && d < nd) {
      nd = d
      near = t.at
    }
  }
  const p = near ?? far ?? Vector3.create(x, ARENA.y, z)
  return Vector3.create(p.x, ARENA.y + 0.3, p.z)
}

export function setupFloor() {
  onArenaLoad(() => {
    find()
    for (const t of tiles) t.look = '?'
  })
  engine.addSystem(function floorSystem(dt: number) {
    if (!arenaLoaded() || currentPlace() !== 'arena' || !tiles.length) return
    const now = serverNow()
    const ph = partyPhase()
    if (ph !== lastPhase) {
      if (lastPhase !== -1 && !(ph === Phase.P1 && fightShowEarly)) startShows(ph, now)
      fightShowEarly = false
      lastPhase = ph
    }
    shows = shows.filter((s) => s.until > now)
    const a0 = attackNow()
    const a = a0 && a0.attack.kind === Atk.COLLAPSE ? a0.attack : null
    const ms = a0 ? a0.t : 0
    busy.clear()
    for (const t of tiles) {
      const st = a ? tileState(a, t.c, t.r, ms) : 'up'
      if (st !== 'up') busy.add(tileIndex(t.c, t.r))
      collapse(t, a, ms, st)
    }
    quake(a0 ? impacts(a0.attack, a0.t) : [])
    drawStage(a, ms, a0 ? a0.length : 0)
    acc += dt
    if (acc < TICK) return
    acc = 0
    for (const t of tiles) {
      if (busy.has(tileIndex(t.c, t.r))) {
        // red while about to fall: as bright as a key lit by feet
        if (t.state === 'warn') paint(t, 'red', RED, LIT_GLOW)
        else plain(t)
        continue
      }
      const s = showOn(t, now)
      if (s) paint(t, s.key, s.color, s.glow)
      else plain(t)
    }
  })
}
