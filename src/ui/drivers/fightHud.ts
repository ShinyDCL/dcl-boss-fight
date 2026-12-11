import { engine } from '@dcl/sdk/ecs'

import { room } from '../../shared/messages'
import { Horde, Phase, inArenaPhase, isCombat } from '../../shared/schemas'
import { state as announce } from '../Announce'
import { state as hud } from '../FightHud'
import { state as health } from '../Health'
import { state as help } from '../Help'
import { state as horde } from '../HordeHud'
import { state as bar } from '../SkillBar'
import { dropping } from '../../client/player/drop'
import { currentPlace } from '../../client/world/places'
import { bossHearts, boss, inParty, ofShownRaid, party, serverNow } from '../../client/sync'
import { FIGHT_TIMING } from '../../shared/fight'
import { DANGER, LILAC, NOW, PINK, PIP_TODO, TONES, fillOf } from '../palette'
import { DEVICE } from '../device'

/**
 * Drives the fight's HUD: the boss's panel (src/ui/FightHud.tsx: its health, the time the fight has taken, the
 * phases' pips) sliding down as the fight starts while the skill slots and health bar slide up (src/ui/SkillBar.tsx,
 * src/ui/Health.tsx); what must be taken out first (src/ui/HordeHud.tsx: its shield's three hearts, or its horde of
 * keycaps) under the boss's panel while there is any; and the announcements (src/ui/Announce.tsx: the server's, and
 * the call to fight at the end of the way in) under them for a few seconds, coloured by its tone. Those two fade in
 * where they rest, dropping the last FADE_DROP px into place, and fade out rising back (the panels are a little
 * see-through: sliding out from behind the boss's, they showed through it). The help button (src/ui/Help.tsx) is
 * hidden during the drop, and its card, if still open from the countdown, closes.
 */

/** where the boss's panel is put away (UI px from the top), its height; where the skill slots and health bar are put
 * away (from the bottom); how fast they slide (per second). Where they rest: src/ui/device.ts fight. */
const PANEL = { away: -110, h: 84 }
const SLOTS = { away: -150 }
const HEALTH = { away: -60 }
const SLIDE = 7
/** the horde's panel's height, the gap under the panel above it, how far it and the announcements drop as they fade in */
const HORDE_H = 61
const GAP = 6
const FADE_DROP = 10
const ANNOUNCE_MS = 3200

let announceUntil = 0
/** how far each is slid out (0 put away, 1 in place) */
let open = 0
let hordeOpen = 0
let announceOpen = 0

/** How far the fight's HUD is slid in (0 away, 1 in place): the party panel slides with it (src/ui/panels/PartyPanel.tsx). */
export const hudSlide = () => open

/** Show a line for a few seconds (the server's, or the call to fight at the end of the way in: src/client/player/drop.ts). */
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
  return n < now ? PINK : n === now ? NOW : PIP_TODO
}

/** The time the fight has taken (m:ss): counting while it runs, held at the win, 0:00 before it starts. */
function fightTime(ph: Phase, startedAt: number, phaseStartedAt: number) {
  const end = isCombat(ph) ? serverNow() : ph === Phase.VICTORY ? phaseStartedAt : 0
  const s = end && startedAt ? Math.floor(Math.min(FIGHT_TIMING.maxMs, Math.max(0, end - startedAt)) / 1000) : 0
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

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
    // (not during the drop: the cinematic has the screen; nor once time's up: src/ui/panels/EndPanel.tsx has it)
    const show = !!p && inArenaPhase(ph) && ph !== Phase.TIMEUP && inParty() && currentPlace() === 'arena' && !dropping()
    open = ease(open, show ? 1 : 0, dt)
    help.hidden = dropping()
    if (dropping()) help.open = false
    hud.hidden = open === 0
    const rest = DEVICE().fight
    hud.top = lerp(PANEL.away, rest.top, open)
    bar.bottom = lerp(SLOTS.away, rest.slots, open)
    health.bottom = lerp(HEALTH.away, rest.health, open)
    const under = hud.top + PANEL.h
    // what must be taken out, under the boss's panel
    const h = show ? objective() : null
    hordeOpen = ease(hordeOpen, h && open > 0.9 ? 1 : 0, dt)
    horde.hidden = hordeOpen === 0
    horde.top = lerp(under + GAP - FADE_DROP, under + GAP, hordeOpen)
    horde.opacity = Math.round(hordeOpen * 100) / 100
    if (h) {
      horde.title = h.title
      if (horde.color !== h.color) horde.color = h.color
      horde.count = h.down + ' / ' + h.total + ' DESTROYED'
      horde.left = fillOf(h.left)
    }
    // the announcement, under them (once the panel is in place; making room for the horde's as it comes)
    const from = under + hordeOpen * (GAP + HORDE_H)
    const on = Date.now() < announceUntil
    announceOpen = ease(announceOpen, on && open > 0.9 ? 1 : 0, dt)
    if (!on && announceOpen === 0) announce.hidden = true
    announce.top = lerp(from + GAP - FADE_DROP, from + GAP, announceOpen)
    announce.opacity = Math.round(announceOpen * 100) / 100
    if (!show || !p) return
    const b = boss()
    hud.fill = fillOf(b && b.maxHp > 0 ? b.hp / b.maxHp : 1)
    hud.fillColor = b?.shielded || b?.immune ? LILAC : PINK
    hud.pips = [pip(1, ph), pip(2, ph), pip(3, ph)]
    const time = fightTime(ph, p.fightStartedAt, p.phaseStartedAt)
    if (hud.time !== time) hud.time = time
  })
}
