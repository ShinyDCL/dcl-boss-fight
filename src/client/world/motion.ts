import { engine, Entity, Tween } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'

/**
 * Things that spin on their own: the records floating over the lobby (each on its tilted pivot) and the arena's disco
 * balls, with continuous tweens, which every client draws smoothly on its own. (The floaties bob in their models'
 * own clip: asset_pipeline/models/shapes.py BOB.)
 * Entities by name: asset_pipeline/scene.py.
 */

function find(name: string) {
  return engine.getEntityOrNullByName(name)
}

function spin(e: Entity | null, degPerSec: number) {
  if (e) Tween.setRotateContinuous(e, Quaternion.fromEulerDegrees(0, 90, 0), degPerSec)
}

export function setupMotion() {
  // the floating records (lobby:Vinyl Spin i, on their tilted pivots), every other one the other way
  for (let i = 0; i < 8; i++) spin(find('lobby:Vinyl Spin ' + i), (i % 2 ? -1 : 1) * (18 + (i % 3) * 6))
  // the disco balls, slowly, every other one the other way
  for (let i = 0; i < 16; i++) spin(find('arena:Disco ' + i), (i % 2 ? -1 : 1) * (24 + (i % 3) * 8))
}
