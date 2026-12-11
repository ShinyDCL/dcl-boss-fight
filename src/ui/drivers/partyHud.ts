import { engine, Transform } from '@dcl/sdk/ecs'

import { onLaunchPad } from '../../shared/layout'
import { Phase, TIMING } from '../../shared/schemas'
import { state as help } from '../Help'
import { state as hud } from '../PartyHud'
import { DEVICE } from '../device'
import { currentPlace, leaving } from '../../client/world/places'
import { inParty, isServerAlive, party, partyMembers, serverNow, shownRaid } from '../../client/sync'

/**
 * Drives the party's countdown (src/ui/PartyHud.tsx): shown to everyone in the lobby while a party's countdown runs,
 * with the seconds left (till the server's Party.endsAt, set as it starts) and who is in, the local player or not.
 * To those not on the launch pad, the sticker asking them to join (gone the moment they step on, without waiting for
 * the server). It slides down from above the screen as it opens
 * (easing out), and each new second pops in large and settles. The controls card (src/ui/Help.tsx) opens as the local
 * player joins and closes as they go (stepping off the launch pad, or the party leaving for the arena). With every raid
 * busy (shared/schemas.ts RAIDS), stepping onto the launch pad shows BOSS FIGHT IN PROGRESS instead.
 */

/** where it starts (UI px from the top: the sticker under it out of sight too; where it rests, and the seconds' sizes:
 * src/ui/device.ts countdown), how fast it slides (per second), and how long a second's pop takes to settle (ms) */
const OFF = -290
const SLIDE = 9
const POP_MS = 260

/** the panel's two looks: the countdown, and every raid busy (narrower, shorter: src/ui/device.ts
 * countdown busyHeight; no slot) */
const COUNT = { title: 'GAME STARTS IN', width: 480 }
const BUSY = { title: 'BOSS FIGHT IN PROGRESS', sub: 'The next one opens when one ends', width: 420 }

let lastSecs = ''
let poppedAt = 0
/** whether the local player was in the counting party last frame (the controls card opens as they join, closes as
 * they go) */
let joined = false

/** The panel slides down into place (from where it was). */
function slide(dt: number) {
  hud.hidden = false
  const top = DEVICE().countdown.top
  const t = hud.top + (top - hud.top) * (1 - Math.exp(-dt * SLIDE))
  hud.top = Math.abs(t - top) < 0.5 ? top : Math.round(t * 10) / 10
}

function look(l: { title: string; width: number }, busy: boolean) {
  hud.title = l.title
  hud.busy = busy
  hud.width = l.width
  const { height, busyHeight } = DEVICE().countdown
  hud.height = busy ? busyHeight : height
  hud.lineWidth = l.width - 20
}

/** How many joined, and whether the local player is one of them. */
function players(mine: boolean, n: number) {
  const joined = n === 1 ? '1 player joined' : n + ' players joined'
  return mine ? `${joined}. <b>You're in!</b>` : joined
}

export function setupPartyHud() {
  hud.top = OFF
  engine.addSystem(function partyHudSystem(dt: number) {
    const p = party()
    const counting = !!p && p.phase === Phase.COUNTDOWN
    const mine = counting && inParty() && !leaving()
    if (mine !== joined) help.open = mine
    joined = mine
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    const padded = !!pos && onLaunchPad(pos)
    const lobby = currentPlace() === 'lobby'
    // (a member stepping off sees it as everyone else does, till the server drops them)
    const show = counting && lobby
    // every raid busy: said to whoever steps onto the launch pad
    const busy = !show && !inParty() && isServerAlive() && shownRaid() < 0 && lobby && padded
    if (busy) {
      look(BUSY, true)
      hud.players = BUSY.sub
      hud.joinHidden = true
      slide(dt)
      lastSecs = ''
      return
    }
    if (!show) {
      hud.hidden = true
      hud.joinHidden = true
      hud.top = OFF
      lastSecs = ''
      return
    }
    look(COUNT, false)
    slide(dt)
    const end = p.endsAt || p.phaseStartedAt + TIMING.countdownMs
    const secs = String(Math.max(0, Math.ceil((end - serverNow()) / 1000)))
    const now = Date.now()
    if (secs !== lastSecs) {
      lastSecs = secs
      hud.seconds = secs
      poppedAt = now
    }
    const k = Math.min(1, (now - poppedAt) / POP_MS)
    const { count, countPop } = DEVICE().countdown
    hud.size = Math.round(countPop + (count - countPop) * (1 - (1 - k) * (1 - k)))
    hud.players = players(mine, partyMembers().length)
    hud.joinHidden = mine || padded
  })
}
