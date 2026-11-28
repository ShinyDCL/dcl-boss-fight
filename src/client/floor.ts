import { engine, Entity, GltfNodeModifiers, Material, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Quaternion, Vector3 } from '@dcl/sdk/math'

import { ATK, Atk, Attack, TC, TR, rng, tileAt, tileCentre, tileState, tileTimes, underPad } from '../shared/attacks'
import { ARENA, PADS } from '../shared/layout'
import { Phase } from '../shared/schemas'
import { arenaLoaded, onArenaLoad } from './arena'
import { DANGER, attackNow, impacts } from './attackFx'
import { candyColor } from './keys'
import { currentPlace } from './places'
import { stageHue } from './sky'
import { bossPose, partyPhase, serverNow } from './state'

/**
 * The arena's floor, tile by tile (3 x 3 keys each, entities arena:Tile <column> <row>: asset_pipeline/scene.py):
 * - the keyboard collapse (shared/attacks.ts COLLAPSE): a tile about to fall glows red and shakes, drops away (a jump
 *   pad in its middle with it), and comes back up later; the panda stands on its little stage (arena:Stage) meanwhile. Red wins over everything: a
 *   tile that is red, falling or coming back shows no light show, and no footsteps light its keys (src/client/keys.ts)
 * - the light show, like an RGB keyboard's effects, for the big moments: a player landing on the way in (the tile
 *   they land on lights up, then the ring of tiles round it, and the next, racing out in rainbow colours), the fight
 *   starting (a rainbow ripple swirling out from the middle), phases 2 and 3 (a ripple out from the panda in the
 *   phase's colour - its sky's hue: src/client/sky.ts - then tiles twinkling in it), victory (three rainbow ripples
 *   from the panda, then rainbow twinkles)
 * A tile is lit by swapping its one material (GltfNodeModifiers) for the keys' atlas glowing through their glow mask,
 * as a lit key is; a new paint shows a few frames late, which a ripple and a warning can take. Only tiles whose look
 * changes are painted again.
 */

const ATLAS = 'assets/scene/models/textures/keycaps.png'
const GLOW = 'assets/scene/models/textures/keys_lit_glow.png'
/** how much a red (about to fall) tile glows: as much as the boss's warning circles (src/client/attackFx.ts
 * DANGER_GLOW, a touch more on the dark keys): more washes the red out to a pale pink */
const RED_GLOW = 0.7
/** the landing's rings of tiles: each lit this long before the next ring out */
const LAND_RING_MS = 120
/** how far a fallen tile drops (out of sight below the floor), and how far below it starts coming back up */
const DROP = 26
const RISE_FROM = 5
/** the light show's looks are worked out this often (seconds) */
const TICK = 1 / 20

/** a tile: its entity, column and row, look, collapse state, resting place, and the jump pad in its middle (if any:
 * it falls with it) */
type Tile = { e: Entity; c: number; r: number; look: string; state: string; at: Vector3; pad: Entity | null; shaken: boolean }
let tiles: Tile[] = []
let stage: Entity | null = null
let acc = 0

/** a light show going on: its kind, when it began (ms), from where */
type Show = { kind: 'ripple' | 'rainbow' | 'twinkle' | 'land'; at: number; x: number; z: number; color: Color3; until: number }
let shows: Show[] = []
let lastPhase = -1

