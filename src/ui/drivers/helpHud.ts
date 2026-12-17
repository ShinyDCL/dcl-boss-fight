import { engine } from '@dcl/sdk/ecs'

import { state as help } from '../Help'
import { DEVICE } from '../device'
import { MOTION, Shown, alpha, lerpPx } from '../motion'

/**
 * Drives the controls card's opening and closing (src/ui/Help.tsx: `open` is what was asked for, by its buttons or by
 * src/ui/drivers/partyHud.ts and fightHud.ts), in the HUD's one motion (src/ui/motion.ts): it fades in rising the last
 * few px into place, and fades out sinking back, then is gone (`cardHidden`).
 */

const card = new Shown()

export function setupHelpHud() {
  engine.addSystem(function helpHudSystem(dt: number) {
    // (settled: nothing to do)
    if ((help.open ? card.k === 1 : card.gone) && help.cardHidden === card.gone) return
    card.step(help.open, dt)
    help.cardOpacity = alpha(card.k)
    help.cardShift = lerpPx(MOTION.drift, 0, card.k) - DEVICE().help.raise
    help.cardHidden = card.gone
  })
}
