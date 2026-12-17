import { Vector3 } from '@dcl/sdk/math'

import { PAD_SPOTS } from './pads'

/**
 * Where the places stand in the scene, and the arena's floor. Keep in step with asset_pipeline/scene.py and
 * asset_pipeline/models/arena_layout.py.
 */

/** the lobby's plaza centre (its floor's top) */
export const LOBBY = Vector3.create(96, 56, 96)
/** the arena's floor centre (the keys' tops), 16 m right under the lobby */
export const ARENA = Vector3.create(96, 40, 96)

/** the floor: NX x NZ keys PITCH apart (in tiles of 3 x 3 keys, each one model: shared/attacks.ts TILE), the rows
 * taking turns at `words`, each spelt over and over, shifted 3 keys along every 3 rows
 * (asset_pipeline/models/arena_layout.py letter()) */
export const KEYS = { pitch: 1.6, nx: 48, nz: 36, words: ['DECENTRALAND', 'GAMEOVER2026', 'THEFINALBOSS'] }

/**
 * the jump pads: their centres (arena-local x, z: placed at random, evenly spread, by asset_pipeline/models/
 * arena_layout.py), how far they reach, their top over the keys, the throw (`out`
 * sideways per 1 up, the way the player faces; impulse `mag`) and how soon again
 */
export const PADS = {
  at: PAD_SPOTS,
  radius: 1.6,
  top: 0.18,
  out: 0.5,
  mag: 24,
  cooldownMs: 900
}

/** the respawn cloud's top's centre, off the floor's south edge and up over it, and its radius
 * (asset_pipeline/models/arena_layout.py RESPAWN: 12 m past the edge, 8 m up) */
export const RESPAWN = { at: Vector3.create(ARENA.x, ARENA.y + 8, ARENA.z - (KEYS.nz * KEYS.pitch) / 2 - 12), r: 4.5 }

/** The floor key (column, row) under arena-local (x, z), or null off the keys. */
export function keyCell(lx: number, lz: number) {
  const c = Math.floor(lx / KEYS.pitch + KEYS.nx / 2)
  const r = Math.floor(lz / KEYS.pitch + KEYS.nz / 2)
  if (c < 0 || r < 0 || c >= KEYS.nx || r >= KEYS.nz) return null
  return { c, r }
}

/** A key's centre (arena-local x, z). */
export function keyCentre(c: number, r: number) {
  return { x: (c - KEYS.nx / 2 + 0.5) * KEYS.pitch, z: (r - KEYS.nz / 2 + 0.5) * KEYS.pitch }
}

/**
 * the panda's launch pad in the lobby (asset_pipeline/models/lobby.py LAUNCH_Z, DAIS): its centre, its top step's height
 * and radius (standing on it joins the party) and its bottom step's radius (a queued player waiting for the countdown
 * may stand anywhere on its steps)
 */
export const LAUNCH_PAD = { x: LOBBY.x, z: LOBBY.z + 20, top: LOBBY.y + 0.75, topR: 5.6, daisR: 7.4 }

/** Standing on the launch pad's top step (not on a lower one, not flying high over it). */
export function onLaunchPadTop(p: Vector3) {
  return p.y > LAUNCH_PAD.top - 0.3 && p.y < LAUNCH_PAD.top + 3 && Math.hypot(p.x - LAUNCH_PAD.x, p.z - LAUNCH_PAD.z) < LAUNCH_PAD.topR - 0.15
}

/**
 * the lobby's two leaderboards, giant trophies (asset_pipeline/models/lobby.py BOARD; src/client/lobby/leaderboards.ts
 * writes on their plaques):
 * x either side of the walk to the launch pad (west: the fastest kills, east: the most knockouts) and z, from the
 * lobby's centre, each turned yaw degrees in towards the walk (the east one by +yaw); the plaque's width, height and
 * bottom over the floor, and the screen's inset from its edges
 */
export const BOARDS = { x: 12, z: 5, yaw: 30, w: 4.2, h: 4.1, y0: 1.2, inset: 0.25 }

/** On the launch pad, any step (or just round it): a queued player still waiting there. */
export function onLaunchPad(p: Vector3) {
  return p.y > LOBBY.y - 0.5 && p.y < LAUNCH_PAD.top + 4 && Math.hypot(p.x - LAUNCH_PAD.x, p.z - LAUNCH_PAD.z) < LAUNCH_PAD.daisR + 1
}
