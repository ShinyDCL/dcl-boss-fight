import { engine } from '@dcl/sdk/ecs'

import { state as guide } from '../Guide'
import { PINK, PULSE_BRIGHT, PULSE_DIM, WHITE, type Rgba } from '../palette'
import { amOut, inFight } from '../../client/player/health'
import { aimingSkill, castCount } from '../../client/player/skills'

/**
 * The first attack's guide (src/ui/Guide.tsx), once a visit, from the moment the skill slots show (the local player in
 * the fight, not sitting out) until their first cast, following what they do:
 * - 'press': the keys' hint by the skill slots, while they aim nothing (the Shield, 4, is put up at once: nothing to aim
 *   or click, so it does not count)
 * - 'aim': the click's hint under the screen's middle, while they aim one of the first three
 * So an aim dropped (its key again, a right-click, knocked out) brings the keys' hint back. A hint fades in sliding the
 * last few px into place (the keys' towards the slots, the click's up), its colour pulsing (light pink to lemon and
 * back), the keys' arrow's too (pink to white) and bobbing towards the slots; swapped for the other, it is gone at once
 * (and the other fades in). Faded out while they sit out or are out of the fight; never again once they have cast.
 */

/** a fade's length (ms) and how far it slides (UI px); where the keys' hint's left end rests (UI px right of the
 * screen's middle: the skill slots' half and a little), and the click's hint (UI px under the screen's middle) */
const FADE_MS = 220
const SLIDE = 16
const PAD = 230
const CLICK_TOP = 50
/** the pulse's and the bob's periods (ms), how far the arrow bobs (UI px) */
const PULSE_MS = 1200
const BOB_MS = 900
const BOB = 6

const mix = (a: Rgba, b: Rgba, k: number): Rgba => ({
  r: a.r + (b.r - a.r) * k,
  g: a.g + (b.g - a.g) * k,
  b: a.b + (b.b - a.b) * k,
  a: a.a + (b.a - a.a) * k
})

/** whether they have cast (the guide over for the visit) */
let done = false
/** the hint shown (or fading), and how far faded in (0..1) */
let shown: 'press' | 'aim' | null = null
let vis = 0

/** Swapped for the other: the hint gone at once. */
function gone() {
  shown = null
  vis = 0
}

export function setupGuideHud() {
  engine.addSystem(function guideHudSystem(dt: number) {
    if (done && shown === null) return
    const now = Date.now()
    // (as the skill slots: src/client/player/skills.ts drawBar)
    const on = inFight() && !amOut()
    // (cast before it ever showed: no guide at all)
    if (!done && castCount() > 0) {
      done = true
      gone()
    }
    const aimed = aimingSkill() >= 0 && aimingSkill() < 3
    const want = on && !done ? (aimed ? 'aim' : 'press') : null
    // swapped for the other: at once; no longer wanted (out of the fight, knocked out): faded out first
    if (shown !== null && want !== null && shown !== want) gone()
    const fade = (dt * 1000) / FADE_MS
    if (shown !== want) {
      if (shown !== null && vis > 0) vis = Math.max(0, vis - fade)
      else shown = want
    } else if (shown !== null) vis = Math.min(1, vis + fade)
    guide.keyHidden = shown !== 'press' || vis === 0
    guide.clickHidden = shown !== 'aim' || vis === 0
    if (vis === 0) return
    guide.opacity = Math.round(vis * 100) / 100
    guide.pad = Math.round(PAD + (1 - vis) * SLIDE)
    guide.clickTop = Math.round(CLICK_TOP + (1 - vis) * SLIDE)
    const k = (1 - Math.cos((now / PULSE_MS) * Math.PI * 2)) / 2
    guide.bg = mix(PULSE_DIM, PULSE_BRIGHT, k)
    guide.arrowColor = mix(PINK, WHITE, k)
    const b = Math.round(((1 - Math.cos((now / BOB_MS) * Math.PI * 2)) / 2) * BOB)
    // (towards the slots, on its left)
    guide.arrowLeft = 6 + BOB - b
    guide.arrowRight = 8 + b
  })
}
