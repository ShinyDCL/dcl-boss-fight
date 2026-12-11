import { engine } from '@dcl/sdk/ecs'

import { state as help } from '../Help'
import { DEVICE } from '../device'

/**
 * Drives the controls card's opening and closing (src/ui/Help.tsx: `open` is what was asked for, by its buttons or by
 * src/ui/drivers/partyHud.ts and fightHud.ts): it fades in rising the last few px into place, and fades out sinking a little,
 * then is gone (`cardHidden`).
 */

/** how long it takes to open and to close (ms), and how far below its place it starts (UI px; its place: src/ui/device.ts
 * help raise) */
const OPEN_MS = 200
const CLOSE_MS = 150
const DROP = 16

/** how far open (0..1, along the time) */
let k = 0

export function setupHelpHud() {
  engine.addSystem(function helpHudSystem(dt: number) {
    const to = help.open ? 1 : 0
    if (k === to && help.cardHidden === (to === 0)) return
    k = to ? Math.min(1, k + (dt * 1000) / OPEN_MS) : Math.max(0, k - (dt * 1000) / CLOSE_MS)
    // (easing out as it opens; in as it closes, the same curve run back)
    const e = 1 - (1 - k) * (1 - k) * (1 - k)
    help.cardOpacity = Math.round(e * 100) / 100
    help.cardShift = Math.round((1 - e) * DROP) - DEVICE().help.raise
    help.cardHidden = k === 0
  })
}
