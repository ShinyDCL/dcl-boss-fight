import { engine } from '@dcl/sdk/ecs'

import { Phase, TIMING } from '../shared/schemas'
import { state as hud } from '../ui/PartyHud'
import { leaving } from './places'
import { inParty, party, partySize, serverNow } from './state'

/**
 * Drives the party's countdown (src/ui/PartyHud.tsx): shown while the local player is in the party and its countdown
 * runs (gone the moment they step off the launch pad, without waiting for the server), with the seconds left and how
 * many have joined. It slides down from above the screen as it opens (easing out), and each new second pops in large
 * and settles.
 */

/** where it rests and where it starts (UI px from the top), how fast it slides (per second) */
const TOP = 30
const OFF = -230
const SLIDE = 9
/** the seconds' size settled and at the pop, and how long the pop takes to settle (ms) */
const SIZE = 64
const POP = 92
const POP_MS = 260

let lastSecs = ''
let poppedAt = 0

export function setupPartyHud() {
  hud.top = OFF
  engine.addSystem(function partyHudSystem(dt: number) {
    const p = party()
    const show = !!p && p.phase === Phase.COUNTDOWN && inParty() && !leaving()
    if (!show) {
      hud.hidden = true
      hud.top = OFF
      lastSecs = ''
      return
    }
    hud.hidden = false
    const t = hud.top + (TOP - hud.top) * (1 - Math.exp(-dt * SLIDE))
    hud.top = Math.abs(t - TOP) < 0.5 ? TOP : Math.round(t * 10) / 10
    const left = TIMING.countdownMs - (serverNow() - p.phaseStartedAt)
    const secs = String(Math.max(0, Math.ceil(left / 1000)))
    const now = Date.now()
    if (secs !== lastSecs) {
      lastSecs = secs
      hud.seconds = secs
      poppedAt = now
    }
    const k = Math.min(1, (now - poppedAt) / POP_MS)
    hud.size = Math.round(POP + (SIZE - POP) * (1 - (1 - k) * (1 - k)))
    const n = partySize()
    hud.players = n === 1 ? '1 player joined' : n + ' players joined'
  })
}
