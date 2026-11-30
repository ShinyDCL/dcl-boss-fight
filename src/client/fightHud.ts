import { engine } from '@dcl/sdk/ecs'

import { room } from '../shared/messages'
import { Horde, Phase, inArenaPhase } from '../shared/schemas'
import { state as announce } from '../ui/Announce'
import { state as hud } from '../ui/FightHud'
import { state as health } from '../ui/Health'
import { state as help } from '../ui/Help'
import { state as horde } from '../ui/HordeHud'
import { state as bar } from '../ui/SkillBar'
import { dropping } from './drop'
import { currentPlace } from './places'
import { bossHearts, boss, inParty, ofShownRaid, party } from './state'

/**
 * Drives the fight's HUD: the boss's panel (src/ui/FightHud.tsx: its health, the phases' pips) sliding down as the
 * fight starts while the skill slots and health bar slide up (src/ui/SkillBar.tsx, src/ui/Health.tsx); what must be taken
 * out first (src/ui/HordeHud.tsx: its shield's three hearts, or its horde of keycaps) sliding out from under the boss's
 * panel while there is any; and the announcements
 * (src/ui/Announce.tsx: the server's, and the call to fight at the end of the way in), each sliding out from under
 * them for a few seconds, coloured by its tone. The help button (src/ui/Help.tsx) is hidden during the drop.
 */

/** the boss's panel's place (UI px from the top) shown and put away, its height; the skill slots' and health bar's place
 * (from the bottom) shown and put away; how fast they slide (per second) */
const PANEL = { top: 24, away: -110, h: 84 }
const SLOTS = { bottom: 36, away: -150 }
const HEALTH = { bottom: 146, away: -60 }
const SLIDE = 7
/** the horde's panel's height, and the gap under the panel it comes out from */
const HORDE_H = 61
const GAP = 6
/** the health bar's inside width, the horde's bar's */
const BAR_PX = 504
const HORDE_PX = 330
const ANNOUNCE_MS = 3200
/** an announcement's sticker colour and its text's by tone: info, phase, shield, good */
const INK = { r: 0.14, g: 0.08, b: 0.32, a: 1 }
const WHITE = { r: 1, g: 1, b: 1, a: 1 }
/** the panels' very light pink */
const LIGHT = { r: 1, g: 0.94, b: 0.97, a: 1 }
const TONES = [
  { bg: LIGHT, text: INK },
  { bg: { r: 1, g: 0.42, b: 0.74, a: 1 }, text: WHITE },
  { bg: { r: 0.72, g: 0.6, b: 1, a: 1 }, text: WHITE },
  { bg: { r: 1, g: 0.88, b: 0.3, a: 1 }, text: INK }
]
const PINK = { r: 1, g: 0.42, b: 0.74, a: 1 }
const LILAC = { r: 0.72, g: 0.6, b: 1, a: 1 }
const LEMON = { r: 1, g: 0.88, b: 0.3, a: 1 }

let announceUntil = 0
/** how far each is slid out (0 put away, 1 in place) */
let open = 0
let hordeOpen = 0
let announceOpen = 0

/** How far the fight's HUD is slid in (0 away, 1 in place): the party panel slides with it (src/client/partyPanel.tsx). */
export const hudSlide = () => open

/** Show a line for a few seconds (the server's, or the call to fight at the end of the way in: src/client/drop.ts). */
export function showAnnounce(text: string, sub: string, tone: number) {
  const t = TONES[tone] ?? TONES[0]
  announce.text = text
  announce.sub = sub
  announce.height = sub ? 77 : 56
  announce.bg = t.bg
  announce.color = t.text
  announce.hidden = false
  announceUntil = Date.now() + ANNOUNCE_MS
  announceOpen = 0
}

const ease = (v: number, to: number, dt: number) => {
  const n = v + (to - v) * (1 - Math.exp(-dt * SLIDE))
  return Math.abs(n - to) < 0.003 ? to : n
}
const lerp = (a: number, b: number, k: number) => Math.round(a + (b - a) * k)

/** A phase's pip: done pink, now lemon, still to come white. */
function pip(n: number, ph: Phase) {
  const now = ph === Phase.VICTORY ? 4 : Math.max(1, ph - Phase.P1 + 1)
  return n < now ? PINK : n === now ? LEMON : WHITE
}

const DANGER = { r: 1, g: 0.23, b: 0.42, a: 1 }

/** What must be taken out now, if anything: its name and colour, how many are down of how many, and how much of it
 * is left (0..1: the hearts' health, the keycaps still up). */
function objective() {
  const a = bossHearts()
  if (a && a.active && a.hp.length) {
    let down = 0
    let left = 0
    for (const v of a.hp) {
      if (v <= 0) down++
      left += Math.max(0, v)
    }
    return { title: 'THE HEARTS', color: PINK, down, total: a.hp.length, left: left / (Math.max(1, a.maxHp) * a.hp.length) }
  }
  const h = ofShownRaid(engine.getEntitiesWith(Horde))
  if (!h || !h.active || !h.alive.length) return null
  let up = 0
  for (const v of h.alive) if (v) up++
  return { title: 'THE HORDE', color: DANGER, down: h.alive.length - up, total: h.alive.length, left: up / h.alive.length }
}

export function setupFightHud() {
  room.onMessage('announce', (d) => {
    if (inParty()) showAnnounce(d.text, d.sub, d.tone)
  })
  engine.addSystem(function fightHudSystem(dt: number) {
    const p = party()
    const ph = (p?.phase ?? Phase.IDLE) as Phase
    // (not during the drop: the cinematic has the screen)
    const show = !!p && inArenaPhase(ph) && inParty() && currentPlace() === 'arena' && !dropping()
    open = ease(open, show ? 1 : 0, dt)
    help.hidden = dropping()
    hud.hidden = open === 0
    hud.top = lerp(PANEL.away, PANEL.top, open)
    bar.bottom = lerp(SLOTS.away, SLOTS.bottom, open)
    health.bottom = lerp(HEALTH.away, HEALTH.bottom, open)
    const under = hud.top + PANEL.h
    // what must be taken out, out from under the boss's panel
    const h = show ? objective() : null
    hordeOpen = ease(hordeOpen, h && open > 0.9 ? 1 : 0, dt)
    horde.hidden = hordeOpen === 0
    horde.top = lerp(under - HORDE_H, under + GAP, hordeOpen)
    if (h) {
      horde.title = h.title
      if (horde.color !== h.color) horde.color = h.color
      horde.count = h.down + ' / ' + h.total + ' DESTROYED'
      horde.leftPx = Math.round(HORDE_PX * h.left)
    }
    // the announcement, out from under them (once the panel is in place)
    const from = hordeOpen > 0 ? horde.top + HORDE_H : under
    const on = Date.now() < announceUntil
    announceOpen = ease(announceOpen, on && open > 0.9 ? 1 : 0, dt)
    if (!on && announceOpen === 0) announce.hidden = true
    announce.top = lerp(from - announce.height, from + GAP, announceOpen)
    if (!show || !p) return
    const b = boss()
    hud.fillPx = b && b.maxHp > 0 ? Math.max(0, Math.round((BAR_PX * b.hp) / b.maxHp)) : BAR_PX
    hud.fillColor = b?.shielded || b?.immune ? LILAC : PINK
    hud.pip1 = pip(1, ph)
    hud.pip2 = pip(2, ph)
    hud.pip3 = pip(3, ph)
  })
}
