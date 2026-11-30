import { Entity, GltfNodeModifiers, Material } from '@dcl/sdk/ecs'
import { Color3, Vector2 } from '@dcl/sdk/math'

import { KEYS } from '../../shared/layout'
import { TEXTURES, hash } from '../util'

/**
 * How the scene lights the keyboard's keys, one look for every one of them: a key lit by feet (src/client/floor/keys.ts),
 * a tile red before it falls or in a light show (src/client/floor/floor.ts). The
 * floor keys' own atlas (slate body, white letter: never tinted, so the letter keeps its colour) glowing through its
 * glow mask (keys_lit_glow.png: bright in the middle, dimmer to the rim and sides, nothing on the letter) in the
 * key's colour: lit from inside.
 */

const KEYS_ATLAS = TEXTURES + 'keycaps.jpg'
const KEYS_GLOW = TEXTURES + 'keys_lit_glow.png'

/**
 * How bright a lit key glows: its colour times its glow mask times this. The scene's materials use another scale than
 * the models' (whose glow is capped at 0.6): this is the value tuned in-world
 */
export const LIT_GLOW = 1.1
/** a red key's colour (a tile about to fall): a little deeper than the boss's danger red (the horde's keys,
 * src/client/boss/attackFx.ts DANGER), which glowing this bright reads as pink */
export const RED = Color3.create(1, 0.04, 0.12)

/** the atlas's legends in cell order (asset_pipeline/models/arena_layout.py KEY_LEGENDS): each character of the
 * floor's words once, in the order they first come; then a blank and the horde's X (2 more) */
const LEGENDS = Array.from(new Set(KEYS.words.join('')))
const GRID = Math.ceil(Math.sqrt(LEGENDS.length + 2))
const CELL = Vector2.create(1 / GRID, 1 / GRID)

/** Where a letter's face sits in the atlas (texture offset: the cell's bottom-left corner, uv origin bottom-left). */
function cellOffset(ch: string) {
  const i = Math.max(0, LEGENDS.indexOf(ch))
  return Vector2.create((i % GRID) / GRID, 1 - (Math.floor(i / GRID) + 1) / GRID)
}

/**
 * Light entity e's model up in `color`, `glow` bright. `letter`: the model is a lit key (Arena_KeyLit, its top the
 * whole image), shown as that letter's key; otherwise its own uvs pick its cells.
 */
export function keyLook(e: Entity, color: Color3, glow: number, letter?: string) {
  const cell = letter === undefined ? undefined : cellOffset(letter)
  GltfNodeModifiers.createOrReplace(e, {
    modifiers: [{
      path: '',
      castShadows: false,
      material: {
        material: {
          $case: 'pbr',
          pbr: {
            texture: Material.Texture.Common({ src: KEYS_ATLAS, offset: cell, tiling: cell && CELL }),
            emissiveTexture: Material.Texture.Common({ src: KEYS_GLOW, offset: cell, tiling: cell && CELL }),
            emissiveColor: color,
            emissiveIntensity: glow,
            roughness: 0.4,
            specularIntensity: 0.2,      // little shine: a grey sheen washes the colour out
            metallic: 0
          }
        }
      }
    }]
  })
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

/** one there-and-back of the colours, for keys lit by feet (ms) */
const HUE_MS = 5600

/** The colour now for keys lit by a runner (the arena's keys, the lobby's piano): each runner starts at their own
 * place in the run. */
export function hueNow(runner: string) {
  return candyColor(Date.now() / HUE_MS + (hash(runner) % 997) / 997)
}
