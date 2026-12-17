import { engine, Transform } from '@dcl/sdk/ecs'

import { onLaunchPad } from '../../shared/layout'
import { Phase, TIMING } from '../../shared/schemas'
import { state as help } from '../Help'
import { state as hud } from '../PartyHud'
import { DEVICE } from '../device'
import { MOTION, Shown, alpha, easeOut, lerpPx } from '../motion'
import { currentPlace, leaving } from '../../client/world/places'
import { inParty, isServerAlive, local, party, partyMembers, serverNow, shownRaid } from '../../client/sync'

/**
 * Drives the party's countdown (src/ui/PartyHud.tsx): shown to everyone in the lobby while a party's countdown runs,
 * with the seconds left (till the server's Party.endsAt, set as it starts) and who is in, the local player or not.
 * To those not on the launch pad, the sticker asking them to join. The controls card (src/ui/Help.tsx) opens as the
 * local player joins, with the countdown (both the HUD's one motion: src/ui/motion.ts), and closes as they go. The
 * local player counts as gone the moment they are off the launch pad (its steps and just round it, as the queue goes
 * by: src/client/world/places.ts), not when the server drops them: their card goes then, and the countdown too if
 * nobody else is in (the server is about to stop it). The panel slides down from above the screen as it opens and
 * back up as it closes; the sticker fades in and out under it; each new second pops in large and settles. With every
 * raid busy (shared/schemas.ts RAIDS), stepping onto the launch pad shows BOSS FIGHT IN PROGRESS instead.
 */

/** where it is put away (UI px from the top: the sticker under it out of sight too; where it rests, and the seconds'
 * sizes: src/ui/device.ts countdown) */
const OFF = -290

/** the panel's two looks: the countdown, and every raid busy (narrower, shorter: src/ui/device.ts
 * countdown busyHeight; no slot) */
const COUNT = { title: 'GAME STARTS IN', width: 480 }
const BUSY = { title: 'BOSS FIGHT IN PROGRESS', sub: 'The next one opens when one ends', width: 420 }

const panel = new Shown()
const sticker = new Shown()
let lastSecs = ''
let poppedAt = 0
/** whether the local player was in the counting party (and on the launch pad) last frame: the controls card opens
 * as they join, closes as they go */
let joined = false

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
    const pos = Transform.getOrNull(engine.PlayerEntity)?.position
    const padded = !!pos && onLaunchPad(pos)
    const lobby = currentPlace() === 'lobby'
    // in: the server has them, and they have neither asked to go nor stepped off
    const mine = counting && inParty() && !leaving() && padded
    if (mine !== joined) help.open = mine
    joined = mine
    let others = 0
    if (counting) for (const m of partyMembers()) if (m.address !== local.address) others++
    const n = others + (mine ? 1 : 0)
    const show = counting && lobby && n > 0
    // every raid busy: said to whoever steps onto the launch pad
    const busy = !show && !inParty() && isServerAlive() && shownRaid() < 0 && lobby && padded
    // (going: as it was, the panel sliding away)
    panel.step(show || busy, dt)
    sticker.step(show && !padded, dt)
    hud.hidden = panel.gone
    hud.top = lerpPx(OFF, DEVICE().countdown.top, panel.k)
    hud.joinHidden = sticker.gone
    hud.joinOpacity = alpha(sticker.k)
    hud.joinShift = lerpPx(-MOTION.drift, 0, sticker.k)
    if (busy) {
      look(BUSY, true)
      hud.players = BUSY.sub
      lastSecs = ''
      return
    }
    if (!show) {
      lastSecs = ''
      return
    }
    look(COUNT, false)
    const end = p.endsAt || p.phaseStartedAt + TIMING.countdownMs
    const secs = String(Math.max(0, Math.ceil((end - serverNow()) / 1000)))
    const now = Date.now()
    if (secs !== lastSecs) {
      lastSecs = secs
      hud.seconds = secs
      poppedAt = now
    }
    const k = easeOut(Math.min(1, (now - poppedAt) / MOTION.inMs))
    const { count, countPop } = DEVICE().countdown
    hud.size = Math.round(countPop + (count - countPop) * k)
    hud.players = players(mine, n)
  })
}