function find() {
  tiles = []
  for (let c = 0; c < TC; c++) {
    for (let r = 0; r < TR; r++) {
      const e = engine.getEntityOrNullByName('arena:Tile ' + c + ' ' + r)
      if (!e) continue
      const p = tileCentre(c, r)
      tiles.push({ e, c, r, look: '', state: 'up', at: Vector3.create(p.x, ARENA.y, p.z), pad: null, shaken: false })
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

function paint(t: Tile, look: string, color: Color3, glow: number) {
  if (t.look === look) return
  t.look = look
  if (look === '') {
    GltfNodeModifiers.deleteFrom(t.e)
    return
  }
  GltfNodeModifiers.createOrReplace(t.e, {
    modifiers: [{
      path: '',
      castShadows: false,
      material: {
        material: {
          $case: 'pbr',
          pbr: {
            texture: Material.Texture.Common({ src: ATLAS }),
            emissiveTexture: Material.Texture.Common({ src: GLOW }),
            emissiveColor: color,
            emissiveIntensity: glow,
            albedoColor: look === 'red' ? { r: DANGER.r, g: DANGER.g, b: DANGER.b, a: 1 } : undefined,
            roughness: 0.4,
            specularIntensity: 0.2,
            metallic: 0
          }
        }
      }
    }]
  })
}

// --- the light show --------------------------------------------------------------------------------------------

function startShows(ph: number, now: number) {
  const b = bossPose()
  if (ph === Phase.P1) shows.push({ kind: 'rainbow', at: now, x: ARENA.x, z: ARENA.z, color: Color3.White(), until: now + 3500 })
  if (ph === Phase.P2 || ph === Phase.P3) {
    const color = stageHue(ph - Phase.P1)
    shows.push({ kind: 'ripple', at: now, x: b.x, z: b.z, color, until: now + 3000 })
    shows.push({ kind: 'twinkle', at: now + 1200, x: b.x, z: b.z, color, until: now + 6000 })
  }
  if (ph === Phase.VICTORY) {
    for (let i = 0; i < 3; i++) {
      shows.push({ kind: 'rainbow', at: now + i * 900, x: b.x, z: b.z, color: Color3.White(), until: now + i * 900 + 3500 })
    }
    shows.push({ kind: 'twinkle', at: now + 2500, x: b.x, z: b.z, color: Color3.White(), until: now + 12000 })
  }
}

/** The light show's colour and glow on a tile now, or null. */
function showOn(t: Tile, now: number): { color: Color3; glow: number; key: string } | null {
  for (const s of shows) {
    const k = now - s.at
    if (k < 0) continue
    const d = Math.hypot(t.at.x - s.x, t.at.z - s.z)
    if (s.kind === 'land') {
      // rings of tiles round the one landed on (x, z: its column and row), one ring at a time
      const ring = Math.max(Math.abs(t.c - s.x), Math.abs(t.r - s.z))
      if (ring === Math.floor(k / LAND_RING_MS)) {
        const x = (ring % 12) / 12
        return { color: candyColor(x), glow: 1.1, key: 'land' + x }
      }
    } else if (s.kind === 'ripple' || s.kind === 'rainbow') {
      const front = (k / 1000) * 26
      if (Math.abs(d - front) < 4) {
        // (a new look only every twelfth of the run: fewer repaints)
        const x = Math.floor((d / 80 + k / 3000) * 12) / 12
        const color = s.kind === 'rainbow' ? candyColor(x) : s.color
        return { color, glow: 1.1, key: s.kind + (s.kind === 'rainbow' ? x : s.color.r) }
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

/** The landing on the way in (src/client/drop.ts): the tile landed on at (x, z) lights up, then the rings of tiles
 * round it, one after the other, in rainbow colours. */
export function landingRipple(x: number, z: number) {
  const at = tileAt(x, z)
  if (!at) return
  const now = serverNow()
  shows.push({ kind: 'land', at: now, x: at.c, z: at.r, color: Color3.White(), until: now + LAND_RING_MS * Math.max(TC, TR) })
}

// --- the collapse --------------------------------------------------------------------------------------------------

function place(t: Tile, y: number, shake: number) {
  const p = Vector3.create(t.at.x + shake * (Math.random() - 0.5), t.at.y + y, t.at.z + shake * (Math.random() - 0.5))
  Transform.getMutable(t.e).position = p
  if (t.pad) Transform.getMutable(t.pad).position = p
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

/** A tile's place while a collapse goes on (`a`, `ms` in; null: none): shaking while red, dropping away out of sight,
 * coming back up, in place. */
function collapse(t: Tile, a: Attack | null, ms: number, st: string) {
  const tt = a ? tileTimes(a, t.c, t.r) : null
  if (st === 'warn') place(t, -0.06 + (Math.random() - 0.5) * 0.14, 0.3)
  else if (st === 'down' && tt) {
    const k = Math.min(1, (ms - tt.warn - ATK.collapse.warn) / ATK.collapse.fall)
    place(t, -DROP * k * k, 0)
    showTile(t, k < 1)
  } else if (st === 'rising' && tt) {
    const k = Math.min(1, (ms - tt.back) / ATK.collapse.rise)
    showTile(t, true)
    place(t, -RISE_FROM * (1 - k) * (1 - k), 0)
  } else if (t.state !== 'up') {
    showTile(t, true)
    place(t, 0, 0)
  }
  t.state = st
}

/** The floor shaking round the boss's impacts (src/client/attackFx.ts impacts): each tile standing near one jolts
 * about, less the further off and the longer ago; settled again after. */
function quake(hits: { x: number; z: number; age: number; r: number; amp: number }[]) {
  for (const t of tiles) {
    if (t.state !== 'up') continue
    let amp = 0
    for (const h of hits) {
      const d = Math.hypot(t.at.x - h.x, t.at.z - h.z)
      if (d < h.r) amp = Math.max(amp, h.amp * (1 - h.age / 500) * (1 - d / h.r))
    }
    if (amp > 0.005) {
      place(t, (Math.random() - 0.5) * 2 * amp, amp)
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
  return busy.has(Math.floor(r / 3) * TC + Math.floor(c / 3))
}

/** The nearest place to stand to (x, z): the middle of a tile that is up and not about to fall. */
export function safeSpot(x: number, z: number) {
  let best: Vector3 | null = null
  let bd = 1e9
  for (const t of tiles) {
    if (busy.has(t.r * TC + t.c) || underPad(t.c, t.r)) continue
    const d = Math.hypot(t.at.x - x, t.at.z - z)
    if (d < bd) {
      bd = d
      best = t.at
    }
  }
  const p = best ?? Vector3.create(x, ARENA.y, z)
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
      if (lastPhase !== -1) startShows(ph, now)
      lastPhase = ph
    }
    shows = shows.filter((s) => s.until > now)
    const a0 = attackNow()
    const a = a0 && a0.attack.kind === Atk.COLLAPSE ? a0.attack : null
    const ms = a0 ? a0.t : 0
    busy.clear()
    for (const t of tiles) {
      const st = a ? tileState(a, t.c, t.r, ms) : 'up'
      if (st !== 'up') busy.add(t.r * TC + t.c)
      collapse(t, a, ms, st)
    }
    quake(a0 ? impacts(a0.attack, a0.t) : [])
    drawStage(a, ms, a0 ? a0.length : 0)
    acc += dt
    if (acc < TICK) return
    acc = 0
    for (const t of tiles) {
      if (busy.has(t.r * TC + t.c)) {
        const red = t.state === 'warn'
        paint(t, red ? 'red' : '', DANGER, red ? RED_GLOW : 0)
        continue
      }
      const s = showOn(t, now)
      if (s) paint(t, s.key, s.color, s.glow)
      else paint(t, '', DANGER, 0)
    }
  })
}
