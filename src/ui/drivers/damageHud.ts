import { engine, PrimaryPointerInfo, Transform, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

import { onPhone } from '../../client/device'
import { Hit, state } from '../DamageHud'
import { SLOT, SLOT_MARGIN, state as bar } from '../SkillBar'
import { DEVICE } from '../device'

/**
 * Drives src/ui/DamageHud.tsx: what a hit did (its damage, the horde's keycaps it knocked out, IMMUNE), pinned to where
 * it was in the world, the hit's later ones ROW px over its first, put on the screen every frame from the camera (so it
 * stays there as the player and the camera move), hidden while behind the camera; it rises RISE px over MS and fades
 * out over the last FADE_MS of it; at most MAX at once (the oldest gives way).
 *
 * On a phone they come up over the skill slots instead (PHONE): just over the health bar (src/ui/Health.tsx), each
 * over the slot of the skill it is about (src/ui/SkillBar.tsx); one about none, right of the middle, where what a hit
 * took from the player (its "-25") does not show.
 *
 * The scene is not told the camera's field of view: it starts at FOV (vertical, the Explorer's usual) and is measured
 * whenever the cursor is free away from the screen's middle (the ray under it, against where it is on the screen) -
 * only while no number shows, so one showing is never moved by it.
 */

const MS = 700
const FADE_MS = 300
const RISE = 26
const MAX = 6
const ROW = 40
/** on a phone: the health bar's height (src/ui/Health.tsx), how far over it the texts' middle is, how far right of
 * the screen's middle one about no skill is (UI px) */
const PHONE = { bar: 34, up: 30, dx: 110 }
/** the camera's vertical field of view to start from (degrees) */
const FOV = 60

/** the camera's half field of view, as its tangent (measured: fov()) */
let tanHalf = Math.tan((FOV * Math.PI) / 360)

const live: { hit: Hit; at: Vector3 | null; row: number; slot: number; born: number }[] = []

/** What a hit by the local player did (or why a tap cast nothing): `text` shown at `at` (in the world; null, or on a
 * phone: at PHONE, over skill `slot`'s slot: -1 none), its `row`-th one (0 its first: the next ones over it). */
export function showHitText(at: Vector3 | null, text: string, row = 0, slot = -1) {
  if (live.length >= MAX) live.shift()
  live.push({
    hit: { text, left: '50%', top: '50%', rise: row * ROW, shown: false, alpha: 1, dx: 0 },
    at,
    row,
    slot,
    born: Date.now()
  })
}

/** How far right of the screen's middle a skill's slot's middle is (UI px; the slots side by side, centred: src/ui/SkillBar.tsx);
 * no skill: PHONE.dx. */
function slotX(slot: number) {
  const n = bar.slots.length
  if (slot < 0 || slot >= n) return PHONE.dx
  return (slot - (n - 1) / 2) * (SLOT + 2 * SLOT_MARGIN)
}

const inverse = (q: Quaternion.ReadonlyQuaternion) => Quaternion.create(-q.x, -q.y, -q.z, q.w)

/** The camera's field of view, measured from the cursor's ray when it is free and well off the screen's middle. */
function fov(camRot: Quaternion.ReadonlyQuaternion, height: number) {
  const p = PrimaryPointerInfo.getOrNull(engine.RootEntity)
  const sy = p?.screenCoordinates?.y
  const d = p?.worldRayDirection
  if (sy === undefined || !d || height <= 0) return
  const ndc = (height / 2 - sy) / (height / 2)
  if (Math.abs(ndc) < 0.25) return
  const r = Vector3.rotate(d, inverse(camRot))
  if (r.z <= 0.1) return
  const t = r.y / r.z / ndc
  if (t > 0.2 && t < 2) tanHalf += (t - tanHalf) * 0.2
}

export function setupDamageHud() {
  engine.addSystem(function damageHudSystem() {
    const cam = Transform.getOrNull(engine.CameraEntity)
    const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
    const phone = onPhone()
    if (!live.length) {
      if (cam && canvas && !phone) fov(cam.rotation, canvas.height)
      return
    }
    const now = Date.now()
    for (let i = live.length - 1; i >= 0; i--) if (now - live[i].born >= MS) live.splice(i, 1)
    const aspect = canvas && canvas.height > 0 ? canvas.width / canvas.height : 16 / 9
    for (const l of live) {
      const age = now - l.born
      const k = age / MS
      const h = l.hit
      h.rise = l.row * ROW + Math.round(RISE * (1 - (1 - k) * (1 - k)))
      h.alpha = Math.round(Math.min(1, (MS - age) / FADE_MS) * 100) / 100
      if (phone || !l.at) {
        h.left = '50%'
        h.bottom = DEVICE().fight.health + PHONE.bar + PHONE.up
        h.dx = slotX(l.slot)
        h.shown = true
        continue
      }
      h.bottom = undefined
      h.dx = 0
      if (!cam) {
        h.shown = false
        continue
      }
      // (the hit in the camera's own axes: x right, y up, z ahead)
      const v = Vector3.rotate(Vector3.subtract(l.at, cam.position), inverse(cam.rotation))
      h.shown = v.z > 0.3
      if (!h.shown) continue
      const x = v.x / (v.z * tanHalf * aspect)
      const y = v.y / (v.z * tanHalf)
      // (to a hundredth of a percent: a fraction of a pixel, no steps)
      h.left = `${Math.round((50 + x * 50) * 100) / 100}%`
      h.top = `${Math.round((50 - y * 50) * 100) / 100}%`
    }
    state.hits = live.map((l) => l.hit)
  })
}
