import { engine, TextShape } from '@dcl/sdk/ecs'

import { deviceKnown, onPhone } from '../device'

/**
 * The name on the marquee over the launch pad (lobby:Sign, placed by asset_pipeline/scene.py) in bold: written once the
 * Explorer has said which device it is: on the desktop its letters drawn BOLD_SPACING closer together.
 */

/** how much closer together the desktop's bold letters are drawn (em: its made-up bold spaces them out; the phone's
 * bold is a real bold face, spaced as it should be) */
const BOLD_SPACING = -0.07

export function setupSign() {
  const found = engine.getEntityOrNullByName('lobby:Sign')
  if (!found) return
  const sign = found
  // (removed by itself, not by its name: the deployed build's minifying drops functions' names)
  function signSystem() {
    if (!deviceKnown()) return
    const ts = TextShape.getMutable(sign)
    ts.text = onPhone() ? `<b>${ts.text}</b>` : `<cspace=${BOLD_SPACING}em><b>${ts.text}</b></cspace>`
    engine.removeSystem(signSystem)
  }
  engine.addSystem(signSystem)
}
