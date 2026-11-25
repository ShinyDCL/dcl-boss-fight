import { engine } from '@dcl/sdk/ecs'

import { Phase, TIMING } from '../shared/schemas'
import { state as hud } from '../ui/PartyHud'
import { inParty, party, partySize, serverNow } from './state'

/**
 * Drives the party panel (src/ui/PartyHud.tsx): shown while the local player is in the party and its countdown
 * runs, with the seconds left and how many have joined.
 */
export function setupPartyHud() {
  engine.addSystem(function partyHudSystem() {
    const p = party()
    const show = !!p && p.phase === Phase.COUNTDOWN && inParty()
    hud.hidden = !show
    if (!show) return
    const left = TIMING.countdownMs - (serverNow() - p.phaseStartedAt)
    hud.seconds = String(Math.max(0, Math.ceil(left / 1000)))
    const n = partySize()
    hud.players = n === 1 ? '1 player joined' : n + ' players joined'
  })
}
