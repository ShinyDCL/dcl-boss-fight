import { Vector3 } from '@dcl/sdk/math'

import { PAD_SPOTS } from './arenaContent'

/**
 * Where the places stand in the scene, and the arena's floor. Keep in step with asset_pipeline/scene.py and
 * asset_pipeline/models/arena_layout.py.
 */

/** the lobby's plaza centre (its floor's top) */
export const LOBBY = Vector3.create(96, 24, 96)
/** the arena's floor centre (the keys' tops), 16 m right under the lobby */
export const ARENA = Vector3.create(96, 8, 96)

/** the floor: NX x NZ keys PITCH apart, the letters repeating every BLOCK keys (every block is one model) */
export const KEYS = { pitch: 1.6, nx: 48, nz: 36, block: 12 }

/**
 * the jump pads: their centres (arena-local x, z: placed at random, evenly spread, by asset_pipeline/models/
 * arena_layout.py), how far they reach, their top over the keys, the throw (`out`
 * sideways per 1 up, the way the player faces; impulse `mag`, a little over the boss-fight scene's 27) and how soon again
 */
export const PADS = {
  at: PAD_SPOTS,
  radius: 1.6,
  top: 0.18,
  out: 0.5,
  mag: 29,
  cooldownMs: 900
}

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
