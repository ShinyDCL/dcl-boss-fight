import { engine, Transform } from '@dcl/sdk/ecs'

import { onLaunchPad } from '../../shared/layout'
import { Phase, TIMING } from '../../shared/schemas'
import { state as hud } from '../PartyHud'
import { currentPlace, leaving } from '../../client/world/places'
import { inParty, isServerAlive, party, partyMembers, serverNow, shownRaid } from '../../client/sync'

/**
 * Drives the party's countdown (src/ui/PartyHud.tsx): shown while the local player is in the party and its countdown
 * runs (gone the moment they step off the launch pad, without waiting for the server), with the seconds left and how
 * many have joined. It slides down from above the screen as it opens (easing out), and each new second pops in large
 * and settles. With every raid busy (shared/schemas.ts RAIDS), stepping onto the launch pad shows BUSY instead.
 */

/** where it rests and where it starts (UI px from the top), how fast it slides (per second) */
const TOP = 30
const OFF = -230
const SLIDE = 9
/** the seconds' size settled and at the pop, and how long the pop takes to settle (ms) */
const SIZE = 64
const POP = 92
const POP_MS = 260

/** the panel's two looks: the countdown, and every raid busy (wider, shorter, no slot) */
const COUNT = { title: 'GAME STARTS IN', width: 480, height: 180 }
const BUSY = { title: 'BOSS FIGHT IN PROGRESS', sub: 'The next one opens when one ends', width: 420, height: 100 }

let lastSecs = ''
let poppedAt = 0

/** The panel slides down into place (from where it was). */
function slide(dt: number) {
  hud.hidden = false
  const t = hud.top + (TOP - hud.top) * (1 - Math.exp(-dt * SLIDE))
  hud.top = Math.abs(t - TOP) < 0.5 ? TOP : Math.round(t * 10) / 10
}

function look(l: { title: string; width: number; height: number }, busy: boolean) {
  hud.title = l.title
  hud.busy = busy
  hud.width = l.width
  hud.height = l.height
  hud.lineWidth = l.width - 20
}

export function setupPartyHud() {
  hud.top = OFF
  engine.addSystem(function partyHudSystem(dt: number) {
    const p = party()
    const show = !!p && p.phase === Phase.COUNTDOWN && inParty() && !leaving()
    // every raid busy: said to whoever steps onto the launch pad
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    const busy = !show && !inParty() && isServerAlive() && shownRaid() < 0 && currentPlace() === 'lobby' &&
      !!pos && onLaunchPad(pos)
    if (busy) {
      look(BUSY, true)
      hud.players = BUSY.sub
      slide(dt)
      lastSecs = ''
      return
    }
    if (!show) {
      hud.hidden = true
      hud.top = OFF
      lastSecs = ''
      return
    }
    look(COUNT, false)
    slide(dt)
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
    const n = partyMembers().length
    hud.players = n === 1 ? '1 player joined' : n + ' players joined'
  })
}
